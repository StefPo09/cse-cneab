from contextlib import closing
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sqlite3

import pytest
from sqlalchemy.engine import make_url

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


def test_backup_of_a_wal_database_is_a_single_file(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    database = tmp_path / "source.sqlite3"
    backup_dir = tmp_path / "backups"
    with closing(sqlite3.connect(database)) as connection:
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute("CREATE TABLE notes (value TEXT NOT NULL)")
        connection.execute("INSERT INTO notes VALUES ('from wal')")
        connection.commit()
        monkeypatch.setattr(settings, "database_url", _sqlite_url(database))
        monkeypatch.setattr(settings, "backup_dir", backup_dir)
        backup = database_backup.create_backup()

    assert list(backup_dir.iterdir()) == [backup]
    with closing(sqlite3.connect(backup)) as connection:
        assert connection.execute("SELECT value FROM notes").fetchone() == ("from wal",)
        assert connection.execute("PRAGMA journal_mode").fetchone() == ("delete",)
