from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_optional_current_user, require_roles
from app.core.db import get_db
from app.core.notifications import add_staff_notifications, describe, local_time
from app.core.pagination import DEFAULT_PAGE_SIZE, MAX_CURSOR_LENGTH, MAX_PAGE_SIZE, paginate
from app.core.timezones import romanian_now
from app.models.event import Event
from app.schemas.event import EventCreate, EventResponse, EventSummary, EventUpdate
from app.schemas.page import Page, shorten

router = APIRouter()

SUMMARY_LENGTH = 300


def _summary(event: Event) -> EventSummary:
    return EventSummary(
        id=event.id,
        title=event.title,
        slug=event.slug,
        summary=shorten(event.description, SUMMARY_LENGTH),
        location=event.location,
        starts_at=event.starts_at,
        ends_at=event.ends_at,
        cover_image_url=event.cover_image_url,
        updated_at=event.updated_at,
    )


def _month_bounds(month: str) -> tuple[datetime, datetime]:
    year, number = int(month[:4]), int(month[5:])
    return datetime(year, number, 1), datetime(year + number // 12, number % 12 + 1, 1)


# Declared before "/{event_id}", which would otherwise take "feed" for an ID.
@router.get("/feed", response_model=Page[EventSummary])
async def event_feed(
    when: Literal["upcoming", "past"] | None = None,
    month: str | None = Query(default=None, pattern=r"^(19|20)\d{2}-(0[1-9]|1[0-2])$"),
    cursor: str | None = Query(default=None, max_length=MAX_CURSOR_LENGTH),
    limit: int = Query(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    db: AsyncSession = Depends(get_db),
) -> Page[EventSummary]:
    """Published events. The same for visitors and staff.

    Event times are Romanian wall-clock times, as the admin panel sends them.
    An event is upcoming until it ends (or starts, without an end time).
    Upcoming events and a month are ordered soonest first, past events newest
    first. Without `when` and `month`, every event, newest first.
    """
    statement = select(Event).where(Event.status == "published")
    ends = func.coalesce(Event.ends_at, Event.starts_at)
    if when == "upcoming":
        statement = statement.where(ends >= romanian_now())
    elif when == "past":
        statement = statement.where(ends < romanian_now())
    if month:
        first, following = _month_bounds(month)
        statement = statement.where(Event.starts_at >= first, Event.starts_at < following)
    events, next_cursor = await paginate(
        db,
        statement,
        Event.starts_at,
        Event.id,
        descending=when == "past" or (when is None and month is None),
        cursor=cursor,
        limit=limit,
    )
    return Page(items=[_summary(event) for event in events], next_cursor=next_cursor)


@router.get("", response_model=list[EventResponse])
async def list_events(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[Event]:
    statement = select(Event).order_by(Event.starts_at.desc(), Event.id.desc())
    if status_filter:
        statement = statement.where(Event.status == status_filter)
    if user is None or user.role != "admin":
        statement = statement.where(Event.status == "published")
    result = await db.execute(statement.limit(limit).offset(offset))
    return list(result.scalars().all())


@router.post("", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
async def create_event(
    payload: EventCreate,
    user: CurrentUser = Depends(require_roles("admin", "president", "secretary")),
    db: AsyncSession = Depends(get_db),
) -> Event:
    existing = await db.execute(select(Event.id).where(Event.slug == payload.slug))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=409, detail="Event slug already exists")
    event = Event(**payload.model_dump())
    db.add(event)
    await add_staff_notifications(
        db,
        title="Eveniment nou",
        message=f"A fost adăugat evenimentul „{event.title}”.",
        href="/evenimente",
        details=describe(
            ("Titlu", event.title),
            ("Începe", local_time(event.starts_at)),
            ("Se termină", local_time(event.ends_at)),
            ("Locație", event.location),
            ("Stare", event.status or "published"),
            ("Adăugat de", user.display_name),
            ("Descriere", event.description),
        ),
    )
    await db.commit()
    await db.refresh(event)
    return event


@router.get("/{event_id}", response_model=EventResponse)
async def get_event(
    event_id: int,
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> Event:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found")
    if event.status != "published" and (user is None or user.role != "admin"):
        raise HTTPException(status_code=404, detail="Event not found")
    return event


@router.get("/by-slug/{slug}", response_model=EventResponse)
async def get_event_by_slug(
    slug: str,
    user: CurrentUser | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> Event:
    result = await db.execute(select(Event).where(Event.slug == slug))
    event = result.scalar_one_or_none()
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found")
    if event.status != "published" and (user is None or user.role != "admin"):
        raise HTTPException(status_code=404, detail="Event not found")
    return event


@router.patch("/{event_id}", response_model=EventResponse)
async def update_event(
    event_id: int,
    payload: EventUpdate,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> Event:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found")
    updates = payload.model_dump(exclude_unset=True)
    if "slug" in updates:
        existing = await db.execute(select(Event.id).where(Event.slug == updates["slug"], Event.id != event_id))
        if existing.scalar_one_or_none() is not None:
            raise HTTPException(status_code=409, detail="Event slug already exists")
    for key, value in updates.items():
        setattr(event, key, value)
    if event.ends_at is not None and event.ends_at < event.starts_at:
        raise HTTPException(status_code=422, detail="ends_at must be after starts_at")
    await db.commit()
    await db.refresh(event)
    return event


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_event(
    event_id: int,
    user: CurrentUser = Depends(require_roles("admin")),
    db: AsyncSession = Depends(get_db),
) -> None:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found")
    await db.delete(event)
    await db.commit()
