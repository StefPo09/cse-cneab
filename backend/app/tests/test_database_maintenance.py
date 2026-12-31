import asyncio
from contextlib import closing
from datetime import datetime, timedelta, timezone
import logging
import os
from pathlib import Path
import sqlite3
import sys

import pytest
from sqlalchemy import event, text
from sqlalchemy.exc import IntegrityError

from app.core import database_backup, database_maintenance as maintenance, db_monitoring
from app.core.config import settings
from app.core.db import SessionLocal, engine


def app_database() -> Path:
    """The API's own database, where alerts are written."""
    return Path(settings.database_url.split("///", 1)[1])


def alerts() -> list[tuple[str, str]]:
    with closing(sqlite3.connect(app_database())) as connection:
        return connection.execute(
            "SELECT title, message FROM notifications WHERE title IN (?, ?) ORDER BY id",
            (maintenance.INTEGRITY_TITLE, maintenance.WARNING_TITLE),
        ).fetchall()


def queued_emails() -> int:
    with closing(sqlite3.connect(app_database())) as connection:
        return connection.execute("SELECT count(*) FROM email_deliveries").fetchone()[0]


@pytest.fixture(autouse=True)
def clean_state(seed_accounts, tmp_path, monkeypatch):
    seed_accounts([("admin-test", "admin-test-password-123", "admin")], {"admin-test": "admin@example.org"})
    with closing(sqlite3.connect(app_database())) as connection, connection:
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("DELETE FROM notifications")
    monkeypatch.setattr(settings, "backup_dir", tmp_path / "backups")
    yield
    with closing(sqlite3.connect(app_database())) as connection, connection:
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("DELETE FROM notifications")


def run(coroutine):
    async def closing_the_engine():
        try:
            return await coroutine
        finally:
            await engine.dispose()

    return asyncio.run(closing_the_engine())


def sample_database(path: Path) -> Path:
    with closing(sqlite3.connect(path)) as connection, connection:
        connection.execute("CREATE TABLE parent (id INTEGER PRIMARY KEY)")
        connection.execute(
            "CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES parent(id), value TEXT)"
        )
        connection.execute("CREATE INDEX ix_child_value ON child (value)")
        connection.execute("INSERT INTO parent VALUES (1)")
        connection.executemany(
            "INSERT INTO child (parent_id, value) VALUES (1, ?)",
            [(f"row-{number:05d}" * 4,) for number in range(2000)],
        )
    return path


def corrupt(path: Path) -> Path:
    content = bytearray(path.read_bytes())
    content[4096 * 3 : 4096 * 5] = b"\x5a" * 8192
    path.write_bytes(bytes(content))
    return path


def break_reference(path: Path) -> Path:
    with closing(sqlite3.connect(path)) as connection, connection:
        connection.execute("INSERT INTO child (parent_id, value) VALUES (99, 'orphan')")
    return path


def test_integrity_check_accepts_a_healthy_database(tmp_path: Path) -> None:
    assert maintenance.check_integrity(sample_database(tmp_path / "ok.sqlite3")) == []
    assert maintenance.check_integrity(app_database()) == []


def test_integrity_check_reports_damage_and_broken_references(tmp_path: Path) -> None:
    damaged = corrupt(sample_database(tmp_path / "damaged.sqlite3"))
    assert maintenance.check_integrity(damaged)

    orphaned = break_reference(sample_database(tmp_path / "orphaned.sqlite3"))
    problems = maintenance.check_integrity(orphaned)
    assert len(problems) == 1
    assert "child" in problems[0] and "parent" in problems[0]


def test_integrity_failure_alerts_administrators_once_and_by_email(tmp_path, monkeypatch) -> None:
    damaged = corrupt(sample_database(tmp_path / "damaged.sqlite3"))
    monkeypatch.setattr(maintenance, "current_database", lambda: damaged)

    assert run(maintenance.run_checks(integrity=True))
    assert run(maintenance.run_checks(integrity=True))

    assert [title for title, _ in alerts()] == [maintenance.INTEGRITY_TITLE]
    assert queued_emails() == 1


def test_warning_for_a_database_that_grew_too_large(tmp_path: Path, monkeypatch) -> None:
    database = sample_database(tmp_path / "warn.sqlite3")
    assert maintenance.find_warnings(database) == []

    monkeypatch.setattr(maintenance, "DATABASE_LIMIT_BYTES", 1)
    warnings = maintenance.find_warnings(database)

    assert len(warnings) == 1 and "MB" in warnings[0]


def test_wal_warning_only_while_it_cannot_be_checkpointed(tmp_path: Path, monkeypatch) -> None:
    database = sample_database(tmp_path / "wal.sqlite3")
    monkeypatch.setattr(maintenance, "WAL_LIMIT_BYTES", 1)
    with closing(sqlite3.connect(database, isolation_level=None)) as writer:
        writer.execute("PRAGMA journal_mode=WAL")
        with closing(sqlite3.connect(database, isolation_level=None)) as reader:
            reader.execute("BEGIN")
            reader.execute("SELECT count(*) FROM child").fetchone()
            writer.execute("INSERT INTO child (parent_id, value) VALUES (1, 'later')")

            warnings = maintenance.find_warnings(database)
            assert len(warnings) == 1 and "WAL" in warnings[0]
            reader.execute("COMMIT")

        # Once the reader is gone everything is copied, so a large file is not a problem.
        assert maintenance.find_warnings(database) == []
        assert maintenance.checkpoint(database, "TRUNCATE")[0] == 0
        assert database.with_name("wal.sqlite3-wal").stat().st_size == 0

    with pytest.raises(ValueError):
        maintenance.checkpoint(database, "RESTART; DROP TABLE child")


