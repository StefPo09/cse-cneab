"""Which API answers a browser may keep (reference/public-caching.md)."""

from uuid import uuid4

from fastapi.testclient import TestClient
import pytest

from app.core.config import settings
from app.main import app

SHARED = "private, max-age=60"
ORIGIN = "http://localhost:3000"
PASSWORD = "Parola-de-test-123"


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, seed_accounts):
    monkeypatch.setattr(settings, "auth_secret_key", "k" * 48)
    seed_accounts([("admin", PASSWORD, "admin")])
    with TestClient(app, client=("127.0.0.1", 5000)) as test_client:
        # The first answer to a new browser sets its identifier cookie.
        test_client.get("/api/v1/posts")
        yield test_client


def sign_in(client: TestClient) -> None:
    response = client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": PASSWORD},
        headers={"Origin": ORIGIN},
    )
    assert response.status_code == 200


@pytest.mark.parametrize(
    "path",
    [
        "posts", "events", "documents", "posts/feed", "events/feed", "documents/feed",
        "team-members", "team-presentation", "faq",
    ],
    ids=["news", "events", "documents", "news-feed", "events-feed", "documents-feed", "team", "presentation", "faq"],
)
def test_public_content_may_be_kept_briefly_by_the_visitor(client: TestClient, path: str) -> None:
    response = client.get(f"/api/v1/{path}")

    assert response.status_code == 200
    assert response.headers["cache-control"] == SHARED
    assert "Cookie" in response.headers["vary"]


@pytest.mark.parametrize(
    "path",
    [
        "posts", "events", "documents?public_only=false", "posts/feed", "events/feed",
        "documents/feed", "team-members", "team-presentation", "faq?public_only=false",
    ],
    ids=["news", "events", "documents", "news-feed", "events-feed", "documents-feed", "team", "presentation", "faq"],
)
def test_signed_in_staff_never_receive_a_cacheable_answer(client: TestClient, path: str) -> None:
    sign_in(client)

    assert client.get(f"/api/v1/{path}").headers["cache-control"] == "no-store"


def test_session_accounts_votes_and_health_are_never_cached(client: TestClient) -> None:
    for path in ("polls", "search?q=test", "health", "auth/me", "users", "feedback", "notifications"):
        assert client.get(f"/api/v1/{path}").headers["cache-control"] == "no-store", path
    vote = client.post("/api/v1/polls/999999/options/1/vote", headers={"Origin": ORIGIN})
    assert vote.headers["cache-control"] == "no-store"


def test_missing_content_and_writes_are_not_cached(client: TestClient) -> None:
    missing = client.get(f"/api/v1/posts/by-slug/lipsa-{uuid4().hex}")
    assert missing.status_code == 404
    assert missing.headers["cache-control"] == "no-store"

    refused = client.post("/api/v1/posts", json={}, headers={"Origin": ORIGIN})
    assert refused.headers["cache-control"] == "no-store"


def test_an_answer_that_sets_a_cookie_is_not_cached(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "k" * 48)
    with TestClient(app) as new_browser:
        response = new_browser.get("/api/v1/posts")

    assert "set-cookie" in response.headers
    assert response.headers["cache-control"] == "no-store"


def test_api_answers_are_never_sniffed_for_another_type() -> None:
    client = TestClient(app)
    for path in ("/api/v1/faq", "/api/v1/auth/me", "/api/v1/nothing-here"):
        assert client.get(path).headers["X-Content-Type-Options"] == "nosniff"
