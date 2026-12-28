"""Alternative text and the HTTPS rule for media links."""

from contextlib import closing
import sqlite3

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.engine import make_url

from app.core.config import settings
from app.main import app

ADMIN = ("admin-media", "admin-media-password", "admin")
PRESIDENT = ("president-media", "president-media-password", "president")

POST = {"title": "Cu imagine", "slug": "media-post", "content": "Text"}
EVENT = {
    "title": "Cu afiș",
    "slug": "media-event",
    "description": "Text",
    "starts_at": "2030-01-01T10:00:00Z",
}
DOCUMENT = {"title": "Cu fișier", "category": "Test", "file_url": "https://example.org/a.pdf"}

# (path, a valid body, the URL field)
MEDIA = [
    ("/api/v1/posts", POST, "cover_image_url"),
    ("/api/v1/events", EVENT, "cover_image_url"),
    ("/api/v1/documents", DOCUMENT, "file_url"),
]


@pytest.fixture(autouse=True)
def accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "media-tests-secret-key-at-least-32-chars")
    seed_accounts((ADMIN, PRESIDENT))


def signed_in(account: tuple[str, str, str]) -> TestClient:
    client = TestClient(app, client=("127.0.0.1", 5000))
    username, password, _ = account
    response = client.post("/api/v1/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200
    return client


@pytest.mark.parametrize("path,body,field", MEDIA)
@pytest.mark.parametrize(
    "url", ["http://example.org/a.jpg", "javascript:alert(1)", "https://user:pw@example.org/a.jpg"]
)
def test_saving_rejects_links_that_are_not_https(path: str, body: dict, field: str, url: str) -> None:
    admin = signed_in(ADMIN)
    assert admin.post(path, json={**body, field: url}).status_code == 422

    created = admin.post(path, json=body)
    assert created.status_code == 201
    item = f"{path}/{created.json()['id']}"
    assert admin.patch(item, json={field: url}).status_code == 422
    assert admin.delete(item).status_code == 204


@pytest.mark.parametrize("path,body", [("/api/v1/posts", POST), ("/api/v1/events", EVENT)])
def test_cover_alt_text_is_saved_trimmed_and_cleared(path: str, body: dict) -> None:
    admin = signed_in(ADMIN)
    created = admin.post(path, json={**body, "cover_image_alt": "  Elevi în curte  "})
    assert created.status_code == 201
    assert created.json()["cover_image_alt"] == "Elevi în curte"
    item = f"{path}/{created.json()['id']}"

    assert admin.patch(item, json={"cover_image_alt": "x" * 301}).status_code == 422
    assert admin.patch(item, json={"cover_image_alt": "   "}).json()["cover_image_alt"] is None
    assert admin.delete(item).status_code == 204


def test_president_sets_member_photo_alt_text() -> None:
    president = signed_in(PRESIDENT)
    member = president.get("/api/v1/team-members").json()[0]
    item = f"/api/v1/team-members/{member['id']}"

    assert president.patch(item, json={"photo_url": "http://example.org/p.jpg"}).status_code == 422
    saved = president.patch(item, json={"photo_alt": "Portret în bibliotecă"})
    assert saved.status_code == 200
    assert saved.json()["photo_alt"] == "Portret în bibliotecă"
    assert president.patch(item, json={"photo_alt": None}).status_code == 200


def test_links_saved_before_the_rule_stay_readable_and_editable() -> None:
    admin = signed_in(ADMIN)
    created = admin.post("/api/v1/documents", json=DOCUMENT).json()
    database = make_url(settings.database_url).database
    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute(
            "UPDATE documents SET file_url = ? WHERE id = ?",
            ("http://example.org/old.pdf", created["id"]),
        )

    listed = {d["id"]: d for d in admin.get("/api/v1/documents?public_only=false").json()}
    assert listed[created["id"]]["file_url"] == "http://example.org/old.pdf"
    item = f"/api/v1/documents/{created['id']}"
    assert admin.patch(item, json={"is_public": False}).status_code == 200
    assert admin.delete(item).status_code == 204
