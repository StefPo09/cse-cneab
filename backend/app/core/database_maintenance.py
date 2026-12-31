"""Checks the health of the SQLite database and alerts administrators.

The API runs these checks itself; the command line runs the same by hand.
Nothing here repairs or rewrites data. See reference/database.md.
"""

import argparse
import asyncio
from contextlib import closing
from datetime import datetime, timedelta, timezone
import logging
from pathlib import Path
import sqlite3
import sys
from time import monotonic, time

from sqlalchemy import select

from app.core.config import settings
from app.core.database_backup import (
    BACKUP_EXTENSION,
    BACKUP_PREFIX,
    database_path,
    foreign_key_problems,
    open_read_only,
)
from app.core.db import SessionLocal, engine
from app.core.notifications import add_staff_notifications
from app.core.observability import job_context
from app.models.notification import Notification

logger = logging.getLogger("app.database")

MONITOR_INTERVAL = timedelta(hours=1)
# Not at once: an app that stops right after starting would cancel a check in the
# middle of a database call.
FIRST_CHECK_DELAY = timedelta(minutes=1)
INTEGRITY_INTERVAL = timedelta(hours=24)
ALERT_COOLDOWN = timedelta(hours=24)
# The thresholds are explained in reference/database.md.
WAL_LIMIT_BYTES = 64 * 1024 * 1024
DATABASE_LIMIT_BYTES = 1024 * 1024 * 1024
BACKUP_MAX_AGE = timedelta(hours=48)

INTEGRITY_TITLE = "Baza de date este deteriorată"
WARNING_TITLE = "Baza de date necesită atenție"
_REPORTED_ROWS = 10


def current_database() -> Path:
    return database_path(settings.database_url)


def check_integrity(database: Path) -> list[str]:
    """Problems found by SQLite itself. An empty list means the database is sound."""
    try:
        with closing(open_read_only(database)) as connection:
            rows = connection.execute(f"PRAGMA integrity_check({_REPORTED_ROWS})").fetchall()
            problems = [f"Integritate: {row[0]}" for row in rows if row[0] != "ok"]
            return problems + foreign_key_problems(connection)[:_REPORTED_ROWS]
    except sqlite3.OperationalError:
        raise  # locked or unreachable, which says nothing about the content
    except sqlite3.DatabaseError as error:
        return [f"Integritate: {error}"]


def _size(path: Path) -> int:
    return path.stat().st_size if path.is_file() else 0


def backup_age() -> timedelta | None:
    """Age of the newest backup, or None if there is none."""
    directory = settings.backup_dir.expanduser()
    modified = [
        path.stat().st_mtime
        for path in directory.glob(f"{BACKUP_PREFIX}*{BACKUP_EXTENSION}")
        if path.is_file()
    ]
    return timedelta(seconds=max(0, time() - max(modified))) if modified else None


def checkpoint(database: Path, mode: str = "PASSIVE") -> tuple[int, int, int]:
    """Copy the WAL into the database. Returns (busy, frames in the WAL, frames copied).

    PASSIVE never blocks. TRUNCATE also empties the file, but waits for readers
    and makes writers wait meanwhile.
    """
    if mode not in ("PASSIVE", "TRUNCATE"):
        raise ValueError(f"Unsupported checkpoint mode: {mode}")
    with closing(sqlite3.connect(f"{database.resolve().as_uri()}?mode=rw", uri=True)) as connection:
        connection.execute("PRAGMA busy_timeout=5000")
        return tuple(connection.execute(f"PRAGMA wal_checkpoint({mode})").fetchone())


def find_warnings(database: Path) -> list[str]:
    """Conditions to look at before they become failures."""
    warnings = []
    wal = database.with_name(f"{database.name}-wal")
    if _size(wal) > WAL_LIMIT_BYTES:
        _, frames, copied = checkpoint(database)
        # A large file that was fully copied gets reused; one that was not keeps growing.
        if copied < frames:
            warnings.append(
                f"Fișierul WAL are {_size(wal) // 1_048_576} MB și nu poate fi golit; "
                "o citire sau o tranzacție lungă îl ține deschis."
            )
    if _size(database) > DATABASE_LIMIT_BYTES:
        warnings.append(f"Baza de date are {_size(database) // 1_048_576} MB.")
    # Only when backups were being made: installations without a schedule are not nagged.
    age = backup_age()
    if settings.environment == "production":
        if age is None:
            logger.warning("No database backup was found in BACKUP_DIR.")
        elif age > BACKUP_MAX_AGE:
            warnings.append(f"Ultima copie de siguranță are {int(age.total_seconds() // 3600)} de ore.")
    return warnings


