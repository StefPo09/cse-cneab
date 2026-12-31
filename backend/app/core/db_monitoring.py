"""Logs long write transactions and recognises SQLite lock timeouts.

Slow queries and lock errors are measured and alerted by core/monitoring.py.
Only SQL text with placeholders is logged, never the values.
"""

import logging
import sqlite3
from time import perf_counter

from sqlalchemy import Engine, event

logger = logging.getLogger("app.database")

# SQLITE_BUSY and SQLITE_LOCKED; extended codes keep these in the low byte.
_LOCK_CODES = (5, 6)
_WRITES = ("INSERT", "UPDATE", "DELETE", "REPLACE")
LONG_TRANSACTION_MS = 500


def is_lock_error(error: BaseException | None) -> bool:
    return (
        isinstance(error, sqlite3.OperationalError)
        and getattr(error, "sqlite_errorcode", 0) & 0xFF in _LOCK_CODES
    )


def instrument(engine: Engine) -> None:
    # The write lock is held from the first write until the transaction ends,
    # and every other writer waits for it.
    @event.listens_for(engine, "before_cursor_execute")
    def started(conn, _cursor, statement, _parameters, _context, _executemany):
        if statement.lstrip().upper().startswith(_WRITES):
            conn.info.setdefault("writing_since", (perf_counter(), " ".join(statement.split())[:300]))

    def ended(conn) -> None:
        # A cancelled request leaves its connection invalidated, and reading
        # `info` there would reconnect in the middle of the cancellation.
        if conn.invalidated:
            return
        writing = conn.info.pop("writing_since", None)
        if writing is None:
            return
        duration = (perf_counter() - writing[0]) * 1000
        if duration >= LONG_TRANSACTION_MS:
            logger.warning("Long write transaction duration_ms=%.0f first_write=%s", duration, writing[1])

    event.listen(engine, "commit", ended)
    event.listen(engine, "rollback", ended)
