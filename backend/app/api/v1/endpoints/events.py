from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_optional_current_user, require_roles
from app.core.db import get_db
from app.core.media import check_media_reference
from app.core.notifications import add_staff_notifications, describe
from app.core.pagination import DEFAULT_PAGE_SIZE, MAX_CURSOR_LENGTH, MAX_PAGE_SIZE, paginate
from app.core.timezones import romanian_now
from app.models.event import Event
from app.models.user import STAFF_ROLES
from app.schemas.event import (
    EventCategory,
    EventCreate,
    EventPage,
    EventResponse,
    EventSummary,
    EventUpdate,
    event_rule_error,
)
from app.schemas.page import shorten

from app.core.notifications import add_staff_notifications, describe
from app.models.event import Event
from app.schemas.event import EventCreate, EventResponse, EventUpdate, event_rule_error

router = APIRouter()

# A cancelled event stays public, so a shared link explains what happened.
PUBLIC_STATUSES = ("published", "cancelled")


def _check_rules(values: dict) -> None:
    if error := event_rule_error(values):
        raise HTTPException(status_code=422, detail=error)


def _shown_time(value) -> str | None:
    return value.strftime("%d.%m.%Y %H:%M") if value else None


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
        status=event.status,
        category=event.category,
        rescheduled=event.rescheduled,
    )


def _month_bounds(month: str) -> tuple[datetime, datetime]:
    year, number = int(month[:4]), int(month[5:])
    return datetime(year, number, 1), datetime(year + number // 12, number % 12 + 1, 1)


# Declared before "/{event_id}", which would otherwise take "feed" for an ID.
@router.get("/feed", response_model=EventPage)
async def event_feed(
    when: Literal["upcoming", "past"] | None = None,
    month: str | None = Query(default=None, pattern=r"^(19|20)\d{2}-(0[1-9]|1[0-2])$"),
    category: EventCategory | None = None,
    cursor: str | None = Query(default=None, max_length=MAX_CURSOR_LENGTH),
    limit: int = Query(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    db: AsyncSession = Depends(get_db),
) -> EventPage:
    """Published and cancelled events. The same for visitors and staff.

    Event times are Romanian wall-clock times, as the admin panel sends them.
    An event is upcoming until it ends; without an end time, until its day is over.
    Upcoming events and a month are ordered soonest first, past events newest
    first. Without `when` and `month`, every event, newest first.
    """
    public = Event.status.in_(PUBLIC_STATUSES)
    statement = select(Event).where(public)
    if when:
        now = romanian_now()
        today = now.replace(hour=0, minute=0, second=0, microsecond=0)
        # Both sides are written out: negating one would drop the events without
        # an end time, because a comparison with NULL is neither true nor false.
        if when == "upcoming":
            current = or_(Event.ends_at >= now, and_(Event.ends_at.is_(None), Event.starts_at >= today))
        else:
            current = or_(Event.ends_at < now, and_(Event.ends_at.is_(None), Event.starts_at < today))
        statement = statement.where(current)
    if category:
        statement = statement.where(Event.category == category)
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
    # The filter choices: every category in use, not only those on this page.
    categories = await db.scalars(
        select(Event.category).where(public, Event.category.is_not(None)).distinct().order_by(Event.category)
    )
    return EventPage(
        items=[_summary(event) for event in events],
        next_cursor=next_cursor,
        categories=list(categories),
    )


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
    if user is None or user.role not in STAFF_ROLES:
        statement = statement.where(Event.status.in_(PUBLIC_STATUSES))
    result = await db.execute(statement.limit(limit).offset(offset))
    return list(result.scalars().all())


async def _flush(db: AsyncSession) -> None:
    """Catches a slug that another request took since it was looked up."""
    try:
        await db.flush()
    except IntegrityError as error:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Event slug already exists") from error


@router.post("", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
async def create_event(
    payload: EventCreate,
    user: CurrentUser = Depends(require_roles("admin", "president", "secretary")),
    db: AsyncSession = Depends(get_db),
) -> Event:
    existing = await db.execute(select(Event.id).where(Event.slug == payload.slug))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=409, detail="Event slug already exists")
    await check_media_reference(db, payload.cover_image_url, "image")
    _check_rules(payload.model_dump())
    event = Event(**payload.model_dump())
    db.add(event)
    await _flush(db)
    await add_staff_notifications(
        db,
        title="Eveniment nou",
        message=f"A fost adăugat evenimentul „{event.title}”.",
        href="/evenimente",
        details=describe(
            ("Titlu", event.title),
            ("Începe", _shown_time(event.starts_at)),
            ("Se termină", _shown_time(event.ends_at)),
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
    if event.status not in PUBLIC_STATUSES and (user is None or user.role not in STAFF_ROLES):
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
    if event.status not in PUBLIC_STATUSES and (user is None or user.role not in STAFF_ROLES):
        raise HTTPException(status_code=404, detail="Event not found")
    return event


@router.patch("/{event_id}", response_model=EventResponse)
async def update_event(
    event_id: int,
    payload: EventUpdate,
    user: CurrentUser = Depends(require_roles(*STAFF_ROLES)),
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
    await check_media_reference(db, updates.get("cover_image_url"), "image")
    _check_rules({**{key: getattr(event, key) for key in EventUpdate.model_fields}, **updates})
    for key, value in updates.items():
        setattr(event, key, value)
    await _flush(db)
    await db.commit()
    await db.refresh(event)
    return event


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_event(
    event_id: int,
    user: CurrentUser = Depends(require_roles(*STAFF_ROLES)),
    db: AsyncSession = Depends(get_db),
) -> None:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found")
    await db.delete(event)
    await db.commit()
