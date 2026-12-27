import json
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app


@pytest.fixture(autouse=True)
def configure_security_test_accounts(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    monkeypatch.setattr(
        settings, "auth_secret_key", "security-regression-secret-key-at-least-32"
    )
    monkeypatch.setattr(settings, "admin_username", "admin-security")
    monkeypatch.setattr(settings, "admin_password", "admin-security-password")
    monkeypatch.setattr(settings, "admin_email", "admin@example.test")
    monkeypatch.setattr(settings, "ip_ban_file", tmp_path / "ip_bans.json")
    for index, (username, password, name) in enumerate(
        (
            ("president-security", "president-security-password", "Munteanu Iustinian"),
            ("vice1-security", "vice-security-password-1", "Ster Briana-Alexandra"),
            ("vice2-security", "vice-security-password-2", "Hărdălău Mihai-Darius"),
            ("vice3-security", "vice-security-password-3", "Udrea Matei"),
            ("secretary-security", "secretary-security-password", "Briciu Alessia-Gabriela"),
        ),
        start=1,
    ):
        monkeypatch.setattr(settings, f"bex_{index}_username", username)
        monkeypatch.setattr(settings, f"bex_{index}_password", password)
        monkeypatch.setattr(settings, f"bex_{index}_name", name)


def test_fifth_failed_login_warns_and_next_attempt_permanently_bans_ip(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api.v1.endpoints import auth as auth_endpoint

    sent_emails: list[tuple[list[str], str, str]] = []

    def capture_email(recipients: list[str], *, subject: str, message: str) -> None:
        sent_emails.append((recipients, subject, message))

    monkeypatch.setattr(auth_endpoint, "send_staff_email", capture_email)
    address = "198.51.100.61"
    browser = TestClient(app, client=(address, 5000))
    invalid_payload = {
        "username": "admin-security",
        "password": "definitely-not-the-password",
    }

    for attempt in range(1, 6):
        response = browser.post("/api/v1/auth/login", json=invalid_payload)
        assert response.status_code == 401
        if attempt < 5:
            assert "X-Login-Warning" not in response.headers
            assert "ATENȚIE" not in response.json()["detail"]
        else:
            assert response.headers["X-Login-Warning"] == "permanent-ip-ban-next-attempt"
            assert "a cincea încercare nereușită" in response.json()["detail"]
            assert "blocarea permanentă" in response.json()["detail"]

    # The sixth login request is blocked before credentials are evaluated.
    sixth_attempt = browser.post(
        "/api/v1/auth/login",
        json={
            "username": "admin-security",
            "password": "admin-security-password",
        },
    )
    assert sixth_attempt.status_code == 403
    assert "blocată permanent" in sixth_attempt.json()["detail"]

    ban_file = settings.ip_ban_file
    assert json.loads(ban_file.read_text(encoding="utf-8")) == [address]
    assert browser.get("/api/v1/auth/me").status_code == 403

    # The ban is per IP, not per username; a different IP remains usable.
    other_ip = TestClient(app, client=("198.51.100.62", 5000))
    allowed = other_ip.post(
        "/api/v1/auth/login",
        json={
            "username": "admin-security",
            "password": "admin-security-password",
        },
    )
    assert allowed.status_code == 200

    # Admin receives an important in-panel notification immediately.
    admin_browser = TestClient(app, client=("198.51.100.63", 5000))
    admin_login = admin_browser.post(
        "/api/v1/auth/login",
        json={
            "username": "admin-security",
            "password": "admin-security-password",
        },
    )
    assert admin_login.status_code == 200
    notifications = admin_browser.get("/api/v1/notifications")
    assert notifications.status_code == 200
    ban_notification = next(
        item
        for item in notifications.json()
        if item["title"] == "Blocare permanentă a unei adrese IP"
    )
    assert ban_notification["priority"] == "important"
    assert address in ban_notification["message"]
    assert sent_emails
    assert sent_emails[-1][0] == ["admin@example.test"]
    assert address in sent_emails[-1][2]


def test_removing_ip_from_ban_file_unbans_it_immediately() -> None:
    address = "198.51.100.71"
    ban_file = settings.ip_ban_file
    ban_file.parent.mkdir(parents=True, exist_ok=True)
    ban_file.write_text(json.dumps([address]), encoding="utf-8")

    blocked = TestClient(app, client=(address, 5000))
    assert blocked.get("/api/v1/auth/me").status_code == 403

    # The operator's manual edit is picked up on the very next request.
    ban_file.write_text("[]", encoding="utf-8")
    unblocked = blocked.post(
        "/api/v1/auth/login",
        json={
            "username": "admin-security",
            "password": "admin-security-password",
        },
    )
    assert unblocked.status_code == 200


def test_five_failed_attempt_window_expires_without_a_permanent_ban(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api.v1.endpoints import auth as auth_endpoint

    now = datetime(2026, 12, 27, tzinfo=timezone.utc)
    monkeypatch.setattr(auth_endpoint, "_utc_now", lambda: now)
    browser = TestClient(app, client=("198.51.100.81", 5000))
    invalid = {"username": "admin-security", "password": "wrong-password"}

    for _ in range(5):
        assert browser.post("/api/v1/auth/login", json=invalid).status_code == 401

    monkeypatch.setattr(
        auth_endpoint,
        "_utc_now",
        lambda: now + timedelta(minutes=15, seconds=1),
    )
    valid = browser.post(
        "/api/v1/auth/login",
        json={
            "username": "admin-security",
            "password": "admin-security-password",
        },
    )
    assert valid.status_code == 200
    assert not settings.ip_ban_file.exists()
