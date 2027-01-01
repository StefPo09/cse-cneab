"""Limits on guessing a password: per account, and no weak new passwords."""

from fastapi.testclient import TestClient
import pytest

from app.core.config import settings
from app.core.login_delay import FREE_ACCOUNT_FAILURES
from app.core.passwords import password_weakness
from app.main import app

ADMIN = ("admin-guess", "un-sir-destul-de-lung-1", "admin")


@pytest.fixture(autouse=True)
def accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "guessing-tests-secret-key-32-characters")
    seed_accounts((ADMIN,))


def login(address: str, username: str, password: str, browser: TestClient | None = None):
    sender = browser or TestClient(app, client=(address, 5000))
    return sender.post("/api/v1/auth/login", json={"username": username, "password": password})


@pytest.mark.parametrize("username", [ADMIN[0], "nu-exista"])
def test_guesses_from_many_addresses_are_delayed(username: str) -> None:
    statuses = [
        login(f"203.0.113.{number}", username, "wrong-password-here").status_code
        for number in range(1, FREE_ACCOUNT_FAILURES + 2)
    ]
    # The same answer whether or not the account exists.
    assert statuses == [401] * FREE_ACCOUNT_FAILURES + [429]


def test_the_owners_usual_browser_is_not_delayed() -> None:
    owner = TestClient(app, client=("198.51.100.9", 5000))
    assert login("", ADMIN[0], ADMIN[1], owner).status_code == 200
    for number in range(1, FREE_ACCOUNT_FAILURES + 1):
        login(f"203.0.113.{number}", ADMIN[0].upper(), "wrong-password-here")

    assert login("198.51.100.77", ADMIN[0], ADMIN[1]).status_code == 429
    assert login("", ADMIN[0], ADMIN[1], owner).status_code == 200


@pytest.mark.parametrize("password", [
    "111111111111", "123456789012", "aaaabbbbaaaa", "Parola123456!", "2027password2027",
    "am-admin-guess-cont",
])
def test_weak_passwords_are_recognised(password: str) -> None:
    assert password_weakness(password, ADMIN[0])


def test_an_ordinary_passphrase_is_accepted() -> None:
    assert password_weakness("cai verzi pe pereti", ADMIN[0]) is None


def test_a_weak_password_cannot_be_set_and_the_reminder_follows_the_second_step() -> None:
    admin = TestClient(app, client=("198.51.100.10", 5000))
    assert login("", ADMIN[0], ADMIN[1], admin).status_code == 200
    assert admin.get("/api/v1/auth/me").json()["second_step_missing"] is True

    weak = admin.post("/api/v1/auth/password", json={
        "current_password": ADMIN[1], "new_password": "parola123456",
    })
    assert weak.status_code == 422
    assert weak.json()["detail"].startswith("Parola este prea des folosită")
    assert admin.post("/api/v1/security/confirm", json={"password": ADMIN[1]}).status_code == 204
    created = admin.post("/api/v1/users", json={
        "first_name": "Cont", "last_name": "Nou", "role": "user", "password": "999999999999",
    })
    assert created.status_code == 422
