from datetime import datetime, timezone

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    status,
)
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, require_roles
from app.core.db import get_db
from app.core.message_limits import admit_message, count_message, reserve_staff_emails
from app.core.notifications import add_staff_notifications, describe
from app.models.feedback import CLOSED_STATUSES, Feedback
from app.schemas.feedback import FeedbackCreate, FeedbackResponse, FeedbackUpdate

router = APIRouter()
router = APIRouter()


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


@router.get("", response_model=list[FeedbackResponse])
async def list_feedback(
    status_filter: str | None = Query(default=None, alias="status"),
    category: str | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser = Depends(require_roles("admin", "president", "vice_president", "secretary")),
    db: AsyncSession = Depends(get_db),
) -> list[Feedback]:
    statement = select(Feedback).order_by(Feedback.created_at.desc())
    if status_filter:
        statement = statement.where(Feedback.status == status_filter)
    if category:
        statement = statement.where(Feedback.category == category)
    result = await db.execute(statement.limit(limit).offset(offset))
    return list(result.scalars().all())


@router.post("", response_model=FeedbackResponse, status_code=status.HTTP_201_CREATED)
async def create_feedback(
    payload: FeedbackCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> Feedback:
    admission = await admit_message(db, request)
    await count_message(db, admission)
    feedback = Feedback(**payload.model_dump())
    db.add(feedback)
    await db.flush()
    is_complaint = feedback.category == "sesizare"
    await add_staff_notifications(
        db,
        title=(
            "IMPORTANTĂ · Sesizare nouă"
            if is_complaint
            else "Idee nouă"
        ),
        message=(
            "A fost trimisă o sesizare care necesită atenție."
            if is_complaint
            else f"A fost trimisă o idee nouă la categoria „{feedback.category}”."
        ),
        href="/admin#sesizari" if is_complaint else "/admin#propuneri",
        priority="important" if is_complaint else "normal",
        details=describe(
            ("Categorie", feedback.category),
            ("Nume", feedback.name or "Mesaj anonim"),
            ("E-mail", feedback.email),
            ("Telefon", feedback.phone),
            ("Mesaj", feedback.message),
        ),
        feedback_id=feedback.id,
        email_budget=reserve_staff_emails,
    )
    await db.commit()
    await db.refresh(feedback)
    return feedback


@router.get("/{feedback_id}", response_model=FeedbackResponse)
async def get_feedback(
    feedback_id: int,
    user: CurrentUser = Depends(require_roles("admin", "president", "vice_president", "secretary")),
    db: AsyncSession = Depends(get_db),
) -> Feedback:
    feedback = await db.get(Feedback, feedback_id)
    if feedback is None:
        raise HTTPException(status_code=404, detail="Feedback not found")
    return feedback


@router.patch("/{feedback_id}", response_model=FeedbackResponse)
async def update_feedback(
    feedback_id: int,
    payload: FeedbackUpdate,
    user: CurrentUser = Depends(require_roles("admin", "president", "vice_president", "secretary")),
    db: AsyncSession = Depends(get_db),
) -> Feedback:
    feedback = await db.get(Feedback, feedback_id)
    if feedback is None:
        raise HTTPException(status_code=404, detail="Feedback not found")
    feedback.status = payload.status
    if payload.status not in CLOSED_STATUSES:
        feedback.closed_at = None
    elif feedback.closed_at is None:
        # Moving between closed statuses does not restart the period.
        feedback.closed_at = _utc_now()
    await db.commit()
    await db.refresh(feedback)
    return feedback


@router.delete("/{feedback_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_feedback(
    feedback_id: int,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> None:
    feedback = await db.get(Feedback, feedback_id)
    if feedback is None:
        raise HTTPException(status_code=404, detail="Feedback not found")
    await db.delete(feedback)
    await db.commit()
