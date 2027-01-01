"""Passkeys, the security section and sessions, with a software authenticator."""

import asyncio
from contextlib import closing
import hashlib
import json
import os
import sqlite3
from types import SimpleNamespace

import cbor2
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest
from sqlalchemy.engine import make_url
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url

from app.core import passkeys, users
from app.core.config import Settings, settings
from app.core.db import SessionLocal
from app.main import app

ORIGIN = "http://localhost:3000"
ADMIN_PASSWORD = "admin-test-password-123"
BEX_PASSWORD = "bex-test-password-long-1"
MEMBER_PASSWORD = "member-test-password-123"
ACCOUNTS = (
    ("admin-test", ADMIN_PASSWORD, "admin"),
    ("president-test", BEX_PASSWORD, "president"),
    ("member-test", MEMBER_PASSWORD, "user"),
)
REJECTED = "Autentificarea cu passkey nu a reușit. Încearcă din nou sau folosește parola."


def database():
    return closing(sqlite3.connect(make_url(settings.database_url).database))


def execute(sql: str, *values) -> None:
    with database() as connection, connection:
        connection.execute(sql, values)


def rows(sql: str, *values) -> list[tuple]:
    with database() as connection:
        return connection.execute(sql, values).fetchall()


@pytest.fixture(autouse=True)
def accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "test-session-secret-key-that-is-long-enough")
    seed_accounts(ACCOUNTS)
    execute("DELETE FROM webauthn_challenges")


class Authenticator:
    """What a phone or security key does, with a real P-256 key."""

    def __init__(self, transports: tuple[str, ...] = ("internal",)) -> None:
        self.key = ec.generate_private_key(ec.SECP256R1())
        self.credential_id = os.urandom(32)
        self.transports = list(transports)
        self.count = 0
        self.user_handle = ""

    def _client_data(self, kind, options, origin, challenge, cross_origin) -> bytes:
        return json.dumps({
            "type": kind,
            "challenge": challenge or options["challenge"],
            "origin": origin,
            "crossOrigin": cross_origin,
        }).encode()

    def _data(self, rp_id: str, flags: int) -> bytes:
        return hashlib.sha256(rp_id.encode()).digest() + bytes([flags]) + self.count.to_bytes(4, "big")

    def _wrap(self, response: dict) -> dict:
        identifier = bytes_to_base64url(self.credential_id)
        return {"id": identifier, "rawId": identifier, "type": "public-key", "response": response}

    def create(
        self, options, *, origin=ORIGIN, rp_id="localhost", kind="webauthn.create",
        challenge=None, cross_origin=False, flags=0x45,
    ) -> dict:
        self.user_handle = options["user"]["id"]
        numbers = self.key.public_key().public_numbers()
        public_key = cbor2.dumps({
            1: 2, 3: -7, -1: 1,
            -2: numbers.x.to_bytes(32, "big"),
            -3: numbers.y.to_bytes(32, "big"),
        })
        data = (
            self._data(rp_id, flags)
            + bytes(16)
            + len(self.credential_id).to_bytes(2, "big")
            + self.credential_id
            + public_key
        )
        return self._wrap({
            "clientDataJSON": bytes_to_base64url(
                self._client_data(kind, options, origin, challenge, cross_origin)
            ),
            "attestationObject": bytes_to_base64url(
                cbor2.dumps({"fmt": "none", "attStmt": {}, "authData": data})
            ),
            "transports": self.transports,
        })

    def get(
        self, options, *, origin=ORIGIN, rp_id="localhost", kind="webauthn.get",
        challenge=None, cross_origin=False, flags=0x05, user_handle=None,
    ) -> dict:
        client_data = self._client_data(kind, options, origin, challenge, cross_origin)
        data = self._data(rp_id, flags)
        signature = self.key.sign(
            data + hashlib.sha256(client_data).digest(), ec.ECDSA(hashes.SHA256())
        )
        return self._wrap({
            "clientDataJSON": bytes_to_base64url(client_data),
            "authenticatorData": bytes_to_base64url(data),
            "signature": bytes_to_base64url(signature),
            "userHandle": self.user_handle if user_handle is None else user_handle,
        })


