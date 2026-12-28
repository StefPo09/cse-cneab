"""Single-use password reset links, sent by e-mail."""

import asyncio
from datetime import datetime, timedelta
import hashlib
import hmac
import logging
import secrets

from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import email
from app.core.config import settings
from app.core.db import SessionLocal
from app.models.notification import Notification
from app.models.password_reset_token import PasswordResetToken
from app.models.password_reset_request import PasswordResetRequest
from app.models.team_member import TeamMember
from app.models.user import User

logger = logging.getLogger(__name__)

LINK_LIFETIME = timedelta(minutes=30)
LIMIT_WINDOW = timedelta(hours=1)
HISTORY_RETENTION = timedelta(days=1)
MAX_LINKS_PER_WINDOW = 3
ALERT_TITLE = "E-mail de resetare netrimis"


def token_hash(token: str) -> str:
    secret = settings.auth_secret_key or ""
    return hmac.new(secret.encode(), b"password-reset:" + token.encode(), hashlib.sha256).hexdigest()


async def create_reset_links(
    db: AsyncSession, identifier: str, now: datetime
) -> list[tuple[str, str]]:
    """Return (address, token) for each account the username or address belongs to."""
    await db.execute(delete(PasswordResetToken).where(PasswordResetToken.created_at <= now - LIMIT_WINDOW))
    await db.execute(delete(PasswordResetRequest).where(PasswordResetRequest.created_at <= now - HISTORY_RETENTION))
    wanted = identifier.strip()
    users = await db.scalars(
        select(User)
        .outerjoin(TeamMember, TeamMember.id == User.member_id)
        .where(
            User.is_active.is_(True),
            User.email.is_not(None),
            User.email != "",
            or_(User.member_id.is_(None), TeamMember.is_active.is_(True)),
            or_(User.username_key == wanted.casefold(), func.lower(User.email) == wanted.lower()),
        )
        .order_by(User.id)
    )
    links = []
    for user in users.all():
        issued = await db.scalar(
            select(func.count())
            .select_from(PasswordResetRequest)
            .where(
                PasswordResetRequest.user_id == user.id,
                PasswordResetRequest.created_at > now - LIMIT_WINDOW,
            )
        )
        if issued >= MAX_LINKS_PER_WINDOW:
            continue
        db.add(PasswordResetRequest(user_id=user.id, created_at=now))
        token = secrets.token_urlsafe(32)
        db.add(PasswordResetToken(
            token_hash=token_hash(token),
            user_id=user.id,
            created_at=now,
            expires_at=now + LINK_LIFETIME,
        ))
        links.append((user.email, token))
    await db.commit()
    return links


async def _report_failure() -> None:
    """One unread alert per administrator; it is not e-mailed."""
    async with SessionLocal() as db:
        admins = await db.scalars(select(User).where(User.role == "admin", User.is_active.is_(True)))
        for admin in admins.all():
            unread = await db.scalar(
                select(Notification.id).where(
                    Notification.user_id == admin.id,
                    Notification.title == ALERT_TITLE,
                    Notification.read_at.is_(None),
                ).limit(1)
            )
            if unread is None:
                db.add(Notification(
                    user_id=admin.id,
                    title=ALERT_TITLE,
                    message="Un e-mail de resetare a parolei nu a putut fi trimis. Verifică serverul de e-mail.",
                    priority="important",
                    kind="warning",
                    href="/admin#emailuri",
                ))
        await db.commit()


async def send_reset_emails(links: list[tuple[str, str]]) -> None:
    """Sent at once and never queued: a queue would have to store the link."""
    for address, token in links:
        # After "#", the token is not sent to the web server or written to its logs.
        link = f"{settings.frontend_url.rstrip('/')}/admin/resetare-parola#token={token}"
        message = (
            "Ai cerut resetarea parolei pentru contul CȘE CNEAB.\n\n"
            f"Alege o parolă nouă aici (linkul este valabil {int(LINK_LIFETIME.total_seconds() // 60)} "
            f"de minute și poate fi folosit o singură dată):\n{link}\n\n"
            "Dacă nu ai cerut tu resetarea, ignoră acest mesaj."
        )
        try:
            await asyncio.to_thread(
                email.send_email, address, subject="Resetarea parolei — CȘE CNEAB", message=message
            )
        except (email.EmailFailed, email.EmailNotConfigured) as error:
            logger.error("A password reset e-mail failed: %s", error)
            await _report_failure()
