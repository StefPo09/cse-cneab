import argparse
import asyncio
from contextlib import closing
from datetime import datetime, timedelta, timezone
import json
import logging
import os
from pathlib import Path
import shutil
import sqlite3
import tempfile
import time

from sqlalchemy.engine import URL, make_url

from app.core.config import settings
from app.core.media_files import asset_filenames

logger = logging.getLogger("app.database")

BACKUP_PREFIX = "cse_cneab_"
BACKUP_EXTENSION = ".sqlite3"
# The uploaded files of a backup, in a directory next to it.
MEDIA_EXTENSION = ".media"


def _sqlite_path(database: str | None) -> Path:
    if not database or database == ":memory:" or database.startswith("file:"):
        raise ValueError("A file-backed SQLite database is required for backups.")
    path = Path(database).expanduser()
    return path.resolve() if path.is_absolute() else (Path.cwd() / path).resolve()


def _sqlite_uri(path: Path) -> str:
    return f"{path.resolve().as_uri()}?mode=ro"


def database_path(url: str) -> Path:
    parsed = make_url(url)
    if parsed.get_backend_name() != "sqlite":
        raise ValueError(f"Database backend is not supported: {parsed.get_backend_name()}.")
    return _sqlite_path(parsed.database)


def open_read_only(path: Path) -> sqlite3.Connection:
    return sqlite3.connect(_sqlite_uri(path), uri=True)


def foreign_key_problems(connection: sqlite3.Connection) -> list[str]:
    """One line for each row that points to a row which does not exist."""
    return [
        f"Cheie străină: tabelul {table}, rândul {row}, fără rând în {parent}"
        for table, row, parent, _ in connection.execute("PRAGMA foreign_key_check")
    ]


def _verify_sqlite(path: Path) -> None:
    with closing(open_read_only(path)) as connection:
        result = connection.execute("PRAGMA integrity_check").fetchone()
    if result is None or result[0] != "ok":
        raise RuntimeError(f"SQLite integrity check failed for {path.name}.")


def _media_files(database: Path) -> list[str]:
    """Names of the uploaded files that a database refers to."""
    with closing(sqlite3.connect(_sqlite_uri(database), uri=True)) as connection:
        if not connection.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'media_assets'"
        ).fetchone():
            return []
        rows = connection.execute("SELECT key, extension, widths FROM media_assets").fetchall()
    return [
        name
        for key, extension, widths in rows
        for name in asset_filenames(key, extension, json.loads(widths))
    ]


def _snapshot_media(backup: Path) -> None:
    """Copy the uploads of a backup into the directory beside it.

    Uploads never change, so a file that the previous backup already holds is
    hard-linked from there and takes no extra space. It is never linked to the
    live file.
    """
    names = _media_files(backup)
    if not names:
        return
    target = backup.with_suffix(MEDIA_EXTENSION)
    previous = sorted(backup.parent.glob(f"{BACKUP_PREFIX}*{MEDIA_EXTENSION}"))
    source = settings.media_dir.expanduser().resolve()
    target.mkdir(mode=0o700)
    missing = []
    for name in names:
        earlier = previous[-1] / name if previous else None
        if earlier is not None and earlier.is_file():
            os.link(earlier, target / name)
        elif (source / name).is_file():
            shutil.copyfile(source / name, target / name)
            _restrict_permissions(target / name, 0o600)
        else:
            missing.append(name)
    if missing:
        raise RuntimeError(
            f"The database was backed up, but {len(missing)} uploaded file(s) are missing "
            f"from {source}, for example {missing[0]}."
        )


def verify_backup(path: Path) -> None:
    if not path.is_file():
        raise FileNotFoundError(f"Backup file does not exist: {path}")
    if path.suffix != BACKUP_EXTENSION:
        raise ValueError("Unsupported backup format.")
    _verify_sqlite(path)
    media = path.with_suffix(MEDIA_EXTENSION)
    missing = [name for name in _media_files(path) if not (media / name).is_file()]
    if missing:
        raise RuntimeError(
            f"{len(missing)} uploaded file(s) are missing from {media.name}, "
            f"for example {missing[0]}."
        )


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
    for media in directory.glob(f"{BACKUP_PREFIX}*{MEDIA_EXTENSION}"):
        if not media.is_symlink() and not media.with_suffix(BACKUP_EXTENSION).exists():
            shutil.rmtree(media)


