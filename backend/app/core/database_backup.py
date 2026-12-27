import argparse
from contextlib import closing
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import time
import uuid

from sqlalchemy.engine import URL, make_url

from app.core.config import settings

BACKUP_PREFIX = "cse_cneab_"
BACKUP_EXTENSIONS = {".sqlite3", ".dump"}


def _sqlite_path(database: str | None) -> Path:
    if not database or database == ":memory:" or database.startswith("file:"):
        raise ValueError("A file-backed SQLite database is required for backups.")
    path = Path(database).expanduser()
    return path.resolve() if path.is_absolute() else (Path.cwd() / path).resolve()


def _sqlite_uri(path: Path) -> str:
    return f"{path.resolve().as_uri()}?mode=ro"


def _postgres_dsn(url: URL) -> str:
    query = {
        key: value
        for key, value in url.query.items()
        if key.casefold() != "password"
    }
    return URL.create(
        drivername="postgresql",
        username=url.username,
        host=url.host,
        port=url.port,
        database=url.database,
        query=query,
    ).render_as_string(hide_password=False)


def _run_postgres_command(
    arguments: list[str],
    *,
    url: URL | None = None,
) -> None:
    environment = os.environ.copy()
    if url is not None:
        password = url.password or next(
            (
                value
                for key, value in url.query.items()
                if key.casefold() == "password"
            ),
            None,
        )
        if isinstance(password, str):
            environment["PGPASSWORD"] = password

    try:
        result = subprocess.run(
            arguments,
            capture_output=True,
            check=False,
            env=environment,
            text=True,
        )
    except FileNotFoundError as error:
        raise RuntimeError(
            f"{arguments[0]} is required; install the PostgreSQL client tools."
        ) from error
    if result.returncode:
        detail = result.stderr.strip() or f"{arguments[0]} failed."
        raise RuntimeError(detail)


def _verify_sqlite(path: Path) -> None:
    with closing(sqlite3.connect(_sqlite_uri(path), uri=True)) as connection:
        result = connection.execute("PRAGMA integrity_check").fetchone()
    if result is None or result[0] != "ok":
        raise RuntimeError(f"SQLite integrity check failed for {path.name}.")


def verify_backup(path: Path) -> None:
    if not path.is_file():
        raise FileNotFoundError(f"Backup file does not exist: {path}")
    if path.suffix == ".sqlite3":
        _verify_sqlite(path)
    elif path.suffix == ".dump":
        _run_postgres_command(["pg_restore", "--list", str(path)])
    else:
        raise ValueError("Unsupported backup format.")


def _make_sqlite_backup(source: Path, destination: Path) -> None:
    if not source.is_file():
        raise FileNotFoundError(f"SQLite database does not exist: {source}")
    with closing(sqlite3.connect(_sqlite_uri(source), uri=True)) as source_db:
        with closing(sqlite3.connect(destination)) as backup_db:
            source_db.backup(backup_db)


def _make_postgres_backup(url: URL, destination: Path) -> None:
    if not url.database:
        raise ValueError("The PostgreSQL database name is missing.")
    _run_postgres_command(
        [
            "pg_dump",
            "--format=custom",
            "--no-password",
            "--no-owner",
            "--no-acl",
            "--file",
            str(destination),
            "--dbname",
            _postgres_dsn(url),
        ],
        url=url,
    )


def _restrict_permissions(path: Path, mode: int) -> None:
    if os.name != "nt":
        path.chmod(mode)


def _prune_expired_backups(directory: Path) -> None:
    cutoff = time.time() - timedelta(days=settings.backup_retention_days).total_seconds()
    for backup in directory.glob(f"{BACKUP_PREFIX}*"):
        if (
            backup.is_symlink()
            or not backup.is_file()
            or backup.suffix not in BACKUP_EXTENSIONS
        ):
            continue
        if backup.stat().st_mtime < cutoff:
            backup.unlink()


