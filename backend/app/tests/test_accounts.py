import asyncio
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.engine import make_url

from app.api.v1.endpoints import auth as auth_endpoint
from app.api.v1.endpoints import users as users_endpoint
from app.core import users as users_cli
from app.core.config import settings
from app.core.db import engine
from app.core.login_delay import delay_after
from app.main import app

ADMIN = ("admin-acc", "admin-acc-password", "admin")
PRESIDENT = ("president-acc", "president-acc-password", "president")
START = datetime(2030, 1, 1, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "account-tests-secret-key-at-least-32-chars")
    seed_accounts((ADMIN, PRESIDENT))


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch):
    """Freeze the login clock and move it forward on demand."""
    now = [START]
    monkeypatch.setattr(auth_endpoint, "_utc_now", lambda: now[0])

    def advance(**kwargs) -> None:
        now[0] += timedelta(**kwargs)

    return advance


def new_client(address: str = "198.51.100.200") -> TestClient:
    return TestClient(app, client=(address, 5000))


def login(browser: TestClient, username: str, password: str):
    return browser.post("/api/v1/auth/login", json={"username": username, "password": password})


def signed_in(account=ADMIN, address: str = "198.51.100.200", *, confirmed: bool = True) -> TestClient:
    """An administrator also confirms their identity, as account changes require."""
    browser = new_client(address)
    assert login(browser, account[0], account[1]).status_code == 200
    if account == ADMIN and confirmed:
        assert browser.post("/api/v1/security/confirm", json={"password": account[1]}).status_code == 204
    return browser


def database():
    return closing(sqlite3.connect(make_url(settings.database_url).database))


def account_id(admin: TestClient, username: str) -> int:
    return next(item["id"] for item in admin.get("/api/v1/users").json() if item["username"] == username)


def test_passwords_are_stored_as_argon2id_and_never_returned() -> None:
    admin = signed_in()
    with database() as connection:
        hashes = [row[0] for row in connection.execute("SELECT password_hash FROM users")]
    assert hashes and all(value.startswith("$argon2id$") for value in hashes)
    assert all("password" not in item and "password_hash" not in item for item in admin.get("/api/v1/users").json())


def test_account_management_is_admin_only() -> None:
    president = signed_in(PRESIDENT)
    for method, path, body in (
        ("get", "/api/v1/users", None),
        ("post", "/api/v1/users", {"username": "x", "first_name": "X", "last_name": "Y", "role": "admin", "password": "p" * 12}),
        ("patch", "/api/v1/users/1", {"role": "admin"}),
        ("post", "/api/v1/users/1/password", {"password": "p" * 12}),
        ("get", "/api/v1/login-bans", None),
        ("delete", "/api/v1/login-bans/abc", None),
    ):
        response = president.request(method, path, json=body)
        assert response.status_code == 403, path
        assert new_client().request(method, path, json=body).status_code == 401, path


def test_new_account_must_change_its_password_first() -> None:
    admin = signed_in()
    created = admin.post("/api/v1/users", json={
        "username": "Nou", "first_name": "Cont", "last_name": "Nou", "role": "secretary", "password": "temporary-password",
    })
    assert created.status_code == 201
    assert admin.post("/api/v1/users", json={
        "username": "NOU", "first_name": "Altă", "last_name": "Dublură", "role": "secretary", "password": "temporary-password",
    }).status_code == 409

    browser = new_client()
    assert login(browser, "nou", "temporary-password").json()["must_change_password"] is True
    assert browser.get("/api/v1/auth/me").status_code == 200
    assert browser.get("/api/v1/notifications").status_code == 403
    assert browser.get("/api/v1/feedback").status_code == 403

    assert browser.post("/api/v1/auth/password", json={
        "current_password": "wrong-password-here", "new_password": "a-brand-new-password",
    }).status_code == 400
    assert browser.post("/api/v1/auth/password", json={
        "current_password": "temporary-password", "new_password": "temporary-password",
    }).status_code == 422
    assert browser.post("/api/v1/auth/password", json={
        "current_password": "temporary-password", "new_password": "a-brand-new-password",
    }).status_code == 204
    assert browser.get("/api/v1/notifications").status_code == 200


