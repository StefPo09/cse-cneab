import asyncio
from contextlib import closing
import os
from pathlib import Path
import sqlite3
import tempfile

from alembic import command
from alembic.config import Config
from argon2 import PasswordHasher
import pytest

_test_database_directory = tempfile.TemporaryDirectory(prefix="cse-cneab-tests-")
_test_database = Path(_test_database_directory.name) / "test.sqlite3"
os.environ["ENVIRONMENT"] = "test"
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{_test_database.as_posix()}"
os.environ["MEDIA_DIR"] = str(Path(_test_database_directory.name) / "media")
os.environ["BACKUP_DIR"] = str(Path(_test_database_directory.name) / "backups")

BEX_MEMBERS = (
    "Munteanu Iustinian",
    "Ster Briana-Alexandra",
    "Hărdălău Mihai-Darius",
    "Udrea Matei",
    "Briciu Alessia-Gabriela",
)


@pytest.fixture(scope="session", autouse=True)
def migrate_test_database():
    backend_dir = Path(__file__).resolve().parents[2]
    try:
        command.upgrade(Config(str(backend_dir / "alembic.ini")), "head")
        yield
    finally:
        from app.core.db import engine

        asyncio.run(engine.dispose())
        _test_database_directory.cleanup()


@pytest.fixture(autouse=True)
def cheap_password_hashing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Real Argon2id parameters would make every test login slow."""
    from app.core import passwords

    monkeypatch.setattr(
        passwords, "hasher", PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)
    )


@pytest.fixture
def seed_accounts(cheap_password_hashing):
    """Replace all accounts and login state with the given ones.

    The first account gets ID 1, so it has to be an administrator.
    Each account is (username, password, role) with an optional e-mail. The five
    non-admin accounts are linked to the seeded BEx members in order.
    """
    from app.core import passwords

    def seed(accounts, emails: dict[str, str] | None = None) -> None:
        with closing(sqlite3.connect(_test_database)) as connection, connection:
            connection.execute("PRAGMA foreign_keys=ON")
            for table in (
                "users",
                "login_attempts",
                "login_ip_delays",
                "feedback_rate_limits",
                "feedback_daily_limits",
                "password_reset_requests",
                "password_change_attempts",
            ):
                connection.execute(f"DELETE FROM {table}")
            members = iter(BEX_MEMBERS)
            for username, password, role in accounts:
                member_id, first_name, last_name = None, "Administrator", ""
                if role not in ("admin", "user"):
                    name = next(members)
                    last_name, first_name = name.split(" ", 1)
                    member_id = connection.execute(
                        "SELECT id FROM team_members WHERE name = ?", (name,)
                    ).fetchone()[0]
                connection.execute(
                    "INSERT INTO users (username, username_key, password_hash, first_name,"
                    " last_name, email, role, member_id, is_active, must_change_password)"
                    " VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0)",
                    (
                        username,
                        username.casefold(),
                        passwords.hasher.hash(password),
                        first_name,
                        last_name,
                        (emails or {}).get(username),
                        role,
                        member_id,
                    ),
                )

    return seed
