from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.auth import CurrentUser, get_optional_current_user, require_roles
from app.core.db import get_db
from app.core.notifications import add_staff_notifications
from app.models.poll import Poll, PollOption
from app.schemas.poll import PollCreate, PollResponse, PollUpdate

router = APIRouter()


@router.get("", response_model=list[PollResponse])
async def list_polls(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[Poll]:
    statement = select(Poll).options(selectinload(Poll.options)).order_by(Poll.created_at.desc())
    if status_filter:
        statement = statement.where(Poll.status == status_filter)
    if user is None or user.role != "admin":
        statement = statement.where(Poll.status == "open")
    result = await db.execute(statement.limit(limit).offset(offset))
    return list(result.scalars().all())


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
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> Poll:
    result = await db.execute(
        select(Poll).options(selectinload(Poll.options)).where(Poll.id == poll_id)
    )
    poll = result.scalar_one_or_none()
    if poll is None:
        raise HTTPException(status_code=404, detail="Poll not found")
    if poll.status != "open" and (user is None or user.role != "admin"):
        raise HTTPException(status_code=404, detail="Poll not found")
    return poll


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
    if poll.opens_at and poll.closes_at and poll.closes_at < poll.opens_at:
        raise HTTPException(status_code=422, detail="closes_at must be after opens_at")
    await db.commit()
    await db.refresh(poll)
    return poll


@router.post("/{poll_id}/options/{option_id}/vote", response_model=PollResponse)
async def vote_on_poll(poll_id: int, option_id: int, db: AsyncSession = Depends(get_db)) -> Poll:
    result = await db.execute(
        select(Poll).options(selectinload(Poll.options)).where(Poll.id == poll_id)
    )
    poll = result.scalar_one_or_none()
    if poll is None:
        raise HTTPException(status_code=404, detail="Poll not found")
    if poll.status != "open":
        raise HTTPException(status_code=409, detail="Poll is not open")
    option = await db.get(PollOption, option_id)
    if option is None or option.poll_id != poll_id:
        raise HTTPException(status_code=404, detail="Poll option not found")
    option.vote_count += 1
    await db.commit()
    result = await db.execute(
        select(Poll).options(selectinload(Poll.options)).where(Poll.id == poll_id)
    )
    return result.scalar_one()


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
