from datetime import datetime
from typing import Literal

from pydantic import BaseModel

SearchType = Literal["news", "impact", "event", "document", "member", "faq"]


class SearchItem(BaseModel):
    id: int
    title: str
    excerpt: str
    href: str
    # Document category, event location or BEx position.
    category: str | None = None
    date: datetime | None = None


class SearchGroup(BaseModel):
    type: SearchType
    # All matches, which may be more than the items returned.
    total: int
    items: list[SearchItem]


class SearchResponse(BaseModel):
    query: str
    groups: list[SearchGroup]