async def alert(title: str, problems: list[str]) -> bool:
    """Notify administrators, at most once per cooldown for the same kind of problem."""
    text = "\n".join(problems)
    logger.log(
        logging.CRITICAL if title == INTEGRITY_TITLE else logging.WARNING,
        "%s: %s", title, " | ".join(problems),
    )
    since = datetime.now(timezone.utc) - ALERT_COOLDOWN
    async with SessionLocal() as db:
        recent = await db.scalar(
            select(Notification.id)
            .where(Notification.title == title, Notification.created_at >= since.replace(tzinfo=None))
            .limit(1)
        )
        if recent is not None:
            return False
        await add_staff_notifications(
            db,
            title=title,
            message=text[:500],
            href="/admin",
            details="Instrucțiuni: reference/database.md.",
            priority="important",
            kind="warning",
            roles=("admin",),
        )
        await db.commit()
    return True


async def run_checks(*, integrity: bool) -> list[str]:
    database = current_database()
    found = []
    if integrity:
        problems = await asyncio.to_thread(check_integrity, database)
        if problems:
            await alert(INTEGRITY_TITLE, problems)
            found += problems
    warnings = await asyncio.to_thread(find_warnings, database)
    if warnings:
        await alert(WARNING_TITLE, warnings)
        found += warnings
    return found


async def run_maintenance_worker() -> None:
    next_integrity = monotonic()
    await asyncio.sleep(FIRST_CHECK_DELAY.total_seconds())
    while True:
        try:
            due = monotonic() >= next_integrity
            with job_context("database"):
                await run_checks(integrity=due)
            if due:
                next_integrity = monotonic() + INTEGRITY_INTERVAL.total_seconds()
        except Exception:
            logger.exception("The database could not be checked.")
        await asyncio.sleep(MONITOR_INTERVAL.total_seconds())


def _print_status(database: Path) -> None:
    with closing(open_read_only(database)) as connection:
        page_size, pages, free = (
            connection.execute(f"PRAGMA {name}").fetchone()[0]
            for name in ("page_size", "page_count", "freelist_count")
        )
        mode = connection.execute("PRAGMA journal_mode").fetchone()[0]
    age = backup_age()
    print(f"journal mode:    {mode}")
    print(f"database bytes:  {_size(database)}")
    print(f"wal bytes:       {_size(database.with_name(database.name + '-wal'))}")
    print(f"free bytes:      {free * page_size} of {pages * page_size}")
    print(f"backup age:      {'no backup' if age is None else f'{age.total_seconds() / 3600:.1f} h'}")


async def _check_and_alert() -> list[str]:
    try:
        return await run_checks(integrity=True)
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Check and maintain the CȘE CNEAB database.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("status", help="Show sizes, free space and the age of the last backup.")
    commands.add_parser("check", help="Check integrity and thresholds; alert administrators.")
    checkpoint_parser = commands.add_parser("checkpoint", help="Copy the WAL into the database.")
    checkpoint_parser.add_argument(
        "--truncate", action="store_true", help="Also empty the WAL; writers wait meanwhile."
    )
    args = parser.parse_args()

    if args.command == "status":
        _print_status(current_database())
    elif args.command == "check":
        problems = asyncio.run(_check_and_alert())
        if problems:
            print("\n".join(problems))
            sys.exit(1)
        print("No problems found.")
    else:
        busy, frames, copied = checkpoint(
            current_database(), "TRUNCATE" if args.truncate else "PASSIVE"
        )
        print(f"busy={busy} wal_frames={frames} checkpointed={copied}")
        if busy:
            sys.exit(1)


if __name__ == "__main__":
    main()
