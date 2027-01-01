"""The contact form. Messages are e-mailed to the council's mailbox, never shown."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import get_db
from app.core.message_limits import admit_message, contact_send_time, count_message
from app.core.notifications import add_staff_notifications
from app.models.contact_message import ContactMessage
from app.models.email_delivery import EmailDelivery
from app.models.user import User
from app.schemas.contact import ContactCreate

router = APIRouter()


@router.post("", status_code=status.HTTP_202_ACCEPTED, response_class=Response)
async def send_contact_message(
    payload: ContactCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> None:
    admission = await admit_message(db, request)
    await count_message(db, admission)
    now = datetime.now(timezone.utc)
    message = ContactMessage(**payload.model_dump(), created_at=now)
    send_at = await contact_send_time(db, now)
    db.add(EmailDelivery(contact_message=message, created_at=now, next_attempt_at=send_at))
    # Nothing about the sender: notifications stay after the message is deleted.
    await add_staff_notifications(
        db,
        title="Mesaj de contact nou",
        message=(
            "A sosit un mesaj prin formularul de contact. "
            f"Îl găsești în căsuța {settings.contact_email}."
        ),
        where=or_(User.role != "vice_president", User.receives_contact.is_(True)),
        email=False,
    )
    await db.commit()
