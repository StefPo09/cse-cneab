"""In-app notifications for staff, normally each with a queued e-mail."""

from datetime import datetime, timedelta, timezone
from typing import Awaitable, Callable, Literal

from sqlalchemy import ColumnElement, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.email_delivery import EmailDelivery
from app.models.notification import Notification
from app.models.user import STAFF_ROLES, User


async def add_staff_notifications(
    db: AsyncSession,
    *,
    title: str,
    message: str,
    href: str | None = None,
    details: str | None = None,
    priority: Literal["normal", "important"] = "normal",
    kind: Literal["new", "important", "warning"] | None = None,
    feedback_id: int | None = None,
    roles: tuple[str, ...] = STAFF_ROLES,
    where: ColumnElement[bool] | None = None,
    email: bool = True,
    email_budget: Callable[[AsyncSession, int], Awaitable[bool]] | None = None,
) -> None:
    """Add to the caller's transaction, so nothing is queued if saving fails."""
    statement = select(User).where(User.is_active.is_(True), User.role.in_(roles))
    if where is not None:
        statement = statement.where(where)
    users = (await db.scalars(statement.order_by(User.id))).all()
    recipients = sum(1 for user in users if user.email)
    if email and recipients and email_budget is not None:
        # All or none, so nobody is left out of one message.
        email = await email_budget(db, recipients)
    now = datetime.now(timezone.utc)
    for user in users:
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
        if email and user.email:
            db.add(EmailDelivery(notification=notification, created_at=now, next_attempt_at=now))


def describe(*fields: tuple[str, object]) -> str:
    """One "label: value" line for each field that has a value."""
    return "\n".join(f"{label}: {value}" for label, value in fields if value not in (None, ""))


def _last_sunday(year: int, month: int) -> datetime:
    last = datetime(year, month, 31, 1, tzinfo=timezone.utc)
    return last - timedelta(days=(last.weekday() + 1) % 7)


def local_wall_time(value: datetime) -> datetime:
    """Event times are stored as Romanian wall-clock time, without an offset.

    A value that carries an offset is converted; one without already is local.
    """
    if value.tzinfo is None:
        return value
    value = value.astimezone(timezone.utc)
    summer = _last_sunday(value.year, 3) <= value < _last_sunday(value.year, 10)
    return (value + timedelta(hours=3 if summer else 2)).replace(tzinfo=None)


def local_time(value: datetime | None) -> str | None:
    """Romanian time, for messages."""
    if value is None:
        return None
    value = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value
    return local_wall_time(value).strftime("%d.%m.%Y %H:%M")
