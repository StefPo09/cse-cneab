"""Sending limits shared by ideas, complaints and contact messages.

Call `admit_message` before saving and `count_message` in the transaction that
saves the message.

The limits per sender do not bound how much e-mail many senders cause, so the
e-mails are also capped for the whole site. That cap never refuses a message.
"""

from dataclasses import dataclass
import hashlib
import hmac
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request, status
from sqlalchemy import case, delete, func, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.client_ip import limit_bytes, normalized_client_ip
from app.core.config import settings
from app.core.notifications import add_staff_notifications
from app.core.security import utc
from app.core.timezones import romanian_now
from app.models.email_delivery import EmailDelivery
from app.models.feedback_daily_limit import FeedbackDailyLimit
from app.models.feedback_rate_limit import FeedbackRateLimit
from app.models.notification import Notification

MAX_FEEDBACK_SUBMISSIONS = 5
FEEDBACK_SUBMISSION_WINDOW = timedelta(minutes=15)
FEEDBACK_LOCKOUT = timedelta(minutes=15)
FEEDBACK_RATE_LIMIT_RETENTION = timedelta(days=1)
# Ideas, complaints and contact messages together, per browser and Romanian calendar day.
MAX_DAILY_FEEDBACK = 5
# E-mails caused by public messages, per hour and for all senders together.
MAX_PUBLIC_EMAILS_PER_HOUR = 30
PUBLIC_EMAIL_WINDOW = timedelta(hours=1)
# Keys of the two site-wide counters; no address hashes to these.
STAFF_EMAIL_COUNTER = "site:staff-email"
CONTACT_EMAIL_COUNTER = "site:contact-email"
# Above the cap, contact messages leave the queue this far apart.
CONTACT_SPACING = PUBLIC_EMAIL_WINDOW / MAX_PUBLIC_EMAILS_PER_HOUR
FLOOD_TITLE = "Multe mesaje de pe site"


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _feedback_client_hash(request: Request) -> str:
    secret = settings.auth_secret_key
    if not secret or len(secret) < 32:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Limitarea feedbackului nu este configurată complet pe server.",
        )
    address = normalized_client_ip(request)
    if address is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Adresa IP a clientului nu a putut fi identificată.",
        )
    return hmac.new(
        secret.encode(),
        b"feedback-rate-limit:" + limit_bytes(address),
        hashlib.sha256,
    ).hexdigest()


def _feedback_browser_hash(request: Request) -> str:
    """Its own prefix, so the count cannot be matched with a browser ban."""
    browser_id = getattr(request.state, "browser_id", None)
    if not isinstance(browser_id, str):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Identitatea browserului nu a putut fi inițializată.",
        )
    return hmac.new(
        settings.auth_secret_key.encode(),
        b"feedback-daily:" + browser_id.encode(),
        hashlib.sha256,
    ).hexdigest()


def _daily_limit_reached(now: datetime) -> HTTPException:
    midnight = datetime.combine(now.date() + timedelta(days=1), datetime.min.time())
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=(
            f"Ai atins limita de {MAX_DAILY_FEEDBACK} mesaje pe zi (idei, sesizări și "
            "mesaje de contact la un loc). Poți trimite din nou mâine."
        ),
        headers={"Retry-After": str(int((midnight - now).total_seconds()))},
    )


async def _check_daily_limit(db: AsyncSession, browser_hash: str, now: datetime) -> None:
    sent = await db.scalar(
        select(FeedbackDailyLimit.submissions).where(
            FeedbackDailyLimit.browser_hash == browser_hash,
            FeedbackDailyLimit.day == now.date(),
        )
    )
    if sent is not None and sent >= MAX_DAILY_FEEDBACK:
        raise _daily_limit_reached(now)


async def _count_daily_submission(db: AsyncSession, browser_hash: str, now: datetime) -> None:
    """Counted in the transaction that saves the message, so a failed save costs
    nothing and simultaneous requests cannot pass the limit."""
    await db.execute(delete(FeedbackDailyLimit).where(FeedbackDailyLimit.day < now.date()))
    counted = await db.scalar(
        insert(FeedbackDailyLimit)
        .values(browser_hash=browser_hash, day=now.date(), submissions=1)
        .on_conflict_do_update(
            index_elements=[FeedbackDailyLimit.browser_hash],
            set_={"submissions": FeedbackDailyLimit.submissions + 1},
            where=FeedbackDailyLimit.submissions < MAX_DAILY_FEEDBACK,
        )
        .returning(FeedbackDailyLimit.submissions)
    )
    if counted is None:
        raise _daily_limit_reached(now)


