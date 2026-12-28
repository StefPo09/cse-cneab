import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest

from app.core.config import settings
from app.main import app

ADMIN = ("admin-test", "admin-test-password-123", "admin")
PRESIDENT = ("president-events", "president-password-123", "president")
BASE = {"description": "Descriere.", "starts_at": "2035-05-10T10:00:00"}


@pytest.fixture
def sign_in(seed_accounts, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(settings, "auth_secret_key", "test-session-secret-key-that-is-long-enough")
    seed_accounts((ADMIN, PRESIDENT))

    def login(account=ADMIN) -> TestClient:
        browser = TestClient(app, client=("127.0.0.1", 5000))
        response = browser.post(
            "/api/v1/auth/login", json={"username": account[0], "password": account[1]}
        )
        assert response.status_code == 200
        return browser

    return login


@pytest.fixture
def admin(sign_in):
    browser = sign_in()
    created: list[int] = []

    def create(slug: str, **fields):
        response = browser.post("/api/v1/events", json={**BASE, "title": slug, "slug": slug, **fields})
        if response.status_code == 201:
            created.append(response.json()["id"])
        return response

    browser.create_event = create
    yield browser
    for event_id in created:
        browser.delete(f"/api/v1/events/{event_id}")


def test_optional_event_information_is_saved_and_public(admin) -> None:
    details = {
        "category": "volunteering",
        "audience": "  Elevii claselor a XI-a  ",
        "registration": "required",
        "registration_url": "https://forms.example.com/inscriere",
        "registration_deadline": "2035-05-01T18:00:00",
        "registration_note": "Locuri limitate.",
        "info_url": "https://cneab.ro/anunt",
        "organiser_contact": "cse@example.com",
    }
    assert admin.create_event("eveniment-complet", **details).status_code == 201

    public = TestClient(app).get("/api/v1/events/by-slug/eveniment-complet").json()
    assert {key: public[key] for key in details} == {**details, "audience": "Elevii claselor a XI-a"}


def test_event_information_is_optional(admin) -> None:
    body = admin.create_event("eveniment-simplu", audience="   ", info_url="").json()

    assert body["registration"] == "unknown"
    assert body["rescheduled"] is False
    assert body["category"] is body["audience"] is body["info_url"] is None


@pytest.mark.parametrize(
    "fields",
    [
        {"category": "altceva"},
        {"registration": "poate"},
        {"info_url": "http://cneab.ro"},
        {"info_url": "javascript:alert(1)"},
        {"info_url": "https://user:parola@cneab.ro"},
        {"registration": "required", "registration_url": "https:///fara-domeniu"},
        {"registration_url": "https://forms.example.com"},
        {"registration": "not_required", "registration_deadline": "2035-05-01T10:00:00"},
        {"registration": "required", "registration_deadline": "2035-05-11T10:00:00"},
        {"ends_at": "2035-05-09T10:00:00"},
    ],
)
def test_invalid_event_information_is_refused(admin, fields) -> None:
    assert admin.create_event("eveniment-invalid", **fields).status_code == 422


def test_update_checks_the_event_as_it_would_be_saved(admin) -> None:
    event_id = admin.create_event(
        "eveniment-modificat", registration="required", registration_url="https://example.com/f"
    ).json()["id"]
    path = f"/api/v1/events/{event_id}"

    refused = admin.patch(path, json={"registration": "not_required"})
    assert refused.status_code == 422
    assert "obligatorie" in refused.json()["detail"]
    assert admin.patch(path, json={"title": None}).status_code == 422
    assert admin.patch(path, json={"rescheduled": None}).status_code == 422

    cleared = admin.patch(path, json={"registration": "not_required", "registration_url": None})
    assert cleared.status_code == 200
    assert cleared.json()["registration_url"] is None


def test_cancelled_events_stay_public_but_drafts_do_not(admin) -> None:
    cancelled = admin.create_event("eveniment-anulat").json()["id"]
    admin.create_event("eveniment-ciorna", status="draft")
    admin.patch(
        f"/api/v1/events/{cancelled}",
        json={"status": "cancelled", "change_note": "Sala nu mai este disponibilă."},
    )

    guest = TestClient(app)
    page = guest.get("/api/v1/events/by-slug/eveniment-anulat")
    assert page.status_code == 200
    assert page.json()["status"] == "cancelled"
    assert page.json()["change_note"] == "Sala nu mai este disponibilă."
    assert guest.get(f"/api/v1/events/{cancelled}").status_code == 200
    listed = {event["slug"] for event in guest.get("/api/v1/events?limit=100").json()}
    assert "eveniment-anulat" in listed
    assert "eveniment-ciorna" not in listed
    assert guest.get("/api/v1/events/by-slug/eveniment-ciorna").status_code == 404


def test_only_the_administrator_changes_the_schedule_state(admin, sign_in) -> None:
    event_id = admin.create_event("eveniment-protejat").json()["id"]
    change = {"status": "cancelled", "rescheduled": True, "change_note": "Mutat."}

    assert TestClient(app).patch(f"/api/v1/events/{event_id}", json=change).status_code == 401
    assert sign_in(PRESIDENT).patch(f"/api/v1/events/{event_id}", json=change).status_code == 403


def test_times_with_an_offset_are_stored_as_romanian_time(admin) -> None:
    summer = admin.create_event(
        "eveniment-vara", starts_at="2035-07-10T12:00:00Z", ends_at="2035-07-10T14:00:00+01:00"
    ).json()
    winter = admin.create_event("eveniment-iarna", starts_at="2035-01-10T12:00:00Z").json()

    assert summer["starts_at"] == "2035-07-10T15:00:00"
    assert summer["ends_at"] == "2035-07-10T16:00:00"
    assert winter["starts_at"] == "2035-01-10T14:00:00"


def test_migration_keeps_previously_hidden_cancelled_events_hidden(tmp_path, monkeypatch) -> None:
    database = tmp_path / "old.sqlite3"
    monkeypatch.setattr(settings, "database_url", f"sqlite+aiosqlite:///{database.as_posix()}")
    config = Config(str(Path(__file__).resolve().parents[2] / "alembic.ini"))
    command.upgrade(config, "a9c3f7e1b5d8")
    with closing(sqlite3.connect(database)) as connection, connection:
        for slug, status in (("vechi-anulat", "cancelled"), ("vechi-publicat", "published")):
            connection.execute(
                "INSERT INTO events (title, slug, description, starts_at, status)"
                " VALUES (?, ?, 'd', '2025-01-01 10:00:00.000000', ?)",
                (slug, slug, status),
            )

    command.upgrade(config, "head")

    with closing(sqlite3.connect(database)) as connection:
        rows = connection.execute(
            "SELECT slug, status, registration, rescheduled FROM events ORDER BY slug"
        ).fetchall()
    assert rows == [
        ("vechi-anulat", "archived", "unknown", 0),
        ("vechi-publicat", "published", "unknown", 0),
    ]


def test_search_finds_a_cancelled_event_and_says_so(admin) -> None:
    event_id = admin.create_event("olimpiada-zburdalnica").json()["id"]
    admin.patch(f"/api/v1/events/{event_id}", json={"status": "cancelled"})

    found = TestClient(app).get("/api/v1/search?q=zburdalnica").json()

    assert "Anulat: olimpiada-zburdalnica" in str(found)
