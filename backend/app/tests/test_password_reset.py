from contextlib import closing
from datetime import datetime, timedelta, timezone
import re
import sqlite3

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.engine import make_url

from app.api.v1.endpoints import auth as auth_endpoint
from app.core import email
from app.core.config import settings
from app.main import app

ADMIN = ("admin-reset", "admin-reset-password", "admin")
PRESIDENT = ("president-reset", "president-reset-password", "president")
MEMBER = ("user-reset", "user-reset-password", "user")
EMAILS = {ADMIN[0]: "admin@example.test", PRESIDENT[0]: "President@Example.test"}
NEW = "a-brand-new-password"
START = datetime(2030, 1, 1, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "reset-tests-secret-key-at-least-32-chars")
    seed_accounts((ADMIN, PRESIDENT, MEMBER), emails=EMAILS)


@pytest.fixture
def outbox(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, str]]:
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(email, "configuration_problem", lambda: None)
    monkeypatch.setattr(email, "send_email", lambda to, *, subject, message: sent.append((to, message)))
    monkeypatch.setattr(auth_endpoint, "configuration_problem", lambda: None)
    return sent


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch):
    now = [START]
    monkeypatch.setattr(auth_endpoint, "_utc_now", lambda: now[0])
    return lambda **kwargs: now.__setitem__(0, now[0] + timedelta(**kwargs))


def browser(address: str = "198.51.100.230") -> TestClient:
    return TestClient(app, client=(address, 5000))


def forgot(identifier: str, address: str = "198.51.100.230"):
    return browser(address).post("/api/v1/auth/password/forgot", json={"identifier": identifier})


def reset(token: str, password: str = NEW):
    return browser().post("/api/v1/auth/password/reset", json={"token": token, "new_password": password})


def login(username: str, password: str, client: TestClient | None = None):
    return (client or browser("198.51.100.231")).post(
        "/api/v1/auth/login", json={"username": username, "password": password}
    )


def token_in(message: str) -> str:
    return re.search(r"/admin/resetare-parola#token=([\w-]+)", message).group(1)


def rows(sql: str) -> list[tuple]:
    with closing(sqlite3.connect(make_url(settings.database_url).database)) as connection:
        return connection.execute(sql).fetchall()


@pytest.mark.parametrize("identifier", ["PRESIDENT-reset", "president@example.test"])
def test_link_by_username_or_address_sets_a_new_password_once(outbox, identifier: str) -> None:
    old = browser("198.51.100.232")
    assert login(PRESIDENT[0], PRESIDENT[1], old).status_code == 200

    assert forgot(identifier).status_code == 202
    [(address, message)] = outbox
    assert address == "President@Example.test"
    token = token_in(message)
    assert token not in str(rows("SELECT * FROM password_reset_tokens"))

    assert reset(token, "short").status_code == 422
    assert reset(token).status_code == 204
    assert reset(token).status_code == 400
    assert old.get("/api/v1/auth/me").status_code == 401
    assert login(PRESIDENT[0], PRESIDENT[1]).status_code == 401
    body = login(PRESIDENT[0], NEW).json()
    assert body["must_change_password"] is False


def test_unknown_and_unreachable_accounts_get_the_same_answer(outbox) -> None:
    known = forgot(ADMIN[0])
    for identifier in ("nobody", MEMBER[0], "nobody@example.test"):
        other = forgot(identifier)
        assert (other.status_code, other.json()) == (known.status_code, known.json())
    assert [address for address, _ in outbox] == ["admin@example.test"]


def test_links_expire_and_only_three_are_sent_per_hour(outbox, clock) -> None:
    for _ in range(4):
        assert forgot(ADMIN[0]).status_code == 202
    assert len(outbox) == 3
    clock(minutes=31)
    assert reset(token_in(outbox[0][1])).status_code == 400
    clock(minutes=30)
    forgot(ADMIN[0])
    assert len(outbox) == 4
    assert reset(token_in(outbox[-1][1])).status_code == 204


def test_used_reset_links_still_count_toward_three_per_hour(outbox) -> None:
    for _ in range(3):
        assert forgot(ADMIN[0]).status_code == 202
        assert reset(token_in(outbox[-1][1]), f"new-password-{len(outbox)}-secure").status_code == 204
    assert forgot(ADMIN[0]).status_code == 202
    assert len(outbox) == 3


def test_requests_from_one_address_are_delayed(outbox) -> None:
    for _ in range(5):
        assert forgot("nobody").status_code == 202
    delayed = forgot("nobody")
    assert delayed.status_code == 429 and "resetare" in delayed.json()["detail"]
    assert forgot("nobody", "198.51.100.240").status_code == 202
    # The reset delay does not hold up signing in from the same address.
    assert login(ADMIN[0], ADMIN[1], browser()).status_code == 200


@pytest.mark.parametrize("change", ["password", "admin-reset", "address", "deactivation"])
def test_other_account_changes_cancel_the_link(outbox, change: str) -> None:
    forgot(PRESIDENT[0])
    token = token_in(outbox[0][1])
    admin, president = browser("198.51.100.233"), browser("198.51.100.234")
    assert login(ADMIN[0], ADMIN[1], admin).status_code == 200
    assert admin.post("/api/v1/security/confirm", json={"password": ADMIN[1]}).status_code == 204
    [(user_id,)] = rows(f"SELECT id FROM users WHERE username = '{PRESIDENT[0]}'")
    if change == "password":
        assert login(PRESIDENT[0], PRESIDENT[1], president).status_code == 200
        response = president.post("/api/v1/auth/password", json={"current_password": PRESIDENT[1], "new_password": NEW})
    elif change == "admin-reset":
        response = admin.post(f"/api/v1/users/{user_id}/password", json={"password": NEW})
    elif change == "address":
        response = admin.patch(f"/api/v1/users/{user_id}", json={"email": "other@example.com"})
    else:
        response = admin.patch(f"/api/v1/users/{user_id}", json={"is_active": False})
    assert response.status_code in (200, 204)
    assert reset(token, "yet-another-password").status_code == 400


def test_a_blocked_browser_stays_blocked(outbox) -> None:
    blocked = browser("198.51.100.235")
    for _ in range(5):
        login(ADMIN[0], "wrong-password", blocked)
    response = blocked.post("/api/v1/auth/password/forgot", json={"identifier": ADMIN[0]})
    assert response.status_code == 403
    assert outbox == []


def test_untrusted_origin_is_refused(outbox) -> None:
    response = browser().post(
        "/api/v1/auth/password/forgot",
        json={"identifier": ADMIN[0]},
        headers={"origin": "https://evil.example"},
    )
    assert response.status_code == 403 and outbox == []


def test_without_mail_settings_the_request_is_refused(monkeypatch) -> None:
    monkeypatch.setattr(settings, "smtp_host", None)
    response = forgot(ADMIN[0])
    assert response.status_code == 503 and "administratorul" in response.json()["detail"]
    assert rows("SELECT COUNT(*) FROM password_reset_tokens") == [(0,)]


def test_a_failed_send_alerts_the_administrator_once(outbox, monkeypatch) -> None:
    def fail(to, *, subject, message):
        raise email.EmailFailed("Serverul de e-mail nu răspunde.")

    monkeypatch.setattr(email, "send_email", fail)
    assert forgot(PRESIDENT[0]).status_code == 202
    assert forgot(PRESIDENT[0]).status_code == 202
    assert rows("SELECT user_id FROM notifications WHERE title = 'E-mail de resetare netrimis'") == [(1,)]
