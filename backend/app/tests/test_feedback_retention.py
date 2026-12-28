import asyncio
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy.engine import make_url

from app import main
from app.core import database_backup
from app.core.config import settings
from app.core.feedback_retention import purge_expired_feedback

PASSWORD = "admin-test-password-123"
NOW = datetime(2028, 6, 1, tzinfo=timezone.utc)


def database_path() -> str:
    return make_url(settings.database_url).database


def query(statement: str, *values) -> list[tuple]:
    with closing(sqlite3.connect(database_path())) as connection, connection:
        connection.execute("PRAGMA foreign_keys=ON")
        return connection.execute(statement, values).fetchall()


def stamp(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%d %H:%M:%S.%f")


def add_message(status: str, closed_at: datetime | None, message: str = "retention") -> int:
    return query(
        "INSERT INTO feedback (category, message, status, created_at, closed_at)"
        " VALUES ('sesizare', ?, ?, ?, ?) RETURNING id",
        message,
        status,
        stamp(NOW - timedelta(days=2000)),
        stamp(closed_at) if closed_at else None,
    )[0][0]


def remaining() -> set[int]:
    return {row[0] for row in query("SELECT id FROM feedback")}


@pytest.fixture(autouse=True)
def empty_feedback():
    query("DELETE FROM feedback")
    yield
    query("DELETE FROM feedback")


def test_closing_starts_the_period_and_reopening_cancels_it(
    seed_accounts, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "retention-tests-secret-key-32-chars-long")
    seed_accounts([("admin-test", PASSWORD, "admin")])
    admin = TestClient(main.app, client=("127.0.0.1", 5000))
    assert admin.post(
        "/api/v1/auth/login", json={"username": "admin-test", "password": PASSWORD}
    ).status_code == 200
    url = f"/api/v1/feedback/{add_message('new', None)}"

    def change(status: str) -> dict:
        response = admin.patch(url, json={"status": status})
        assert response.status_code == 200
        return response.json()

    assert change("reviewed")["delete_after"] is None
    closed = change("resolved")
    period = datetime.fromisoformat(closed["delete_after"]) - datetime.fromisoformat(closed["closed_at"])
    assert period == timedelta(days=365)
    assert change("archived")["closed_at"] == closed["closed_at"]
    reopened = change("new")
    assert reopened["closed_at"] is None and reopened["delete_after"] is None
    assert change("rejected")["closed_at"] > closed["closed_at"]


def test_only_messages_closed_for_a_year_are_deleted() -> None:
    year = timedelta(days=365)
    expired = {add_message(status, NOW - year) for status in ("resolved", "archived", "rejected")}
    recent = add_message("resolved", NOW - year + timedelta(minutes=1))
    open_messages = {add_message("new", None), add_message("reviewed", None)}

    assert asyncio.run(purge_expired_feedback(NOW)) == len(expired)
    assert remaining() == {recent} | open_messages


def test_deleting_an_expired_message_removes_its_copies(seed_accounts) -> None:
    seed_accounts([("admin-test", PASSWORD, "admin")])
    feedback_id = add_message("resolved", NOW - timedelta(days=400))
    notification_id = query(
        "INSERT INTO notifications (user_id, title, message, details, feedback_id)"
        " VALUES (1, 't', 'm', 'contact details', ?) RETURNING id",
        feedback_id,
    )[0][0]
    query(
        "INSERT INTO email_deliveries"
        " (notification_id, status, attempts, created_at, next_attempt_at)"
        " VALUES (?, 'pending', 0, ?, ?)",
        notification_id,
        stamp(NOW),
        stamp(NOW),
    )

    asyncio.run(purge_expired_feedback(NOW))

    assert query("SELECT 1 FROM notifications WHERE id = ?", notification_id) == []
    assert query("SELECT 1 FROM email_deliveries WHERE notification_id = ?", notification_id) == []


def test_backup_made_after_the_purge_has_no_expired_message(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    add_message("resolved", NOW - timedelta(days=400), "expired-message")
    add_message("new", None, "active-message")
    monkeypatch.setattr(settings, "backup_dir", tmp_path)

    asyncio.run(purge_expired_feedback(NOW))
    backup = database_backup.create_backup()

    with closing(sqlite3.connect(backup)) as connection:
        assert connection.execute("SELECT message FROM feedback").fetchall() == [("active-message",)]


def test_the_api_purges_expired_messages_when_it_starts(monkeypatch: pytest.MonkeyPatch) -> None:
    async def no_email_worker() -> None:
        pass

    monkeypatch.setattr(main, "run_worker", no_email_worker)
    add_message("resolved", datetime.now(timezone.utc) - timedelta(days=366))

    with TestClient(main.app):
        for _ in range(100):
            if not remaining():
                break
            asyncio.run(asyncio.sleep(0.05))

    assert remaining() == set()


def test_migration_starts_the_period_for_already_closed_messages(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    database = tmp_path / "closed.sqlite3"
    monkeypatch.setattr(settings, "database_url", f"sqlite+aiosqlite:///{database.as_posix()}")
    config = Config(str(Path(__file__).resolve().parents[2] / "alembic.ini"))

    command.upgrade(config, "f8c2a6d9e413")
    for status in ("new", "resolved", "archived", "rejected"):
        query("INSERT INTO feedback (category, message, status) VALUES ('altele', 'm', ?)", status)
    command.upgrade(config, "head")

    closed = dict(query("SELECT status, closed_at IS NOT NULL FROM feedback"))
    assert closed == {"new": 0, "resolved": 1, "archived": 1, "rejected": 1}
