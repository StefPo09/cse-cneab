from datetime import datetime
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app.core.notifications import local_wall_time
from app.schemas.media import AltText, HttpsUrl
from app.schemas.media_library import MediaInfo
from app.schemas.page import Page

EventCategory = Literal["cultural", "educational", "volunteering", "competition", "sports", "community"]
Registration = Literal["unknown", "required", "not_required"]

_SLUG = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
_STATUS = r"^(draft|published|cancelled|archived)$"
LocalDateTime = Annotated[datetime, AfterValidator(local_wall_time)]


def _blank_to_none(value: str | None) -> str | None:
    return (value.strip() or None) if value is not None else None


OptionalText = Annotated[str | None, AfterValidator(_blank_to_none)]


def is_https_url(value: str) -> bool:
    try:
        parts = urlsplit(value)
        parts.port  # Raises on a port that is not a number.
    except ValueError:
        return False
    return (
        parts.scheme == "https"
        and bool(parts.hostname)
        and "@" not in parts.netloc
        and not any(character.isspace() or character == "\\" for character in value)
    )


def event_rule_error(values: dict) -> str | None:
    """Rules that involve several fields, checked on the event as it would be saved."""
    starts_at, ends_at = values["starts_at"], values.get("ends_at")
    if ends_at is not None and ends_at < starts_at:
        return "Evenimentul nu se poate încheia înainte de a începe."
    url = values.get("registration_url")
    deadline = values.get("registration_deadline")
    if (url or deadline) and values.get("registration") != "required":
        return "Linkul și termenul de înscriere se completează doar când înscrierea este obligatorie."
    if deadline is not None and deadline > (ends_at or starts_at):
        return "Termenul de înscriere nu poate fi după eveniment."
    for key, label in (("registration_url", "Linkul de înscriere"), ("info_url", "Linkul cu informații")):
        if values.get(key) and not is_https_url(values[key]):
            return f"{label} trebuie să fie o adresă completă care începe cu https://."
    return None

class EventCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    slug: str = Field(min_length=1, max_length=220, pattern=_SLUG)
    description: str = Field(min_length=1, max_length=20000)
    location: str | None = Field(default=None, max_length=200)
    starts_at: LocalDateTime
    ends_at: LocalDateTime | None = None
    cover_image_url: HttpsUrl | None = None
    cover_image_alt: AltText | None = None
    status: str = Field(default="published", pattern=_STATUS)
    category: EventCategory | None = None
    audience: OptionalText = Field(default=None, max_length=200)
    registration: Registration = "unknown"
    registration_url: OptionalText = Field(default=None, max_length=500)
    registration_deadline: LocalDateTime | None = None
    registration_note: OptionalText = Field(default=None, max_length=500)
    info_url: OptionalText = Field(default=None, max_length=500)
    organiser_contact: OptionalText = Field(default=None, max_length=200)
    rescheduled: bool = False
    change_note: OptionalText = Field(default=None, max_length=500)


class EventUpdate(BaseModel):
    """Only the fields that are sent change; `null` clears an optional one."""

    # The defaults only mean "not sent"; an explicit null is refused for them.
    title: str = Field(default=None, min_length=1, max_length=200)
    slug: str = Field(default=None, min_length=1, max_length=220, pattern=_SLUG)
    description: str = Field(default=None, min_length=1, max_length=20000)
    location: str | None = Field(default=None, max_length=200)
    starts_at: LocalDateTime = None
    ends_at: LocalDateTime | None = None
    cover_image_url: HttpsUrl | None = None
    cover_image_alt: AltText | None = None
    status: str = Field(default=None, pattern=_STATUS)
    category: EventCategory | None = None
    audience: OptionalText = Field(default=None, max_length=200)
    registration: Registration = None
    registration_url: OptionalText = Field(default=None, max_length=500)
    registration_deadline: LocalDateTime | None = None
    registration_note: OptionalText = Field(default=None, max_length=500)
    info_url: OptionalText = Field(default=None, max_length=500)
    organiser_contact: OptionalText = Field(default=None, max_length=200)
    rescheduled: bool = None
    change_note: OptionalText = Field(default=None, max_length=500)


class EventResponse(BaseModel):
    """What is stored, without the input rules, so old rows stay readable."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    cover_image_media: MediaInfo | None = None
    title: str
    slug: str
    description: str
    location: str | None
    starts_at: datetime
    ends_at: datetime | None
    cover_image_url: str | None
    cover_image_alt: str | None
    status: str
    category: str | None
    audience: str | None
    registration: str
    registration_url: str | None
    registration_deadline: datetime | None
    registration_note: str | None
    info_url: str | None
    organiser_contact: str | None
    rescheduled: bool
    change_note: str | None
    created_at: datetime
    updated_at: datetime


class EventSummary(BaseModel):
    """What a card or the calendar needs; the full description is on the event."""

    id: int
    title: str
    slug: str
    summary: str
    location: str | None
    starts_at: datetime
    ends_at: datetime | None
    cover_image_url: str | None
    updated_at: datetime
    status: str
    category: str | None
    rescheduled: bool


class EventPage(Page[EventSummary]):
    categories: list[str]
