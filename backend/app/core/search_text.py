"""Text rules of the public search, shared by the SQL ranking and the excerpts."""

import re
import unicodedata

from sqlalchemy import ColumnElement, func, literal
from sqlalchemy.orm import InstrumentedAttribute

EXCERPT_LENGTH = 180
# The same range as the frontend removes.
_DIACRITICS = re.compile(r"[\u0300-\u036f]+")


def fold(value: str) -> str:
    """Lower case without diacritics, matching `normalizeSearchText` in the frontend."""
    return _DIACRITICS.sub("", unicodedata.normalize("NFD", value)).lower()


def normalize_query(value: str) -> str:
    return " ".join(value.split())


def rank(query: str, title: str | None, body: str | None) -> int | None:
    """0 exact title, 1 phrase in title, 2 all words in title, 3 all words anywhere.

    `query` is already folded. Registered as the SQL function `search_rank`.
    """
    words = query.split()
    if not words:
        return None
    folded_title = " ".join(fold(title or "").split())
    if folded_title == query:
        return 0
    if query in folded_title:
        return 1
    if all(word in folded_title for word in words):
        return 2
    folded = f"{folded_title} {fold(body or '')}"
    return 3 if all(word in folded for word in words) else None


def excerpt(query: str, *texts: str | None) -> str:
    """A short piece of the first text that contains a word of the folded query.

    Without a match (the title matched), the beginning of the first text.
    """
    cleaned = [" ".join(text.split()) for text in texts if text and text.strip()]
    if not cleaned:
        return ""
    words = query.split()
    for text in cleaned:
        # Folding changes lengths, so remember which character each one came from.
        folded_parts = [fold(char) for char in text]
        folded = "".join(folded_parts)
        found = [position for word in words if (position := folded.find(word)) >= 0]
        if found:
            origin = [index for index, part in enumerate(folded_parts) for _ in part]
            return _cut(text, origin[min(found)])
    return _cut(cleaned[0], 0)


def _cut(text: str, position: int) -> str:
    if len(text) <= EXCERPT_LENGTH:
        return text
    start = max(0, min(position - EXCERPT_LENGTH // 3, len(text) - EXCERPT_LENGTH))
    end = start + EXCERPT_LENGTH
    piece = text[start:end]
    # Do not start or end in the middle of a word.
    if start > 0 and " " in piece[: position - start]:
        piece = piece.split(" ", 1)[1]
    if end < len(text) and " " in piece:
        piece = piece.rsplit(" ", 1)[0]
    return f"{'…' if start > 0 else ''}{piece}{'…' if end < len(text) else ''}"


def contains(query: str, text: str) -> bool:
    """Whether `text` holds the already folded `query`.

    Registered as the SQL function `search_contains`.
    """
    return query in fold(text)


def contains_text(query: str, *columns: InstrumentedAttribute) -> ColumnElement:
    """The feeds' filter: the columns, joined by spaces, contain the query.

    Not `LIKE`, so `%` and `_` are ordinary characters.
    """
    text = func.coalesce(columns[0], "")
    for column in columns[1:]:
        text = text + literal(" ") + func.coalesce(column, "")
    return func.search_contains(fold(query), text) == 1
