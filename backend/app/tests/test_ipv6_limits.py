"""One IPv6 /64 counts as one address for votes and public messages."""

from fastapi.testclient import TestClient
import pytest

from app.core.config import settings
from app.main import app

ADMIN = ("admin-block", "admin-block-password", "admin")


def client(address: str) -> TestClient:
    return TestClient(app, client=(address, 5000))


@pytest.fixture(autouse=True)
def accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "ipv6-tests-secret-key-at-least-32-chars")
    seed_accounts((ADMIN,))


def test_one_block_has_one_vote() -> None:
    admin = client("198.51.100.20")
    assert admin.post("/api/v1/auth/login", json={"username": ADMIN[0], "password": ADMIN[1]}).status_code == 200
    created = admin.post("/api/v1/polls", json={
        "question": "Un singur vot pe bloc?", "status": "open",
        "options": [{"text": "Da"}, {"text": "Nu"}],
    })
    assert created.status_code == 201
    poll = created.json()
    url = f"/api/v1/polls/{poll['id']}/options/{poll['options'][0]['id']}/vote"
    try:
        assert client("2001:db8:7:7::1").post(url).status_code == 200
        assert client("2001:db8:7:7:ffff::2").post(url).status_code == 409
        assert client("2001:db8:7:8::1").post(url).status_code == 200
    finally:
        assert admin.delete(f"/api/v1/polls/{poll['id']}").status_code == 204


def test_one_block_shares_the_message_limit() -> None:
    def send(address: str) -> int:
        # A new browser each time, so only the address limit applies.
        return client(address).post(
            "/api/v1/feedback", json={"category": "general", "message": "Mesaj."}
        ).status_code

    statuses = [send(f"2001:db8:9:9::{number:x}") for number in range(1, 7)]

    assert statuses == [201] * 5 + [429]
    assert send("2001:db8:9:a::1") == 201
