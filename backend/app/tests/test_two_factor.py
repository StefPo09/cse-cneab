"""Two-factor sign-in, its settings, recovery and the account security log."""

from contextlib import closing
from datetime import datetime, timedelta, timezone
import logging
import re
import sqlite3

from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
import pyotp
import pytest
from sqlalchemy.engine import make_url

from app.api.v1.endpoints import auth as auth_endpoint
from app.core import email, two_factor
from app.core.config import Settings, settings
from app.core.users import AccountError, reset_two_factor_for
from app.main import app
from test_passkeys import Authenticator, finish_login, register, start_login

ADMIN = ("admin-2fa", "admin-2fa-password", "admin")
PRESIDENT = ("president-2fa", "president-2fa-password", "president")
MEMBER = ("user-2fa", "user-2fa-password", "user")
ADMIN2 = ("second-2fa", "second-2fa-password", "admin")
EMAILS = {ADMIN[0]: "admin@example.test", PRESIDENT[0]: "president@example.test"}
CHALLENGE = "cse_2fa_challenge"


@pytest.fixture(autouse=True)
def accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "two-factor-tests-secret-key-32-chars-min")
    monkeypatch.setattr(settings, "two_factor_encryption_key", Fernet.generate_key().decode())
    seed_accounts((ADMIN, PRESIDENT, MEMBER, ADMIN2), emails=EMAILS)


@pytest.fixture(autouse=True)
def clock(monkeypatch: pytest.MonkeyPatch):
    """Both modules see the same time, which only moves when a test says so."""
    now = [datetime.now(timezone.utc).replace(microsecond=0)]
    monkeypatch.setattr(two_factor, "utc_now", lambda: now[0])
    monkeypatch.setattr(auth_endpoint, "_utc_now", lambda: now[0])

    class Clock:
        def __call__(self) -> datetime:
            return now[0]

        def forward(self, **delta) -> None:
            now[0] += timedelta(**delta)

    return Clock()


@pytest.fixture(autouse=True)
def outbox(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, str]]:
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(email, "configuration_problem", lambda: None)
    monkeypatch.setattr(email, "send_email", lambda to, *, subject, message: sent.append((to, message)))
    return sent


def rows(sql: str, *values) -> list[tuple]:
    path = make_url(settings.database_url).database
    with closing(sqlite3.connect(path)) as connection, connection:
        return connection.execute(sql, values).fetchall()


def browser(address: str = "198.51.100.40") -> TestClient:
    return TestClient(app, client=(address, 5000))


def login(account=PRESIDENT, client: TestClient | None = None):
    return (client or browser()).post(
        "/api/v1/auth/login", json={"username": account[0], "password": account[1]}
    )


def signed_in(account=PRESIDENT, address: str = "198.51.100.40") -> TestClient:
    client = browser(address)
    assert login(account, client).status_code == 200
    return client


def reauth(client: TestClient, account=PRESIDENT, **extra):
    return client.post("/api/v1/security/confirm", json={"password": account[1], **extra})


def code_in(message: str) -> str:
    return re.search(r": (\d{6})", message).group(1)


def totp(secret: str, clock) -> str:
    return pyotp.TOTP(secret).at(clock())


def verify(client: TestClient, method: str, code: str):
    return client.post("/api/v1/auth/2fa/verify", json={"method": method, "code": code})


def add_authenticator(client: TestClient, clock, label: str = "Telefon") -> tuple[dict, dict]:
    started = client.post("/api/v1/security/two-factor/totp/start", json={"label": label})
    assert started.status_code == 200, started.text
    setup = started.json()
    confirmed = client.post(
        f"/api/v1/security/two-factor/totp/{setup['id']}/confirm", json={"code": totp(setup["secret"], clock)}
    )
    assert confirmed.status_code == 200, confirmed.text
    return setup, confirmed.json()


