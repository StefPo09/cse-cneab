from typing import Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import Notification
from app.models.user import STAFF_ROLES, User


async def add_staff_notifications(
    db: AsyncSession,
    *,
    title: str,
    message: str,
    href: str,
    priority: Literal["normal", "important"] = "normal",
) -> list[str]:
    users = (
        await db.scalars(
            select(User)
            .where(User.is_active.is_(True), User.role.in_(STAFF_ROLES))
            .order_by(User.id)
        )
    ).all()
    for user in users:
        db.add(
            Notification(
                user_id=user.id,
                title=title,
                message=message,
                priority=priority,
                href=href,
            )
        )
    return [user.email for user in users if user.email]