def create_backup() -> Path:
    source_path = database_path(settings.database_url)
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
        _snapshot_media(backup_path)
        _prune_expired_backups(directory)
        return backup_path
    finally:
        temporary_path.unlink(missing_ok=True)


def restore_backup(backup: Path, target_url: str, media_target: Path | None = None) -> None:
    backup = backup.expanduser().resolve(strict=True)
    destination = database_path(target_url)
    verify_backup(backup)
    if destination.exists():
        raise FileExistsError(
            f"Refusing to overwrite an existing SQLite database: {destination}"
        )
    media_names = _media_files(backup)
    if media_names:
        if media_target is None:
            raise ValueError("Set RESTORE_MEDIA_DIR to an empty directory for the uploaded files.")
        if media_target.exists() and any(media_target.iterdir()):
            raise FileExistsError(f"Refusing to restore into a non-empty directory: {media_target}")
        media_target.mkdir(parents=True, exist_ok=True)
        for name in media_names:
            shutil.copyfile(backup.with_suffix(MEDIA_EXTENSION) / name, media_target / name)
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


def _contents(path: Path) -> tuple[list[tuple], dict[str, int]]:
    """The schema and the number of rows of every table."""
    with closing(open_read_only(path)) as connection:
        schema = connection.execute(
            "SELECT type, name, sql FROM sqlite_master ORDER BY type, name"
        ).fetchall()
        rows = {}
        for kind, name, _ in schema:
            if kind == "table":
                quoted = name.replace('"', '""')
                rows[name] = connection.execute(f'SELECT count(*) FROM "{quoted}"').fetchone()[0]
    return schema, rows


def check_restored(backup: Path, restored: Path) -> None:
    """A restored database must hold what the backup holds, with no broken references."""
    _verify_sqlite(restored)
    if _contents(restored) != _contents(backup):
        raise RuntimeError("The restored database differs from the backup.")
    with closing(open_read_only(restored)) as connection:
        problems = foreign_key_problems(connection)
    if problems:
        raise RuntimeError(f"{len(problems)} broken reference(s), for example: {problems[0]}")


def run_restore_drill() -> Path:
    backup = create_backup()
    with tempfile.TemporaryDirectory(prefix="cse-cneab-restore-drill-") as directory:
        restored_path = Path(directory) / "restored.sqlite3"
        target_url = URL.create(
            "sqlite",
            database=str(restored_path),
        ).render_as_string(hide_password=False)
        media = (Path(directory) / "media",) if _media_files(backup) else ()
        restore_backup(backup, target_url, *media)
        verify_backup(backup)
        check_restored(backup, restored_path)
    return backup


def _report_failed_drill(error: Exception) -> None:
    """Tell administrators; the exit code still tells the scheduler."""
    # Imported here: the maintenance module builds on this one.
    from app.core import database_maintenance as maintenance
    from app.core.db import engine

    async def report() -> None:
        try:
            await maintenance.alert(
                maintenance.WARNING_TITLE,
                [f"Exercițiul de restaurare a eșuat ({type(error).__name__})."],
            )
        finally:
            await engine.dispose()

    try:
        asyncio.run(report())
    except Exception:
        logger.exception("Administrators could not be told about the failed restore drill.")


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
        try:
            backup = run_restore_drill()
        except Exception as error:
            _report_failed_drill(error)
            raise
        print(f"Backup restore drill passed: {backup}")
    elif args.command == "verify":
        verify_backup(args.archive)
        print("Backup integrity verified.")
    else:
        target_url = settings.restore_database_url
        if not target_url:
            parser.error("Set RESTORE_DATABASE_URL to a separate recovery database.")
        restore_backup(args.archive, target_url, settings.restore_media_dir)
        print("Database restore completed.")


if __name__ == "__main__":
    main()