def browser() -> TestClient:
    return TestClient(app, client=("127.0.0.1", 5000))


def password_login(username: str = "admin-test", password: str = ADMIN_PASSWORD) -> TestClient:
    client = browser()
    response = client.post("/api/v1/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200, response.text
    return client


def confirm(client: TestClient, password: str = ADMIN_PASSWORD) -> None:
    assert client.post("/api/v1/security/confirm", json={"password": password}).status_code == 204


def register(client: TestClient, device: Authenticator, label: str = "Telefon", **changes):
    started = client.post("/api/v1/security/passkeys/options")
    assert started.status_code == 200, started.text
    body = started.json()
    return client.post("/api/v1/security/passkeys", json={
        "ceremony_id": body["ceremony_id"],
        "credential": device.create(body["public_key"], **changes),
        "label": label,
    })


def enrolled(
    username: str = "admin-test", password: str = ADMIN_PASSWORD, **device_options
) -> tuple[TestClient, Authenticator]:
    client = password_login(username, password)
    confirm(client, password)
    device = Authenticator(**device_options)
    response = register(client, device)
    assert response.status_code == 201, response.text
    return client, device


def start_login(client: TestClient) -> dict:
    response = client.post("/api/v1/auth/passkey/options")
    assert response.status_code == 200, response.text
    return response.json()


def finish_login(client: TestClient, started: dict, device: Authenticator, **changes):
    return client.post("/api/v1/auth/passkey/verify", json={
        "ceremony_id": started["ceremony_id"],
        "credential": device.get(started["public_key"], **changes),
    })


def passkey_login(device: Authenticator, **changes):
    client = browser()
    return client, finish_login(client, start_login(client), device, **changes)


def clear_delays() -> None:
    execute("DELETE FROM login_ip_delays")


def test_registered_passkey_signs_in_without_username_or_password() -> None:
    _, device = enrolled()
    client = browser()
    started = start_login(client)
    assert started["public_key"]["rpId"] == "localhost"
    assert started["public_key"]["userVerification"] == "required"
    assert not started["public_key"].get("allowCredentials")

    response = finish_login(client, started, device)

    assert response.status_code == 200, response.text
    assert response.json()["username"] == "admin-test"
    assert client.get("/api/v1/auth/me").json()["role"] == "admin"
    cookie = response.headers["set-cookie"].lower()
    assert "cse_admin_session=" in cookie and "httponly" in cookie
    overview = client.get("/api/v1/security").json()
    assert overview["passkeys"][0]["last_used_at"] is not None
    assert {session["method"] for session in overview["sessions"]} == {"password", "passkey"}


def test_registration_asks_for_a_discoverable_verified_credential() -> None:
    client, _ = enrolled()
    options = client.post("/api/v1/security/passkeys/options").json()["public_key"]

    assert options["rp"] == {"id": "localhost", "name": "CȘE CNEAB"}
    assert options["authenticatorSelection"]["residentKey"] == "required"
    assert options["authenticatorSelection"]["userVerification"] == "required"
    assert len(options["excludeCredentials"]) == 1
    # A random handle, not the account's ID.
    assert len(base64url_to_bytes(options["user"]["id"])) == 32


def test_registration_and_removal_need_a_recent_confirmation() -> None:
    anonymous = browser()
    assert anonymous.post("/api/v1/security/passkeys/options").status_code == 401
    assert anonymous.get("/api/v1/security").status_code == 401

    client = password_login()
    assert client.post("/api/v1/security/passkeys/options").status_code == 403
    assert client.post("/api/v1/security/sessions/revoke-others").status_code == 403
    wrong = client.post("/api/v1/security/confirm", json={"password": "not-the-password"})
    assert wrong.status_code == 400
    assert client.post("/api/v1/security/passkeys/options").status_code == 403

    confirm(client)
    assert register(client, Authenticator()).status_code == 201
    passkey_id = client.get("/api/v1/security").json()["passkeys"][0]["id"]
    execute("UPDATE auth_sessions SET reauthenticated_at = '2020-01-01 00:00:00'")
    assert client.get("/api/v1/security").json()["confirmed_until"] is None
    assert client.delete(f"/api/v1/security/passkeys/{passkey_id}").status_code == 403


def test_confirmation_shares_the_password_change_lock() -> None:
    client = password_login()
    statuses = [
        client.post("/api/v1/security/confirm", json={"password": "wrong-password"}).status_code
        for _ in range(5)
    ]
    assert statuses == [400, 400, 400, 400, 429]
    assert client.post("/api/v1/security/confirm", json={"password": ADMIN_PASSWORD}).status_code == 429
    changed = client.post("/api/v1/auth/password", json={
        "current_password": ADMIN_PASSWORD, "new_password": "another-long-password-1",
    })
    assert changed.status_code == 429


def test_a_passkey_can_confirm_the_identity_of_its_owner_only() -> None:
    client, device = enrolled()
    _, other = enrolled("president-test", BEX_PASSWORD)
    execute("UPDATE auth_sessions SET reauthenticated_at = NULL")

    def confirm_with(authenticator: Authenticator):
        started = client.post("/api/v1/security/confirm/passkey/options").json()
        return client.post("/api/v1/security/confirm/passkey", json={
            "ceremony_id": started["ceremony_id"],
            "credential": authenticator.get(started["public_key"]),
        })

    assert confirm_with(other).status_code == 400
    assert client.post("/api/v1/security/passkeys/options").status_code == 403
    assert confirm_with(device).status_code == 204
    assert client.post("/api/v1/security/passkeys/options").status_code == 200


def test_accounts_without_a_staff_role_cannot_enroll_or_confirm() -> None:
    client = password_login("member-test", MEMBER_PASSWORD)
    for response in (
        client.get("/api/v1/security"),
        client.post("/api/v1/security/confirm", json={"password": MEMBER_PASSWORD}),
        client.post("/api/v1/security/passkeys/options"),
    ):
        assert response.status_code == 403


@pytest.mark.parametrize("changes", [
    {"origin": "http://evil.example"},
    {"origin": "http://localhost:3001"},
    {"rp_id": "evil.example"},
    {"kind": "webauthn.get"},
    {"challenge": bytes_to_base64url(b"x" * 32)},
    {"cross_origin": True},
    {"flags": 0x41},
], ids=["origin", "port", "rp-id", "ceremony", "challenge", "cross-origin", "no-verification"])
def test_registration_rejects_a_response_that_does_not_match(changes) -> None:
    client = password_login()
    confirm(client)

    assert register(client, Authenticator(), **changes).status_code == 400
    assert rows("SELECT count(*) FROM passkeys") == [(0,)]


@pytest.mark.parametrize("changes", [
    {"origin": "http://evil.example"},
    {"rp_id": "evil.example"},
    {"kind": "webauthn.create"},
    {"challenge": bytes_to_base64url(b"x" * 32)},
    {"cross_origin": True},
    {"flags": 0x01},
    {"user_handle": bytes_to_base64url(b"y" * 32)},
], ids=["origin", "rp-id", "ceremony", "challenge", "cross-origin", "no-verification", "owner"])
def test_login_rejects_a_response_that_does_not_match(changes) -> None:
    _, device = enrolled()

    client, response = passkey_login(device, **changes)

    assert response.status_code == 401
    assert response.json()["detail"] == REJECTED
    assert "cse_admin_session" not in response.headers.get("set-cookie", "")
    assert client.get("/api/v1/auth/me").status_code == 401


def test_login_rejects_a_bad_signature_and_an_unknown_credential() -> None:
    _, device = enrolled()
    impostor = Authenticator()
    impostor.credential_id, impostor.user_handle = device.credential_id, device.user_handle

    assert passkey_login(impostor)[1].json()["detail"] == REJECTED
    assert passkey_login(Authenticator())[1].json()["detail"] == REJECTED
    client = browser()
    started = start_login(client)
    malformed = client.post("/api/v1/auth/passkey/verify", json={
        "ceremony_id": started["ceremony_id"], "credential": {"rawId": 5},
    })
    assert malformed.status_code == 401


def test_a_challenge_works_once_and_only_in_the_browser_that_asked() -> None:
    _, device = enrolled()
    client = browser()
    started = start_login(client)
    assert finish_login(client, started, device).status_code == 200
    assert finish_login(client, started, device).status_code == 401

    first, second = browser(), browser()
    started = start_login(first)
    start_login(second)
    assert finish_login(second, started, device).status_code == 401
    assert finish_login(first, started, device).status_code == 200


def test_an_expired_challenge_is_refused() -> None:
    _, device = enrolled()
    client = browser()
    started = start_login(client)
    execute("UPDATE webauthn_challenges SET expires_at = '2020-01-01 00:00:00'")

    assert finish_login(client, started, device).status_code == 401


def test_two_simultaneous_uses_of_a_challenge_cannot_both_succeed() -> None:
    client = browser()
    started = start_login(client)
    browser_id = client.cookies["cse_browser_id"].split(".")[0]
    request = SimpleNamespace(state=SimpleNamespace(browser_id=browser_id))

    async def consume():
        async with SessionLocal() as db:
            try:
                await passkeys.consume_challenge(db, request, started["ceremony_id"], "login")
                return True
            except passkeys.PasskeyRejected:
                return False

    async def both():
        return await asyncio.gather(consume(), consume())

    assert sorted(asyncio.run(both())) == [False, True]


def test_pending_challenges_are_limited_per_address() -> None:
    client = browser()
    statuses = [client.post("/api/v1/auth/passkey/options").status_code for _ in range(31)]

    assert statuses == [200] * 30 + [429]


def test_login_options_reject_an_untrusted_origin() -> None:
    response = browser().post(
        "/api/v1/auth/passkey/options", headers={"Origin": "https://untrusted.example"}
    )
    assert response.status_code == 403


def test_signature_counter_must_move_forward_when_the_authenticator_has_one() -> None:
    _, device = enrolled()
    device.count = 5
    assert passkey_login(device)[1].status_code == 200
    assert passkey_login(device)[1].status_code == 401
    device.count = 4
    assert passkey_login(device)[1].status_code == 401
    device.count = 6
    assert passkey_login(device)[1].status_code == 200
    assert rows("SELECT sign_count FROM passkeys") == [(6,)]


def test_one_account_can_hold_several_keys_including_usb_and_nfc_ones() -> None:
    client, phone = enrolled()
    key = Authenticator(transports=("usb", "nfc", "made-up"))
    assert register(client, key, label="  Cheie USB-C  ").status_code == 201

    listed = client.get("/api/v1/security").json()["passkeys"]
    assert [(item["label"], item["transports"]) for item in listed] == [
        ("Telefon", ["internal"]),
        ("Cheie USB-C", ["usb", "nfc"]),
    ]
    assert passkey_login(key)[1].status_code == 200
    assert passkey_login(phone)[1].status_code == 200


def test_the_same_credential_cannot_be_registered_twice() -> None:
    client, device = enrolled()
    assert register(client, device).status_code == 409

    other = password_login("president-test", BEX_PASSWORD)
    confirm(other, BEX_PASSWORD)
    assert register(other, device).status_code == 409
    assert rows("SELECT count(*) FROM passkeys") == [(1,)]


@pytest.mark.parametrize("change", [
    "UPDATE users SET is_active = 0 WHERE username = 'president-test'",
    "UPDATE users SET role = 'user' WHERE username = 'president-test'",
    "UPDATE team_members SET is_active = 0 WHERE id ="
    " (SELECT member_id FROM users WHERE username = 'president-test')",
], ids=["deactivated", "not-staff", "inactive-member"])
def test_an_account_without_access_cannot_use_its_passkey(change) -> None:
    _, device = enrolled("president-test", BEX_PASSWORD)
    execute(change)
    try:
        assert passkey_login(device)[1].json()["detail"] == REJECTED
    finally:
        execute("UPDATE team_members SET is_active = 1")


def test_removing_the_last_passkey_leaves_password_sign_in() -> None:
    client, device = enrolled()
    second = Authenticator()
    assert register(client, second, label="Laptop").status_code == 201
    first_id, second_id = [item["id"] for item in client.get("/api/v1/security").json()["passkeys"]]

    assert client.delete(f"/api/v1/security/passkeys/{first_id}").status_code == 204
    assert passkey_login(device)[1].status_code == 401
    assert client.delete(f"/api/v1/security/passkeys/{second_id}").status_code == 204
    assert passkey_login(second)[1].status_code == 401
    password_login()

    titles = [row[0] for row in rows(
        "SELECT title FROM notifications WHERE href = '/admin#securitate' ORDER BY id"
    )]
    assert titles == [
        "Passkey adăugat", "Passkey adăugat", "Passkey eliminat",
        "Toate passkey-urile au fost eliminate",
    ]


def test_passkeys_can_be_renamed_but_not_by_someone_else() -> None:
    client, _ = enrolled()
    passkey_id = client.get("/api/v1/security").json()["passkeys"][0]["id"]
    url = f"/api/v1/security/passkeys/{passkey_id}"

    assert client.patch(url, json={"label": "Telefon nou"}).json()["label"] == "Telefon nou"
    assert client.patch(url, json={"label": "   "}).status_code == 422
    other = password_login("president-test", BEX_PASSWORD)
    confirm(other, BEX_PASSWORD)
    assert other.patch(url, json={"label": "Al meu"}).status_code == 404
    assert other.delete(url).status_code == 404


def test_events_and_alerts_are_recorded_without_secrets() -> None:
    execute("UPDATE users SET email = 'admin@example.test' WHERE username = 'admin-test'")
    client, device = enrolled()
    assert passkey_login(device)[1].status_code == 200
    assert passkey_login(device, origin="http://evil.example")[1].status_code == 401

    activity = client.get("/api/v1/security/activity").json()
    assert [(item["event"], item["method"], item["success"]) for item in activity] == [
        ("login", "passkey", False),
        ("login", "passkey", True),
        ("passkey_added", None, True),
        ("login", "password", True),
    ]
    assert rows(
        "SELECT count(*) FROM email_deliveries d JOIN notifications n ON n.id = d.notification_id"
        " WHERE n.title = 'Passkey adăugat'"
    ) == [(1,)]
    stored = str(rows("SELECT title, message, details FROM notifications"))
    stored += str(rows("SELECT * FROM security_events"))
    assert bytes_to_base64url(device.credential_id) not in stored
    assert device.user_handle not in stored


def test_password_failures_show_in_the_owners_history_only() -> None:
    browser().post("/api/v1/auth/login", json={"username": "admin-test", "password": "nope"})

    other = password_login("president-test", BEX_PASSWORD)
    assert [item["event"] for item in other.get("/api/v1/security/activity").json()] == ["login"]
    admin = password_login()
    activity = admin.get("/api/v1/security/activity").json()
    assert (activity[1]["method"], activity[1]["success"]) == ("password", False)


def test_sessions_can_be_listed_and_revoked_without_exposing_their_ids() -> None:
    current, second, third = password_login(), password_login(), password_login()
    overview = current.get("/api/v1/security").json()
    sessions = overview["sessions"]
    assert len(sessions) == 3
    assert sum(session["current"] for session in sessions) == 1
    identifiers = [row[0] for row in rows("SELECT session_id FROM auth_sessions")]
    assert not any(identifier in json.dumps(overview) for identifier in identifiers)

    own = next(session["ref"] for session in sessions if session["current"])
    assert current.delete(f"/api/v1/security/sessions/{own}").status_code == 409
    assert current.delete("/api/v1/security/sessions/unknown").status_code == 404
    stranger = password_login("president-test", BEX_PASSWORD)
    newest_other = next(session["ref"] for session in sessions if not session["current"])
    assert stranger.delete(f"/api/v1/security/sessions/{newest_other}").status_code == 404

    assert current.delete(f"/api/v1/security/sessions/{newest_other}").status_code == 204
    assert sorted(client.get("/api/v1/auth/me").status_code for client in (second, third)) == [200, 401]
    confirm(current)
    assert current.post("/api/v1/security/sessions/revoke-others").status_code == 204
    assert [client.get("/api/v1/auth/me").status_code for client in (current, second, third)] == [200, 401, 401]


def test_password_change_and_admin_password_reset_keep_passkeys() -> None:
    president, device = enrolled("president-test", BEX_PASSWORD)
    changed = president.post("/api/v1/auth/password", json={
        "current_password": BEX_PASSWORD, "new_password": "a-new-president-password",
    })
    assert changed.status_code == 204
    assert passkey_login(device)[1].status_code == 200

    user_id = rows("SELECT id FROM users WHERE username = 'president-test'")[0][0]
    admin = password_login()
    confirm(admin)
    reset = admin.post(
        f"/api/v1/users/{user_id}/password", json={"password": "temporary-password-123"}
    )
    assert reset.status_code == 204
    client, response = passkey_login(device)
    assert response.json()["must_change_password"] is True
    assert client.get("/api/v1/security").status_code == 403


def test_administrator_recovery_removes_passkeys_and_ends_sessions() -> None:
    president, device = enrolled("president-test", BEX_PASSWORD)
    admin = password_login()
    confirm(admin)
    user_id = rows("SELECT id FROM users WHERE username = 'president-test'")[0][0]

    assert president.delete(f"/api/v1/users/{user_id}/passkeys").status_code == 403
    assert admin.delete("/api/v1/users/1/passkeys").status_code == 409
    assert admin.delete(f"/api/v1/users/{user_id}/passkeys").status_code == 204
    assert admin.delete(f"/api/v1/users/{user_id}/passkeys").status_code == 404
    assert president.get("/api/v1/auth/me").status_code == 401
    assert passkey_login(device)[1].status_code == 401
    assert rows("SELECT actor_user_id FROM security_events WHERE event = 'passkeys_reset'") == [(1,)]
    assert rows(
        "SELECT count(*) FROM notifications WHERE user_id = ?"
        " AND title = 'Passkey-urile contului au fost eliminate'", user_id
    ) == [(1,)]
    password_login("president-test", BEX_PASSWORD)


def test_the_server_command_recovers_the_only_administrator() -> None:
    client, _ = enrolled()

    assert asyncio.run(users.remove_passkeys("admin-test")) == 1
    assert client.get("/api/v1/auth/me").status_code == 401
    with pytest.raises(users.AccountError):
        asyncio.run(users.remove_passkeys("admin-test"))


def test_failed_passkeys_are_delayed_but_never_ban_the_browser() -> None:
    client = browser()
    statuses = [
        finish_login(client, start_login(client), Authenticator(), user_handle="").status_code
        for _ in range(6)
    ]

    assert statuses == [401] * 5 + [429]
    assert rows("SELECT count(*) FROM login_attempts") == [(0,)]
    # Password sign-in has its own delay, untouched by this.
    password_login()


def test_a_passkey_does_not_reset_password_failures_or_lift_a_ban() -> None:
    _, device = enrolled()
    client = browser()
    wrong = {"username": "admin-test", "password": "wrong-password"}
    for _ in range(4):
        client.post("/api/v1/auth/login", json=wrong)
    assert finish_login(client, start_login(client), device).status_code == 200
    clear_delays()

    assert client.post("/api/v1/auth/login", json=wrong).status_code == 403
    assert client.post("/api/v1/auth/passkey/options").status_code == 403


def production(**values):
    return Settings(
        _env_file=None,
        environment="production",
        auth_secret_key="x" * 32,
        cors_origins=["https://cse-cneab.adv.ro"],
        **values,
    )


def test_production_passkey_settings_default_to_the_public_site() -> None:
    configured = production()

    assert configured.webauthn_rp_id == "cse-cneab.adv.ro"
    assert configured.webauthn_origins == ["https://cse-cneab.adv.ro"]


@pytest.mark.parametrize("values", [
    {"webauthn_rp_id": "cse-cneab.adv.ro"},
    {"webauthn_origins": ["https://cse-cneab.adv.ro"]},
    {"webauthn_rp_id": "https://adv.ro", "webauthn_origins": ["https://adv.ro"]},
    {"webauthn_rp_id": "localhost", "webauthn_origins": ["https://localhost"]},
    {"webauthn_rp_id": "127.0.0.1", "webauthn_origins": ["https://127.0.0.1"]},
    {"webauthn_rp_id": "adv.ro", "webauthn_origins": []},
    {"webauthn_rp_id": "adv.ro", "webauthn_origins": ["http://adv.ro"]},
    {"webauthn_rp_id": "adv.ro", "webauthn_origins": ["https://adv.ro/admin"]},
    {"webauthn_rp_id": "adv.ro", "webauthn_origins": ["https://evil-adv.ro"]},
    {"webauthn_rp_id": "adv.ro", "webauthn_origins": ["https://*.adv.ro"]},
])
def test_unsafe_passkey_settings_stop_startup(values) -> None:
    with pytest.raises(ValidationError):
        production(**values)


PUBLIC = "https://cse-cneab.adv.ro"


@pytest.mark.parametrize("origin, rp_id", [(ORIGIN, "localhost"), (PUBLIC, "cse-cneab.adv.ro")])
def test_unconfigured_development_serves_localhost_and_the_public_site(
    origin: str, rp_id: str
) -> None:
    """A deployed server left in development mode asked for a "localhost" passkey."""
    client = password_login()
    client.headers["Origin"] = origin
    confirm(client)
    device = Authenticator()
    started = client.post("/api/v1/security/passkeys/options").json()
    assert started["public_key"]["rp"]["id"] == rp_id
    added = client.post("/api/v1/security/passkeys", json={
        "ceremony_id": started["ceremony_id"],
        "credential": device.create(started["public_key"], origin=origin, rp_id=rp_id),
        "label": "Telefon",
    })
    assert added.status_code == 201, added.text

    visitor = browser()
    visitor.headers["Origin"] = origin
    login = start_login(visitor)
    assert login["public_key"]["rpId"] == rp_id
    signed_in = visitor.post("/api/v1/auth/passkey/verify", json={
        "ceremony_id": login["ceremony_id"],
        "credential": device.get(login["public_key"], origin=origin, rp_id=rp_id),
    })
    assert signed_in.status_code == 200, signed_in.text


def test_only_unconfigured_development_switches_relying_party() -> None:
    explicit = Settings(
        _env_file=None,
        environment="development",
        webauthn_rp_id="localhost",
        webauthn_origins=[ORIGIN],
    )
    assert explicit.webauthn_relying_party(PUBLIC) == ("localhost", [ORIGIN])

    production = Settings(
        _env_file=None,
        environment="production",
        auth_secret_key="x" * 32,
        cors_origins=[PUBLIC],
    )
    assert production.webauthn_relying_party(ORIGIN) == ("cse-cneab.adv.ro", [PUBLIC])
