from datetime import datetime, timedelta, timezone
import sqlite3

from sqlalchemy.engine import make_url

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.config import settings
from app.main import app
from app.models.login_attempt import LoginAttempt
from app.models.notification import Notification


@pytest.fixture(autouse=True)
def configure_security_test_accounts(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "security-regression-secret-key-at-least-32")
    monkeypatch.setattr(settings, "environment", "test")
    monkeypatch.setattr(settings, "admin_username", "admin-security")
    monkeypatch.setattr(settings, "admin_password", "admin-security-password")
    monkeypatch.setattr(settings, "admin_email", "admin@example.test")
    monkeypatch.setattr(settings, "ip_ban_file", tmp_path / "ip_bans.json")
    for index, (username, password, name) in enumerate((
        ("president-security", "president-security-password", "Munteanu Iustinian"),
        ("vice1-security", "vice-security-password-1", "Ster Briana-Alexandra"),
        ("vice2-security", "vice-security-password-2", "Hărdălău Mihai-Darius"),
        ("vice3-security", "vice-security-password-3", "Udrea Matei"),
        ("secretary-security", "secretary-security-password", "Briciu Alessia-Gabriela"),
    ), start=1):
        monkeypatch.setattr(settings, f"bex_{index}_username", username)
        monkeypatch.setattr(settings, f"bex_{index}_password", password)
        monkeypatch.setattr(settings, f"bex_{index}_name", name)


def test_fourth_failure_warns_and_fifth_failure_bans_only_that_browser_profile() -> None:
    browser = TestClient(app, client=("198.51.100.61", 5000))
    invalid = {"username": "admin-security", "password": "wrong-password"}

    for attempt in range(1, 5):
        response = browser.post("/api/v1/auth/login", json=invalid)
        assert response.status_code == 401
        if attempt == 4:
            assert response.headers["X-Login-Warning"] == "one-attempt-remaining"
            assert "a patra încercare nereușită" in response.json()["detail"]

    fifth = browser.post("/api/v1/auth/login", json=invalid)
    assert fifth.status_code == 403
    assert "browser" in fifth.json()["detail"].lower()
    assert browser.get("/api/v1/auth/me").status_code == 403

    # A separate browser profile behind the same public IP has an independent identity.
    other_browser = TestClient(app, client=("198.51.100.61", 5000))
    allowed = other_browser.post("/api/v1/auth/login", json={
        "username": "admin-security",
        "password": "admin-security-password",
    })
    assert allowed.status_code == 200

    from app.core.auth import BROWSER_COOKIE, browser_identifier_hash, verify_browser_cookie
    browser_id = verify_browser_cookie(browser.cookies.get(BROWSER_COOKIE))
    assert browser_id is not None
    browser_hash = browser_identifier_hash(browser_id)
    database_path = make_url(settings.database_url).database
    assert database_path is not None
    with sqlite3.connect(database_path) as connection:
        record = connection.execute(
            "SELECT failed_attempts FROM login_attempts WHERE browser_id_hash = ?",
            (browser_hash,),
        ).fetchone()
        notice = connection.execute(
            "SELECT priority FROM notifications WHERE title = ? AND message LIKE ?",
            ("Browser blocat permanent", f"%{browser_hash[:12]}%"),
        ).fetchone()
    assert record == (5,)
    assert notice == ("important",)


def test_browser_ban_is_persistent_across_new_browser_sessions() -> None:
    browser = TestClient(app, client=("198.51.100.72", 5000))
    invalid = {"username": "admin-security", "password": "wrong-password"}
    for _ in range(5):
        browser.post("/api/v1/auth/login", json=invalid)

    # Reopening the browser preserves its HttpOnly browser identifier cookie.
    reopened = TestClient(app, client=("198.51.100.72", 5000))
    reopened.cookies.set("cse_browser_id", browser.cookies.get("cse_browser_id"))
    assert reopened.get("/api/v1/auth/me").status_code == 403


def test_browser_failure_window_expires_before_permanent_ban(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.api.v1.endpoints import auth as auth_endpoint

    now = datetime(2026, 12, 27, tzinfo=timezone.utc)
    monkeypatch.setattr(auth_endpoint, "_utc_now", lambda: now)
    browser = TestClient(app, client=("198.51.100.81", 5000))
    invalid = {"username": "admin-security", "password": "wrong-password"}

    for _ in range(4):
        assert browser.post("/api/v1/auth/login", json=invalid).status_code == 401

    monkeypatch.setattr(auth_endpoint, "_utc_now", lambda: now + timedelta(minutes=15, seconds=1))
    valid = browser.post("/api/v1/auth/login", json={
        "username": "admin-security",
        "password": "admin-security-password",
    })
    assert valid.status_code == 200


def test_logout_revokes_the_server_side_session_even_if_cookie_is_copied() -> None:
    browser = TestClient(app, client=("198.51.100.91", 5000))
    login = browser.post("/api/v1/auth/login", json={
        "username": "admin-security",
        "password": "admin-security-password",
    })
    assert login.status_code == 200
    stolen_session_cookie = browser.cookies.get("cse_admin_session")
    assert browser.get("/api/v1/auth/me").status_code == 200

    assert browser.post("/api/v1/auth/logout").status_code == 204
    assert browser.get("/api/v1/auth/me").status_code == 401

    replay = TestClient(app, client=("198.51.100.92", 5000))
    replay.cookies.set("cse_admin_session", stolen_session_cookie)
    assert replay.get("/api/v1/auth/me").status_code == 401

    from app.core.auth import _decode_session_token
    payload = _decode_session_token(stolen_session_cookie)
    assert payload is not None

    database_path = make_url(settings.database_url).database
    assert database_path is not None
    with sqlite3.connect(database_path) as connection:
        session = connection.execute(
            "SELECT revoked_at FROM auth_sessions WHERE session_id = ?",
            (payload["session_id"],),
        ).fetchone()
    assert session is not None
    assert session[0] is not None
