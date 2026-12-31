import hashlib
import hmac
from datetime import datetime, timedelta, timezone

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    status,
)
from sqlalchemy import case, delete, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, require_roles
from app.core.client_ip import normalized_client_ip
from app.core.config import settings
from app.core.db import get_db
from app.core.notifications import add_staff_notifications, describe
from app.core.timezones import romanian_now
from app.models.feedback import CLOSED_STATUSES, Feedback
from app.models.feedback_daily_limit import FeedbackDailyLimit
from app.models.feedback_rate_limit import FeedbackRateLimit
from app.schemas.feedback import FeedbackCreate, FeedbackResponse, FeedbackUpdate

router = APIRouter()
MAX_FEEDBACK_SUBMISSIONS = 5
FEEDBACK_SUBMISSION_WINDOW = timedelta(minutes=15)
FEEDBACK_LOCKOUT = timedelta(minutes=15)
FEEDBACK_RATE_LIMIT_RETENTION = timedelta(days=1)
# Ideas and complaints together, per browser and Romanian calendar day.
MAX_DAILY_FEEDBACK = 5


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _feedback_client_hash(request: Request) -> str:
    secret = settings.auth_secret_key
    if not secret or len(secret) < 32:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Limitarea feedbackului nu este configurată complet pe server.",
        )
    address = normalized_client_ip(request)
    if address is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Adresa IP a clientului nu a putut fi identificată.",
        )
    return hmac.new(
        secret.encode(),
        b"feedback-rate-limit:" + address.packed,
        hashlib.sha256,
    ).hexdigest()


def _feedback_browser_hash(request: Request) -> str:
    """Its own prefix, so the count cannot be matched with a browser ban."""
    browser_id = getattr(request.state, "browser_id", None)
    if not isinstance(browser_id, str):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Identitatea browserului nu a putut fi inițializată.",
        )
    return hmac.new(
        settings.auth_secret_key.encode(),
        b"feedback-daily:" + browser_id.encode(),
        hashlib.sha256,
    ).hexdigest()


def _daily_limit_reached(now: datetime) -> HTTPException:
    midnight = datetime.combine(now.date() + timedelta(days=1), datetime.min.time())
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=(
            f"Ai atins limita de {MAX_DAILY_FEEDBACK} mesaje pe zi (idei și sesizări "
            "la un loc). Poți trimite din nou mâine."
        ),
        headers={"Retry-After": str(int((midnight - now).total_seconds()))},
    )


async def _check_daily_limit(db: AsyncSession, browser_hash: str, now: datetime) -> None:
    sent = await db.scalar(
        select(FeedbackDailyLimit.submissions).where(
            FeedbackDailyLimit.browser_hash == browser_hash,
            FeedbackDailyLimit.day == now.date(),
        )
    )
    if sent is not None and sent >= MAX_DAILY_FEEDBACK:
        raise _daily_limit_reached(now)


async def _count_daily_submission(db: AsyncSession, browser_hash: str, now: datetime) -> None:
    """Counted in the transaction that saves the message, so a failed save costs
    nothing and simultaneous requests cannot pass the limit."""
    await db.execute(delete(FeedbackDailyLimit).where(FeedbackDailyLimit.day < now.date()))
    counted = await db.scalar(
        insert(FeedbackDailyLimit)
        .values(browser_hash=browser_hash, day=now.date(), submissions=1)
        .on_conflict_do_update(
            index_elements=[FeedbackDailyLimit.browser_hash],
            set_={"submissions": FeedbackDailyLimit.submissions + 1},
            where=FeedbackDailyLimit.submissions < MAX_DAILY_FEEDBACK,
        )
        .returning(FeedbackDailyLimit.submissions)
    )
    if counted is None:
        raise _daily_limit_reached(now)


def _increment_feedback_submission(client_hash: str, now: datetime):
    active_block = FeedbackRateLimit.blocked_until > now
    expired = (
        (FeedbackRateLimit.window_started_at <= now - FEEDBACK_SUBMISSION_WINDOW)
        & ~active_block
    )
    next_count = case(
        (active_block, FeedbackRateLimit.submission_count),
        (expired, 1),
        else_=FeedbackRateLimit.submission_count + 1,
    )
    return (
        update(FeedbackRateLimit)
        .where(FeedbackRateLimit.client_ip_hash == client_hash)
        .values(
            window_started_at=case(
                (expired, now),
                else_=FeedbackRateLimit.window_started_at,
            ),
            submission_count=next_count,
            blocked_until=case(
                (active_block, FeedbackRateLimit.blocked_until),
                (expired, None),
                (
                    next_count > MAX_FEEDBACK_SUBMISSIONS,
                    now + FEEDBACK_LOCKOUT,
                ),
                else_=None,
            ),
        )
    )


async def _enforce_feedback_rate_limit(
    db: AsyncSession,
    client_hash: str,
    now: datetime,
) -> None:
    await db.execute(
        delete(FeedbackRateLimit).where(
            FeedbackRateLimit.window_started_at
            <= now - FEEDBACK_RATE_LIMIT_RETENTION
        )
    )
    result = await db.execute(_increment_feedback_submission(client_hash, now))
    if result.rowcount:
        blocked = await db.scalar(
            select(FeedbackRateLimit.blocked_until > now).where(
                FeedbackRateLimit.client_ip_hash == client_hash
            )
        )
        await db.commit()
        if blocked:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Ai trimis prea multe mesaje. Încearcă din nou mai târziu.",
                headers={"Retry-After": str(int(FEEDBACK_LOCKOUT.total_seconds()))},
            )
        return

    db.add(
        FeedbackRateLimit(
            client_ip_hash=client_hash,
            submission_count=1,
            window_started_at=now,
        )
    )
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        await _enforce_feedback_rate_limit(db, client_hash, now)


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
    client_hash = _feedback_client_hash(request)
    browser_hash = _feedback_browser_hash(request)
    today = romanian_now()
    # First, so a browser over its daily limit does not use up the address
    # limit it may share with the whole school.
    await _check_daily_limit(db, browser_hash, today)
    await _enforce_feedback_rate_limit(db, client_hash, _utc_now())
    await _count_daily_submission(db, browser_hash, today)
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
