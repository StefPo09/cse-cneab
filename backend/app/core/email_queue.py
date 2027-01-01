"""Sends queued e-mails, retries the failed ones and reports those it gives up on."""

import asyncio
from datetime import datetime, timedelta, timezone
import logging

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import email, monitoring
from app.core.config import settings
from app.core.db import SessionLocal
from app.core.observability import job_context
from app.models.contact_message import ContactMessage
from app.models.email_delivery import EmailDelivery
from app.models.notification import Notification
from app.models.user import STAFF_ROLES, User

logger = logging.getLogger(__name__)

RETRY_DELAYS = (
    timedelta(minutes=1),
    timedelta(minutes=5),
    timedelta(minutes=30),
    timedelta(hours=2),
    timedelta(hours=12),
)
# Without a configured server, e-mails wait this long before being given up.
UNCONFIGURED_EXPIRY = timedelta(hours=72)
CLAIM = timedelta(minutes=5)
BATCH = 50
INTERVAL_SECONDS = 15

ALERT_TITLE = "E-mail netrimis"
ALERT_HREF = "/admin#emailuri"
KIND_LABELS = {"new": "Nou", "important": "Important", "warning": "Avertisment"}


def compose(notification: Notification) -> tuple[str, str]:
    label = KIND_LABELS.get(notification.kind, "Nou")
    subject = f"[{label}] {notification.title} — CȘE CNEAB"
    parts = [
        f"Tip: {label}",
        notification.message,
        notification.details,
        "Panoul de administrare:\n" f"{settings.frontend_url.rstrip('/')}/admin/login",
    ]
    return subject, "\n\n".join(part for part in parts if part)


def compose_contact(contact: ContactMessage) -> tuple[str, str]:
    subject = f"[Contact] {contact.subject} — CȘE CNEAB"
    body = (
        "Mesaj primit prin formularul de contact al site-ului.\n\n"
        f"Nume: {contact.name}\n"
        f"E-mail: {contact.email}\n"
        f"Subiect: {contact.subject}\n\n"
        f"{contact.message}"
    )
    return subject, body


async def _alert_admins(db: AsyncSession) -> None:
    """One unread alert per admin. It is not e-mailed, so failures cannot loop."""
    admins = await db.scalars(select(User).where(User.role == "admin", User.is_active.is_(True)))
    for admin in admins.all():
        unread = await db.scalar(
            select(Notification.id).where(
                Notification.user_id == admin.id,
                Notification.href == ALERT_HREF,
                Notification.read_at.is_(None),
            ).limit(1)
        )
        if unread is None:
            db.add(Notification(
                user_id=admin.id,
                title=ALERT_TITLE,
                message="Cel puțin un e-mail nu a putut fi trimis. Vezi secțiunea „E-mailuri”.",
                priority="important",
                kind="warning",
                href=ALERT_HREF,
            ))


async def _expire_unsendable(db: AsyncSession, now: datetime, problem: str) -> None:
    result = await db.execute(
        update(EmailDelivery)
        .where(
            EmailDelivery.status == "pending",
            EmailDelivery.created_at <= now - UNCONFIGURED_EXPIRY,
        )
        .values(status="failed", last_error=problem)
    )
    if result.rowcount:
        logger.error("Gave up on %d e-mails: the mail server is not configured.", result.rowcount)
        await _alert_admins(db)
    await db.commit()


async def _deliver(db: AsyncSession, delivery_id: int, now: datetime) -> bool:
    # Claiming first means two processes cannot send the same message.
    claimed = await db.execute(
        update(EmailDelivery)
        .where(
            EmailDelivery.id == delivery_id,
            EmailDelivery.status == "pending",
            EmailDelivery.next_attempt_at <= now,
        )
        .values(next_attempt_at=now + CLAIM)
    )
    await db.commit()
    if not claimed.rowcount:
        return False
    delivery = await db.get(EmailDelivery, delivery_id)
    if delivery is None:
        return False
    attempts, contact = delivery.attempts, None
    options = {}
    if delivery.contact_message_id is not None:
        contact = await db.get(ContactMessage, delivery.contact_message_id)
        if contact is None:
            return False
        subject, message = compose_contact(contact)
        address = str(settings.contact_email)
        options["reply_to"] = contact.email
    else:
        notification = await db.get(Notification, delivery.notification_id)
        user = await db.get(User, notification.user_id) if notification else None
        if user is None:
            return False
        # The account may have lost its address or staff role since it was queued.
        if not user.is_active or user.role not in STAFF_ROLES or not user.email:
            await db.execute(delete(EmailDelivery).where(EmailDelivery.id == delivery_id))
            await db.commit()
            return False
        subject, message = compose(notification)
        address = user.email
    await db.commit()

    change = update(EmailDelivery).where(EmailDelivery.id == delivery_id)
    try:
        await asyncio.to_thread(
            email.send_email, address, subject=subject, message=message, **options
        )
    except (email.EmailFailed, email.EmailNotConfigured) as error:
        attempts += 1
        gave_up = attempts > len(RETRY_DELAYS)
        values = {"attempts": attempts, "last_error": str(error)[:200]}
        if gave_up:
            values["status"] = "failed"
        else:
            values["next_attempt_at"] = now + RETRY_DELAYS[attempts - 1]
        await db.execute(change.values(**values))
        monitoring.record_event("email_failed" if gave_up else "email_retry")
        logger.error("E-mail %d failed (attempt %d): %s", delivery_id, attempts, error)
        if gave_up:
            await _alert_admins(db)
        await db.commit()
        return False
    if contact is None:
        await db.execute(
            change.values(status="sent", attempts=attempts + 1, sent_at=now, last_error=None)
        )
    else:
        # The mailbox has it now, so the site keeps no copy.
        await db.execute(delete(ContactMessage).where(ContactMessage.id == contact.id))
    await db.commit()
    return True


async def process_due_emails(now: datetime | None = None) -> int:
    """Send what is due and return how many were sent."""
    now = now or datetime.now(timezone.utc)
    async with SessionLocal() as db:
        problem = email.configuration_problem()
        if problem:
            await _expire_unsendable(db, now, problem)
            return 0
        due = list(
            await db.scalars(
                select(EmailDelivery.id)
                .where(EmailDelivery.status == "pending", EmailDelivery.next_attempt_at <= now)
                .order_by(EmailDelivery.id)
                .limit(BATCH)
            )
        )
        await db.commit()
        sent = 0
        for delivery_id in due:
            sent += await _deliver(db, delivery_id, now)
        return sent


async def run_worker() -> None:
    while True:
        with job_context("email-queue"):
            try:
                await process_due_emails()
            except Exception:
                logger.exception("The e-mail queue could not be processed.")
        await asyncio.sleep(INTERVAL_SECONDS)
