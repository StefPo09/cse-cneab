import asyncio
from contextlib import closing
from datetime import datetime, timedelta, timezone
from email import message_from_bytes, policy
from pathlib import Path
import socketserver
import sqlite3
import threading

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.engine import make_url

from app.core import email, users as users_cli
from app.core.config import settings
from app.core.email_queue import RETRY_DELAYS, process_due_emails
from app.core.notifications import local_time
from app.main import app
from app.tests.test_accounts import run_cli

ADMIN = ("admin-mail", "admin-mail-password", "admin")
PRESIDENT = ("president-mail", "president-mail-password", "president")
MEMBER = ("user-mail", "user-mail-password", "user")
EMAILS = {ADMIN[0]: "admin@example.test", PRESIDENT[0]: "president@example.test", MEMBER[0]: "user@example.test"}


@pytest.fixture(autouse=True)
def accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "email-tests-secret-key-at-least-32-chars")
    seed_accounts((ADMIN, PRESIDENT, MEMBER), emails=EMAILS)
    with database() as connection:
        connection.execute("DELETE FROM feedback")


class _Handler(socketserver.StreamRequestHandler):
    """Just enough SMTP for smtplib to deliver a message."""

    def handle(self) -> None:
        reply = lambda line: self.wfile.write(line + b"\r\n")
        reply(b"220 test")
        for line in self.rfile:
            command = line.split()[0].upper() if line.split() else b""
            if command == b"DATA":
                reply(b"354 go")
                data = b""
                for part in self.rfile:
                    if part == b".\r\n":
                        break
                    data += part
                self.server.messages.append(message_from_bytes(data, policy=policy.default))
            if command == b"RCPT" and self.server.refuse:
                reply(b"550 secret server detail")
                continue
            reply(b"221 bye" if command == b"QUIT" else b"250 ok")
            if command == b"QUIT":
                break


@pytest.fixture
def smtp(monkeypatch: pytest.MonkeyPatch):
    server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), _Handler)
    server.daemon_threads = True
    server.messages, server.refuse = [], False
    threading.Thread(target=server.serve_forever, daemon=True).start()
    for name, value in (
        ("smtp_host", "127.0.0.1"), ("smtp_port", server.server_address[1]),
        ("smtp_from_email", "no-reply@example.test"), ("smtp_starttls", False),
        ("smtp_use_ssl", False), ("smtp_username", None), ("smtp_password", None),
    ):
        monkeypatch.setattr(settings, name, value)
    yield server
    server.shutdown()
    server.server_close()


def database():
    connection = sqlite3.connect(make_url(settings.database_url).database, isolation_level=None)
    connection.execute("PRAGMA foreign_keys=ON")
    return closing(connection)


def rows(sql: str) -> list[tuple]:
    with database() as connection:
        return connection.execute(sql).fetchall()


def send(now: datetime | None = None) -> int:
    return run_cli(process_due_emails(now))


def signed_in() -> TestClient:
    browser = TestClient(app, client=("198.51.100.220", 5000))
    assert browser.post("/api/v1/auth/login", json={"username": ADMIN[0], "password": ADMIN[1]}).status_code == 200
    return browser


def submit(category: str = "propunere") -> int:
    response = TestClient(app, client=("198.51.100.221", 5000)).post("/api/v1/feedback", json={
        "name": "Elev Test", "email": "elev@example.com", "category": category,
        "message": "Un mesaj suficient de lung.",
    })
    assert response.status_code == 201
    return response.json()["id"]


def test_every_kind_of_content_queues_staff_emails_with_details(smtp) -> None:
    admin = signed_in()
    created = (
        ("/api/v1/events", {"title": "Bal", "slug": "bal-mail", "description": "Descriere bal.", "starts_at": "2035-01-10T16:00:00Z"}, "Descriere bal."),
        ("/api/v1/polls", {"question": "Ce alegem?", "options": [{"text": "Alfa"}, {"text": "Beta"}]}, "Alfa; Beta"),
        ("/api/v1/posts", {"title": "Articol", "slug": "articol-mail", "content": "Conținutul articolului."}, "Conținutul articolului."),
        ("/api/v1/documents", {"title": "Regulament", "category": "regulament", "file_url": "https://example.com/r.pdf"}, "https://example.com/r.pdf"),
    )
    for path, body, expected in created:
        response = admin.post(path, json=body)
        assert response.status_code == 201, (path, response.text)
        assert send() == 2, path  # admin and president; never the plain user
        latest = smtp.messages[-2:]
        assert sorted(message["To"] for message in latest) == ["admin@example.test", "president@example.test"]
        assert latest[0]["From"] == "no-reply@example.test"
        assert latest[0]["Subject"].startswith("[Nou]")
        assert expected in latest[0].get_content()
        admin.delete(f"{path}/{response.json()['id']}")
    assert send() == 0


