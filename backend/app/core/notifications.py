"""In-app notifications for staff, each with a queued e-mail."""

from datetime import datetime, timezone
from typing import Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timezones import to_romanian_time
from app.models.email_delivery import EmailDelivery
from app.models.notification import Notification
from app.models.user import STAFF_ROLES, User


async def add_staff_notifications(
    db: AsyncSession,
    *,
    title: str,
    message: str,
    href: str,
    details: str,
    priority: Literal["normal", "important"] = "normal",
    kind: Literal["new", "important", "warning"] | None = None,
    feedback_id: int | None = None,
    roles: tuple[str, ...] = STAFF_ROLES,
) -> None:
    """Add to the caller's transaction, so nothing is queued if saving fails."""
    users = await db.scalars(
        select(User).where(User.is_active.is_(True), User.role.in_(roles)).order_by(User.id)
    )
    now = datetime.now(timezone.utc)
    for user in users.all():
        notification = Notification(
            user_id=user.id,
            title=title,
            message=message,
            details=details,
            priority=priority,
            kind=kind or ("important" if priority == "important" else "new"),
            feedback_id=feedback_id,
            href=href,
        )
        db.add(notification)
        if user.email:
            db.add(EmailDelivery(notification=notification, created_at=now, next_attempt_at=now))


def describe(*fields: tuple[str, object]) -> str:
    """One "label: value" line for each field that has a value."""
    return "\n".join(f"{label}: {value}" for label, value in fields if value not in (None, ""))


def local_time(value: datetime | None) -> str | None:
    """Romanian time, for messages."""
    if value is None:
        return None
    return to_romanian_time(value).strftime("%d.%m.%Y %H:%M")
