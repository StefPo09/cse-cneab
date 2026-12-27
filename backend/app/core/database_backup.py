import argparse
from contextlib import closing
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sqlite3
import tempfile
import time

from sqlalchemy.engine import URL, make_url

from app.core.config import settings

BACKUP_PREFIX = "cse_cneab_"
BACKUP_EXTENSION = ".sqlite3"


def _sqlite_path(database: str | None) -> Path:
    if not database or database == ":memory:" or database.startswith("file:"):
        raise ValueError("A file-backed SQLite database is required for backups.")
    path = Path(database).expanduser()
    return path.resolve() if path.is_absolute() else (Path.cwd() / path).resolve()


def _sqlite_uri(path: Path) -> str:
    return f"{path.resolve().as_uri()}?mode=ro"


def _database_path(url: str) -> Path:
    parsed = make_url(url)
    if parsed.get_backend_name() != "sqlite":
        raise ValueError(f"Database backend is not supported: {parsed.get_backend_name()}.")
    return _sqlite_path(parsed.database)


def _verify_sqlite(path: Path) -> None:
    with closing(sqlite3.connect(_sqlite_uri(path), uri=True)) as connection:
        result = connection.execute("PRAGMA integrity_check").fetchone()
    if result is None or result[0] != "ok":
        raise RuntimeError(f"SQLite integrity check failed for {path.name}.")


def verify_backup(path: Path) -> None:
    if not path.is_file():
        raise FileNotFoundError(f"Backup file does not exist: {path}")
    if path.suffix != BACKUP_EXTENSION:
        raise ValueError("Unsupported backup format.")
    _verify_sqlite(path)


def _copy_sqlite(source: Path, destination: Path) -> None:
    if not source.is_file():
        raise FileNotFoundError(f"SQLite database does not exist: {source}")
    with closing(sqlite3.connect(_sqlite_uri(source), uri=True)) as source_db:
        with closing(sqlite3.connect(destination)) as target_db:
            source_db.backup(target_db)
            # The copy inherits WAL mode from the live database. Switch it back
            # so that the backup is one self-contained file.
            target_db.execute("PRAGMA journal_mode=DELETE")


def _restrict_permissions(path: Path, mode: int) -> None:
    if os.name != "nt":
        path.chmod(mode)


def _prune_expired_backups(directory: Path) -> None:
    cutoff = time.time() - timedelta(days=settings.backup_retention_days).total_seconds()
    for backup in directory.glob(f"{BACKUP_PREFIX}*"):
        if (
            backup.is_symlink()
            or not backup.is_file()
            or backup.suffix != BACKUP_EXTENSION
        ):
            continue
        if backup.stat().st_mtime < cutoff:
            backup.unlink()


def create_backup() -> Path:
    source_path = _database_path(settings.database_url)
    directory = settings.backup_dir.expanduser()
    if not directory.is_absolute():
        directory = Path.cwd() / directory
    directory_existed = directory.exists()
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not directory_existed:
        _restrict_permissions(directory, 0o700)

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    backup_path = directory / f"{BACKUP_PREFIX}{timestamp}{BACKUP_EXTENSION}"
    descriptor, temporary_name = tempfile.mkstemp(
        dir=directory,
        prefix=".cse-cneab-backup-",
        suffix=".tmp",
    )
    os.close(descriptor)
    temporary_path = Path(temporary_name)
    _restrict_permissions(temporary_path, 0o600)

    try:
        _copy_sqlite(source_path, temporary_path)
        _verify_sqlite(temporary_path)
        os.link(temporary_path, backup_path)
        temporary_path.unlink()
        _prune_expired_backups(directory)
        return backup_path
    finally:
        temporary_path.unlink(missing_ok=True)


def restore_backup(backup: Path, target_url: str) -> None:
    backup = backup.expanduser().resolve(strict=True)
    destination = _database_path(target_url)
    verify_backup(backup)
    if destination.exists():
        raise FileExistsError(
            f"Refusing to overwrite an existing SQLite database: {destination}"
        )
    destination.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary_name = tempfile.mkstemp(
        dir=destination.parent,
        prefix=".cse-cneab-restore-",
        suffix=".tmp",
    )
    os.close(descriptor)
    temporary_path = Path(temporary_name)
    _restrict_permissions(temporary_path, 0o600)
    try:
        _copy_sqlite(backup, temporary_path)
        _verify_sqlite(temporary_path)
        os.link(temporary_path, destination)
        temporary_path.unlink()
    finally:
        temporary_path.unlink(missing_ok=True)


def run_restore_drill() -> Path:
    backup = create_backup()
    with tempfile.TemporaryDirectory(prefix="cse-cneab-restore-drill-") as directory:
        restored_path = Path(directory) / "restored.sqlite3"
        target_url = URL.create(
            "sqlite",
            database=str(restored_path),
        ).render_as_string(hide_password=False)
        restore_backup(backup, target_url)
        verify_backup(restored_path)
    return backup


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Create, verify and restore CȘE CNEAB database backups."
    )
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("backup", help="Create and verify a database backup.")
    commands.add_parser(
        "drill",
        help="Create a backup, restore it into a temporary database and clean up.",
    )
    verify_parser = commands.add_parser("verify", help="Verify a backup file.")
    verify_parser.add_argument("archive", type=Path)
    restore_parser = commands.add_parser("restore", help="Restore into a new SQLite file.")
    restore_parser.add_argument("archive", type=Path)
    args = parser.parse_args()

    if args.command == "backup":
        print(create_backup())
    elif args.command == "drill":
        backup = run_restore_drill()
        print(f"Backup restore drill passed: {backup}")
    elif args.command == "verify":
        verify_backup(args.archive)
        print("Backup integrity verified.")
    else:
        target_url = settings.restore_database_url
        if not target_url:
            parser.error("Set RESTORE_DATABASE_URL to a separate recovery database.")
        restore_backup(args.archive, target_url)
        print("Database restore completed.")


if __name__ == "__main__":
    main()