def test_password_change_reset_and_deactivation_end_sessions() -> None:
    first = signed_in(PRESIDENT)
    second = signed_in(PRESIDENT)
    assert first.post("/api/v1/auth/password", json={
        "current_password": PRESIDENT[1], "new_password": "president-new-password",
    }).status_code == 204
    assert first.get("/api/v1/auth/me").status_code == 200
    assert second.get("/api/v1/auth/me").status_code == 401

    admin = signed_in()
    president_id = account_id(admin, PRESIDENT[0])
    assert admin.post(f"/api/v1/users/{president_id}/password", json={"password": "reset-password-123"}).status_code == 204
    assert first.get("/api/v1/auth/me").status_code == 401
    with database() as connection:
        assert connection.execute("SELECT COUNT(*) FROM known_browsers WHERE user_id = ?", (president_id,)).fetchone() == (0,)

    again = new_client()
    assert login(again, PRESIDENT[0], "reset-password-123").status_code == 200
    assert admin.patch(f"/api/v1/users/{president_id}", json={"is_active": False}).status_code == 200
    assert again.get("/api/v1/auth/me").status_code == 401
    assert login(new_client(), PRESIDENT[0], "reset-password-123").status_code == 401


def test_admin_can_change_usernames_without_breaking_account_identity() -> None:
    admin = signed_in()
    admin_id = account_id(admin, ADMIN[0])
    changed = admin.patch(f"/api/v1/users/{admin_id}", json={"username": "new-admin-name"})
    assert changed.status_code == 200
    assert changed.json()["username"] == "new-admin-name"
    assert admin.get("/api/v1/auth/me").json()["username"] == "new-admin-name"
    assert login(new_client(), ADMIN[0], ADMIN[1]).status_code == 401
    assert login(new_client("198.51.100.201"), "NEW-ADMIN-NAME", ADMIN[1]).status_code == 200
    assert admin.patch(f"/api/v1/users/{admin_id}", json={"username": PRESIDENT[0]}).status_code == 409
    assert admin.patch(f"/api/v1/users/{admin_id}", json={"username": "   "}).status_code == 422


def test_password_change_is_rate_limited_after_five_wrong_current_passwords(clock) -> None:
    browser = signed_in(PRESIDENT)
    endpoint = "/api/v1/auth/password"
    payload = {"current_password": "incorrect-current-password", "new_password": "a-brand-new-password"}
    for _ in range(4):
        assert browser.post(endpoint, json=payload).status_code == 400
    fifth = browser.post(endpoint, json=payload)
    assert fifth.status_code == 429
    assert fifth.headers["Retry-After"] == "900"
    assert browser.post(endpoint, json={
        "current_password": PRESIDENT[1], "new_password": "a-brand-new-password",
    }).status_code == 429
    clock(minutes=15, seconds=1)
    assert browser.post(endpoint, json={
        "current_password": PRESIDENT[1], "new_password": "a-brand-new-password",
    }).status_code == 204


def test_cli_password_reset_does_not_reactivate_a_disabled_account() -> None:
    admin = signed_in()
    president_id = account_id(admin, PRESIDENT[0])
    assert admin.patch(f"/api/v1/users/{president_id}", json={"is_active": False}).status_code == 200
    run_cli(users_cli.reset_password(PRESIDENT[0], "recovered-password-123"))
    accounts = admin.get("/api/v1/users").json()
    president = next(item for item in accounts if item["id"] == president_id)
    assert president["is_active"] is False
    assert login(new_client(), PRESIDENT[0], "recovered-password-123").status_code == 401


def test_first_account_stays_an_active_administrator() -> None:
    admin = signed_in()
    admin_id = account_id(admin, ADMIN[0])
    for change in ({"is_active": False}, {"role": "secretary"}):
        assert admin.patch(f"/api/v1/users/{admin_id}", json=change).status_code == 409
    assert admin.get("/api/v1/users").status_code == 200
    assert admin.post(f"/api/v1/users/{admin_id}/password", json={"password": "p" * 12}).status_code == 409


def test_renaming_a_member_keeps_their_account_name_and_access_and_linked_members_cannot_be_deleted() -> None:
    president = signed_in(PRESIDENT)
    admin = signed_in()
    member_id = president.get("/api/v1/auth/me").json()["member_id"]
    original = admin.get(f"/api/v1/team-members/{member_id}").json()["name"]
    try:
        assert admin.patch(f"/api/v1/team-members/{member_id}", json={"name": "Nume Nou"}).status_code == 200
        assert president.get("/api/v1/auth/me").json()["display_name"] == "Iustinian Munteanu"
        assert admin.delete(f"/api/v1/team-members/{member_id}").status_code == 409
    finally:
        admin.patch(f"/api/v1/team-members/{member_id}", json={"name": original})


def test_delay_doubles_from_the_fifth_failure_up_to_fifteen_minutes() -> None:
    seconds = [delay_after(n).total_seconds() if delay_after(n) else 0 for n in range(1, 13)]
    assert seconds == [0, 0, 0, 0, 30, 60, 120, 240, 480, 900, 900, 900]


