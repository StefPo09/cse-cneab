import hashlib
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.auth import (
    CurrentUser,
    get_optional_current_user,
    require_roles,
    validate_request_origin,
)
from app.core.config import settings
from app.core.db import get_db
from app.core.notifications import add_staff_notifications
from app.models.poll import Poll, PollOption, PollVote
from app.schemas.poll import PollCreate, PollResponse, PollUpdate

router = APIRouter()
POLL_VOTER_COOKIE = "cse_poll_voter"
POLL_VOTER_COOKIE_MAX_AGE = 60 * 60 * 24 * 365


def as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def poll_is_open(poll: Poll) -> bool:
    if poll.status != "open":
        return False
    now = datetime.now(timezone.utc)
    opens_at = poll.opens_at
    closes_at = poll.closes_at
    return (opens_at is None or as_utc(opens_at) <= now) and (
        closes_at is None or as_utc(closes_at) > now
    )


def voter_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def poll_response(
    poll: Poll,
    db: AsyncSession,
    voter_token: str | None,
) -> PollResponse:
    response = PollResponse.model_validate(poll)
    if voter_token:
        vote = await db.scalar(
            select(PollVote.id)
            .where(
                PollVote.poll_id == poll.id,
                PollVote.voter_token_hash == voter_hash(voter_token),
            )
            .limit(1)
        )
        response = response.model_copy(update={"has_voted": vote is not None})
    return response


@router.get("", response_model=list[PollResponse])
async def list_polls(
    request: Request,
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PollResponse]:
    statement = select(Poll).options(selectinload(Poll.options)).order_by(Poll.created_at.desc())
    if status_filter:
        statement = statement.where(Poll.status == status_filter)
    if user is None or user.role != "admin":
        statement = statement.where(Poll.status == "open")
    result = await db.execute(statement.limit(limit).offset(offset))
    voter_token = request.cookies.get(POLL_VOTER_COOKIE) if request else None
    polls = list(result.scalars().all())
    return [
        await poll_response(poll, db, voter_token)
        for poll in polls
        if (user is not None and user.role == "admin") or poll_is_open(poll)
    ]


@router.post("", response_model=PollResponse, status_code=status.HTTP_201_CREATED)
async def create_poll(
    payload: PollCreate,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> Poll:
    options = [option.model_dump() for option in payload.options]
    poll = Poll(
        question=payload.question,
        description=payload.description,
        status=payload.status,
        opens_at=payload.opens_at,
        closes_at=payload.closes_at,
        options=[PollOption(**option) for option in options],
    )
    db.add(poll)
    add_staff_notifications(
        db,
        title="Sondaj nou",
        message=f"A fost creat sondajul „{poll.question}”.",
        href="/admin#continut",
    )
    await db.commit()
    result = await db.execute(
        select(Poll).options(selectinload(Poll.options)).where(Poll.id == poll.id)
    )
    return result.scalar_one()


@router.get("/{poll_id}", response_model=PollResponse)
async def get_poll(
    poll_id: int,
    request: Request,
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> PollResponse:
    result = await db.execute(
        select(Poll).options(selectinload(Poll.options)).where(Poll.id == poll_id)
    )
    poll = result.scalar_one_or_none()
    if poll is None:
        raise HTTPException(status_code=404, detail="Poll not found")
    if not poll_is_open(poll) and (user is None or user.role != "admin"):
        raise HTTPException(status_code=404, detail="Poll not found")
    return await poll_response(
        poll,
        db,
        request.cookies.get(POLL_VOTER_COOKIE),
    )


@router.patch("/{poll_id}", response_model=PollResponse)
async def update_poll(
    poll_id: int,
    payload: PollUpdate,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> Poll:
    result = await db.execute(
        select(Poll).options(selectinload(Poll.options)).where(Poll.id == poll_id)
    )
    poll = result.scalar_one_or_none()
    if poll is None:
        raise HTTPException(status_code=404, detail="Poll not found")
    updates = payload.model_dump(exclude_unset=True)
    for key, value in updates.items():
        setattr(poll, key, value)
    if (
        poll.opens_at
        and poll.closes_at
        and as_utc(poll.closes_at) < as_utc(poll.opens_at)
    ):
        raise HTTPException(status_code=422, detail="closes_at must be after opens_at")
    await db.commit()
    await db.refresh(poll)
    return poll


@router.post("/{poll_id}/options/{option_id}/vote", response_model=PollResponse)
async def vote_on_poll(
    poll_id: int,
    option_id: int,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> PollResponse:
    validate_request_origin(request)
    result = await db.execute(
        select(Poll).options(selectinload(Poll.options)).where(Poll.id == poll_id)
    )
    poll = result.scalar_one_or_none()
    if poll is None:
        raise HTTPException(status_code=404, detail="Poll not found")
    if not poll_is_open(poll):
        raise HTTPException(status_code=409, detail="Poll is not open")
    option = await db.get(PollOption, option_id)
    if option is None or option.poll_id != poll_id:
        raise HTTPException(status_code=404, detail="Poll option not found")

    voter_token = request.cookies.get(POLL_VOTER_COOKIE)
    set_voter_cookie = (
        voter_token is None or not 32 <= len(voter_token) <= 128
    )
    if set_voter_cookie:
        voter_token = secrets.token_urlsafe(32)

    db.add(
        PollVote(
            poll_id=poll_id,
            option_id=option_id,
            voter_token_hash=voter_hash(voter_token),
        )
    )
    try:
        await db.flush()
    except IntegrityError as error:
        await db.rollback()
        existing_vote = await db.scalar(
            select(PollVote.id).where(
                PollVote.poll_id == poll_id,
                PollVote.voter_token_hash == voter_hash(voter_token),
            )
        )
        if existing_vote is not None:
            raise HTTPException(
                status_code=409,
                detail="Ai votat deja din acest browser.",
            ) from error
        raise
    await db.execute(
        update(PollOption)
        .where(PollOption.id == option_id)
        .values(vote_count=PollOption.vote_count + 1)
    )
    await db.commit()
    if set_voter_cookie:
        secure_cookie = settings.environment == "production"
        response.set_cookie(
            key=POLL_VOTER_COOKIE,
            value=voter_token,
            max_age=POLL_VOTER_COOKIE_MAX_AGE,
            httponly=True,
            secure=secure_cookie,
            samesite="none" if secure_cookie else "lax",
            path="/",
        )
    result = await db.execute(
        select(Poll).options(selectinload(Poll.options)).where(Poll.id == poll_id)
    )
    updated_poll = result.scalar_one()
    poll_result = await poll_response(updated_poll, db, voter_token)
    return poll_result.model_copy(update={"has_voted": True})


@router.delete("/{poll_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_poll(
    poll_id: int,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> None:
    poll = await db.get(Poll, poll_id)
    if poll is None:
        raise HTTPException(status_code=404, detail="Poll not found")
    await db.delete(poll)
    await db.commit()