def enrolled(account=PRESIDENT, clock=None) -> tuple[TestClient, str, list[str]]:
    client = signed_in(account)
    assert reauth(client, account).status_code == 204
    setup, result = add_authenticator(client, clock)
    # The confirming code may not be used again, so sign-ins come one step later.
    clock.forward(seconds=30)
    return client, setup["secret"], result["recovery_codes"]


def add_email(client: TestClient, outbox, clock) -> dict:
    clock.forward(seconds=61)
    assert client.post("/api/v1/security/two-factor/email/start").status_code == 202
    response = client.post("/api/v1/security/two-factor/email/confirm", json={"code": code_in(outbox[-1][1])})
    assert response.status_code == 200, response.text
    clock.forward(seconds=61)
    return response.json()


def test_password_only_login_is_unchanged_without_two_factor() -> None:
    client = browser()
    response = login(client=client)

    assert response.status_code == 200
    assert response.json()["username"] == PRESIDENT[0]
    assert client.get("/api/v1/auth/me").status_code == 200
    assert client.cookies.get(CHALLENGE) is None


def test_setup_is_pending_encrypted_and_expires(clock) -> None:
    client = signed_in()
    assert client.post("/api/v1/security/two-factor/totp/start", json={"label": "Telefon"}).status_code == 403
    assert reauth(client).status_code == 204
    setup = client.post("/api/v1/security/two-factor/totp/start", json={"label": "Telefon"}).json()

    assert setup["uri"].startswith("otpauth://totp/") and setup["secret"] in setup["uri"]
    assert setup["qr"].startswith("data:image/svg+xml;base64,")
    [(stored,)] = rows("SELECT secret_encrypted FROM totp_credentials")
    assert setup["secret"] not in stored
    assert login().json()["username"] == PRESIDENT[0]  # pending setup changes nothing

    clock.forward(minutes=11)
    late = client.post(
        f"/api/v1/security/two-factor/totp/{setup['id']}/confirm", json={"code": totp(setup["secret"], clock)}
    )
    assert late.status_code == 400
    assert client.delete(f"/api/v1/security/two-factor/totp/{setup['id']}").status_code == 204
    assert rows("SELECT * FROM totp_credentials") == []


def test_wrong_setup_code_enables_nothing(clock) -> None:
    client = signed_in()
    reauth(client)
    setup = client.post("/api/v1/security/two-factor/totp/start", json={"label": "Telefon"}).json()

    for code in ("000000" if totp(setup["secret"], clock) != "000000" else "111111", "abc", "12345"):
        assert client.post(f"/api/v1/security/two-factor/totp/{setup['id']}/confirm", json={"code": code}).status_code == 400
    assert client.get("/api/v1/security/two-factor").json()["enabled"] is False


def test_password_alone_gives_no_session(clock) -> None:
    _, secret, _ = enrolled(clock=clock)
    client = browser()
    response = login(client=client)

    assert response.json() == {"two_factor_required": True, "methods": ["totp", "recovery"]}
    assert "cse_admin_session" not in response.headers.get("set-cookie", "")
    for path in ("/api/v1/auth/me", "/api/v1/notifications", "/api/v1/security", "/api/v1/security/two-factor", "/api/v1/security/activity"):
        assert client.get(path).status_code == 401
    assert client.post("/api/v1/security/two-factor/disable").status_code == 401

    assert verify(client, "totp", totp(secret, clock)).status_code == 200
    assert client.get("/api/v1/auth/me").json()["username"] == PRESIDENT[0]


def test_authenticator_codes_cannot_be_replayed_or_be_old(clock) -> None:
    _, secret, _ = enrolled(clock=clock)
    code = totp(secret, clock)
    first = browser()
    login(client=first)
    assert verify(first, "totp", code).status_code == 200

    second = browser("198.51.100.41")
    login(client=second)
    assert verify(second, "totp", code).status_code == 401
    old = pyotp.TOTP(secret).at(clock() - timedelta(minutes=2))
    assert verify(second, "totp", old).status_code == 401
    clock.forward(seconds=30)
    assert verify(second, "totp", totp(secret, clock)).status_code == 200


