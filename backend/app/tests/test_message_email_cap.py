"""The site-wide cap on e-mails caused by public messages."""

from datetime import datetime, timedelta

from fastapi.testclient import TestClient
import pytest

from app.core import message_limits
from app.core.config import settings
from app.main import app
from app.tests.test_email_queue import rows
from loadtest import integrity

STAFF = (
    ("admin-cap", "admin-cap-password-1", "admin"),
    ("president-cap", "president-cap-password", "president"),
)
IDEA = {"category": "general", "message": "O idee."}
CONTACT = {"name": "Elev", "email": "elev@example.com", "subject": "Test", "message": "Salut"}


@pytest.fixture(autouse=True)
def accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "email-cap-tests-secret-key-32-characters")
    seed_accounts(STAFF, emails={name: f"{name}@example.test" for name, _, _ in STAFF})
    for table in ("contact_messages", "notifications", "feedback"):
        rows(f"DELETE FROM {table}")


def post(path: str, payload: dict, number: int) -> int:
    """Each message comes from another address and browser."""
    sender = TestClient(app, client=(f"198.51.100.{number}", 5000))
    return sender.post(path, json=payload).status_code


def count(sql: str) -> int:
    return rows(sql)[0][0]


def deliveries() -> int:
    return count("SELECT COUNT(*) FROM email_deliveries")


def flood_notices() -> int:
    return count(
        f"SELECT COUNT(*) FROM notifications WHERE title = '{message_limits.FLOOD_TITLE}'"
    )


def test_ideas_above_the_cap_are_saved_without_email(monkeypatch: pytest.MonkeyPatch) -> None:
    # Two staff accounts: room for two messages.
    monkeypatch.setattr(message_limits, "MAX_PUBLIC_EMAILS_PER_HOUR", 5)

    assert [post("/api/v1/feedback", IDEA, number) for number in range(1, 5)] == [201] * 4

    assert count("SELECT COUNT(*) FROM feedback") == 4
    assert count("SELECT COUNT(*) FROM notifications WHERE feedback_id IS NOT NULL") == 8
    assert deliveries() == 4
    # One unread notice for the one administrator, and it is not e-mailed.
    assert flood_notices() == 1

    rows("UPDATE feedback_rate_limits SET window_started_at = datetime('now', '-2 hours')"
         " WHERE client_ip_hash = 'site:staff-email'")
    assert post("/api/v1/feedback", IDEA, 5) == 201
    assert deliveries() == 6


def test_contact_messages_above_the_cap_are_postponed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(message_limits, "MAX_PUBLIC_EMAILS_PER_HOUR", 1)

    assert [post("/api/v1/contact", CONTACT, number) for number in range(11, 14)] == [202] * 3

    assert count("SELECT COUNT(*) FROM contact_messages") == 3
    first, second, third = (
        datetime.fromisoformat(value) for (value,) in rows(
            "SELECT next_attempt_at FROM email_deliveries ORDER BY id"
        )
    )
    spacing = message_limits.CONTACT_SPACING
    assert second - first >= spacing
    assert third - second == spacing
    assert third - first < 2 * spacing + timedelta(minutes=1)
    assert flood_notices() == 1


def test_the_load_test_checks_the_same_cap() -> None:
    assert integrity.MAX_PUBLIC_EMAILS_PER_HOUR == message_limits.MAX_PUBLIC_EMAILS_PER_HOUR