def create_backup() -> Path:
    database_url = make_url(settings.database_url)
    backend = database_url.get_backend_name()
    if backend == "sqlite":
        extension = ".sqlite3"
    elif backend == "postgresql":
        extension = ".dump"
    else:
        raise ValueError(f"Database backend is not supported: {backend}.")

    source_path = _sqlite_path(database_url.database) if backend == "sqlite" else None
    directory = settings.backup_dir.expanduser()
    if not directory.is_absolute():
        directory = Path.cwd() / directory
    directory_existed = directory.exists()
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not directory_existed:
        _restrict_permissions(directory, 0o700)

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    backup_path = directory / f"{BACKUP_PREFIX}{timestamp}{extension}"
    descriptor, temporary_name = tempfile.mkstemp(
        dir=directory,
        prefix=".cse-cneab-backup-",
        suffix=".tmp",
    )
    os.close(descriptor)
    temporary_path = Path(temporary_name)
    _restrict_permissions(temporary_path, 0o600)

    try:
        if backend == "sqlite":
            if source_path is None:
                raise RuntimeError("SQLite database path was not resolved.")
            _make_sqlite_backup(source_path, temporary_path)
            _verify_sqlite(temporary_path)
        else:
            _make_postgres_backup(database_url, temporary_path)
            _run_postgres_command(["pg_restore", "--list", str(temporary_path)])
        os.link(temporary_path, backup_path)
        temporary_path.unlink()
        _prune_expired_backups(directory)
        return backup_path
    finally:
        temporary_path.unlink(missing_ok=True)


def _restore_sqlite_backup(backup: Path, destination: Path) -> None:
    verify_backup(backup)
    destination = destination.expanduser().resolve()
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
        with closing(sqlite3.connect(_sqlite_uri(backup), uri=True)) as backup_db:
            with closing(sqlite3.connect(temporary_path)) as restored_db:
                backup_db.backup(restored_db)
        _verify_sqlite(temporary_path)
        os.link(temporary_path, destination)
        temporary_path.unlink()
    finally:
        temporary_path.unlink(missing_ok=True)


def restore_backup(backup: Path, target_url: str) -> None:
    backup = backup.expanduser().resolve(strict=True)
    target = make_url(target_url)
    if backup.suffix == ".sqlite3" and target.get_backend_name() == "sqlite":
        _restore_sqlite_backup(backup, _sqlite_path(target.database))
        return
    if backup.suffix == ".dump" and target.get_backend_name() == "postgresql":
        verify_backup(backup)
        if not target.database:
            raise ValueError("The PostgreSQL restore target is missing a database name.")
        _run_postgres_command(
            [
                "pg_restore",
                "--no-password",
                "--exit-on-error",
                "--no-owner",
                "--no-acl",
                "--dbname",
                _postgres_dsn(target),
                str(backup),
            ],
            url=target,
        )
        return
    raise ValueError("Backup format and restore database type do not match.")


def run_restore_drill() -> Path:
    database_url = make_url(settings.database_url)
    backend = database_url.get_backend_name()
    maintenance_url: URL | None = None
    if backend == "postgresql":
        if not settings.backup_drill_database_url:
            raise ValueError(
                "Set BACKUP_DRILL_DATABASE_URL to a PostgreSQL maintenance "
                "database with permission to create and drop databases."
            )
        maintenance_url = make_url(settings.backup_drill_database_url)
        if maintenance_url.get_backend_name() != "postgresql" or not maintenance_url.database:
            raise ValueError(
                "BACKUP_DRILL_DATABASE_URL must target a PostgreSQL maintenance database."
            )
    elif backend != "sqlite":
        raise ValueError(f"Database backend is not supported: {backend}.")

    backup = create_backup()
    if backend == "sqlite":
        with tempfile.TemporaryDirectory(prefix="cse-cneab-restore-drill-") as directory:
            restored_path = Path(directory) / "restored.sqlite3"
            target_url = URL.create(
                "sqlite",
                database=str(restored_path),
            ).render_as_string(hide_password=False)
            restore_backup(backup, target_url)
            verify_backup(restored_path)
        return backup

    if maintenance_url is None:
        raise RuntimeError("PostgreSQL maintenance URL was not resolved.")
    drill_database = f"cse_cneab_drill_{uuid.uuid4().hex}"
    maintenance_dsn = _postgres_dsn(maintenance_url)
    _run_postgres_command(
        [
            "createdb",
            "--no-password",
            "--template=template0",
            "--maintenance-db",
            maintenance_dsn,
            drill_database,
        ],
        url=maintenance_url,
    )
    try:
        target_url = maintenance_url.set(database=drill_database).render_as_string(
            hide_password=False
        )
        restore_backup(backup, target_url)
    finally:
        _run_postgres_command(
            [
                "dropdb",
                "--no-password",
                "--if-exists",
                "--maintenance-db",
                maintenance_dsn,
                drill_database,
            ],
            url=maintenance_url,
        )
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
    verify_parser = commands.add_parser("verify", help="Verify a backup archive.")
    verify_parser.add_argument("archive", type=Path)
    restore_parser = commands.add_parser(
        "restore",
        help="Restore into a new SQLite file or an empty PostgreSQL database.",
    )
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
