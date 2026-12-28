"""Diacritic-insensitive search, matching `frontend/src/lib/search.ts`."""

import re
import unicodedata

from sqlalchemy import ColumnElement, func, literal
from sqlalchemy.orm import InstrumentedAttribute

SQL_FUNCTION = "cse_search"
MAX_QUERY_LENGTH = 100

_COMBINING_MARKS = re.compile("[\u0300-\u036f]")


def normalize_search_text(value: str | None) -> str:
    return _COMBINING_MARKS.sub("", unicodedata.normalize("NFD", value or "")).lower()


def contains_text(query: str, *columns: InstrumentedAttribute) -> ColumnElement[bool]:
    """Whether the columns, joined by spaces, contain the query.

    `instr` rather than `LIKE`, so `%` and `_` are ordinary characters.
    """
    text = func.coalesce(columns[0], "")
    for column in columns[1:]:
        text = text + literal(" ") + func.coalesce(column, "")
    return func.instr(getattr(func, SQL_FUNCTION)(text), normalize_search_text(query)) > 0
