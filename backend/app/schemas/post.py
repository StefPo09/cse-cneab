from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, computed_field

from app.schemas.media_library import MediaInfo
from app.schemas.media import AltText, HttpsUrl
from app.schemas.page import Page

PostType = Literal["news", "impact"]
PostCategory = Literal["general", "important", "opportunity", "event_update"]
# A closed list, so near-duplicate tags cannot appear. Labels are in frontend/src/lib/posts.ts.
PostTag = Literal[
    "burse", "concursuri", "examene", "program", "voluntariat", "proiecte", "sport", "cultura"
]


def _as_utc(value: datetime) -> datetime:
    """SQLite drops the offset, so dates are converted to UTC before they are stored."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


UtcDatetime = Annotated[datetime, AfterValidator(_as_utc)]
Tags = Annotated[list[PostTag], AfterValidator(lambda tags: list(dict.fromkeys(tags)))]


class PostFields(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    slug: str = Field(min_length=1, max_length=220, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    excerpt: str | None = Field(default=None, max_length=500)
    content: str = Field(min_length=1, max_length=50000)
    post_type: PostType = "news"
    status: str = Field(default="draft", pattern=r"^(draft|published|archived)$")
    cover_image_url: str | None = Field(default=None, max_length=500)
    cover_image_alt: str | None = None
    published_at: datetime | None = None
    category: PostCategory = "general"
    tags: Tags = Field(default_factory=list, max_length=3)
    is_pinned: bool = False
    expires_at: UtcDatetime | None = None


class PostCreate(PostFields):
    cover_image_url: HttpsUrl | None = None
    cover_image_alt: AltText | None = None


class PostUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    slug: str | None = Field(default=None, min_length=1, max_length=220, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    excerpt: str | None = Field(default=None, max_length=500)
    content: str | None = Field(default=None, min_length=1, max_length=50000)
    post_type: PostType | None = None
    status: str | None = Field(default=None, pattern=r"^(draft|published|archived)$")
    cover_image_url: HttpsUrl | None = None
    cover_image_alt: AltText | None = None
    published_at: datetime | None = None
    # Omitted means unchanged; an explicit null is rejected for all but the date.
    category: PostCategory = "general"
    tags: Tags = Field(default_factory=list, max_length=3)
    is_pinned: bool = False
    expires_at: UtcDatetime | None = None


class PostResponse(PostFields):
    model_config = ConfigDict(from_attributes=True)

    id: int
    cover_image_media: MediaInfo | None = None
    created_at: datetime
    updated_at: datetime
    content_updated_at: UtcDatetime | None = None

    @computed_field
    @property
    def is_expired(self) -> bool:
        return self.expires_at is not None and self.expires_at <= datetime.now(timezone.utc)


class PostSummary(BaseModel):
    """What a card needs; the full article is on its own endpoint."""

    id: int
    title: str
    slug: str
    post_type: PostType
    summary: str
    cover_image_url: str | None
    cover_image_alt: str | None
    cover_image_media: MediaInfo | None
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime
    category: PostCategory
    tags: list[PostTag]
    is_pinned: bool
    expires_at: UtcDatetime | None
    content_updated_at: UtcDatetime | None

    @computed_field
    @property
    def is_expired(self) -> bool:
        return self.expires_at is not None and self.expires_at <= datetime.now(timezone.utc)


class PostPage(Page[PostSummary]):
    categories: list[PostCategory]
    tags: list[PostTag]
