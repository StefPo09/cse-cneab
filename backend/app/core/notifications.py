from typing import Literal

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import configured_accounts
from app.models.notification import Notification


def add_staff_notifications(
    db: AsyncSession,
    *,
    title: str,
    message: str,
    href: str,
    priority: Literal["normal", "important"] = "normal",
) -> list[str]:
    accounts = configured_accounts()
    for account in accounts:
        db.add(
            Notification(
                username=account.username,
                title=title,
                message=message,
                priority=priority,
                href=href,
            )
        )
    return [account.email for account in accounts if account.email]
