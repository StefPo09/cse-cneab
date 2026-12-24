from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_team_member_crud() -> None:
    created = client.post(
        "/api/v1/team-members",
        json={"name": "Test Elev", "position": "Membru", "is_active": True},
    )

    assert created.status_code == 201
    member = created.json()

    listed = client.get("/api/v1/team-members?active_only=true")
    assert listed.status_code == 200
    assert any(item["id"] == member["id"] for item in listed.json())

    deleted = client.delete(f"/api/v1/team-members/{member['id']}")
    assert deleted.status_code == 204


def test_poll_create_and_vote() -> None:
    created = client.post(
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

    voted = client.post(f"/api/v1/polls/{poll['id']}/options/{option_id}/vote")
    assert voted.status_code == 200
    assert voted.json()["options"][0]["vote_count"] == 1

    deleted = client.delete(f"/api/v1/polls/{poll['id']}")
    assert deleted.status_code == 204


def test_feedback_submission() -> None:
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

    deleted = client.delete(f"/api/v1/feedback/{response.json()['id']}")
    assert deleted.status_code == 204


def test_bex_members_are_listed_in_requested_order() -> None:
    response = client.get("/api/v1/team-members?active_only=true")

    assert response.status_code == 200
    assert [(member["name"], member["position"]) for member in response.json()] == [
        ("Munteanu Iustinian", "Președinte"),
        ("Ster Briana", "Vicepreședinte"),
        ("Hardalau Darius", "Vicepreședinte"),
        ("Udrea Matei", "Vicepreședinte"),
        ("Briciu Alessia", "Secretar Executiv"),
    ]
    assert all(member["photo_url"] is None for member in response.json())

    profile = client.get(f"/api/v1/team-members/{response.json()[0]['id']}")
    assert profile.status_code == 200
    assert profile.json()["name"] == "Munteanu Iustinian"
    assert profile.json()["position"] == "Președinte"


def test_published_events_can_be_listed() -> None:
    created = client.post(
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

    listed = client.get("/api/v1/events?status=published")
    assert listed.status_code == 200
    assert any(event["id"] == event_id for event in listed.json())

    deleted = client.delete(f"/api/v1/events/{event_id}")
    assert deleted.status_code == 204