def test_challenge_is_bound_single_use_and_expires(clock) -> None:
    _, secret, _ = enrolled(clock=clock)
    owner = browser()
    login(client=owner)
    token = owner.cookies.get(CHALLENGE)

    thief = browser("198.51.100.42")
    thief.cookies.set(CHALLENGE, token)
    assert verify(thief, "totp", totp(secret, clock)).status_code == 401

    browser_cookie = owner.cookies.get("cse_browser_id")
    assert verify(owner, "totp", totp(secret, clock)).status_code == 200
    replay = browser()
    replay.cookies.set("cse_browser_id", browser_cookie)
    replay.cookies.set(CHALLENGE, token)
    clock.forward(seconds=30)
    assert verify(replay, "totp", totp(secret, clock)).status_code == 401

    late = browser()
    login(client=late)
    clock.forward(minutes=11)
    assert verify(late, "totp", totp(secret, clock)).status_code == 401


def test_five_wrong_second_factors_ban_the_browser(clock) -> None:
    _, secret, _ = enrolled(clock=clock)
    client = browser()
    login(client=client)
    for attempt in range(1, 5):
        response = verify(client, "recovery", "AAAA-AAAA-AAAA-AAAA")
        assert response.status_code == 401
    assert response.headers["X-Login-Warning"] == "one-attempt-remaining"

    # A correct password in between does not reset the count.
    login(client=client)
    assert verify(client, "recovery", "AAAA-AAAA-AAAA-AAAA").status_code == 403
    assert verify(client, "totp", totp(secret, clock)).status_code == 403


def test_account_is_locked_after_wrong_codes_from_many_browsers(clock) -> None:
    _, secret, _ = enrolled(clock=clock)
    for index in range(10):
        client = browser(f"198.51.100.{60 + index}")
        login(client=client)
        assert verify(client, "recovery", "AAAA-AAAA-AAAA-AAAA").status_code == 401
    client = browser("198.51.100.90")
    login(client=client)
    assert verify(client, "totp", totp(secret, clock)).status_code == 429
    clock.forward(minutes=16)
    login(client=client)
    assert verify(client, "totp", totp(secret, clock)).status_code == 200


def test_recovery_codes_work_once_and_only_hashes_are_stored(clock) -> None:
    owner, _, codes = enrolled(clock=clock)
    assert len(set(codes)) == 10
    stored = str(rows("SELECT * FROM recovery_codes"))
    assert not any(code.replace("-", "") in stored for code in codes)

    client = browser()
    login(client=client)
    assert verify(client, "recovery", codes[0].lower()).status_code == 200
    again = browser("198.51.100.43")
    login(client=again)
    assert verify(again, "recovery", codes[0]).status_code == 401
    assert client.get("/api/v1/security/two-factor").json()["recovery_codes_remaining"] == 9
    events = [item["event"] for item in client.get("/api/v1/security/activity").json()]
    assert "recovery_code_used" in events
    titles = str(rows("SELECT title, message, details FROM notifications"))
    assert "Cod de recuperare folosit" in titles and codes[0] not in titles


def test_regenerating_replaces_every_recovery_code(clock) -> None:
    client, secret, codes = enrolled(clock=clock)
    clock.forward(seconds=30)
    rows("UPDATE auth_sessions SET reauthenticated_at = '2000-01-01 00:00:00'")
    assert client.post("/api/v1/security/two-factor/recovery-codes").status_code == 403
    assert reauth(client).status_code == 400  # the password alone no longer proves enough
    assert reauth(client, method="totp", code=totp(secret, clock)).status_code == 204

    fresh = client.post("/api/v1/security/two-factor/recovery-codes").json()["recovery_codes"]
    assert set(fresh).isdisjoint(codes)
    other = browser()
    login(client=other)
    assert verify(other, "recovery", codes[1]).status_code == 401
    assert verify(other, "recovery", fresh[0]).status_code == 200


