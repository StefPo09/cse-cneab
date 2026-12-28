"""The account security log and the notices sent to the account's owner."""

from datetime import datetime, timedelta

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.email_delivery import EmailDelivery
from app.models.notification import Notification
from app.models.security import SecurityEvent
from app.models.user import User

RETENTION = timedelta(days=180)


def describe_browser(user_agent: str) -> str:
    """A short, rough label so people can tell browsers apart."""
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


async def record(
    db: AsyncSession,
    user_id: int,
    event: str,
    now: datetime,
    *,
    outcome: str = "success",
    method: str | None = None,
    browser: str | None = None,
    actor_id: int | None = None,
) -> None:
    """Add to the caller's transaction. Never pass codes, secrets or tokens."""
    await db.execute(delete(SecurityEvent).where(SecurityEvent.created_at <= now - RETENTION))
    db.add(SecurityEvent(
        user_id=user_id, event=event, outcome=outcome, method=method,
        browser_label=browser, actor_id=actor_id, created_at=now,
    ))


def notify_owner(db: AsyncSession, user: User, title: str, message: str, now: datetime) -> None:
    notification = Notification(
        user_id=user.id, title=title, message=message, priority="important",
        kind="warning", href="/admin#securitate",
    )
    db.add(notification)
    if user.email:
        db.add(EmailDelivery(notification=notification, created_at=now, next_attempt_at=now))
