"""Public feeds: cursor pagination, summaries, search and visibility."""

from datetime import datetime, timedelta
import sqlite3

from fastapi.testclient import TestClient
import pytest

from app.core.config import settings
from app.core.search_text import fold
from app.core.timezones import romanian_now, to_romanian_time
from app.main import app
from app.schemas.page import shorten

client = TestClient(app)

FEEDS = ("posts", "events", "documents")
SAME_TIME = datetime(2026, 3, 1, 12, 0)


def _database() -> sqlite3.Connection:
    return sqlite3.connect(settings.database_url.split("///", 1)[1])


def _clear() -> None:
    with _database() as connection:
        for table in FEEDS:
            connection.execute(f"DELETE FROM {table}")
    connection.close()


@pytest.fixture(autouse=True)
def empty_content():
    """Other tests expect the content tables to start empty."""
    _clear()
    yield
    _clear()


def _stored(value: datetime | None) -> str | None:
    # The way SQLAlchemy writes a datetime to SQLite.
    return None if value is None else value.strftime("%Y-%m-%d %H:%M:%S.%f")


def _insert(table: str, **values) -> int:
    values = {key: _stored(value) if isinstance(value, datetime) else value for key, value in values.items()}
    with _database() as connection:
        item_id = connection.execute(
            f"INSERT INTO {table} ({', '.join(values)}) VALUES ({', '.join('?' * len(values))})",
            tuple(values.values()),
        ).lastrowid
    connection.close()
    return item_id


def add_post(slug: str, **values) -> int:
    return _insert("posts", **{
        "title": slug,
        "slug": slug,
        "content": "Conținut.",
        "post_type": "news",
        "status": "published",
        "published_at": SAME_TIME,
        **values,
    })


def add_event(slug: str, starts_at: datetime, **values) -> int:
    return _insert("events", **{
        "title": slug,
        "slug": slug,
        "description": "Descriere.",
        "status": "published",
        "starts_at": starts_at,
        **values,
    })


def add_document(title: str, **values) -> int:
    return _insert("documents", **{
        "title": title,
        "category": "Regulamente",
        "file_url": "https://example.org/a.pdf",
        "is_public": True,
        "published_at": SAME_TIME,
        **values,
    })


