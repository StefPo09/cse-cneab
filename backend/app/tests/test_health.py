import asyncio
import sqlite3

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.engine import make_url

from app.core.config import settings
from app.main import app


client = TestClient(app, client=("127.0.0.1", 5000))


ROLES = ("president", "vice_president", "vice_president", "vice_president", "secretary")
USERNAMES = ("president-test", "vice1-test", "vice2-test", "vice3-test", "secretary-test")
ACCOUNTS = (("admin-test", "admin-test-password-123", "admin"),) + tuple(
    (username, f"bex-test-password-{index}-long", role)
    for index, (username, role) in enumerate(zip(USERNAMES, ROLES), start=1)
)


@pytest.fixture(autouse=True)
def configure_test_auth(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "test-session-secret-key-that-is-long-enough")
    seed_accounts(ACCOUNTS)


@pytest.fixture
def login_client():
    def login(username: str = "admin-test", password: str = "admin-test-password-123"):
        authenticated = TestClient(app, client=("127.0.0.1", 5000))
        response = authenticated.post(
            "/api/v1/auth/login",
            json={"username": username, "password": password},
        )
        assert response.status_code == 200
        return authenticated

    return login


def test_health_endpoint() -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["database"] == "connected"

    readiness = client.get("/api/v1/health/ready")
    assert readiness.status_code == 200
    assert readiness.json()["database"] == "connected"

    liveness = client.get("/api/v1/health/live")
    assert liveness.status_code == 200
    assert liveness.json() == {"status": "ok"}


def test_auth_rejects_untrusted_origins_and_allows_logout() -> None:
    browser = TestClient(app, client=("127.0.0.1", 5000))
    payload = {
        "username": "admin-test",
        "password": "admin-test-password-123",
    }
    untrusted_origin = {"Origin": "https://untrusted.example"}

    rejected_login = browser.post(
        "/api/v1/auth/login",
        json=payload,
        headers=untrusted_origin,
    )
    assert rejected_login.status_code == 403
    assert "set-cookie" not in rejected_login.headers
    assert browser.post(
        "/api/v1/auth/logout",
        headers=untrusted_origin,
    ).status_code == 403

    logged_in = browser.post(
        "/api/v1/auth/login",
        json=payload,
        headers={"Origin": "http://localhost:3000"},
    )
    assert logged_in.status_code == 200
    assert browser.get("/api/v1/auth/me").status_code == 200

    logged_out = browser.post(
        "/api/v1/auth/logout",
        headers={"Origin": "http://localhost:3000"},
    )
    assert logged_out.status_code == 204
    assert browser.get("/api/v1/auth/me").status_code == 401


@pytest.mark.parametrize(
    ("username", "password", "expected_role"),
    (
        ("admin-test", "admin-test-password-123", "admin"),
        ("president-test", "bex-test-password-1-long", "president"),
        ("vice1-test", "bex-test-password-2-long", "vice_president"),
        ("vice2-test", "bex-test-password-3-long", "vice_president"),
        ("vice3-test", "bex-test-password-4-long", "vice_president"),
        ("secretary-test", "bex-test-password-5-long", "secretary"),
    ),
)
def test_all_six_accounts_can_login_and_logout(
    username: str,
    password: str,
    expected_role: str,
) -> None:
    browser = TestClient(app, client=("127.0.0.1", 5000))
    logged_in = browser.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert logged_in.status_code == 200
    assert logged_in.json()["role"] == expected_role
    assert browser.get("/api/v1/auth/me").json()["username"] == username

    logged_out = browser.post("/api/v1/auth/logout")
    assert logged_out.status_code == 204
    assert "cse_admin_session=" in logged_out.headers["set-cookie"]
    assert browser.get("/api/v1/auth/me").status_code == 401


