from datetime import datetime
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.media_files import MEDIA_URL_PREFIX
from app.schemas.media import HttpsUrl
from app.schemas.page import Page


def _validate_file_url(value: str | None) -> str | None:
    if value is None:
        return None
    # An upload from the media library; the endpoint checks that it exists.
    if value.startswith(MEDIA_URL_PREFIX):
        return value
    parsed = urlsplit(value)
    if (
        parsed.scheme.lower() not in {"http", "https"}
        or not parsed.netloc
        or parsed.username is not None
        or parsed.password is not None
    ):
        raise ValueError("file_url must be an HTTP(S) URL without embedded credentials")
    return value


class DocumentFields(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    category: str = Field(min_length=1, max_length=100)
    file_url: str = Field(min_length=1, max_length=500)
    file_name: str | None = Field(default=None, max_length=255)
    is_public: bool = True
    published_at: datetime | None = None

    @field_validator("file_url")
    @classmethod
    def validate_file_url(cls, value: str) -> str:
        return _validate_file_url(value) or value


class DocumentCreate(DocumentFields):
    file_url: HttpsUrl


class DocumentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    category: str | None = Field(default=None, min_length=1, max_length=100)
    file_url: HttpsUrl | None = None
    file_name: str | None = Field(default=None, max_length=255)
    is_public: bool | None = None
    published_at: datetime | None = None


class DocumentResponse(DocumentFields):
    model_config = ConfigDict(from_attributes=True)

    id: int
    published_at: datetime
    created_at: datetime


class DocumentPage(Page[DocumentResponse]):
    # Every public category, not only those of this page.
    categories: list[str]
