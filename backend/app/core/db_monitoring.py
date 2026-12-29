"""Logs slow statements, long write transactions and SQLite lock timeouts.

Only the SQL text with its placeholders is logged, never the values, which can
be personal messages, addresses or password hashes.
"""

from collections import deque
import logging
import sqlite3
from time import monotonic, perf_counter

from sqlalchemy import Engine, event

from app.core.config import settings

logger = logging.getLogger("app.database")

# SQLITE_BUSY and SQLITE_LOCKED; extended codes keep these in the low byte.
_LOCK_CODES = (5, 6)
_WRITES = ("INSERT", "UPDATE", "DELETE", "REPLACE")
_MAX_STATEMENT = 300
# When each recent lock timeout happened, in this process.
_lock_errors: deque[float] = deque(maxlen=1000)


def is_lock_error(error: BaseException | None) -> bool:
    return (
        isinstance(error, sqlite3.OperationalError)
        and getattr(error, "sqlite_errorcode", 0) & 0xFF in _LOCK_CODES
    )


def recent_lock_errors(seconds: float) -> int:
    since = monotonic() - seconds
    return sum(1 for happened in _lock_errors if happened >= since)


def _shorten(statement: str | None) -> str:
    return " ".join((statement or "COMMIT").split())[:_MAX_STATEMENT]


def _milliseconds_since(started: float) -> float:
    return (perf_counter() - started) * 1000


def instrument(engine: Engine) -> None:
    @event.listens_for(engine, "before_cursor_execute")
    def before(_conn, _cursor, _statement, _parameters, context, _executemany):
        context._started = perf_counter()

    @event.listens_for(engine, "after_cursor_execute")
    def after(conn, _cursor, statement, _parameters, context, _executemany):
        duration = _milliseconds_since(context._started)
        if duration >= settings.slow_query_ms:
            logger.warning("Slow statement duration_ms=%.0f statement=%s", duration, _shorten(statement))
        # The write lock is held from the first write until the transaction ends.
        if statement.lstrip().upper().startswith(_WRITES):
            conn.info.setdefault("writing_since", (context._started, _shorten(statement)))

    def end_of_transaction(conn) -> None:
        writing = conn.info.pop("writing_since", None)
        if writing is None:
            return
        duration = _milliseconds_since(writing[0])
        if duration >= settings.slow_query_ms:
            logger.warning("Long write transaction duration_ms=%.0f first_write=%s", duration, writing[1])

    event.listen(engine, "commit", end_of_transaction)
    event.listen(engine, "rollback", end_of_transaction)

    @event.listens_for(engine, "handle_error")
    def failed(context):
        if is_lock_error(context.original_exception):
            _lock_errors.append(monotonic())
            logger.warning("Database lock timeout statement=%s", _shorten(context.statement))
