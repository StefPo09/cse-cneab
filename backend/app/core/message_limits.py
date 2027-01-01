"""Sending limits shared by ideas, complaints and contact messages.

Call `admit_message` before saving and `count_message` in the transaction that
saves the message.
"""

from dataclasses import dataclass
import hashlib
import hmac
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request, status
from sqlalchemy import case, delete, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.client_ip import limit_bytes, normalized_client_ip
from app.core.config import settings
from app.core.timezones import romanian_now
from app.models.feedback_daily_limit import FeedbackDailyLimit
from app.models.feedback_rate_limit import FeedbackRateLimit

MAX_FEEDBACK_SUBMISSIONS = 5
FEEDBACK_SUBMISSION_WINDOW = timedelta(minutes=15)
FEEDBACK_LOCKOUT = timedelta(minutes=15)
FEEDBACK_RATE_LIMIT_RETENTION = timedelta(days=1)
# Ideas, complaints and contact messages together, per browser and Romanian calendar day.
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
        b"feedback-rate-limit:" + limit_bytes(address),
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
            f"Ai atins limita de {MAX_DAILY_FEEDBACK} mesaje pe zi (idei, sesizări și "
            "mesaje de contact la un loc). Poți trimite din nou mâine."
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


@dataclass(frozen=True)
class Admission:
    browser_hash: str
    today: datetime


async def admit_message(db: AsyncSession, request: Request) -> Admission:
    """Refuse a sender over a limit; commits the address count."""
    client_hash = _feedback_client_hash(request)
    browser_hash = _feedback_browser_hash(request)
    today = romanian_now()
    # First, so a browser over its daily limit does not use up the address
    # limit it may share with the whole school.
    await _check_daily_limit(db, browser_hash, today)
    await _enforce_feedback_rate_limit(db, client_hash, _utc_now())
    return Admission(browser_hash, today)


async def count_message(db: AsyncSession, admission: Admission) -> None:
    await _count_daily_submission(db, admission.browser_hash, admission.today)
