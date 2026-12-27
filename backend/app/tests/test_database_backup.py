from contextlib import closing
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sqlite3

import pytest
from sqlalchemy.engine import URL, make_url

from app.core import database_backup
from app.core.config import settings


def _sqlite_url(path: Path) -> str:
    return f"sqlite+aiosqlite:///{path.as_posix()}"


def test_sqlite_backup_can_be_verified_and_restored(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    database = tmp_path / "source.sqlite3"
    backup_dir = tmp_path / "backups"
    with sqlite3.connect(database) as connection:
        connection.execute("CREATE TABLE notes (value TEXT NOT NULL)")
        connection.execute("INSERT INTO notes VALUES ('restore me')")

    monkeypatch.setattr(settings, "database_url", _sqlite_url(database))
    monkeypatch.setattr(settings, "backup_dir", backup_dir)
    monkeypatch.setattr(settings, "backup_retention_days", 30)

    expired = backup_dir / "cse_cneab_expired.sqlite3"
    unrelated = backup_dir / "manual.sqlite3"
    backup_dir.mkdir()
    expired.write_bytes(b"expired")
    unrelated.write_bytes(b"keep")
    old_timestamp = (
        datetime.now(timezone.utc) - timedelta(days=31)
    ).timestamp()
    os.utime(expired, (old_timestamp, old_timestamp))
    os.utime(unrelated, (old_timestamp, old_timestamp))

    backup = database_backup.create_backup()
    database_backup.verify_backup(backup)
    assert backup.parent == backup_dir
    assert backup.suffix == ".sqlite3"
    assert not expired.exists()
    assert unrelated.read_bytes() == b"keep"

    restored = tmp_path / "restored.sqlite3"
    database_backup.restore_backup(backup, _sqlite_url(restored))
    with sqlite3.connect(restored) as connection:
        value = connection.execute("SELECT value FROM notes").fetchone()[0]
    assert value == "restore me"

    with pytest.raises(FileExistsError):
        database_backup.restore_backup(backup, _sqlite_url(restored))


def test_sqlite_restore_drill_restores_backup_to_temporary_database(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    database = tmp_path / "source.sqlite3"
    with sqlite3.connect(database) as connection:
        connection.execute("CREATE TABLE notes (value TEXT NOT NULL)")
        connection.execute("INSERT INTO notes VALUES ('drill me')")

    monkeypatch.setattr(settings, "database_url", _sqlite_url(database))
    monkeypatch.setattr(settings, "backup_dir", tmp_path / "backups")

    restored_paths: list[Path] = []
    restore_backup = database_backup.restore_backup

    def inspect_restore(backup: Path, target_url: str) -> None:
        restore_backup(backup, target_url)
        target_database = make_url(target_url).database
        assert target_database is not None
        with closing(sqlite3.connect(target_database)) as connection:
            value = connection.execute("SELECT value FROM notes").fetchone()[0]
        assert value == "drill me"
        restored_paths.append(Path(target_database))

    monkeypatch.setattr(database_backup, "restore_backup", inspect_restore)
    backup = database_backup.run_restore_drill()

    assert backup.is_file()
    database_backup.verify_backup(backup)
    assert len(restored_paths) == 1
    assert not restored_paths[0].exists()


@pytest.mark.parametrize("restore_fails", [False, True])
def test_postgres_restore_drill_cleans_up_temporary_database(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    restore_fails: bool,
) -> None:
    backup = tmp_path / "cse_cneab_test.dump"
    backup.write_bytes(b"archive")
    commands: list[list[str]] = []
    restore_targets: list[str] = []

    monkeypatch.setattr(
        settings,
        "database_url",
        "postgresql+asyncpg://source:source-secret@db.example:5432/cse_cneab",
    )
    monkeypatch.setattr(
        settings,
        "backup_drill_database_url",
        "postgresql+asyncpg://drill:drill-secret@recovery.example:5432/postgres",
    )
    monkeypatch.setattr(database_backup, "create_backup", lambda: backup)

    def record_command(arguments: list[str], *, url: URL | None = None) -> None:
        commands.append(arguments)

    def restore(archive: Path, target_url: str) -> None:
        assert archive == backup
        restore_targets.append(target_url)
        if restore_fails:
            raise RuntimeError("restore failed")

    monkeypatch.setattr(database_backup, "_run_postgres_command", record_command)
    monkeypatch.setattr(database_backup, "restore_backup", restore)

    if restore_fails:
        with pytest.raises(RuntimeError, match="restore failed"):
            database_backup.run_restore_drill()
    else:
        assert database_backup.run_restore_drill() == backup

    assert [command[0] for command in commands] == ["createdb", "dropdb"]
    drill_database = commands[0][-1]
    assert drill_database.startswith("cse_cneab_drill_")
    assert commands[1][-1] == drill_database
    assert "drill-secret" not in " ".join(commands[0])
    assert len(restore_targets) == 1
    assert make_url(restore_targets[0]).database == drill_database


def test_postgres_restore_drill_requires_recovery_database(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        settings,
        "database_url",
        "postgresql+asyncpg://source:source-secret@db.example:5432/cse_cneab",
    )
    monkeypatch.setattr(settings, "backup_drill_database_url", None)
    monkeypatch.setattr(
        database_backup,
        "create_backup",
        lambda: pytest.fail("Backup should not run without a recovery database."),
    )

    with pytest.raises(ValueError, match="BACKUP_DRILL_DATABASE_URL"):
        database_backup.run_restore_drill()
