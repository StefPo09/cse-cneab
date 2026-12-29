"""Cursor (keyset) pagination for the public feeds.

A cursor names the last item already received, so content published between two
requests cannot repeat an item or push one past the next page.
"""

import base64
import binascii
import json
from typing import Any

from fastapi import HTTPException
from sqlalchemy import ColumnElement, Select, String, and_, or_, type_coerce
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

DEFAULT_PAGE_SIZE = 12
MAX_PAGE_SIZE = 100
MAX_CURSOR_LENGTH = 200


def encode_cursor(sort_value: str, item_id: int) -> str:
    return base64.urlsafe_b64encode(json.dumps([sort_value, item_id]).encode()).decode()


def decode_cursor(cursor: str) -> tuple[str, int]:
    try:
        decoded = json.loads(base64.urlsafe_b64decode(cursor.encode("ascii")))
        sort_value, item_id = decoded
    except (binascii.Error, UnicodeError, ValueError, TypeError):
        raise HTTPException(status_code=422, detail="Invalid cursor") from None
    if not isinstance(sort_value, str) or type(item_id) is not int or not 0 < item_id < 2**63:
        raise HTTPException(status_code=422, detail="Invalid cursor")
    return sort_value, item_id


async def paginate(
    db: AsyncSession,
    statement: Select,
    sort_by: ColumnElement | InstrumentedAttribute,
    id_column: InstrumentedAttribute,
    *,
    descending: bool,
    cursor: str | None,
    limit: int,
) -> tuple[list[Any], str | None]:
    """One page of `statement`, and the cursor of the next one if there is one."""
    # The stored text is compared as it is: converting it to a datetime and back
    # would change its format, and equal times would no longer match.
    key = type_coerce(sort_by, String)
    if cursor:
        value, last_id = decode_cursor(cursor)
        if descending:
            statement = statement.where(or_(key < value, and_(key == value, id_column < last_id)))
        else:
            statement = statement.where(or_(key > value, and_(key == value, id_column > last_id)))
    order = (key.desc(), id_column.desc()) if descending else (key.asc(), id_column.asc())
    # One extra row shows whether there is a next page.
    result = await db.execute(
        statement.add_columns(key.label("sort_key")).order_by(*order).limit(limit + 1)
    )
    rows = result.all()
    page = rows[:limit]
    next_cursor = encode_cursor(page[-1][1], page[-1][0].id) if len(rows) > limit else None
    return [row[0] for row in page], next_cursor
