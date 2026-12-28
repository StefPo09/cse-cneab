from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

PostType = Literal["news", "impact"]


class PostCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    slug: str = Field(min_length=1, max_length=220, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    excerpt: str | None = Field(default=None, max_length=500)
    content: str = Field(min_length=1, max_length=50000)
    post_type: PostType = "news"
    status: str = Field(default="draft", pattern=r"^(draft|published|archived)$")
    cover_image_url: str | None = Field(default=None, max_length=500)
    published_at: datetime | None = None


class PostUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    slug: str | None = Field(default=None, min_length=1, max_length=220, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    excerpt: str | None = Field(default=None, max_length=500)
    content: str | None = Field(default=None, min_length=1, max_length=50000)
    post_type: PostType | None = None
    status: str | None = Field(default=None, pattern=r"^(draft|published|archived)$")
    cover_image_url: str | None = Field(default=None, max_length=500)
    published_at: datetime | None = None


class PostResponse(PostCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    updated_at: datetime


class PostSummary(BaseModel):
    """What a card needs; the full article is on its own endpoint."""

    id: int
    title: str
    slug: str
    post_type: PostType
    summary: str
    cover_image_url: str | None
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime
