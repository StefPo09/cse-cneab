import asyncio
import os
from pathlib import Path
import tempfile

from alembic import command
from alembic.config import Config
import pytest

_test_database_directory = tempfile.TemporaryDirectory(prefix="cse-cneab-tests-")
_test_database = Path(_test_database_directory.name) / "test.sqlite3"
os.environ["ENVIRONMENT"] = "test"
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{_test_database.as_posix()}"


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