def _increment_feedback_submission(client_hash: str, now: datetime):
    active_block = FeedbackRateLimit.blocked_until > now
    expired = (
        (FeedbackRateLimit.window_started_at <= now - FEEDBACK_SUBMISSION_WINDOW)
        & ~active_block
    )
    next_count = case(
        (active_block, FeedbackRateLimit.submission_count),
        (expired, 1),
        else_=FeedbackRateLimit.submission_count + 1,
    )
    return (
        update(FeedbackRateLimit)
        .where(FeedbackRateLimit.client_ip_hash == client_hash)
        .values(
            window_started_at=case(
                (expired, now),
                else_=FeedbackRateLimit.window_started_at,
            ),
            submission_count=next_count,
            blocked_until=case(
                (active_block, FeedbackRateLimit.blocked_until),
                (expired, None),
                (
                    next_count > MAX_FEEDBACK_SUBMISSIONS,
                    now + FEEDBACK_LOCKOUT,
                ),
                else_=None,
            ),
        )
    )


async def _enforce_feedback_rate_limit(
    db: AsyncSession,
    client_hash: str,
    now: datetime,
) -> None:
    await db.execute(
        delete(FeedbackRateLimit).where(
            FeedbackRateLimit.window_started_at
            <= now - FEEDBACK_RATE_LIMIT_RETENTION
        )
    )
    result = await db.execute(_increment_feedback_submission(client_hash, now))
    if result.rowcount:
        blocked = await db.scalar(
            select(FeedbackRateLimit.blocked_until > now).where(
                FeedbackRateLimit.client_ip_hash == client_hash
            )
        )
        await db.commit()
        if blocked:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Ai trimis prea multe mesaje. Încearcă din nou mai târziu.",
                headers={"Retry-After": str(int(FEEDBACK_LOCKOUT.total_seconds()))},
            )
        return

    db.add(
        FeedbackRateLimit(
            client_ip_hash=client_hash,
            submission_count=1,
            window_started_at=now,
        )
    )
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        await _enforce_feedback_rate_limit(db, client_hash, now)


@dataclass(frozen=True)
class Admission:
    browser_hash: str
    today: datetime


async def admit_message(db: AsyncSession, request: Request) -> Admission:
    """Refuse a sender over a limit; commits the address count."""
    client_hash = _feedback_client_hash(request)
    browser_hash = _feedback_browser_hash(request)
    today = romanian_now()
    # First, so a browser over its daily limit does not use up the address
    # limit it may share with the whole school.
    await _check_daily_limit(db, browser_hash, today)
    await _enforce_feedback_rate_limit(db, client_hash, _utc_now())
    return Admission(browser_hash, today)


async def count_message(db: AsyncSession, admission: Admission) -> None:
    await _count_daily_submission(db, admission.browser_hash, admission.today)


async def _take_email_slots(db: AsyncSession, counter: str, wanted: int) -> bool:
    """Count `wanted` e-mails against this hour's cap, or refuse all of them.

    Call in the transaction that queues them, after a write: SQLite's lock then
    keeps simultaneous requests from passing the cap together.
    """
    now = _utc_now()
    expired = FeedbackRateLimit.window_started_at <= now - PUBLIC_EMAIL_WINDOW
    counted = await db.scalar(
        insert(FeedbackRateLimit)
        .values(client_ip_hash=counter, submission_count=wanted, window_started_at=now)
        .on_conflict_do_update(
            index_elements=[FeedbackRateLimit.client_ip_hash],
            set_={
                "submission_count": case(
                    (expired, wanted), else_=FeedbackRateLimit.submission_count + wanted
                ),
                "window_started_at": case(
                    (expired, now), else_=FeedbackRateLimit.window_started_at
                ),
            },
            where=expired
            | (FeedbackRateLimit.submission_count + wanted <= MAX_PUBLIC_EMAILS_PER_HOUR),
        )
        .returning(FeedbackRateLimit.submission_count)
    )
    return counted is not None


async def _report_flood(db: AsyncSession) -> None:
    """One unread panel notice for the administrators; never e-mailed."""
    unread = await db.scalar(
        select(Notification.id)
        .where(Notification.title == FLOOD_TITLE, Notification.read_at.is_(None))
        .limit(1)
    )
    if unread is None:
        await add_staff_notifications(
            db,
            title=FLOOD_TITLE,
            message=(
                "Au sosit foarte multe mesaje prin formularele site-ului, așa că o parte "
                "dintre e-mailuri sunt oprite sau amânate. Verifică ideile și sesizările în panou."
            ),
            priority="important",
            kind="warning",
            roles=("admin",),
            email=False,
        )


async def reserve_staff_emails(db: AsyncSession, recipients: int) -> bool:
    """Whether the staff may be e-mailed about one more public message."""
    if await _take_email_slots(db, STAFF_EMAIL_COUNTER, recipients):
        return True
    await _report_flood(db)
    return False


async def contact_send_time(db: AsyncSession, now: datetime) -> datetime:
    """When to e-mail a contact message: at once, or in turn above the cap.

    It exists only as an e-mail, so it is postponed and never skipped.
    """
    if await _take_email_slots(db, CONTACT_EMAIL_COUNTER, 1):
        return now
    await _report_flood(db)
    latest = await db.scalar(
        select(func.max(EmailDelivery.next_attempt_at)).where(
            EmailDelivery.contact_message_id.is_not(None),
            EmailDelivery.status == "pending",
        )
    )
    return max(now, utc(latest) or now) + CONTACT_SPACING
