from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, require_roles
from app.core.db import get_db
from app.core.email import feedback_email_message, send_staff_email
from app.core.notifications import add_staff_notifications
from app.models.feedback import Feedback
from app.schemas.feedback import FeedbackCreate, FeedbackResponse, FeedbackUpdate

router = APIRouter()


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
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> Feedback:
    feedback = Feedback(**payload.model_dump())
    db.add(feedback)
    is_complaint = feedback.category == "sesizare"
    recipients = add_staff_notifications(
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
    )
    await db.commit()
    await db.refresh(feedback)
    if recipients:
        subject, message = feedback_email_message(feedback.category)
        background_tasks.add_task(
            send_staff_email,
            recipients,
            subject=subject,
            message=message,
        )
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
