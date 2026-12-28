"""Account security shared by every sign-in method: events, alerts, password checks."""

from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.notifications import describe, local_time
from app.core.passwords import verify_password
from app.models.email_delivery import EmailDelivery
from app.models.notification import Notification
from app.models.password_change_attempt import PasswordChangeAttempt
from app.models.security_event import SecurityEvent
from app.models.user import User

EVENT_RETENTION = timedelta(days=180)
REAUTH_LIFETIME = timedelta(minutes=10)
PASSWORD_CHECK_WINDOW = timedelta(minutes=15)
PASSWORD_CHECK_LOCK = timedelta(minutes=15)
MAX_PASSWORD_CHECK_FAILURES = 5
SECURITY_HREF = "/admin#securitate"


def utc(value: datetime | None) -> datetime | None:
    """SQLite drops the time zone; everything stored is UTC."""
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=timezone.utc)


def describe_browser(user_agent: str) -> str:
    """A short, rough label: enough to tell devices apart, not to track them."""
    browser = next(
        (name for marker, name in (
            ("Edg", "Edge"), ("OPR/", "Opera"), ("Firefox/", "Firefox"),
            ("Chrome/", "Chrome"), ("CriOS/", "Chrome"), ("Safari/", "Safari"),
        ) if marker in user_agent),
        "Browser necunoscut",
    )
    system = next(
        (name for marker, name in (
            ("Windows", "Windows"), ("Android", "Android"), ("iPhone", "iPhone"),
            ("iPad", "iPad"), ("Mac OS", "macOS"), ("Linux", "Linux"),
        ) if marker in user_agent),
        None,
    )
    return f"{browser} pe {system}" if system else browser


def request_browser(request: Request) -> str:
    return describe_browser(request.headers.get("user-agent", ""))


async def record_event(
    db: AsyncSession,
    user_id: int,
    event: str,
    *,
    request: Request | None = None,
    method: str | None = None,
    success: bool = True,
    actor_id: int | None = None,
) -> None:
    """Add to the caller's transaction."""
    now = datetime.now(timezone.utc)
    await db.execute(delete(SecurityEvent).where(SecurityEvent.created_at <= now - EVENT_RETENTION))
    db.add(SecurityEvent(
        user_id=user_id,
        event=event,
        method=method,
        success=success,
        browser_label=request_browser(request) if request else None,
        actor_user_id=actor_id,
        created_at=now,
    ))


def notify_owner(
    db: AsyncSession, user: User, title: str, message: str, *, request: Request | None = None
) -> None:
    """Tell the account owner, in the panel and by e-mail when they have an address."""
    now = datetime.now(timezone.utc)
    notification = Notification(
        user_id=user.id,
        title=title,
        message=(
            f"{message} Dacă nu ai făcut tu asta, verifică secțiunea „Securitate” "
            "și anunță administratorul."
        ),
        details=describe(
            ("Cont", user.username),
            ("Browser", request_browser(request) if request else None),
            ("Momentul", local_time(now)),
        ),
        priority="important",
        kind="warning",
        href=SECURITY_HREF,
    )
    db.add(notification)
    if user.email:
        db.add(EmailDelivery(notification=notification, created_at=now, next_attempt_at=now))


async def check_current_password(
    db: AsyncSession, user: User, password: str, now: datetime
) -> None:
    """Confirm a signed-in user's password, locking for a while after five failures.

    Commits when it raises. On success the caller commits.
    """
    attempt = await db.get(PasswordChangeAttempt, user.id)
    if attempt is not None:
        locked_until = utc(attempt.locked_until)
        if locked_until is not None and locked_until > now:
            retry_after = max(1, int((locked_until - now).total_seconds()))
            raise HTTPException(
                status_code=429,
                detail="Prea multe încercări cu parola actuală incorectă. Încearcă din nou după expirarea pauzei.",
                headers={"Retry-After": str(retry_after)},
            )
        if utc(attempt.window_started_at) <= now - PASSWORD_CHECK_WINDOW:
            attempt.failed_attempts = 0
            attempt.window_started_at = now
            attempt.locked_until = None
    if await verify_password(user.password_hash, password):
        if attempt is not None:
            await db.delete(attempt)
        return
    if attempt is None:
        attempt = PasswordChangeAttempt(user_id=user.id, failed_attempts=0, window_started_at=now)
        db.add(attempt)
    attempt.failed_attempts += 1
    if attempt.failed_attempts >= MAX_PASSWORD_CHECK_FAILURES:
        attempt.locked_until = now + PASSWORD_CHECK_LOCK
        await db.commit()
        raise HTTPException(
            status_code=429,
            detail="Prea multe încercări cu parola actuală incorectă. Încearcă din nou peste 15 minute.",
            headers={"Retry-After": str(int(PASSWORD_CHECK_LOCK.total_seconds()))},
        )
    await db.commit()
    raise HTTPException(status_code=400, detail="Parola actuală este incorectă.")
