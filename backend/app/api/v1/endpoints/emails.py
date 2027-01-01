"""The outgoing e-mail queue, for administrators."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, require_roles
from app.core.config import settings
from app.core.db import get_db
from app.core.email import configuration_problem
from app.models.email_delivery import EmailDelivery
from app.models.notification import Notification
from app.models.user import STAFF_ROLES, User
from app.schemas.email import EmailDeliveryResponse, EmailStatusResponse

router = APIRouter()
admin_only = require_roles("admin")


def _utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


@router.get("", response_model=EmailStatusResponse)
async def email_status(
    _: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> EmailStatusResponse:
    rows = await db.execute(
        select(EmailDelivery, Notification.title, User)
        .outerjoin(Notification, Notification.id == EmailDelivery.notification_id)
        .outerjoin(User, User.id == Notification.user_id)
        .where(EmailDelivery.status != "sent")
        .order_by(EmailDelivery.id.desc())
        .limit(100)
    )
    missing = await db.scalars(
        select(User)
        .where(
            User.is_active.is_(True),
            User.role.in_(STAFF_ROLES),
            or_(User.email.is_(None), User.email == ""),
        )
        .order_by(User.id)
    )
    return EmailStatusResponse(
        problem=configuration_problem(),
        deliveries=[
            EmailDeliveryResponse(
                id=delivery.id,
                # Without a user it is a contact message; its sender stays private.
                recipient=user.display_name if user else "Căsuța de contact",
                address=user.email if user else str(settings.contact_email),
                title=title if user else "Mesaj de contact",
                status=delivery.status,
                attempts=delivery.attempts,
                last_error=delivery.last_error,
                created_at=_utc(delivery.created_at),
                next_attempt_at=_utc(delivery.next_attempt_at),
            )
            for delivery, title, user in rows
        ],
        without_address=[user.display_name for user in missing],
    )


@router.post("/{delivery_id}/retry", status_code=status.HTTP_204_NO_CONTENT)
async def retry_email(
    delivery_id: int,
    _: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> None:
    now = datetime.now(timezone.utc)
    result = await db.execute(
        update(EmailDelivery)
        .where(EmailDelivery.id == delivery_id, EmailDelivery.status != "sent")
        .values(status="pending", attempts=0, created_at=now, next_attempt_at=now)
    )
    if not result.rowcount:
        raise HTTPException(status_code=404, detail="E-mailul nu există sau a fost deja trimis.")
    await db.commit()
