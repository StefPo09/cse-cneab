"""The contact form: who is told, what is e-mailed and what is kept."""

from datetime import datetime, timedelta, timezone
import logging

from fastapi.testclient import TestClient
import pytest

from app.core.config import Settings, settings
from app.core.email_queue import RETRY_DELAYS
from app.core.feedback_retention import purge_old_contact_messages
from app.main import app
from app.tests.test_accounts import run_cli
from app.tests.test_email_queue import rows, send, smtp  # noqa: F401  (a fixture)

ACCOUNTS = (
    ("admin-contact", "admin-contact-password", "admin"),
    ("president-contact", "president-contact-password", "president"),
    ("vice-one", "vice-one-password-123", "vice_president"),
    ("vice-two", "vice-two-password-123", "vice_president"),
    ("vice-three", "vice-three-password-123", "vice_president"),
    ("secretary-contact", "secretary-contact-password", "secretary"),
    ("user-contact", "user-contact-password", "user"),
)
MESSAGE = {
    "name": "Elev Curios",
    "email": "curios@example.com",
    "subject": "Despre voluntariat",
    "message": "Cum mă pot înscrie?\nMulțumesc!",
}


@pytest.fixture(autouse=True)
def accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "contact-tests-secret-key-at-least-32-chars")
    seed_accounts(ACCOUNTS, emails={name: f"{name}@example.test" for name, _, _ in ACCOUNTS})
    # The seeded vice-presidents share the event loop database with other tests.
    execute("UPDATE users SET receives_contact = 1 WHERE username = 'vice-three'")
    for table in ("contact_messages", "notifications", "feedback"):
        execute(f"DELETE FROM {table}")


def execute(sql: str) -> None:
    rows(sql)


def submit(payload: dict = MESSAGE, address: str = "198.51.100.150", browser: TestClient | None = None):
    sender = browser or TestClient(app, client=(address, 5000))
    return sender.post("/api/v1/contact", json=payload)


