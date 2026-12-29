"""The indexes are used by the queries the API really sends, and survive migration."""

import asyncio
from contextlib import closing
from pathlib import Path
import sqlite3

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import event

from app.core.config import settings
from app.core.db import engine
from app.main import app

ALEMBIC = Path(__file__).resolve().parents[2] / "alembic.ini"


def database() -> str:
    return settings.database_url.split("///", 1)[1]


def test_notification_list_is_read_in_index_order(seed_accounts, monkeypatch) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "database-test-secret-key-that-is-long-enough")
    seed_accounts([("admin-test", "admin-test-password-123", "admin")])
    client = TestClient(app, client=("127.0.0.1", 5000))
    client.post(
        "/api/v1/auth/login",
        json={"username": "admin-test", "password": "admin-test-password-123"},
    )
    sent: list[tuple[str, tuple]] = []

    def capture(_conn, _cursor, statement, parameters, _context, _executemany):
        if "FROM notifications" in statement:
            sent.append((statement, parameters))

    event.listen(engine.sync_engine, "before_cursor_execute", capture)
    try:
        assert client.get("/api/v1/notifications").status_code == 200
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", capture)
        asyncio.run(engine.dispose())

    [(statement, parameters)] = sent
    with closing(sqlite3.connect(database())) as connection:
        plan = " | ".join(
            row[3] for row in connection.execute(f"EXPLAIN QUERY PLAN {statement}", parameters)
        )
    assert "ix_notifications_user_created" in plan
    assert "TEMP B-TREE" not in plan


def test_index_migration_keeps_existing_notifications(tmp_path: Path, monkeypatch) -> None:
    path = tmp_path / "existing.sqlite3"
    monkeypatch.setattr(settings, "database_url", f"sqlite+aiosqlite:///{path.as_posix()}")
    config = Config(str(ALEMBIC))

    def indexes(connection) -> set[str]:
        return {row[1] for row in connection.execute("PRAGMA index_list(notifications)")}

    command.upgrade(config, "b7d2f4a6c8e1")
    with closing(sqlite3.connect(path)) as connection, connection:
        connection.execute(
            "INSERT INTO users (id, username, username_key, password_hash, first_name, last_name,"
            " role, is_active, must_change_password) VALUES (1, 'a', 'a', 'x', 'a', 'b', 'admin', 1, 0)"
        )
        connection.execute("INSERT INTO notifications (user_id, title, message) VALUES (1, 't', 'm')")

    command.upgrade(config, "c5a1e9d3f7b2")
    with closing(sqlite3.connect(path)) as connection:
        assert "ix_notifications_user_created" in indexes(connection)
        assert "ix_notifications_user_id" not in indexes(connection)
        assert connection.execute("SELECT count(*) FROM notifications").fetchone() == (1,)

    command.downgrade(config, "b7d2f4a6c8e1")
    with closing(sqlite3.connect(path)) as connection:
        assert "ix_notifications_user_id" in indexes(connection)
        assert "ix_notifications_user_created" not in indexes(connection)
        assert connection.execute("SELECT count(*) FROM notifications").fetchone() == (1,)
