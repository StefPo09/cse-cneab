from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sqlite3

import pytest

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