def page(path: str, **params) -> dict:
    response = client.get(f"/api/v1/{path}", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def all_ids(path: str, limit: int = 2, **params) -> list[int]:
    ids: list[int] = []
    cursor = None
    for _ in range(50):
        answer = page(path, limit=limit, **params, **({"cursor": cursor} if cursor else {}))
        assert len(answer["items"]) <= limit
        ids += [item["id"] for item in answer["items"]]
        cursor = answer["next_cursor"]
        if cursor is None:
            return ids
    raise AssertionError("The feed never ended.")


def test_posts_page_through_equal_and_missing_times_without_gaps() -> None:
    older = add_post("vechi", published_at=SAME_TIME - timedelta(days=1))
    same = [add_post(f"egal-{number}") for number in range(5)]
    # Without a publication time, the creation time counts; the database writes
    # that one without a fraction of a second.
    undated = [
        add_post(f"fara-data-{number}", published_at=None, created_at="2026-02-01 08:00:00")
        for number in range(3)
    ]
    newest = add_post("nou", published_at=SAME_TIME + timedelta(days=1))

    expected = [newest, *reversed(same), older, *reversed(undated)]
    for limit in (1, 2, 3, 100):
        assert all_ids("posts/feed", limit=limit) == expected


def test_new_content_does_not_repeat_or_skip_items() -> None:
    original = [add_post(f"articol-{number}", published_at=SAME_TIME + timedelta(hours=number)) for number in range(4)]
    first = page("posts/feed", limit=2)
    add_post("publicat-intre-pagini", published_at=SAME_TIME + timedelta(days=2))
    second = page("posts/feed", limit=2, cursor=first["next_cursor"])

    assert [item["id"] for item in first["items"] + second["items"]] == list(reversed(original))
    assert second["next_cursor"] is None


@pytest.mark.parametrize("feed", FEEDS)
def test_page_size_and_cursor_are_validated(feed: str) -> None:
    path = f"/api/v1/{feed}/feed"
    assert client.get(path).json()["items"] == []
    for params in (
        {"limit": 0},
        {"limit": 101},
        {"cursor": "nu-e-un-cursor"},
        # [1, 2] and ["a", -1] in base64.
        {"cursor": "WzEsIDJd"},
        {"cursor": "WyJhIiwgLTFd"},
        {"cursor": "x" * 201},
    ):
        assert client.get(path, params=params).status_code == 422, params


def test_default_page_is_small() -> None:
    for number in range(13):
        add_post(f"articol-{number}")
    answer = page("posts/feed")
    assert len(answer["items"]) == 12 and answer["next_cursor"]


def test_feeds_hide_unpublished_content_even_from_the_admin(seed_accounts, monkeypatch) -> None:
    monkeypatch.setattr(settings, "auth_secret_key", "test-session-secret-key-that-is-long-enough")
    seed_accounts([("admin-test", "admin-test-password-123", "admin")])
    admin = TestClient(app, client=("127.0.0.1", 5000))
    assert admin.post(
        "/api/v1/auth/login",
        json={"username": "admin-test", "password": "admin-test-password-123"},
    ).status_code == 200

    post = add_post("public")
    add_post("ciorna", status="draft")
    add_post("arhivat", status="archived")
    event = add_event("public", datetime(2099, 1, 1, 10))
    for status in ("draft", "archived"):
        add_event(status, datetime(2099, 1, 1, 10), status=status)
    # A cancelled event stays public, so readers learn that it will not happen.
    cancelled = add_event("anulat", datetime(2099, 1, 1, 9), status="cancelled")
    document = add_document("Public")
    add_document("Intern", category="Intern", is_public=False)

    for visitor in (client, admin):
        assert [item["id"] for item in visitor.get("/api/v1/posts/feed").json()["items"]] == [post]
        assert [item["id"] for item in visitor.get("/api/v1/events/feed").json()["items"]] == [event, cancelled]
        documents = visitor.get("/api/v1/documents/feed").json()
        assert [item["id"] for item in documents["items"]] == [document]
        assert documents["categories"] == ["Regulamente"]


def test_post_summaries_carry_the_image_description() -> None:
    add_post("cu-imagine", cover_image_url="https://example.org/a.jpg", cover_image_alt="Elevi în curte")
    assert page("posts/feed")["items"][0]["cover_image_alt"] == "Elevi în curte"


def test_summaries_leave_out_long_bodies_and_details_keep_them() -> None:
    body = "cuvânt " * 500
    add_post("lung", content=body)
    add_post("cu-rezumat", content=body, excerpt="Rezumatul scris.", published_at=SAME_TIME - timedelta(days=1))
    add_event("lung", datetime(2099, 1, 1, 10), description=body)

    long_post, with_excerpt = page("posts/feed")["items"]
    assert "content" not in long_post
    assert long_post["summary"].endswith("cuvânt…") and len(long_post["summary"]) <= 181
    assert with_excerpt["summary"] == "Rezumatul scris."

    event = page("events/feed")["items"][0]
    assert "description" not in event
    assert len(event["summary"]) <= 301

    assert page("posts/by-slug/lung")["content"] == body
    assert page("events/by-slug/lung")["description"] == body


def test_shorten_cuts_between_words() -> None:
    assert shorten("  scurt  ", 10) == "scurt"
    assert shorten("unu doi trei", 7) == "unu doi…"
    assert shorten("unu doi trei", 6) == "unu…"
    assert shorten("a" * 20, 5) == "aaaaa…"
    assert shorten("Gata. Apoi altceva.", 8) == "Gata…"


def test_post_types_are_separate() -> None:
    news = add_post("stire")
    impact = add_post("rezultat", post_type="impact")
    assert all_ids("posts/feed", type="news") == [news]
    assert all_ids("posts/feed", type="impact") == [impact]
    assert sorted(all_ids("posts/feed")) == sorted([news, impact])


def test_search_ignores_case_and_romanian_diacritics() -> None:
    in_title = add_post("unu", title="Ședința de ÎNCEPUT", published_at=SAME_TIME + timedelta(hours=2))
    in_content = add_post("doi", content="Am organizat o ţintă şi o şedinţă.", published_at=SAME_TIME + timedelta(hours=1))
    in_excerpt = add_post("trei", excerpt="Ședință deschisă")
    add_post("patru", title="Altceva")

    for query in ("sedint", "ȘEDINȚ", "şedinţ", "  Sedint  "):
        assert all_ids("posts/feed", limit=1, q=query) == [in_title, in_content, in_excerpt], query
    assert all_ids("posts/feed", q="inceput") == [in_title]
    # Wildcards are ordinary characters.
    assert all_ids("posts/feed", q="%") == []
    assert all_ids("posts/feed", q="_") == []
    assert client.get("/api/v1/posts/feed", params={"q": "a" * 101}).status_code == 422


def test_document_search_and_categories() -> None:
    rules = add_document("Regulament", description="Ședințele consiliului", published_at=SAME_TIME + timedelta(hours=1))
    report = add_document("Raport anual", category="Rapoarte", file_name="sedinte-2026.pdf")

    assert all_ids("documents/feed", q="sedint") == [rules, report]
    assert all_ids("documents/feed", q="sedint", category="Rapoarte") == [report]
    assert all_ids("documents/feed", category="Regulamente") == [rules]
    # The categories do not depend on what is shown.
    assert page("documents/feed", category="Rapoarte", q="nimic")["categories"] == ["Rapoarte", "Regulamente"]


def test_upcoming_and_past_events_have_their_own_order() -> None:
    now = romanian_now()
    later = add_event("mai-tarziu", now + timedelta(days=10))
    soon = add_event("curand", now + timedelta(days=1))
    soon_too = add_event("tot-atunci", now + timedelta(days=1))
    running = add_event("in-desfasurare", now - timedelta(days=1), ends_at=now + timedelta(hours=1))
    # Started more than the Romanian offset ago, so UTC could not make it upcoming.
    ended = add_event("incheiat", now - timedelta(days=2), ends_at=now - timedelta(minutes=5))
    # Without an end time an event lasts until its day is over.
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    today = add_event("azi-fara-final", midnight)
    yesterday = add_event("ieri-fara-final", midnight - timedelta(minutes=1))
    old = add_event("vechi", now - timedelta(days=30))

    assert all_ids("events/feed", when="upcoming") == [running, today, soon, soon_too, later]
    assert all_ids("events/feed", when="past") == [yesterday, ended, old]
    assert all_ids("events/feed") == [later, soon_too, soon, today, yesterday, running, ended, old]
    assert len(page("events/feed", when="upcoming", limit=3)["items"]) == 3


def test_events_of_one_month() -> None:
    last_of_november = add_event("noiembrie", datetime(2026, 11, 30, 23, 59))
    first = add_event("prima-zi", datetime(2026, 12, 1, 0, 0))
    last = add_event("ultima-zi", datetime(2026, 12, 31, 23, 59))
    january = add_event("ianuarie", datetime(2027, 1, 1, 0, 0))

    assert all_ids("events/feed", limit=1, month="2026-12") == [first, last]
    assert all_ids("events/feed", month="2026-11") == [last_of_november]
    assert all_ids("events/feed", month="2027-01") == [january]
    for month in ("2026-13", "2026-1", "decembrie", "9999-12"):
        assert client.get("/api/v1/events/feed", params={"month": month}).status_code == 422


def test_romanian_time_follows_summer_time() -> None:
    assert to_romanian_time(datetime(2026, 1, 15, 12)) == datetime(2026, 1, 15, 14)
    assert to_romanian_time(datetime(2026, 7, 15, 12)) == datetime(2026, 7, 15, 15)


def test_search_normalization_matches_the_frontend() -> None:
    assert fold("ĂÂÎȘȚ ăâîșț ŞŢ") == "aaist aaist st"


def test_existing_lists_keep_their_shape_and_break_ties_by_id() -> None:
    posts = [add_post(f"articol-{number}", created_at="2026-01-01 00:00:00") for number in range(3)]
    events = [add_event(f"eveniment-{number}", SAME_TIME) for number in range(3)]
    documents = [add_document(f"Document {number}", created_at="2026-01-01 00:00:00") for number in range(3)]

    for path, ids in (("posts", posts), ("events", events), ("documents", documents)):
        pages = [client.get(f"/api/v1/{path}", params={"limit": 1, "offset": offset}).json() for offset in range(3)]
        assert [answer[0]["id"] for answer in pages] == list(reversed(ids))
    assert client.get("/api/v1/posts").json()[0]["content"] == "Conținut."
