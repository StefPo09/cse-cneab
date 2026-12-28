from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class MediaInfo(BaseModel):
    """What a page needs to show an uploaded image."""

    alt: str | None = None
    decorative: bool = False
    width: int | None = None
    height: int | None = None
    widths: list[int] = []


class MediaUsage(BaseModel):
    type: str
    id: int
    title: str
    published: bool


class MediaResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    url: str
    kind: str
    original_name: str
    content_type: str
    size_bytes: int
    width: int | None
    height: int | None
    widths: list[int]
    alt_text: str | None
    is_decorative: bool
    created_at: datetime
    deleted_at: datetime | None
    used_by: list[MediaUsage] = []
    can_manage: bool = False


class MediaUpdate(BaseModel):
    original_name: str | None = Field(default=None, min_length=1, max_length=200)
    alt_text: str | None = Field(default=None, max_length=300)
    is_decorative: bool | None = None
