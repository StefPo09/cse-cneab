from datetime import datetime
from typing import Annotated
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.media_library import MediaInfo
from app.schemas.media import AltText, HttpsUrl

ProfileItem = Annotated[str, Field(min_length=1, max_length=250)]


def _validate_contact_url(value: str | None) -> str | None:
    if value is None:
        return None
    parsed = urlsplit(value)
    if (
        parsed.scheme.lower() != "https"
        or not parsed.netloc
        or parsed.username is not None
        or parsed.password is not None
    ):
        raise ValueError("contact_url must be an HTTPS URL without credentials")
    return value


class TeamMemberFields(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    position: str = Field(min_length=1, max_length=150)
    bio: str | None = Field(default=None, max_length=5000)
    responsibilities: list[ProfileItem] | None = Field(default=None, max_length=15)
    projects: list[ProfileItem] | None = Field(default=None, max_length=20)
    achievements: list[ProfileItem] | None = Field(default=None, max_length=20)
    contact_email: EmailStr | None = Field(default=None, max_length=254)
    contact_url: str | None = Field(default=None, max_length=500)
    photo_url: str | None = Field(default=None, max_length=500)
    photo_alt: str | None = None
    display_order: int = 0
    is_active: bool = True

    @field_validator("contact_url")
    @classmethod
    def validate_contact_url(cls, value: str | None) -> str | None:
        return _validate_contact_url(value)


class TeamMemberCreate(TeamMemberFields):
    photo_url: HttpsUrl | None = None
    photo_alt: AltText | None = None


class TeamMemberUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    position: str | None = Field(default=None, min_length=1, max_length=150)
    bio: str | None = Field(default=None, max_length=5000)
    responsibilities: list[ProfileItem] | None = Field(default=None, max_length=15)
    projects: list[ProfileItem] | None = Field(default=None, max_length=20)
    achievements: list[ProfileItem] | None = Field(default=None, max_length=20)
    contact_email: EmailStr | None = Field(default=None, max_length=254)
    contact_url: str | None = Field(default=None, max_length=500)
    photo_url: HttpsUrl | None = None
    photo_alt: AltText | None = None
    display_order: int | None = None
    is_active: bool | None = None

    @field_validator("contact_url")
    @classmethod
    def validate_contact_url(cls, value: str | None) -> str | None:
        return _validate_contact_url(value)


class TeamMemberResponse(TeamMemberFields):
    model_config = ConfigDict(from_attributes=True)

    id: int
    photo_media: MediaInfo | None = None
    created_at: datetime
    updated_at: datetime