def test_email_method_from_enrolment_to_login(outbox, clock) -> None:
    client = signed_in()
    reauth(client)
    codes = add_email(client, outbox, clock)["recovery_codes"]
    assert len(codes) == 10
    assert client.get("/api/v1/security/two-factor").json()["email"]["enabled"] is True

    visitor = browser()
    assert login(client=visitor).json()["methods"] == ["email", "recovery"]
    assert visitor.post("/api/v1/auth/2fa/email").status_code == 202
    address, message = outbox[-1]
    assert address == EMAILS[PRESIDENT[0]] and "http" not in message
    code = code_in(message)
    assert code not in str(rows("SELECT * FROM two_factor_challenges"))
    assert rows("SELECT COUNT(*) FROM email_deliveries WHERE last_error LIKE ?", f"%{code}%") == [(0,)]
    assert verify(visitor, "email", code).status_code == 200


def test_resending_replaces_the_code_and_is_limited(outbox, clock) -> None:
    client = signed_in()
    reauth(client)
    add_email(client, outbox, clock)
    clock.forward(hours=2)
    visitor = browser()
    login(client=visitor)
    assert visitor.post("/api/v1/auth/2fa/email").status_code == 202
    first = code_in(outbox[-1][1])
    cooldown = visitor.post("/api/v1/auth/2fa/email")
    assert cooldown.status_code == 429 and int(cooldown.headers["Retry-After"]) <= 60

    clock.forward(seconds=61)
    assert visitor.post("/api/v1/auth/2fa/email").status_code == 202
    second = code_in(outbox[-1][1])
    if first != second:
        assert verify(visitor, "email", first).status_code == 401
    assert verify(visitor, "email", second).status_code == 200

    again = browser("198.51.100.44")
    login(client=again)
    for _ in range(3):
        clock.forward(seconds=61)
        login(client=again)
        assert again.post("/api/v1/auth/2fa/email").status_code == 202
    clock.forward(seconds=61)
    assert again.post("/api/v1/auth/2fa/email").status_code == 429


def test_an_expired_email_code_is_refused(outbox, clock) -> None:
    client = signed_in()
    reauth(client)
    add_email(client, outbox, clock)
    visitor = browser()
    login(client=visitor)
    visitor.post("/api/v1/auth/2fa/email")
    clock.forward(minutes=10, seconds=1)
    assert verify(visitor, "email", code_in(outbox[-1][1])).status_code == 401


def test_changed_address_suspends_email_codes_and_warns_the_old_one(outbox, clock) -> None:
    client = signed_in()
    reauth(client)
    add_email(client, outbox, clock)
    admin = signed_in(ADMIN, "198.51.100.45")
    reauth(admin, ADMIN)
    [(user_id,)] = rows("SELECT id FROM users WHERE username = ?", PRESIDENT[0])
    changed = admin.patch(f"/api/v1/users/{user_id}", json={"email": "new@example.com"})
    assert changed.status_code == 200
    assert outbox[-1][0] == EMAILS[PRESIDENT[0]]

    visitor = browser()
    body = login(client=visitor).json()
    assert body == {"two_factor_required": True, "methods": ["recovery"]}
    assert visitor.post("/api/v1/auth/2fa/email").status_code == 409