def test_browser_ban_warns_only_administrators(smtp) -> None:
    browser = TestClient(app, client=("198.51.100.222", 5000))
    for _ in range(5):
        browser.post("/api/v1/auth/login", json={"username": PRESIDENT[0], "password": "wrong-password"})
    assert send() == 1
    [message] = smtp.messages
    assert message["To"] == "admin@example.test"
    assert message["Subject"].startswith("[Avertisment]")
    assert PRESIDENT[0] in message.get_content()


def test_failed_email_is_retried_reported_and_can_be_resent(smtp) -> None:
    smtp.refuse = True
    admin = signed_in()
    submit()
    now = datetime.now(timezone.utc) + timedelta(seconds=1)
    for delay in (*RETRY_DELAYS, timedelta(0)):
        assert send(now) == 0
        assert send(now) == 0  # not due again yet
        now += delay + timedelta(seconds=1)

    assert rows("SELECT DISTINCT status, attempts FROM email_deliveries") == [("failed", 6)]
    report = admin.get("/api/v1/emails").json()
    assert {item["recipient"] for item in report["deliveries"]} == {"Administrator", "Iustinian Munteanu"}
    assert "refuzat adresa" in report["deliveries"][0]["last_error"]
    assert "secret server detail" not in str(report)
    # One alert for the administrator, itself never e-mailed.
    alerts = rows("SELECT id FROM notifications WHERE title = 'E-mail netrimis'")
    assert len(alerts) == 1
    assert len(rows("SELECT id FROM email_deliveries")) == 2

    smtp.refuse = False
    for item in report["deliveries"]:
        assert admin.post(f"/api/v1/emails/{item['id']}/retry").status_code == 204
    assert send() == 2
    assert admin.get("/api/v1/emails").json()["deliveries"] == []
    assert admin.post(f"/api/v1/emails/{report['deliveries'][0]['id']}/retry").status_code == 404


def test_emails_wait_for_server_settings_then_expire(monkeypatch) -> None:
    monkeypatch.setattr(settings, "smtp_host", None)
    admin = signed_in()
    submit()
    assert send() == 0
    assert rows("SELECT DISTINCT status, attempts FROM email_deliveries") == [("pending", 0)]
    assert "SMTP_HOST" in admin.get("/api/v1/emails").json()["problem"]

    assert send(datetime.now(timezone.utc) + timedelta(hours=73)) == 0
    assert rows("SELECT DISTINCT status, attempts FROM email_deliveries") == [("failed", 0)]


def test_deleting_a_complaint_removes_its_copies_and_unsent_emails(smtp) -> None:
    admin = signed_in()
    feedback_id = submit("sesizare")
    assert len(rows("SELECT id FROM email_deliveries")) == 2
    assert admin.delete(f"/api/v1/feedback/{feedback_id}").status_code == 204
    assert rows("SELECT id FROM email_deliveries") == []
    assert rows("SELECT id FROM notifications") == []
    assert send() == 0 and smtp.messages == []


def test_missing_addresses_are_listed_and_the_queue_is_admin_only(seed_accounts) -> None:
    seed_accounts((ADMIN, PRESIDENT, MEMBER))
    admin = signed_in()
    assert admin.get("/api/v1/emails").json()["without_address"] == ["Administrator", "Iustinian Munteanu"]
    submit()
    assert rows("SELECT id FROM email_deliveries") == []
    assert TestClient(app).get("/api/v1/emails").status_code == 401
    president = TestClient(app, client=("198.51.100.223", 5000))
    president.post("/api/v1/auth/login", json={"username": PRESIDENT[0], "password": PRESIDENT[1]})
    assert president.get("/api/v1/emails").status_code == 403


def test_address_file_import_is_all_or_nothing(tmp_path: Path, smtp) -> None:
    path = tmp_path / "emails.txt"
    path.write_text(f"# comentariu\n{ADMIN[0]}=nou@example.com\nnecunoscut=a@example.com\n", encoding="utf-8")
    with pytest.raises(users_cli.AccountError, match="necunoscut"):
        run_cli(users_cli.import_emails(path))
    assert rows("SELECT email FROM users WHERE id = 1") == [("admin@example.test",)]

    path.write_text(f"{ADMIN[0]}=nou@example.com\n{PRESIDENT[0]}=\n", encoding="utf-8-sig")
    assert len(run_cli(users_cli.import_emails(path))) == 2
    assert rows("SELECT email FROM users ORDER BY id LIMIT 2") == [("nou@example.com",), ("president@example.test",)]

    run_cli(users_cli.send_test_email("proba@example.com"))
    assert smtp.messages[-1]["To"] == "proba@example.com"


def test_times_are_shown_in_romanian_time() -> None:
    assert local_time(datetime(2035, 1, 10, 12, 0)) == "10.01.2035 14:00"
    assert local_time(datetime(2035, 7, 10, 12, 0, tzinfo=timezone.utc)) == "10.07.2035 15:00"
    assert local_time(None) is None
