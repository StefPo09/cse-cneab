from typing import Generic, TypeVar

from pydantic import BaseModel

T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    # None on the last page.
    next_cursor: str | None


def shorten(text: str, limit: int) -> str:
    """The start of a long text, cut between words."""
    text = text.strip()
    if len(text) <= limit:
        return text
    cut = text[:limit]
    if not text[limit].isspace():
        cut = cut.rsplit(None, 1)[0]
    return f"{cut.rstrip(' .,;:')}…"