def test_several_authenticators_are_independent_and_the_last_one_stays(clock) -> None:
    client, first_secret, _ = enrolled(clock=clock)
    second, result = add_authenticator(client, clock, "Telefon de rezervă")
    assert result["recovery_codes"] is None and second["secret"] != first_secret

    listed = client.get("/api/v1/security/two-factor").json()["authenticators"]
    assert [item["label"] for item in listed] == ["Telefon", "Telefon de rezervă"]
    assert client.delete(f"/api/v1/security/two-factor/totp/{listed[0]['id']}").status_code == 204
    clock.forward(seconds=30)
    visitor = browser()
    login(client=visitor)
    assert verify(visitor, "totp", totp(first_secret, clock)).status_code == 401
    assert verify(visitor, "totp", totp(second["secret"], clock)).status_code == 200

    assert client.delete(f"/api/v1/security/two-factor/totp/{listed[1]['id']}").status_code == 409
    assert client.post("/api/v1/security/two-factor/disable").status_code == 204
    assert login().json()["username"] == PRESIDENT[0]


def test_changes_end_other_sessions_and_are_logged_without_secrets(clock, caplog) -> None:
    other = signed_in(address="198.51.100.46")
    with caplog.at_level(logging.DEBUG, logger="app"):
        client, secret, codes = enrolled(clock=clock)
    assert other.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me").status_code == 200

    stored = str(rows("SELECT * FROM security_events")) + str(rows("SELECT * FROM notifications"))
    assert "authenticator_added" in stored
    for value in (secret, codes[0], codes[0].replace("-", "")):
        assert value not in stored and value not in caplog.text


def test_only_staff_can_enrol_and_origin_is_checked() -> None:
    member = signed_in(MEMBER)
    assert reauth(member, MEMBER).status_code == 403
    assert member.post("/api/v1/security/two-factor/totp/start", json={"label": "Telefon"}).status_code == 403
    refused = signed_in(address="198.51.100.53").post(
        "/api/v1/security/confirm",
        json={"password": PRESIDENT[1]},
        headers={"Origin": "https://evil.example"},
    )
    assert refused.status_code == 403


def test_a_passkey_sign_in_needs_no_second_step(clock) -> None:
    client = signed_in()
    reauth(client)
    device = Authenticator()
    assert register(client, device).status_code == 201
    add_authenticator(client, clock)

    visitor = browser("198.51.100.56")
    response = finish_login(visitor, start_login(visitor), device)
    assert response.status_code == 200, response.text
    assert response.json()["username"] == PRESIDENT[0]
    assert visitor.get("/api/v1/auth/me").status_code == 200
    assert login().json()["two_factor_required"] is True


def test_a_password_alone_cannot_confirm_an_account_that_uses_two_factor(clock) -> None:
    client, secret, _ = enrolled(clock=clock)
    clock.forward(minutes=11)
    rows("UPDATE auth_sessions SET reauthenticated_at = NULL")

    assert reauth(client).status_code == 400
    assert reauth(client, method="totp", code="000000").status_code in (400, 429)
    assert client.post("/api/v1/security/two-factor/disable").status_code == 403
    assert client.post("/api/v1/security/passkeys/options").status_code == 403
    assert reauth(client, method="totp", code=totp(secret, clock)).status_code == 204
    assert client.post("/api/v1/security/two-factor/disable").status_code == 204


def test_password_reset_and_deactivation_keep_two_factor(clock) -> None:
    _, secret, _ = enrolled(clock=clock)
    admin = signed_in(ADMIN, "198.51.100.47")
    [(user_id,)] = rows("SELECT id FROM users WHERE username = ?", PRESIDENT[0])
    pending = browser()
    login(client=pending)

    reauth(admin, ADMIN)
    reset = admin.post(f"/api/v1/users/{user_id}/password", json={"password": "temporary-password-1"})
    assert reset.status_code == 204
    assert verify(pending, "totp", totp(secret, clock)).status_code == 401
    temporary = (PRESIDENT[0], "temporary-password-1", "president")
    assert login(temporary).json()["two_factor_required"] is True

    admin.patch(f"/api/v1/users/{user_id}", json={"is_active": False})
    assert login(temporary).status_code == 401
    admin.patch(f"/api/v1/users/{user_id}", json={"is_active": True})
    assert login(temporary).json()["two_factor_required"] is True


