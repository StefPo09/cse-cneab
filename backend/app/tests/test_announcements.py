from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest

from app.core.config import settings
from app.main import app

ADMIN = ("announcement-admin", "announcement-password-123")


@pytest.fixture
def admin(seed_accounts, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(settings, "auth_secret_key", "announcement-tests-secret-key-32-chars")
    seed_accounts([(*ADMIN, "admin")])
    client = TestClient(app, client=("198.51.100.240", 5000))
    response = client.post("/api/v1/auth/login", json={"username": ADMIN[0], "password": ADMIN[1]})
    assert response.status_code == 200
    yield client
    for post in client.get("/api/v1/posts?limit=100").json():
        client.delete(f"/api/v1/posts/{post['id']}")


@pytest.fixture
def reader():
    return TestClient(app, client=("198.51.100.241", 5000))


def create(admin: TestClient, slug: str, **fields):
    body = {
        "title": f"Anunț {slug}",
        "slug": slug,
        "content": "Conținutul anunțului.",
        "status": "published",
        "published_at": "2026-01-01T00:00:00Z",
        **fields,
    }
    return admin.post("/api/v1/posts", json=body)


def in_hours(hours: float, offset: int = 0) -> str:
    zone = timezone(timedelta(hours=offset))
    return (datetime.now(timezone.utc) + timedelta(hours=hours)).astimezone(zone).isoformat()


def slugs(client: TestClient, query: str = "") -> list[str]:
    return [post["slug"] for post in client.get(f"/api/v1/posts{query}").json()]


def test_new_fields_have_safe_defaults(admin) -> None:
    post = create(admin, "simplu").json()

    assert post["category"] == "general"
    assert post["tags"] == []
    assert post["is_pinned"] is False
    assert post["expires_at"] is None
    assert post["is_expired"] is False
    assert post["content_updated_at"] is None


def test_category_and_tags_come_from_a_closed_list(admin) -> None:
    post = create(admin, "etichetat", category="important", tags=["burse", "examene", "burse"])

    assert post.status_code == 201
    assert post.json()["tags"] == ["burse", "examene"]
    assert create(admin, "alt-a", category="urgent").status_code == 422
    assert create(admin, "alt-b", tags=["Burse"]).status_code == 422
    assert create(admin, "alt-c", tags=["burse", "sport", "cultura", "program"]).status_code == 422
    for field in ("category", "tags", "is_pinned"):
        response = admin.patch(f"/api/v1/posts/{post.json()['id']}", json={field: None})
        assert response.status_code == 422, field


def test_pinned_posts_come_first_until_they_expire(admin, reader) -> None:
    create(admin, "nou", published_at="2026-03-01T00:00:00Z")
    create(admin, "fixat-vechi", published_at="2025-01-01T00:00:00Z", is_pinned=True)
    create(admin, "fixat-expirat", published_at="2025-02-01T00:00:00Z", is_pinned=True, expires_at=in_hours(-1))

    assert slugs(reader) == ["fixat-vechi", "nou", "fixat-expirat"]
    assert slugs(reader, "?active=true") == ["fixat-vechi", "nou"]
    archived = reader.get("/api/v1/posts/by-slug/fixat-expirat")
    assert archived.status_code == 200
    assert archived.json()["is_expired"] is True


@pytest.mark.parametrize("offset", [-5, 0, 3])
def test_expiry_is_read_in_the_time_zone_it_was_sent_in(admin, reader, offset: int) -> None:
    create(admin, "in-curs", expires_at=in_hours(1, offset))
    create(admin, "trecut", expires_at=in_hours(-1, offset))

    assert slugs(reader, "?active=true") == ["in-curs"]
    stored = reader.get("/api/v1/posts/by-slug/in-curs").json()["expires_at"]
    remaining = datetime.fromisoformat(stored.replace("Z", "+00:00")) - datetime.now(timezone.utc)
    assert timedelta(minutes=59) < remaining <= timedelta(hours=1)


def test_a_post_is_expired_from_the_exact_moment(admin, reader, monkeypatch) -> None:
    from app.api.v1.endpoints import posts

    moment = datetime(2030, 1, 1, 12, 0)
    create(admin, "la-limita", expires_at=f"{moment.isoformat()}Z")

    monkeypatch.setattr(posts, "_utc_now", lambda: moment - timedelta(microseconds=1))
    assert slugs(reader, "?active=true") == ["la-limita"]
    monkeypatch.setattr(posts, "_utc_now", lambda: moment)
    assert slugs(reader, "?active=true") == []


def test_only_two_posts_of_a_section_can_be_pinned(admin) -> None:
    first = create(admin, "unu", is_pinned=True).json()
    create(admin, "doi", is_pinned=True)

    refused = create(admin, "trei", is_pinned=True)
    assert refused.status_code == 409
    assert "cel mult 2" in refused.json()["detail"]
    assert "trei" not in slugs(admin)
    # The other section, drafts and expired posts do not take a place.
    assert create(admin, "rezultat", is_pinned=True, post_type="impact").status_code == 201
    assert create(admin, "expirat", is_pinned=True, expires_at=in_hours(-1)).status_code == 201
    draft = create(admin, "ciorna", is_pinned=True, status="draft")
    assert draft.status_code == 201
    draft_url = f"/api/v1/posts/{draft.json()['id']}"
    assert admin.patch(draft_url, json={"status": "published"}).status_code == 409
    assert admin.get(draft_url).json()["status"] == "draft"
    # Saving a pinned post again is allowed, and unpinning frees its place.
    assert admin.patch(f"/api/v1/posts/{first['id']}", json={"is_pinned": True}).status_code == 200
    assert admin.patch(f"/api/v1/posts/{first['id']}", json={"is_pinned": False}).status_code == 200
    assert admin.patch(draft_url, json={"status": "published"}).status_code == 200


def test_the_feed_pages_pinned_posts_first_without_repeats(admin, reader) -> None:
    create(admin, "nou", published_at="2026-03-01T10:00:00")
    create(admin, "mijloc", published_at="2026-02-01T10:00:00")
    create(admin, "fixat", published_at="2026-01-01T10:00:00", is_pinned=True)
    create(
        admin, "fixat-expirat", published_at="2025-12-01T10:00:00",
        is_pinned=True, expires_at="2026-01-02T10:00:00Z",
    )

    slugs, cursor = [], ""
    while cursor is not None:
        page = reader.get(f"/api/v1/posts/feed?limit=1{cursor and f'&cursor={cursor}'}").json()
        slugs += [post["slug"] for post in page["items"]]
        cursor = page["next_cursor"]

    assert slugs == ["fixat", "nou", "mijloc", "fixat-expirat"]
    current = reader.get("/api/v1/posts/feed?active=true").json()["items"]
    assert [post["slug"] for post in current] == ["fixat", "nou", "mijloc"]


def test_the_feed_filters_and_names_the_choices_of_the_section(admin, reader) -> None:
    create(admin, "burse", category="important", tags=["burse", "examene"])
    create(admin, "sport", category="opportunity", tags=["sport"])
    create(admin, "ciorna", status="draft", category="event_update", tags=["cultura"])

    page = reader.get("/api/v1/posts/feed?type=news&category=important&tag=burse").json()

    assert [post["slug"] for post in page["items"]] == ["burse"]
    assert page["items"][0]["tags"] == ["burse", "examene"]
    assert page["items"][0]["is_expired"] is False
    # All that readers can choose from, and nothing that only a draft has.
    assert page["categories"] == ["important", "opportunity"]
    assert page["tags"] == ["burse", "examene", "sport"]
    assert reader.get("/api/v1/posts/feed?category=important&tag=sport").json()["items"] == []
    assert reader.get("/api/v1/posts/feed?tag=altceva").status_code == 422


def test_drafts_and_archived_posts_stay_private(admin, reader) -> None:
    create(admin, "ciorna", status="draft", is_pinned=True, category="important")
    create(admin, "arhivat", status="archived", expires_at=in_hours(1))

    for query in ("", "?active=true", "?status=draft", "?status=archived"):
        assert slugs(reader, query) == []
    assert reader.get("/api/v1/posts/by-slug/ciorna").status_code == 404


def test_only_edits_to_published_text_count_as_updates(admin) -> None:
    post = create(admin, "stabil", status="draft").json()
    url = f"/api/v1/posts/{post['id']}"

    def patch(**fields):
        return admin.patch(url, json=fields).json()

    assert patch(content="Ciornă refăcută.")["content_updated_at"] is None
    assert patch(status="published")["content_updated_at"] is None
    assert patch(is_pinned=True, category="important")["content_updated_at"] is None
    assert patch(title=post["title"])["content_updated_at"] is None
    edited = patch(title="Titlu nou")
    assert edited["content_updated_at"] is not None
    assert edited["slug"] == "stabil"


def test_staff_are_notified_once_with_the_real_state(admin) -> None:
    def post_notifications() -> list[dict]:
        return [n for n in admin.get("/api/v1/notifications").json() if "„Anunț tranzitii”" in n["message"]]

    post = create(admin, "tranzitii", status="draft", category="important").json()
    created = post_notifications()
    assert len(created) == 1
    assert "Stare: Ciornă" in created[0]["details"]
    assert "Categorie: Important" in created[0]["details"]
    for status in ("published", "published", "archived"):
        assert admin.patch(f"/api/v1/posts/{post['id']}", json={"status": status}).status_code == 200
    assert len(post_notifications()) == 1


def test_migration_keeps_existing_articles_unpinned_and_active(tmp_path: Path, monkeypatch) -> None:
    database = tmp_path / "announcements.sqlite3"
    monkeypatch.setattr(settings, "database_url", f"sqlite+aiosqlite:///{database.as_posix()}")
    config = Config(str(Path(__file__).resolve().parents[2] / "alembic.ini"))

    command.upgrade(config, "a9e3c5d1b7f4")
    with sqlite3.connect(database) as connection:
        connection.execute(
            "INSERT INTO posts (title, slug, content, status) VALUES ('Vechi', 'vechi', 'Text', 'published')"
        )
    command.upgrade(config, "head")

    with sqlite3.connect(database) as connection:
        row = connection.execute(
            "SELECT category, tags, is_pinned, expires_at, content_updated_at FROM posts"
        ).fetchone()
    assert row == ("general", "[]", 0, None, None)