def test_stale_backups_warn_in_production_only(tmp_path: Path, monkeypatch, caplog) -> None:
    database = sample_database(tmp_path / "backup.sqlite3")
    monkeypatch.setattr(settings, "environment", "production")

    # No backup at all is logged, not sent: the installation may not schedule them.
    with caplog.at_level(logging.WARNING, "app.database"):
        assert maintenance.find_warnings(database) == []
    assert "No database backup" in caplog.text

    settings.backup_dir.mkdir()
    backup = settings.backup_dir / "cse_cneab_old.sqlite3"
    backup.write_bytes(b"x")
    assert maintenance.find_warnings(database) == []
    old = (datetime.now(timezone.utc) - timedelta(hours=72)).timestamp()
    os.utime(backup, (old, old))
    assert "72" in maintenance.find_warnings(database)[0]

    monkeypatch.setattr(settings, "environment", "development")
    assert maintenance.find_warnings(database) == []


def test_worker_checks_integrity_once_per_day(monkeypatch) -> None:
    runs: list[bool] = []

    async def record(*, integrity: bool):
        runs.append(integrity)
        return []

    waits: list[float] = []

    async def sleep(seconds):
        waits.append(seconds)
        if len(runs) == 3:
            raise asyncio.CancelledError

    monkeypatch.setattr(maintenance, "run_checks", record)
    monkeypatch.setattr(maintenance.asyncio, "sleep", sleep)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(maintenance.run_maintenance_worker())

    assert runs == [True, False, False]
    # Nothing runs the moment the app starts, only after the first delay.
    assert waits[0] == maintenance.FIRST_CHECK_DELAY.total_seconds()


def test_command_line_reports_status_checks_and_checkpoints(tmp_path, monkeypatch, capsys) -> None:
    database = sample_database(tmp_path / "cli.sqlite3")
    monkeypatch.setattr(maintenance, "current_database", lambda: database)

    def command(*arguments: str) -> str:
        monkeypatch.setattr(sys, "argv", ["database_maintenance", *arguments])
        maintenance.main()
        return capsys.readouterr().out

    assert "database bytes:" in command("status")
    assert "No problems found." in command("check")
    assert "busy=0" in command("checkpoint", "--truncate")

    break_reference(database)
    with pytest.raises(SystemExit) as stopped:
        command("check")
    assert stopped.value.code == 1


def test_restore_drill_rejects_a_copy_that_differs_or_has_broken_references(tmp_path: Path) -> None:
    backup = sample_database(tmp_path / "cse_cneab_one.sqlite3")
    restored = sample_database(tmp_path / "restored.sqlite3")
    database_backup.check_restored(backup, restored)

    with closing(sqlite3.connect(restored)) as connection, connection:
        connection.execute("DELETE FROM child WHERE id = 1")
    with pytest.raises(RuntimeError, match="differs"):
        database_backup.check_restored(backup, restored)

    break_reference(backup)
    with pytest.raises(RuntimeError, match="broken reference"):
        database_backup.check_restored(backup, backup)


def test_failed_restore_drill_alerts_administrators(monkeypatch) -> None:
    def fail():
        raise RuntimeError("disk is full")

    monkeypatch.setattr(database_backup, "run_restore_drill", fail)
    monkeypatch.setattr(sys, "argv", ["database_backup", "drill"])

    with pytest.raises(RuntimeError, match="disk is full"):
        database_backup.main()

    [(title, message)] = alerts()
    assert title == maintenance.WARNING_TITLE
    assert "restaurare" in message


def test_long_write_transactions_are_logged_without_values(monkeypatch, caplog) -> None:
    monkeypatch.setattr(db_monitoring, "LONG_TRANSACTION_MS", 0)

    async def write():
        async with SessionLocal() as db:
            await db.execute(
                text("UPDATE users SET first_name = :name WHERE id = 1"),
                {"name": "private-value"},
            )
            await db.commit()

    with caplog.at_level(logging.WARNING, "app.database"):
        run(write())

    assert "Long write transaction" in caplog.text
    assert "UPDATE users SET first_name" in caplog.text
    assert "private-value" not in caplog.text


def test_database_errors_do_not_carry_parameters() -> None:
    async def duplicate():
        async with SessionLocal() as db:
            await db.execute(
                text(
                    "INSERT INTO users (id, username, username_key, password_hash, first_name,"
                    " last_name, role, is_active, must_change_password)"
                    " VALUES (1, 'private-value', 'private-value', 'private-hash', 'a', 'b',"
                    " :role, 1, 0)"
                ),
                {"role": "admin"},
            )

    with pytest.raises(IntegrityError) as failure:
        run(duplicate())
    assert "parameters hidden" in str(failure.value)


def test_rolling_back_an_invalidated_connection_does_not_reconnect() -> None:
    """A cancelled request invalidates its connection. Opening a new one while it
    is being rolled back left the writer lock held and the app unable to stop."""
    connects: list[int] = []

    def count(_connection, _record) -> None:
        connects.append(1)

    async def cancelled_write():
        event.listen(engine.sync_engine, "connect", count)
        try:
            async with engine.connect() as connection:
                await connection.execute(text("UPDATE users SET first_name = first_name"))
                await connection.invalidate()
                await connection.rollback()
        finally:
            event.remove(engine.sync_engine, "connect", count)

    run(engine.dispose())
    run(cancelled_write())

    assert len(connects) == 1