def test_attempts_without_cookies_are_delayed_per_address(clock) -> None:
    def attempt(address: str = "203.0.113.50"):
        return login(new_client(address), ADMIN[0], "wrong-password")

    for _ in range(5):
        assert attempt().status_code == 401
    delayed = attempt()
    assert delayed.status_code == 429
    assert delayed.headers["Retry-After"] == "30"
    # Even the right password waits, and another address is unaffected.
    assert login(new_client("203.0.113.50"), ADMIN[0], ADMIN[1]).status_code == 429
    assert attempt("203.0.113.51").status_code == 401

    clock(seconds=31)
    assert attempt().status_code == 401
    assert attempt().headers["Retry-After"] == "60"

    clock(hours=25)
    for _ in range(5):
        assert attempt().status_code == 401


def test_ipv6_addresses_in_one_block_share_a_delay(clock) -> None:
    for index in range(5):
        login(new_client(f"2001:db8:1:1::{index + 1}"), ADMIN[0], "wrong-password")
    assert login(new_client("2001:db8:1:1::99"), ADMIN[0], "wrong-password").status_code == 429
    assert login(new_client("2001:db8:1:2::1"), ADMIN[0], "wrong-password").status_code == 401


def test_known_browser_skips_the_delay_only_for_its_own_account(clock) -> None:
    address = "203.0.113.60"
    owner = signed_in(ADMIN, address)
    for _ in range(5):
        login(new_client(address), PRESIDENT[0], "wrong-password")

    assert login(new_client(address), ADMIN[0], ADMIN[1]).status_code == 429
    assert login(owner, PRESIDENT[0], "wrong-password").status_code == 429
    assert login(owner, ADMIN[0], ADMIN[1]).status_code == 200

    clock(days=91)
    for _ in range(5):
        login(new_client(address), PRESIDENT[0], "wrong-password")
    assert login(owner, ADMIN[0], ADMIN[1]).status_code == 429


def test_admin_can_list_and_remove_a_browser_ban(clock) -> None:
    banned = TestClient(app, client=("203.0.113.70", 5000), headers={"user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0"})
    for _ in range(5):
        response = login(banned, "president-ACC", "wrong-password")
    assert response.status_code == 403

    admin = signed_in()
    [ban] = admin.get("/api/v1/login-bans").json()
    assert ban["browser"] == "Chrome pe Windows"
    assert ban["username"] == PRESIDENT[0]
    assert ban["banned_at"].endswith("+00:00")
    assert any(item["href"] == "/admin#browsere-blocate" for item in admin.get("/api/v1/notifications").json())

    assert admin.delete(f"/api/v1/login-bans/{ban['id']}").status_code == 204
    assert admin.get("/api/v1/login-bans").json() == []
    assert admin.delete(f"/api/v1/login-bans/{ban['id']}").status_code == 404
    # The ban is gone; the address delay is separate and still has to run out.
    assert login(banned, PRESIDENT[0], PRESIDENT[1]).status_code == 429
    clock(seconds=31)
    assert login(banned, PRESIDENT[0], PRESIDENT[1]).status_code == 200


def test_ban_does_not_store_an_unknown_username(clock) -> None:
    browser = new_client("203.0.113.71")
    for _ in range(5):
        login(browser, "my-secret-password-typed-here", "x")
    [ban] = signed_in().get("/api/v1/login-bans").json()
    assert ban["username"] is None


def run_cli(coroutine):
    """The command line runs in its own event loop, like a real invocation."""
    async def run():
        try:
            return await coroutine
        finally:
            await engine.dispose()

    return asyncio.run(run())


def env_file(tmp_path: Path, **overrides: str) -> Path:
    values = {
        "ADMIN_USERNAME": "env-admin",
        "ADMIN_PASSWORD": "env-admin-password",
        "ADMIN_FIRST_NAME": "Ana",
        "ADMIN_LAST_NAME": "Exemplu",
    }
    for index in range(1, 6):
        values[f"BEX_{index}_USERNAME"] = f"env-bex-{index}"
        values[f"BEX_{index}_PASSWORD"] = f"env-bex-password-{index}"
    values.update(overrides)
    path = tmp_path / ".env"
    path.write_text("".join(f"{key}={value}\n" for key, value in values.items()), encoding="utf-8")
    return path


def test_env_import_creates_six_linked_accounts_once(tmp_path: Path, seed_accounts) -> None:
    seed_accounts(())
    path = env_file(tmp_path, ADMIN_EMAIL="admin@example.com")
    report = run_cli(users_cli.import_env(path))
    assert len(report) == 6 and all("cont creat" in line for line in report)
    assert all("omis" in line for line in run_cli(users_cli.import_env(path)))

    president = new_client()
    body = login(president, "env-bex-1", "env-bex-password-1").json()
    assert (body["role"], body["display_name"], body["must_change_password"]) == ("president", "Iustinian Munteanu", False)