def test_five_failed_attempts_warn_and_expired_window_resets(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from datetime import datetime, timedelta, timezone

    from app.api.v1.endpoints import auth as auth_endpoint

    frozen_now = datetime(2026, 1, 1, tzinfo=timezone.utc)
    monkeypatch.setattr(auth_endpoint, "_utc_now", lambda: frozen_now)
    browser = TestClient(app, client=("192.0.2.99", 5000))
    payload = {"username": "admin-test", "password": "wrong-password"}

    for attempt in range(1, 5):
        response = browser.post("/api/v1/auth/login", json=payload)
        assert response.status_code == 401
        if attempt == 4:
            assert response.headers["X-Login-Warning"] == "one-attempt-remaining"

    monkeypatch.setattr(
        auth_endpoint,
        "_utc_now",
        lambda: frozen_now + timedelta(minutes=15, seconds=1),
    )
    logged_in = browser.post(
        "/api/v1/auth/login",
        json={"username": "admin-test", "password": "admin-test-password-123"},
    )
    assert logged_in.status_code == 200


def test_team_member_crud(login_client) -> None:
    admin = login_client()
    created = admin.post(
        "/api/v1/team-members",
        json={"name": "Test Elev", "position": "Membru", "is_active": True},
    )

    assert created.status_code == 201
    member = created.json()

    listed = admin.get("/api/v1/team-members?active_only=true")
    assert listed.status_code == 200
    assert any(item["id"] == member["id"] for item in listed.json())

    deleted = admin.delete(f"/api/v1/team-members/{member['id']}")
    assert deleted.status_code == 204


def test_poll_create_and_vote(login_client) -> None:
    admin = login_client()
    created = admin.post(
        "/api/v1/polls",
        json={
            "question": "Care activitate preferi?",
            "status": "open",
            "options": [{"text": "Atelier"}, {"text": "Concurs"}],
        },
    )

    assert created.status_code == 201
    poll = created.json()
    option_id = poll["options"][0]["id"]

    from fastapi.testclient import TestClient

    voter = TestClient(app, client=("192.0.2.10", 5000))
    voted = voter.post(f"/api/v1/polls/{poll['id']}/options/{option_id}/vote")
    assert voted.status_code == 200
    assert next(
        option for option in voted.json()["options"] if option["id"] == option_id
    )["vote_count"] == 1
    assert voted.json()["voted_option_id"] == option_id
    admin_poll = next(
        item
        for item in admin.get("/api/v1/polls?limit=100").json()
        if item["id"] == poll["id"]
    )
    assert admin_poll["options"][0]["vote_count"] == 1

    deleted = admin.delete(f"/api/v1/polls/{poll['id']}")
    assert deleted.status_code == 204


def test_bex_roles_can_create_polls_and_view_vote_totals(login_client) -> None:
    from fastapi.testclient import TestClient

    admin = login_client()
    bex_accounts = (
        ("president-test", "bex-test-password-1-long"),
        ("vice1-test", "bex-test-password-2-long"),
        ("vice2-test", "bex-test-password-3-long"),
        ("vice3-test", "bex-test-password-4-long"),
        ("secretary-test", "bex-test-password-5-long"),
    )

    for index, (username, password) in enumerate(bex_accounts, start=1):
        manager = login_client(username, password)
        created = manager.post(
            "/api/v1/polls",
            json={
                "question": f"Sondaj BEx {index}",
                "status": "open",
                "options": [{"text": "Da"}, {"text": "Nu"}],
            },
        )
        assert created.status_code == 201
        poll = created.json()
        selected_option = poll["options"][0]["id"]
        assert manager.post(
            "/api/v1/documents",
            json={
                "title": "Document nepermis",
                "category": "Test",
                "file_url": "https://example.org/document.pdf",
            },
        ).status_code == 403

        voter = TestClient(app, client=(f"203.0.113.{index}", 5000))
        voted = voter.post(
            f"/api/v1/polls/{poll['id']}/options/{selected_option}/vote"
        )
        assert voted.status_code == 200

        visible_poll = next(
            item
            for item in manager.get("/api/v1/polls?limit=100").json()
            if item["id"] == poll["id"]
        )
        assert visible_poll["options"][0]["vote_count"] == 1

        updated = manager.patch(
            f"/api/v1/polls/{poll['id']}",
            json={"question": f"Sondaj BEx {index}, modificat"},
        )
        assert updated.status_code == 200
        assert updated.json()["options"][0]["vote_count"] == 1
        # Deleting takes the votes with it.
        assert manager.delete(f"/api/v1/polls/{poll['id']}").status_code == 204
        assert admin.get(f"/api/v1/polls/{poll['id']}").status_code == 404


def test_poll_allows_one_vote_per_ip_and_hides_scheduled_polls(login_client) -> None:
    from fastapi.testclient import TestClient

    admin = login_client()
    created = admin.post(
        "/api/v1/polls",
        json={
            "question": "Sondaj cu vot unic",
            "status": "open",
            "options": [{"text": "Da"}, {"text": "Nu"}],
        },
    )
    assert created.status_code == 201
    poll = created.json()
    option_id = poll["options"][0]["id"]

    csrf_attempt = TestClient(app).post(
        f"/api/v1/polls/{poll['id']}/options/{option_id}/vote",
        headers={"Origin": "https://untrusted.example"},
    )
    assert csrf_attempt.status_code == 403

    first_browser = TestClient(app, client=("192.0.2.20", 5000), headers={"user-agent": "Firefox-Test"})
    first_vote = first_browser.post(
        f"/api/v1/polls/{poll['id']}/options/{option_id}/vote"
    )
    assert first_vote.status_code == 200
    assert first_vote.json()["has_voted"] is True
    assert first_vote.json()["voted_option_id"] == option_id
    assert next(
        option for option in first_vote.json()["options"] if option["id"] == option_id
    )["vote_count"] == 1

    second_browser = TestClient(app, client=("192.0.2.20", 5001), headers={"user-agent": "Chrome-Test"})
    assert second_browser.post(
        f"/api/v1/polls/{poll['id']}/options/{option_id}/vote"
    ).status_code == 409

    different_ip_browser = TestClient(app, client=("198.51.100.20", 5000))
    different_ip_polls = different_ip_browser.get("/api/v1/polls").json()
    different_ip_poll = next(
        item for item in different_ip_polls if item["id"] == poll["id"]
    )
    assert different_ip_poll["has_voted"] is False
    assert different_ip_poll["voted_option_id"] is None
    second_vote = different_ip_browser.post(
        f"/api/v1/polls/{poll['id']}/options/{option_id}/vote"
    )
    assert second_vote.status_code == 200
    assert second_vote.json()["voted_option_id"] == option_id
    assert next(
        option for option in second_vote.json()["options"] if option["id"] == option_id
    )["vote_count"] == 2
    first_browser_polls = first_browser.get("/api/v1/polls").json()
    assert next(item for item in first_browser_polls if item["id"] == poll["id"])[
        "has_voted"
    ] is True

    scheduled = admin.post(
        "/api/v1/polls",
        json={
            "question": "Sondaj programat",
            "status": "open",
            "opens_at": "2099-01-01T00:00:00Z",
            "options": [{"text": "Mai târziu"}, {"text": "Acum"}],
        },
    )
    assert scheduled.status_code == 201
    assert scheduled.json()["id"] not in {
        item["id"] for item in different_ip_browser.get("/api/v1/polls").json()
    }
    assert different_ip_browser.post(
        f"/api/v1/polls/{scheduled.json()['id']}/options/"
        f"{scheduled.json()['options'][0]['id']}/vote"
    ).status_code == 409

    expired = admin.post(
        "/api/v1/polls",
        json={
            "question": "Sondaj închis automat",
            "status": "open",
            "closes_at": "2000-01-01T00:00:00Z",
            "options": [{"text": "Prima opțiune"}, {"text": "A doua opțiune"}],
        },
    )
    assert expired.status_code == 201
    expired_poll = expired.json()
    assert expired_poll["closes_at"] is not None
    assert expired_poll["id"] not in {
        item["id"] for item in different_ip_browser.get("/api/v1/polls").json()
    }
    assert different_ip_browser.post(
        f"/api/v1/polls/{expired_poll['id']}/options/"
        f"{expired_poll['options'][0]['id']}/vote"
    ).status_code == 409

    assert admin.delete(f"/api/v1/polls/{poll['id']}").status_code == 204
    assert admin.delete(f"/api/v1/polls/{scheduled.json()['id']}").status_code == 204
    assert admin.delete(f"/api/v1/polls/{expired_poll['id']}").status_code == 204


def test_feedback_submission(login_client) -> None:
    response = client.post(
        "/api/v1/feedback",
        json={
            "name": "Elev Test",
            "email": "elev@example.com",
            "category": "activitati",
            "message": "Aș vrea să propun o activitate pentru colegi.",
        },
    )

    assert response.status_code == 201
    assert response.json()["status"] == "new"
    assert response.json()["category"] == "activitati"
    assert client.get(f"/api/v1/feedback/{response.json()['id']}").status_code == 401

    president = login_client("president-test", "bex-test-password-1-long")
    rejected = president.patch(
        f"/api/v1/feedback/{response.json()['id']}",
        json={"status": "rejected"},
    )
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "rejected"

    admin = login_client()
    deleted = admin.delete(f"/api/v1/feedback/{response.json()['id']}")
    assert deleted.status_code == 204


def test_feedback_rate_limit_stores_only_a_hash_and_expires(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from datetime import datetime, timedelta, timezone

    from app.core import message_limits

    frozen_now = datetime(2026, 1, 1, tzinfo=timezone.utc)
    monkeypatch.setattr(message_limits, "_utc_now", lambda: frozen_now)
    browser = TestClient(app, client=("192.0.2.55", 5000))
    payload = {"category": "propunere", "message": "O idee pentru școală."}

    def send_as_new_browser():
        # Without its cookie every request is a new browser, so only the
        # address limit applies.
        browser.cookies.clear()
        return browser.post("/api/v1/feedback", json=payload)

    for _ in range(5):
        assert send_as_new_browser().status_code == 201

    blocked = send_as_new_browser()
    assert blocked.status_code == 429
    assert blocked.headers["retry-after"] == "900"
    assert send_as_new_browser().status_code == 429

    database_path = make_url(settings.database_url).database
    assert database_path is not None
    with sqlite3.connect(database_path) as connection:
        stored_hash = connection.execute(
            "SELECT client_ip_hash FROM feedback_rate_limits"
        ).fetchone()[0]
    assert stored_hash != "192.0.2.55"
    assert len(stored_hash) == 64

    monkeypatch.setattr(
        message_limits,
        "_utc_now",
        lambda: frozen_now + timedelta(minutes=16),
    )
    assert send_as_new_browser().status_code == 201


def test_feedback_daily_limit_is_shared_by_ideas_and_complaints(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from datetime import datetime

    from app.core import message_limits

    now = datetime(2026, 3, 10, 22, 0)
    monkeypatch.setattr(message_limits, "romanian_now", lambda: now)
    addresses = iter(range(1, 100))

    def send(cookie, payload):
        # A new address each time, so only the browser limit applies.
        sender = TestClient(app, client=(f"198.51.100.{next(addresses)}", 5000))
        if cookie:
            sender.cookies.set("cse_browser_id", cookie)
        response = sender.post("/api/v1/feedback", json=payload)
        return response, cookie or sender.cookies.get("cse_browser_id")

    idea = {"category": "propunere", "message": "O idee pentru școală."}
    complaint = {
        "category": "sesizare",
        "name": "Elev Sesizare",
        "email": "elev@example.com",
        "message": "Situație care trebuie analizată.",
    }

    first, cookie = send(None, idea)
    assert first.status_code == 201
    # A message that fails validation does not count.
    assert send(cookie, {"category": "sesizare", "message": "Fără date de contact."})[0].status_code == 422
    for payload in (complaint, idea, complaint, idea):
        assert send(cookie, payload)[0].status_code == 201

    for payload in (idea, complaint):
        blocked, _ = send(cookie, payload)
        assert blocked.status_code == 429
        assert "5 mesaje pe zi" in blocked.json()["detail"]
        assert blocked.headers["retry-after"] == "7200"

    # Another browser is not affected.
    assert send(None, idea)[0].status_code == 201

    database_path = make_url(settings.database_url).database
    assert database_path is not None
    with sqlite3.connect(database_path) as connection:
        rows = connection.execute(
            "SELECT browser_hash, submissions FROM feedback_daily_limits ORDER BY submissions"
        ).fetchall()
    assert [count for _, count in rows] == [1, 5]
    assert all(len(stored) == 64 and stored not in cookie for stored, _ in rows)

    # Romanian midnight starts a new day and removes the old counts.
    now = datetime(2026, 3, 11, 0, 0)
    assert send(cookie, idea)[0].status_code == 201
    with sqlite3.connect(database_path) as connection:
        assert connection.execute(
            "SELECT day, submissions FROM feedback_daily_limits"
        ).fetchall() == [("2026-03-11", 1)]


def test_complaints_require_contact_and_are_managed_separately(login_client) -> None:
    invalid = client.post(
        "/api/v1/feedback",
        json={
            "category": "sesizare",
            "message": "Situație care trebuie analizată.",
        },
    )
    assert invalid.status_code == 422

    missing_contact = client.post(
        "/api/v1/feedback",
        json={
            "name": "Elev Sesizare",
            "category": "sesizare",
            "message": "Situație care trebuie analizată.",
        },
    )
    assert missing_contact.status_code == 422

    missing_name = client.post(
        "/api/v1/feedback",
        json={
            "email": "elev@example.com",
            "category": "sesizare",
            "message": "Situație care trebuie analizată.",
        },
    )
    assert missing_name.status_code == 422

    submitted = client.post(
        "/api/v1/feedback",
        json={
            "name": "Elev Sesizare",
            "phone": "+40 721 234 567",
            "category": "sesizare",
            "message": "Situație care trebuie analizată.",
        },
    )
    assert submitted.status_code == 201
    assert submitted.json()["phone"] == "+40 721 234 567"
    assert submitted.json()["email"] is None
    assert client.get("/api/v1/feedback").status_code == 401
    assert client.get(f"/api/v1/feedback/{submitted.json()['id']}").status_code == 401

    president = login_client("president-test", "bex-test-password-1-long")
    admin = login_client()
    listed = president.get("/api/v1/feedback?category=sesizare")
    complaint = next(item for item in listed.json() if item["id"] == submitted.json()["id"])
    assert listed.status_code == 200
    assert complaint["name"] == "Elev Sesizare"
    assert complaint["phone"] == "+40 721 234 567"
    assert complaint["category"] == "sesizare"

    notification = next(
        item
        for item in president.get("/api/v1/notifications").json()
        if item["title"] == "IMPORTANTĂ · Sesizare nouă"
    )
    assert notification["priority"] == "important"
    assert notification["href"] == "/admin#sesizari"
    assert any(
        item["title"] == "IMPORTANTĂ · Sesizare nouă"
        and item["priority"] == "important"
        for item in admin.get("/api/v1/notifications").json()
    )

    updated = president.patch(
        f"/api/v1/feedback/{submitted.json()['id']}",
        json={"status": "reviewed"},
    )
    assert updated.status_code == 200
    assert updated.json()["status"] == "reviewed"
    assert admin.delete(f"/api/v1/feedback/{submitted.json()['id']}").status_code == 204


def test_documents_are_public_only_when_enabled(login_client) -> None:
    admin = login_client()
    public = admin.post(
        "/api/v1/documents",
        json={
            "title": "Regulament public",
            "category": "Regulamente",
            "file_url": "https://example.org/regulament.pdf",
            "file_name": "regulament.pdf",
            "is_public": True,
        },
    )
    private = admin.post(
        "/api/v1/documents",
        json={
            "title": "Document intern",
            "category": "Intern",
            "file_url": "https://example.org/intern.pdf",
            "is_public": False,
        },
    )
    assert public.status_code == 201
    assert private.status_code == 201

    assert [item["id"] for item in client.get("/api/v1/documents").json()] == [
        public.json()["id"]
    ]
    assert [
        item["id"]
        for item in client.get("/api/v1/documents?public_only=false").json()
    ] == [public.json()["id"]]
    assert len(admin.get("/api/v1/documents?public_only=false").json()) == 2
    assert (
        admin.post(
            "/api/v1/documents",
            json={
                "title": "Link invalid",
                "category": "Test",
                "file_url": "javascript:alert(1)",
            },
        ).status_code
        == 422
    )
    assert admin.delete(f"/api/v1/documents/{public.json()['id']}").status_code == 204
    assert admin.delete(f"/api/v1/documents/{private.json()['id']}").status_code == 204


def test_bex_members_are_listed_in_requested_order() -> None:
    response = client.get("/api/v1/team-members?active_only=true")

    assert response.status_code == 200
    assert [(member["name"], member["position"]) for member in response.json()] == [
        ("Munteanu Iustinian", "Președinte"),
        ("Ster Briana-Alexandra", "Vicepreședinte"),
        ("Hărdălău Mihai-Darius", "Vicepreședinte"),
        ("Udrea Matei", "Vicepreședinte"),
        ("Briciu Alessia-Gabriela", "Secretar Executiv"),
    ]
    assert all(member["photo_url"] is None for member in response.json())

    profile = client.get(f"/api/v1/team-members/{response.json()[0]['id']}")
    assert profile.status_code == 200
    assert profile.json()["name"] == "Munteanu Iustinian"
    assert profile.json()["position"] == "Președinte"


def test_published_events_can_be_listed(login_client) -> None:
    admin = login_client()
    created = admin.post(
        "/api/v1/events",
        json={
            "title": "Activitate de test",
            "slug": "activitate-de-test",
            "description": "Descriere pentru test.",
            "location": "Brașov",
            "starts_at": "2035-05-10T10:00:00",
            "status": "published",
        },
    )

    assert created.status_code == 201
    event_id = created.json()["id"]

    listed = admin.get("/api/v1/events?status=published")
    assert listed.status_code == 200
    assert any(event["id"] == event_id for event in listed.json())
    public_event = client.get("/api/v1/events/by-slug/activitate-de-test")
    assert public_event.status_code == 200
    assert public_event.json()["title"] == "Activitate de test"
    assert public_event.json()["slug"] == "activitate-de-test"

    deleted = admin.delete(f"/api/v1/events/{event_id}")
    assert deleted.status_code == 204

    draft = admin.post(
        "/api/v1/events",
        json={
            "title": "Eveniment nepublicat",
            "slug": "eveniment-nepublicat",
            "description": "Nu trebuie afișat public.",
            "starts_at": "2035-05-10T10:00:00",
            "status": "draft",
        },
    )
    assert draft.status_code == 201
    assert client.get("/api/v1/events/by-slug/eveniment-nepublicat").status_code == 404
    assert admin.delete(f"/api/v1/events/{draft.json()['id']}").status_code == 204


def test_impact_posts_are_public_only_when_published(login_client) -> None:
    admin = login_client()
    created = admin.post(
        "/api/v1/posts",
        json={
            "title": "Rezultat de test",
            "slug": "rezultat-de-test",
            "excerpt": "Un proiect realizat.",
            "content": "Descrierea rezultatului.",
            "post_type": "impact",
            "status": "published",
        },
    )

    assert created.status_code == 201
    assert created.json()["post_type"] == "impact"
    listed = client.get("/api/v1/posts?type=impact")
    assert listed.status_code == 200
    assert [post["id"] for post in listed.json()] == [created.json()["id"]]
    assert client.get("/api/v1/posts?type=news").json() == []
    assert client.get(
        "/api/v1/posts/by-slug/rezultat-de-test?type=impact"
    ).status_code == 200
    assert client.get(
        "/api/v1/posts/by-slug/rezultat-de-test?type=news"
    ).status_code == 404

    draft = admin.post(
        "/api/v1/posts",
        json={
            "title": "Rezultat în ciornă",
            "slug": "rezultat-in-ciorna",
            "content": "Nu trebuie afișat public.",
            "post_type": "impact",
            "status": "draft",
        },
    )
    assert draft.status_code == 201
    assert [
        post["id"]
        for post in client.get("/api/v1/posts?type=impact").json()
    ] == [created.json()["id"]]
    assert client.get(
        "/api/v1/posts/by-slug/rezultat-in-ciorna?type=impact"
    ).status_code == 404

    assert admin.delete(f"/api/v1/posts/{created.json()['id']}").status_code == 204
    assert admin.delete(f"/api/v1/posts/{draft.json()['id']}").status_code == 204


def test_role_permissions_and_staff_notifications(login_client) -> None:
    anonymous = client.post(
        "/api/v1/events",
        json={
            "title": "Nepermis",
            "slug": "nepermis",
            "description": "Nu trebuie creat.",
            "starts_at": "2035-05-10T10:00:00",
        },
    )
    assert anonymous.status_code == 401
    assert client.post(
        "/api/v1/posts",
        json={
            "title": "Articol neautorizat",
            "slug": "articol-neautorizat",
            "content": "Nu trebuie creat.",
        },
    ).status_code == 401

    president = login_client("president-test", "bex-test-password-1-long")
    secretary = login_client("secretary-test", "bex-test-password-5-long")
    vice_president = login_client("vice1-test", "bex-test-password-2-long")
    admin = login_client()

    event_payload = {
        "title": "Eveniment BEx",
        "slug": "eveniment-bex",
        "description": "Activitate pentru elevi.",
        "starts_at": "2035-05-10T10:00:00",
    }
    created_events = []
    created_by_president = president.post("/api/v1/events", json=event_payload)
    assert created_by_president.status_code == 201
    created_events.append(created_by_president.json())
    event_payload["slug"] = "eveniment-secretar"
    created_by_secretary = secretary.post("/api/v1/events", json=event_payload)
    assert created_by_secretary.status_code == 201
    created_events.append(created_by_secretary.json())
    event_payload["slug"] = "eveniment-vice"
    assert vice_president.post("/api/v1/events", json=event_payload).status_code == 403

    members = client.get("/api/v1/team-members?active_only=true").json()
    president_member = members[0]
    vice_member = members[1]
    assert president_member["name"] == "Munteanu Iustinian"
    assert vice_member["name"] == "Ster Briana-Alexandra"
    original_profile = {
        key: president_member[key]
        for key in (
            "bio",
            "responsibilities",
            "projects",
            "achievements",
            "contact_email",
            "contact_url",
        )
    }
    original_presentation = president.get("/api/v1/team-presentation").json()
    cross_origin_update = president.patch(
        f"/api/v1/team-members/{president_member['id']}",
        json={"bio": "Cerere cu origine neautorizată."},
        headers={"Origin": "https://example.invalid"},
    )
    assert cross_origin_update.status_code == 403

    own_bio = president.patch(
        f"/api/v1/team-members/{president_member['id']}",
        json={
            "bio": "Biografia actualizată.",
            "responsibilities": ["Coordonarea echipei"],
            "projects": ["Săptămâna voluntariatului"],
            "achievements": ["Am organizat primul atelier"],
            "contact_email": "presedinte@example.com",
            "contact_url": "https://example.test/contact",
        },
    )
    assert own_bio.status_code == 200
    assert own_bio.json()["responsibilities"] == ["Coordonarea echipei"]
    assert own_bio.json()["projects"] == ["Săptămâna voluntariatului"]
    assert own_bio.json()["achievements"] == ["Am organizat primul atelier"]
    assert own_bio.json()["contact_email"] == "presedinte@example.com"
    assert own_bio.json()["contact_url"] == "https://example.test/contact"
    public_profile = client.get(f"/api/v1/team-members/{president_member['id']}")
    assert public_profile.status_code == 200
    assert public_profile.json()["contact_email"] == "presedinte@example.com"
    assert president.patch(
        f"/api/v1/team-members/{president_member['id']}",
        json={"contact_url": "http://example.test/contact"},
    ).status_code == 422
    assert president.patch(
        f"/api/v1/team-members/{president_member['id']}",
        json={"contact_url": "https://user:password@example.test/contact"},
    ).status_code == 422
    other_bio = president.patch(
        f"/api/v1/team-members/{vice_member['id']}",
        json={"responsibilities": ["Nu poate fi modificată."]},
    )
    assert other_bio.status_code == 403

    updated_presentation = president.put(
        "/api/v1/team-presentation",
        json={
            "title": "Prezentare actualizată",
            "description": "Text introductiv.",
        },
    )
    assert updated_presentation.status_code == 200
    assert vice_president.put(
        "/api/v1/team-presentation",
        json={"title": "Interzis", "description": "Interzis."},
    ).status_code == 403

    submitted = client.post(
        "/api/v1/feedback",
        json={
            "category": "propunere",
            "message": "Propunere pentru o activitate.",
        },
    )
    assert submitted.status_code == 201
    assert client.get("/api/v1/feedback").status_code == 401
    assert client.get("/api/v1/notifications").status_code == 401
    notifications = president.get("/api/v1/notifications")
    assert notifications.status_code == 200
    president_notification = next(
        item for item in notifications.json() if item["title"] == "Idee nouă"
    )
    vice_notifications = vice_president.get("/api/v1/notifications").json()
    vice_notification = next(
        item for item in vice_notifications if item["title"] == "Idee nouă"
    )
    assert president_notification["priority"] == "normal"
    assert president_notification["href"] == "/admin#propuneri"
    assert president.post(
        f"/api/v1/notifications/{president_notification['id']}/read"
    ).status_code == 200
    assert vice_president.post(
        f"/api/v1/notifications/{president_notification['id']}/read"
    ).status_code == 404
    assert vice_notification["read_at"] is None

    draft_post = admin.post(
        "/api/v1/posts",
        json={
            "title": "Ciornă privată",
            "slug": "ciorna-privata",
            "content": "Conținut pentru test.",
            "status": "draft",
        },
    )
    assert draft_post.status_code == 201
    assert client.get("/api/v1/posts?status=draft").json() == []
    assert client.get(f"/api/v1/posts/{draft_post.json()['id']}").status_code == 404
    assert client.get("/api/v1/posts/by-slug/ciorna-privata").status_code == 404
    assert admin.get(f"/api/v1/posts/{draft_post.json()['id']}").status_code == 200
    assert admin.delete(f"/api/v1/posts/{draft_post.json()['id']}").status_code == 204

    published_post = admin.post(
        "/api/v1/posts",
        json={
            "title": "Noutate publică",
            "slug": "noutate-publica",
            "excerpt": "Un rezumat pentru comunitate.",
            "content": "Conținutul articolului.",
            "status": "published",
            "cover_image_url": "https://example.org/noutate.jpg",
            "published_at": "2035-05-10T10:00:00",
        },
    )
    assert published_post.status_code == 201
    public_article = client.get("/api/v1/posts/by-slug/noutate-publica")
    assert public_article.status_code == 200
    assert public_article.json()["cover_image_url"] == "https://example.org/noutate.jpg"
    assert public_article.json()["published_at"] == "2035-05-10T10:00:00"
    assert admin.delete(f"/api/v1/posts/{published_post.json()['id']}").status_code == 204

    for event in created_events:
        assert admin.delete(f"/api/v1/events/{event['id']}").status_code == 204
    assert admin.patch(
        f"/api/v1/team-members/{president_member['id']}",
        json=original_profile,
    ).status_code == 200
    assert admin.put(
        "/api/v1/team-presentation",
        json={
            "title": original_presentation["title"],
            "description": original_presentation["description"],
        },
    ).status_code == 200
    assert admin.delete(f"/api/v1/feedback/{submitted.json()['id']}").status_code == 204


def test_feedback_and_event_notifications_queue_email(
    login_client,
    seed_accounts,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core import email
    from app.core.email_queue import process_due_emails
    from app.core.db import engine

    addresses = ["admin@example.test"] + [
        f"bex{index}@example.test" for index in range(1, 6)
    ]
    seed_accounts(
        ACCOUNTS,
        emails={account[0]: address for account, address in zip(ACCOUNTS, addresses)},
    )

    def capture_email(recipient: str, *, subject: str, message: str) -> None:
        scheduled.append((recipient, subject, message))

    monkeypatch.setattr(email, "send_email", capture_email)
    monkeypatch.setattr(email, "configuration_problem", lambda: None)

    def send_queued() -> list[tuple[str, str, str]]:
        async def run() -> None:
            try:
                await process_due_emails()
            finally:
                await engine.dispose()

        scheduled.clear()
        asyncio.run(run())
        return list(scheduled)

    scheduled: list[tuple[str, str, str]] = []

    feedback = client.post(
        "/api/v1/feedback",
        json={"category": "propunere", "message": "O propunere nouă."},
    )
    assert feedback.status_code == 201
    sent = send_queued()
    assert [message[0] for message in sent] == addresses
    assert "Idee nouă" in sent[0][1]
    assert "/admin/login" in sent[0][2] and "O propunere nouă." in sent[0][2]

    complaint = client.post(
        "/api/v1/feedback",
        json={
            "name": "Elev Sesizare",
            "email": "elev@example.com",
            "phone": "0721234567",
            "category": "sesizare",
            "message": "Detalii confidențiale ale sesizării.",
        },
    )
    assert complaint.status_code == 201
    sent = send_queued()
    assert [message[0] for message in sent] == addresses
    assert sent[0][1].startswith("[Important]")
    # Complaints are e-mailed in full, including how to reach the student.
    for text in ("Detalii confidențiale ale sesizării.", "Elev Sesizare", "elev@example.com", "0721234567"):
        assert text in sent[0][2]
    assert "Detalii confidențiale" not in sent[0][1]

    admin = login_client()
    event = admin.post(
        "/api/v1/events",
        json={
            "title": "Eveniment notificat",
            "slug": "eveniment-notificat",
            "description": "Eveniment creat pentru verificare.",
            "starts_at": "2035-05-10T10:00:00",
        },
    )
    assert event.status_code == 201
    sent = send_queued()
    assert [message[0] for message in sent] == addresses
    assert "Eveniment nou" in sent[0][1]
    assert "Eveniment creat pentru verificare." in sent[0][2]
    assert "10.05.2035 10:00" in sent[0][2]

    assert admin.delete(f"/api/v1/events/{event.json()['id']}").status_code == 204
    assert admin.delete(f"/api/v1/feedback/{feedback.json()['id']}").status_code == 204
    assert admin.delete(f"/api/v1/feedback/{complaint.json()['id']}").status_code == 204


def test_anonymous_public_reads_hide_unpublished_content() -> None:
    """The exact requests the website's server renderer makes, without a session."""
    import os
    import sqlite3

    database = os.environ["DATABASE_URL"].split("///", 1)[1]
    connection = sqlite3.connect(database)
    with connection:
        connection.execute(
            "INSERT INTO posts (title, slug, content, post_type, status) VALUES"
            " ('Ciorna ascunsa', 'ssr-ciorna', 'x', 'news', 'draft'),"
            " ('Arhiva ascunsa', 'ssr-arhiva', 'x', 'impact', 'archived')"
        )
        connection.execute(
            "INSERT INTO events (title, slug, description, starts_at, status) VALUES"
            " ('Ciorna ascunsa', 'ssr-eveniment', 'x', '2099-01-01 10:00:00', 'draft')"
        )
        connection.execute(
            "INSERT INTO documents (title, category, file_url, is_public) VALUES"
            " ('Document ascuns', 'x', 'https://example.com/a.pdf', 0)"
        )
        connection.execute(
            "INSERT INTO team_members (name, position, display_order, is_active) VALUES"
            " ('Membru ascuns', 'x', -1, 0)"
        )
    connection.close()

    client = TestClient(app)
    for path in (
        "/api/v1/posts/feed?type=news",
        "/api/v1/posts/feed?type=news&active=true&limit=3",
        "/api/v1/posts/feed?type=impact",
        "/api/v1/events/feed?when=upcoming",
        "/api/v1/events/feed?when=past",
        "/api/v1/documents/feed",
        "/api/v1/posts?status=published&type=news&limit=100",
        "/api/v1/posts?status=published&type=impact&limit=100",
        "/api/v1/events?limit=100",
        "/api/v1/documents?public_only=true&limit=100",
        "/api/v1/team-members?active_only=true&limit=12",
    ):
        response = client.get(path)
        assert response.status_code == 200, path
        assert "ascuns" not in response.text, path


def test_poll_times_keep_their_zone_through_an_edit(login_client) -> None:
    admin = login_client()
    created = admin.post(
        "/api/v1/polls",
        json={
            "question": "Poll times?",
            "opens_at": "2035-01-01T08:00:00.000Z",
            "closes_at": "2035-01-01T12:00:00+02:00",
            "options": [{"text": "Yes"}, {"text": "No"}],
        },
    ).json()

    stored = admin.get(f"/api/v1/polls/{created['id']}").json()
    assert stored["opens_at"] == "2035-01-01T08:00:00Z"
    # Sent with an offset, which SQLite would drop if it were not converted first.
    assert stored["closes_at"] == "2035-01-01T10:00:00Z"

    saved = admin.patch(
        f"/api/v1/polls/{created['id']}",
        json={"opens_at": stored["opens_at"], "closes_at": stored["closes_at"]},
    ).json()
    assert (saved["opens_at"], saved["closes_at"]) == (stored["opens_at"], stored["closes_at"])
    assert admin.delete(f"/api/v1/polls/{created['id']}").status_code == 204
