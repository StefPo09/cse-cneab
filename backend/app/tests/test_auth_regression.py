import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app


TEST_ACCOUNTS = (
    {
        "username": "admin-regression",
        "password": "admin-regression-password",
        "role": "admin",
        "display_name": "Administrator",
        "ip": "198.51.100.11",
    },
    {
        "username": "president-regression",
        "password": "president-regression-password",
        "role": "president",
        "display_name": "Munteanu Iustinian",
        "ip": "198.51.100.12",
    },
    {
        "username": "vice1-regression",
        "password": "vice-regression-password-1",
        "role": "vice_president",
        "display_name": "Ster Briana-Alexandra",
        "ip": "198.51.100.13",
    },
    {
        "username": "vice2-regression",
        "password": "vice-regression-password-2",
        "role": "vice_president",
        "display_name": "Hărdălău Mihai-Darius",
        "ip": "198.51.100.14",
    },
    {
        "username": "vice3-regression",
        "password": "vice-regression-password-3",
        "role": "vice_president",
        "display_name": "Udrea Matei",
        "ip": "198.51.100.15",
    },
    {
        "username": "secretary-regression",
        "password": "secretary-regression-password",
        "role": "secretary",
        "display_name": "Briciu Alessia-Gabriela",
        "ip": "198.51.100.16",
    },
)


@pytest.fixture(autouse=True)
def configure_isolated_auth_accounts(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    """Use synthetic credentials and the migration-seeded test BEx members."""
    monkeypatch.setattr(
        settings, "auth_secret_key", "ci-auth-regression-secret-key-at-least-32"
    )
    monkeypatch.setattr(settings, "ip_ban_file", tmp_path / "ip_bans.json")
    monkeypatch.setattr(settings, "admin_username", TEST_ACCOUNTS[0]["username"])
    monkeypatch.setattr(settings, "admin_password", TEST_ACCOUNTS[0]["password"])

    for index, account in enumerate(TEST_ACCOUNTS[1:], start=1):
        monkeypatch.setattr(settings, f"bex_{index}_username", account["username"])
        monkeypatch.setattr(settings, f"bex_{index}_password", account["password"])
        monkeypatch.setattr(settings, f"bex_{index}_name", account["display_name"])


@pytest.mark.parametrize("account", TEST_ACCOUNTS, ids=lambda account: account["role"] + ":" + account["username"])
def test_every_staff_account_can_login_from_its_own_ip(account: dict[str, str]) -> None:
    browser = TestClient(app, client=(account["ip"], 5000))

    login = browser.post(
        "/api/v1/auth/login",
        json={"username": account["username"], "password": account["password"]},
    )

    assert login.status_code == 200
    assert login.json()["username"] == account["username"]
    assert login.json()["display_name"] == account["display_name"]
    assert login.json()["role"] == account["role"]
    assert "cse_admin_session=" in login.headers["set-cookie"]
    assert "httponly" in login.headers["set-cookie"].lower()
    assert "samesite=lax" in login.headers["set-cookie"].lower()

    current_user = browser.get("/api/v1/auth/me")
    assert current_user.status_code == 200
    assert current_user.json()["username"] == account["username"]
    assert current_user.json()["role"] == account["role"]

    # Every signed-in staff role must be able to reach shared panel APIs.
    assert browser.get("/api/v1/notifications").status_code == 200
    assert browser.get("/api/v1/polls?limit=100").status_code == 200


def test_authenticated_session_is_not_bound_to_the_login_ip() -> None:
    account = TEST_ACCOUNTS[0]
    first_browser = TestClient(app, client=("198.51.100.30", 5000))
    login = first_browser.post(
        "/api/v1/auth/login",
        json={"username": account["username"], "password": account["password"]},
    )
    assert login.status_code == 200

    session_cookie = first_browser.cookies.get("cse_admin_session")
    assert session_cookie

    second_browser = TestClient(app, client=("203.0.113.30", 5000))
    second_browser.cookies.set("cse_admin_session", session_cookie)
    current_user = second_browser.get("/api/v1/auth/me")

    assert current_user.status_code == 200
    assert current_user.json()["username"] == account["username"]


def test_successful_login_resets_the_failed_attempt_counter() -> None:
    address = "192.0.2.201"
    browser = TestClient(app, client=(address, 5000))
    invalid_payload = {
        "username": TEST_ACCOUNTS[0]["username"],
        "password": "incorrect-regression-password",
    }

    for _ in range(4):
        assert browser.post("/api/v1/auth/login", json=invalid_payload).status_code == 401

    successful_login = browser.post(
        "/api/v1/auth/login",
        json={
            "username": TEST_ACCOUNTS[0]["username"],
            "password": TEST_ACCOUNTS[0]["password"],
        },
    )
    assert successful_login.status_code == 200

    for attempt in range(1, 5):
        response = browser.post("/api/v1/auth/login", json=invalid_payload)
        assert response.status_code == 401
        if attempt == 4:
            assert response.headers["X-Login-Warning"] == "one-attempt-remaining"

    fifth_failure = browser.post("/api/v1/auth/login", json=invalid_payload)
    assert fifth_failure.status_code == 403
    assert "blocată permanent" in fifth_failure.json()["detail"]