@pytest.mark.parametrize("override", [{"BEX_5_PASSWORD": "short"}, {"BEX_3_LAST_NAME": "Inexistent"}, {"BEX_2_USERNAME": ""}, {"ADMIN_LAST_NAME": ""}, {"ADMIN_PASSWORD": "short"}])
def test_env_import_is_all_or_nothing(tmp_path: Path, seed_accounts, override) -> None:
    seed_accounts(())
    with pytest.raises(users_cli.AccountError):
        run_cli(users_cli.import_env(env_file(tmp_path, **override)))
    with database() as connection:
        assert connection.execute("SELECT COUNT(*) FROM users").fetchone() == (0,)


def test_command_line_recovery(clock) -> None:
    banned = new_client("203.0.113.80")
    for _ in range(5):
        login(banned, ADMIN[0], "wrong-password")
    [line] = run_cli(users_cli.describe_bans())
    run_cli(users_cli.unban(line.split("\t")[0][:12]))
    assert run_cli(users_cli.describe_bans()) == []

    run_cli(users_cli.reset_password(ADMIN[0], "recovered-password"))
    run_cli(users_cli.create_admin("second-admin", "second-admin-password"))
    assert len(run_cli(users_cli.describe_users())) == 3
    clock(seconds=31)
    assert login(banned, ADMIN[0], "recovered-password").json()["must_change_password"] is True


NEW_ACCOUNT = {"first_name": "Cont", "last_name": "Nou", "role": "user", "password": "temporary-password"}


def notices(username: str) -> list[str]:
    with database() as connection:
        return [title for (title,) in connection.execute(
            "SELECT n.title FROM notifications n JOIN users u ON u.id = n.user_id"
            " WHERE u.username = ?", (username,)
        )]


def test_changes_to_who_can_sign_in_need_a_recent_confirmation() -> None:
    admin = signed_in(confirmed=False)
    president_id = account_id(admin, PRESIDENT[0])
    member_id = signed_in(PRESIDENT).get("/api/v1/auth/me").json()["member_id"]
    before = admin.get("/api/v1/users").json()
    url = f"/api/v1/users/{president_id}"
    refused = [
        admin.post("/api/v1/users", json=NEW_ACCOUNT),
        admin.post(f"{url}/password", json={"password": "reset-password-123"}),
        admin.delete(f"{url}/passkeys"),
        *(admin.patch(url, json=change) for change in (
            {"role": "admin"},
            {"email": "attacker@example.com"},
            {"username": "taken-over"},
            {"is_active": False},
            {"member_id": None},
        )),
    ]
    assert [response.status_code for response in refused] == [403] * len(refused)
    assert all(response.json()["detail"].startswith("Confirmă-ți identitatea") for response in refused)
    assert admin.get("/api/v1/users").json() == before

    # The panel sends the whole form; only names differ here.
    unchanged = {"username": PRESIDENT[0], "email": None, "member_id": member_id, "role": "president"}
    assert admin.patch(url, json={**unchanged, "first_name": "Alt"}).status_code == 200


def test_the_confirmation_expires() -> None:
    admin = signed_in()
    with database() as connection, connection:
        connection.execute("UPDATE auth_sessions SET reauthenticated_at = '2000-01-01 00:00:00'")
    assert admin.post("/api/v1/users", json=NEW_ACCOUNT).status_code == 403


def test_the_owner_hears_about_a_new_role_or_password() -> None:
    admin = signed_in()
    president_id = account_id(admin, PRESIDENT[0])
    assert admin.post(f"/api/v1/users/{president_id}/password", json={"password": "reset-password-123"}).status_code == 204
    assert admin.patch(f"/api/v1/users/{president_id}", json={"role": "secretary"}).status_code == 200
    assert notices(PRESIDENT[0]) == [
        "Parola a fost resetată de un administrator",
        "Rolul contului a fost schimbat",
    ]
    assert notices(ADMIN[0]) == []


def test_the_old_address_is_warned_even_about_ones_own_change(monkeypatch: pytest.MonkeyPatch) -> None:
    warned: list[str] = []
    monkeypatch.setattr(users_endpoint.mailer, "configuration_problem", lambda: None)
    monkeypatch.setattr(users_endpoint, "_warn_old_address", warned.append)
    admin = signed_in()
    url = f"/api/v1/users/{account_id(admin, ADMIN[0])}"
    assert admin.patch(url, json={"email": "first@example.com"}).status_code == 200
    assert warned == []
    assert admin.patch(url, json={"email": "second@example.com"}).status_code == 200
    assert warned == ["first@example.com"]