def signed_in(username: str) -> TestClient:
    password = next(password for name, password, _ in ACCOUNTS if name == username)
    browser = TestClient(app, client=("198.51.100.151", 5000))
    response = browser.post("/api/v1/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200
    if username == "admin-contact":
        # Account changes need a recent confirmation of identity.
        assert browser.post("/api/v1/security/confirm", json={"password": password}).status_code == 204
    return browser


def told() -> list[str]:
    return sorted(name for (name,) in rows(
        "SELECT u.username FROM notifications n JOIN users u ON u.id = n.user_id"
    ))


@pytest.mark.parametrize("field", MESSAGE)
def test_every_field_is_required(field: str) -> None:
    assert submit({**MESSAGE, field: "   "}).status_code == 422
    assert submit({key: value for key, value in MESSAGE.items() if key != field}).status_code == 422
    assert rows("SELECT id FROM contact_messages") == []


@pytest.mark.parametrize("change", [
    {"email": "nu-este-adresa"},
    {"email": "a@example.com\r\nBcc: x@example.com"},
    {"name": "n" * 151},
    {"subject": "s" * 151},
    {"message": "m" * 5001},
])
def test_invalid_values_are_rejected(change: dict) -> None:
    assert submit({**MESSAGE, **change}).status_code == 422


def test_only_the_chosen_people_are_told_and_no_one_is_emailed_personally(smtp) -> None:
    response = submit()
    assert response.status_code == 202 and response.content == b""
    chosen = ["admin-contact", "president-contact", "secretary-contact", "vice-three"]
    assert told() == chosen
    # Nothing about the sender stays in the panel.
    stored = str(rows("SELECT title, message, details, href FROM notifications"))
    for value in (*MESSAGE.values(), "Curios"):
        assert value not in stored

    assert send() == 1
    [message] = smtp.messages
    assert message["To"] == "contact@csecneab.ro"
    assert message["Reply-To"] == "curios@example.com"
    assert message["Subject"] == "[Contact] Despre voluntariat — CȘE CNEAB"
    assert "Nume: Elev Curios" in message.get_content()
    assert "Cum mă pot înscrie?" in message.get_content()
    # Sent, so the site keeps neither the message nor its delivery.
    assert rows("SELECT id FROM contact_messages") == []
    assert rows("SELECT id FROM email_deliveries") == []
    assert told() == chosen
    assert send() == 0


def test_an_inactive_recipient_is_not_told() -> None:
    execute("UPDATE users SET is_active = 0 WHERE username = 'secretary-contact'")
    assert submit().status_code == 202
    assert told() == ["admin-contact", "president-contact", "vice-three"]


def test_a_failed_message_is_kept_listed_without_its_sender_and_resent(smtp, caplog) -> None:
    smtp.refuse = True
    # The app's own loggers; at DEBUG the database driver repeats every statement.
    caplog.set_level(logging.DEBUG, logger="app")
    assert submit().status_code == 202
    now = datetime.now(timezone.utc) + timedelta(seconds=1)
    for delay in (*RETRY_DELAYS, timedelta(0)):
        assert send(now) == 0
        now += delay + timedelta(seconds=1)
    assert rows("SELECT status FROM email_deliveries") == [("failed",)]
    assert rows("SELECT COUNT(*) FROM contact_messages") == [(1,)]

    admin = signed_in("admin-contact")
    [item] = admin.get("/api/v1/emails").json()["deliveries"]
    assert (item["title"], item["recipient"], item["address"]) == (
        "Mesaj de contact", "Căsuța de contact", "contact@csecneab.ro",
    )
    for value in MESSAGE.values():
        assert value not in str(item) and value not in caplog.text

    smtp.refuse = False
    assert admin.post(f"/api/v1/emails/{item['id']}/retry").status_code == 204
    assert send() == 1
    assert rows("SELECT id FROM contact_messages") == []


def test_unsent_messages_are_deleted_after_30_days(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "smtp_host", None)
    assert submit().status_code == 202
    now = datetime.now(timezone.utc)
    assert run_cli(purge_old_contact_messages(now + timedelta(days=29))) == 0
    assert run_cli(purge_old_contact_messages(now + timedelta(days=31))) == 1
    assert rows("SELECT id FROM email_deliveries") == []


def test_the_daily_limit_is_shared_with_ideas_and_complaints() -> None:
    browser = TestClient(app, client=("198.51.100.152", 5000))
    idea = {"category": "propunere", "message": "O idee pentru școală."}
    assert browser.post("/api/v1/feedback", json=idea).status_code == 201
    for _ in range(4):
        assert submit(browser=browser).status_code == 202
    blocked = submit(browser=browser)
    assert blocked.status_code == 429
    assert "mesaje de contact la un loc" in blocked.json()["detail"]
    assert browser.post("/api/v1/feedback", json=idea).status_code == 429
    assert rows("SELECT COUNT(*) FROM contact_messages") == [(4,)]


def test_the_administrator_chooses_the_vice_president() -> None:
    admin = signed_in("admin-contact")
    accounts = {item["username"]: item for item in admin.get("/api/v1/users").json()}
    assert [name for name, item in accounts.items() if item["receives_contact"]] == ["vice-three"]

    def change(username: str, **updates):
        return admin.patch(f"/api/v1/users/{accounts[username]['id']}", json=updates)

    assert change("vice-one", receives_contact=True).status_code == 200
    assert change("vice-three", receives_contact=False).status_code == 200
    assert submit().status_code == 202
    assert told() == ["admin-contact", "president-contact", "secretary-contact", "vice-one"]

    for username in ("president-contact", "user-contact"):
        assert change(username, receives_contact=True).status_code == 422
    assert change("vice-one", receives_contact=None).status_code == 422
    # Leaving the role ends it, so it does not come back by surprise.
    assert change("vice-one", role="user").json()["receives_contact"] is False
    assert signed_in("president-contact").patch(
        f"/api/v1/users/{accounts['vice-two']['id']}", json={"receives_contact": True}
    ).status_code == 403


def test_the_mailbox_setting_falls_back_to_the_default() -> None:
    assert str(Settings(_env_file=None, contact_email="").contact_email) == "contact@csecneab.ro"
    assert str(Settings(_env_file=None, contact_email="alt@example.com").contact_email) == "alt@example.com"
