from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class DocumentCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    category: str = Field(min_length=1, max_length=100)
    file_url: str = Field(min_length=1, max_length=500)
    file_name: str | None = Field(default=None, max_length=255)
    is_public: bool = True
    published_at: datetime | None = None


class DocumentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    category: str | None = Field(default=None, min_length=1, max_length=100)
    file_url: str | None = Field(default=None, min_length=1, max_length=500)
    file_name: str | None = Field(default=None, max_length=255)
    is_public: bool | None = None
    published_at: datetime | None = None


class DocumentResponse(DocumentCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    published_at: datetime
    created_at: datetime