def test_admin_recovery_resets_a_staff_account(clock) -> None:
    owner, _, _ = enrolled(clock=clock)
    admin = signed_in(ADMIN, "198.51.100.48")
    [(user_id,)] = rows("SELECT id FROM users WHERE username = ?", PRESIDENT[0])
    body = {"reason": "Telefon pierdut, verificat personal", "identity_verified": True}
    path = f"/api/v1/users/{user_id}/two-factor-recovery"
    assert admin.get("/api/v1/users/two-factor").json()["enabled_user_ids"] == [user_id]
    assert admin.post(path, json=body).status_code == 403
    reauth(admin, ADMIN)

    assert admin.post(path, json={**body, "identity_verified": False}).status_code == 422
    assert admin.post(path, json=body).json() == {"status": "completed"}
    assert owner.get("/api/v1/auth/me").status_code == 401
    assert login().json()["username"] == PRESIDENT[0]
    assert rows("SELECT status, requested_by IS NOT NULL FROM account_recovery_requests") == [("completed", 1)]
    assert rows("SELECT COUNT(*) FROM totp_credentials") == [(0,)]


def test_admin_accounts_need_a_second_administrator(clock) -> None:
    enrolled(ADMIN2, clock=clock)
    requester = signed_in(ADMIN, "198.51.100.49")
    reauth(requester, ADMIN)
    [(user_id,)] = rows("SELECT id FROM users WHERE username = ?", ADMIN2[0])
    body = {"reason": "Telefon pierdut, verificat personal", "identity_verified": True}
    assert requester.post(f"/api/v1/users/{user_id}/two-factor-recovery", json=body).json() == {"status": "pending"}
    [pending] = requester.get("/api/v1/users/two-factor").json()["pending"]
    approve = f"/api/v1/users/two-factor-recoveries/{pending['id']}/approve"
    assert requester.post(approve).status_code == 403
    assert login(ADMIN2).json()["two_factor_required"] is True

    # A third administrator approves.
    rows("UPDATE users SET role = 'admin', member_id = NULL WHERE username = ?", PRESIDENT[0])
    approver = signed_in(PRESIDENT, "198.51.100.54")
    reauth(approver)
    assert approver.post(approve).status_code == 204
    assert login(ADMIN2).json()["username"] == ADMIN2[0]


def test_demoting_an_administrator_does_not_skip_the_second_approval(clock) -> None:
    enrolled(ADMIN2, clock=clock)
    requester = signed_in(ADMIN, "198.51.100.55")
    reauth(requester, ADMIN)
    [(user_id,)] = rows("SELECT id FROM users WHERE username = ?", ADMIN2[0])
    assert requester.patch(f"/api/v1/users/{user_id}", json={"role": "user"}).status_code == 200
    body = {"reason": "Telefon pierdut, verificat personal", "identity_verified": True}
    assert requester.post(f"/api/v1/users/{user_id}/two-factor-recovery", json=body).json() == {"status": "pending"}
    assert login(ADMIN2).json()["two_factor_required"] is True


def test_command_line_emergency_reset(clock) -> None:
    import asyncio

    enrolled(ADMIN, clock=clock)
    with pytest.raises(AccountError):
        asyncio.run(reset_two_factor_for(ADMIN[0], "scurt"))
    asyncio.run(reset_two_factor_for(ADMIN[0], "Ambii administratori indisponibili"))
    assert login(ADMIN).json()["username"] == ADMIN[0]


def test_without_the_key_two_factor_fails_closed(monkeypatch, clock) -> None:
    enrolled(clock=clock)
    monkeypatch.setattr(settings, "two_factor_encryption_key", None)
    assert login().status_code == 503
    assert login(ADMIN).status_code == 200


def test_an_unusable_encryption_key_is_refused_at_startup() -> None:
    with pytest.raises(ValueError, match="TWO_FACTOR_ENCRYPTION_KEY"):
        Settings(_env_file=None, environment="test", two_factor_encryption_key="not-a-key")
