from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.media_library import MediaInfo

from app.schemas.media import AltText, HttpsUrl


class EventFields(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    slug: str = Field(min_length=1, max_length=220, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    description: str = Field(min_length=1, max_length=20000)
    location: str | None = Field(default=None, max_length=200)
    starts_at: datetime
    ends_at: datetime | None = None
    cover_image_url: str | None = Field(default=None, max_length=500)
    cover_image_alt: str | None = None
    status: str = Field(default="published", pattern=r"^(draft|published|cancelled|archived)$")

    @model_validator(mode="after")
    def validate_dates(self):
        if self.ends_at is not None and self.ends_at < self.starts_at:
            raise ValueError("ends_at must be after starts_at")
        return self


class EventCreate(EventFields):
    cover_image_url: HttpsUrl | None = None
    cover_image_alt: AltText | None = None


class EventUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    slug: str | None = Field(default=None, min_length=1, max_length=220, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    description: str | None = Field(default=None, min_length=1, max_length=20000)
    location: str | None = Field(default=None, max_length=200)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    cover_image_url: HttpsUrl | None = None
    cover_image_alt: AltText | None = None
    status: str | None = Field(default=None, pattern=r"^(draft|published|cancelled|archived)$")


class EventResponse(EventFields):
    model_config = ConfigDict(from_attributes=True)

    id: int
    cover_image_media: MediaInfo | None = None
    created_at: datetime
    updated_at: datetime
