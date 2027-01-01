from contextlib import closing
from pathlib import Path
import sqlite3

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy.engine import make_url

from app.core import users as users_cli
from app.core.config import settings
from app.main import app
from app.models.user import ROLES
from app.tests.test_accounts import run_cli

ADMIN = ("admin-roles", "admin-roles-password", "admin")
MEMBER = ("plain-user", "plain-user-password", "user")
PASSWORD = "temporary-password"


@pytest.fixture(autouse=True)
def accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "role-tests-secret-key-at-least-32-chars")
    seed_accounts((ADMIN, MEMBER))


def signed_in(account=ADMIN) -> TestClient:
    browser = TestClient(app, client=("198.51.100.210", 5000))
    response = browser.post(
        "/api/v1/auth/login", json={"username": account[0], "password": account[1]}
    )
    assert response.status_code == 200
    if account == ADMIN:
        # Account changes need a recent confirmation of identity.
        assert browser.post("/api/v1/security/confirm", json={"password": account[1]}).status_code == 204
    return browser


def database():
    return closing(sqlite3.connect(make_url(settings.database_url).database))


def create(admin: TestClient, role: str, first: str = "Ion", last: str = "Popescu", **extra):
    return admin.post(
        "/api/v1/users",
        json={"first_name": first, "last_name": last, "role": role, "password": PASSWORD, **extra},
    )


def test_seeded_roles_match_the_code_and_the_view_lists_each_user() -> None:
    with database() as connection:
        roles = dict(connection.execute("SELECT code, max_active FROM roles"))
        listed = connection.execute("SELECT code, username, role FROM user_roles").fetchall()
    assert set(roles) == set(ROLES)
    assert roles == {"admin": None, "president": 1, "vice_president": 3, "secretary": 1, "user": None}
    assert listed == [("user_1", ADMIN[0], "admin"), ("user_2", MEMBER[0], "user")]


@pytest.mark.parametrize("role, limit", [("president", 1), ("vice_president", 3), ("secretary", 1)])
def test_bex_roles_are_limited_on_create_change_and_reactivation(role: str, limit: int) -> None:
    admin = signed_in()
    holders = [create(admin, role) for _ in range(limit)]
    assert [response.status_code for response in holders] == [201] * limit

    assert create(admin, role).status_code == 409
    spare = create(admin, "user").json()
    refused = admin.patch(f"/api/v1/users/{spare['id']}", json={"role": role})
    assert refused.status_code == 409 and "ocupat" in refused.json()["detail"]

    first = holders[0].json()["id"]
    assert admin.patch(f"/api/v1/users/{first}", json={"is_active": False}).status_code == 200
    assert admin.patch(f"/api/v1/users/{spare['id']}", json={"role": role}).status_code == 200
    assert admin.patch(f"/api/v1/users/{first}", json={"is_active": True}).status_code == 409
    run_cli(users_cli.reset_password(holders[0].json()["username"], PASSWORD))
    with database() as connection:
        assert connection.execute("SELECT is_active FROM users WHERE id = ?", (first,)).fetchone() == (0,)


def test_usernames_are_generated_from_the_names_without_diacritics() -> None:
    admin = signed_in()
    first = create(admin, "user", "Ștefan-Andrei", "Țăran").json()
    assert (first["username"], first["code"]) == ("stefan.taran", "user_3")
    assert create(admin, "user", "Ștefan", "Țăran").json()["username"] == "stefan.taran2"
    assert create(admin, "user", username="ales.eu").json()["username"] == "ales.eu"


def test_first_account_is_protected_by_the_api_and_the_database() -> None:
    admin = signed_in()
    create(admin, "admin")
    for change in ({"role": "user"}, {"is_active": False}):
        assert admin.patch("/api/v1/users/1", json=change).status_code == 409
    assert admin.patch("/api/v1/users/1", json={"first_name": "Alt"}).status_code == 200

    with database() as connection:
        for statement in ("UPDATE users SET role = 'user'", "UPDATE users SET is_active = 0"):
            with pytest.raises(sqlite3.IntegrityError):
                connection.execute(f"{statement} WHERE id = 1")


def test_user_role_can_sign_in_but_has_no_staff_access() -> None:
    member = signed_in(MEMBER)
    assert member.get("/api/v1/auth/me").json()["role"] == "user"
    assert signed_in().post(
        "/api/v1/feedback",
        json={"category": "idee", "subject": "Subiect", "message": "Un mesaj destul de lung."},
    ).status_code == 201

    with database() as connection:
        member_id = connection.execute("SELECT id FROM team_members LIMIT 1").fetchone()[0]
        recipients = connection.execute("SELECT DISTINCT user_id FROM notifications").fetchall()
    assert recipients == [(1,)]

    for method, path, body in (
        ("get", "/api/v1/notifications", None),
        ("post", "/api/v1/notifications/1/read", None),
        ("get", "/api/v1/feedback", None),
        ("get", "/api/v1/users", None),
        ("patch", f"/api/v1/team-members/{member_id}", {"bio": "x"}),
    ):
        assert member.request(method, path, json=body).status_code == 403, path
    assert member.post(
        "/api/v1/auth/password",
        json={"current_password": MEMBER[1], "new_password": "another-long-password"},
    ).status_code == 204


def test_migration_converts_existing_accounts(tmp_path: Path, monkeypatch) -> None:
    database_path = tmp_path / "accounts.sqlite3"
    monkeypatch.setattr(settings, "database_url", f"sqlite+aiosqlite:///{database_path.as_posix()}")
    config = Config(str(Path(__file__).resolve().parents[2] / "alembic.ini"))
    command.upgrade(config, "e5b2c8f4a917")

    insert = (
        "INSERT INTO users (id, username, username_key, password_hash, display_name, role,"
        " member_id, is_active, must_change_password) VALUES (?, ?, ?, 'h', ?, ?,"
        " (SELECT id FROM team_members WHERE name = ?), 1, 0)"
    )
    with closing(sqlite3.connect(database_path)) as connection, connection:
        connection.execute(insert, (2, "old", "old", "Vechi", "president", "Ster Briana-Alexandra"))

    with pytest.raises(RuntimeError):
        command.upgrade(config, "head")

    with closing(sqlite3.connect(database_path)) as connection, connection:
        connection.execute(insert, (1, "boss", "boss", "Popescu Ana Maria", "admin", None))
    command.upgrade(config, "head")

    with closing(sqlite3.connect(database_path)) as connection:
        rows = connection.execute(
            "SELECT code, username, first_name, last_name FROM users ORDER BY id"
        ).fetchall()
    assert rows == [
        ("user_1", "boss", "Ana Maria", "Popescu"),
        ("user_2", "old", "Briana-Alexandra", "Ster"),
    ]

    command.downgrade(config, "e5b2c8f4a917")
    command.upgrade(config, "head")
