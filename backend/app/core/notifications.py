from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import configured_accounts
from app.models.notification import Notification


def add_staff_notifications(
    db: AsyncSession,
    *,
    title: str,
    message: str,
    href: str,
) -> None:
    for account in configured_accounts():
        db.add(
            Notification(
                username=account.username,
                title=title,
                message=message,
                href=href,
            )
        )
