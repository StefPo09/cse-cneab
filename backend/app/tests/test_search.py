import asyncio
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
import logging

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import delete

from app.core.db import SessionLocal
from app.core.search_text import excerpt, fold, rank
from app.main import app
from app.models.document import Document
from app.models.event import Event
from app.models.faq import Faq
from app.models.feedback import Feedback
from app.models.post import Post
from app.models.team_member import TeamMember

client = TestClient(app, client=("127.0.0.1", 5000))

# A made-up word, so rows of other tests never match.
WORD = "Zmeurărie"
NOW = datetime(2026, 5, 1, tzinfo=timezone.utc)


def _post(slug: str, title: str, **values) -> Post:
    defaults = {"content": "Text", "status": "published", "post_type": "news", "published_at": NOW}
    return Post(slug=f"search-{slug}", title=title, **{**defaults, **values})


def _event(slug: str, title: str, **values) -> Event:
    defaults = {"description": "Text", "starts_at": NOW, "status": "published"}
    return Event(slug=f"search-{slug}", title=title, **{**defaults, **values})


@pytest.fixture
def rows() -> Iterator:
    """Adds rows and removes them after the test."""
    added: list = []

    async def save(new: tuple) -> None:
        async with SessionLocal() as db:
            db.add_all(new)
            await db.commit()

    def add(*new):
        asyncio.run(save(new))
        added.extend(new)
        return new

    yield add

    async def remove() -> None:
        async with SessionLocal() as db:
            for row in added:
                await db.execute(delete(type(row)).where(type(row).id == row.id))
            await db.commit()

    asyncio.run(remove())


def search(query: str, **params) -> dict:
    response = client.get("/api/v1/search", params={"q": query, **params})
    assert response.status_code == 200, response.text
    return {group["type"]: group for group in response.json()["groups"]}


def test_search_finds_every_public_type_with_canonical_links(rows) -> None:
    news, impact, event, document, member, faq = rows(
        _post("news", f"{WORD} în curte", excerpt="Pe scurt"),
        _post("impact", "Proiect", content=f"Am plantat o {WORD}.", post_type="impact"),
        _event("event", "Târg", location=f"Sala {WORD}"),
        Document(title="Regulament", category=WORD, file_url="https://example.org/a.pdf"),
        TeamMember(name="Ana Test", position="Membru", projects=["Grădina", f"Proiectul {WORD}"]),
        Faq(question="Întrebare", answer=f"Despre {WORD}.", category="about", status="published"),
    )

    groups = search(WORD)

    assert list(groups) == ["news", "impact", "event", "document", "member", "faq"]
    assert {kind: group["items"][0]["href"] for kind, group in groups.items()} == {
        "news": f"/noutati/{news.slug}",
        "impact": f"/rezultate/{impact.slug}",
        "event": f"/evenimente/{event.slug}",
        "document": f"/documente#document-{document.id}",
        "member": f"/echipa/{member.id}",
        "faq": f"/intrebari-frecvente#faq-{faq.id}",
    }
    assert groups["news"]["items"][0]["date"].startswith("2026-05-01")
    assert groups["document"]["items"][0]["category"] == WORD
    assert groups["member"]["items"][0]["excerpt"] == f"Proiectul {WORD}"
    assert groups["member"]["items"][0]["date"] is None


def test_search_never_returns_private_records(rows, seed_accounts, monkeypatch) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "auth_secret_key", "test-session-secret-key-that-is-long-enough")
    seed_accounts([(WORD.lower(), "admin-test-password-123", "admin")])
    rows(
        _post("draft", f"{WORD} ciornă", status="draft"),
        _post("archived", f"{WORD} arhivat", status="archived"),
        _event("draft", f"{WORD} ciornă", status="draft"),
        _event("cancelled", f"{WORD} anulat", status="cancelled"),
        _event("archived", f"{WORD} arhivat", status="archived"),
        Document(title=WORD, category="x", file_url="https://example.org/a.pdf", is_public=False),
        TeamMember(name=f"{WORD} Inactiv", position="Membru", is_active=False),
        TeamMember(
            name="Contact Test",
            position="Membru",
            contact_email=f"{fold(WORD)}@example.org",
            contact_url=f"https://example.org/{fold(WORD)}",
        ),
        Faq(question=f"{WORD} ciornă", answer="Text", category="about", status="draft"),
        Faq(question=f"{WORD} arhivat", answer="Text", category="about", status="archived"),
        Feedback(name=WORD, category="sesizare", message=WORD, email="a@example.org"),
    )

    # The same answer for a signed-in administrator, who could read the drafts.
    admin = TestClient(app, client=("127.0.0.1", 5000))
    login = admin.post(
        "/api/v1/auth/login",
        json={"username": WORD.lower(), "password": "admin-test-password-123"},
    )
    assert login.status_code == 200

    assert search(WORD) == {}
    assert admin.get("/api/v1/search", params={"q": WORD}).json()["groups"] == []


@pytest.mark.parametrize("query", ["Zmeurărie", "zmeurarie", "ZMEURĂRIE", "  zmeurarie  "])
def test_search_ignores_diacritics_and_case_without_changing_the_text(rows, query) -> None:
    rows(_post("diacritics", "Sărbătoare la Zmeurărie", content="Țară și școală"))

    assert search(query)["news"]["items"][0]["title"] == "Sărbătoare la Zmeurărie"
    assert search("tara scoala")["news"]["items"][0]["excerpt"] == "Țară și școală"


def test_search_ranks_titles_first_then_newest(rows) -> None:
    rows(
        _post("body", "Altceva", content=f"{WORD} mare", published_at=NOW + timedelta(days=9)),
        _post("words", f"Mare și {WORD}", published_at=NOW + timedelta(days=8)),
        _post("old-phrase", f"Cea mai {WORD} mare", published_at=NOW),
        _post("new-phrase", f"O {WORD} mare", published_at=NOW + timedelta(days=1)),
        _post("exact", f"{WORD} mare", published_at=NOW - timedelta(days=30)),
    )

    titles = [item["title"] for item in search(f"{WORD} mare")["news"]["items"]]

    assert titles == [
        f"{WORD} mare",
        f"O {WORD} mare",
        f"Cea mai {WORD} mare",
        f"Mare și {WORD}",
        "Altceva",
    ]


def test_search_needs_every_word(rows) -> None:
    rows(_post("words", f"{WORD} mare"))

    assert search(f"{WORD} albastră") == {}


def test_search_limits_results_and_reports_the_total(rows) -> None:
    rows(*(_post(f"many-{index}", f"{WORD} {index}") for index in range(23)))

    default, largest = search(WORD)["news"], search(WORD, limit=20)["news"]

    assert (len(default["items"]), default["total"]) == (10, 23)
    assert (len(largest["items"]), largest["total"]) == (20, 23)
    for limit in (0, 21):
        assert client.get("/api/v1/search", params={"q": WORD, "limit": limit}).status_code == 422


@pytest.mark.parametrize("query", ["", " ", "a", "  a  ", "x" * 81, "x" * 500])
def test_search_rejects_queries_of_the_wrong_length(query) -> None:
    assert client.get("/api/v1/search", params={"q": query}).status_code == 422


def test_search_requires_a_query() -> None:
    assert client.get("/api/v1/search").status_code == 422


@pytest.mark.parametrize("query", ["%%", "__", "' OR 1=1 --", '"; DROP TABLE posts; --', "\\\\", "x" * 80])
def test_search_treats_special_characters_as_text(rows, query) -> None:
    rows(_post("plain", f"{WORD} simplu"))

    assert search(query) == {}
    assert search(WORD)["news"]["total"] == 1


def test_search_matches_punctuation_literally(rows) -> None:
    rows(_post("percent", f"{WORD} 100% gata"), _post("plain", f"{WORD} 1000 gata"))

    assert [item["title"] for item in search("100%")["news"]["items"]] == [f"{WORD} 100% gata"]


def test_search_rank_and_excerpt_rules() -> None:
    assert rank("scoala", "Școală", None) == 0
    assert rank("scoala", None, "La școală") == 3
    assert rank("", "Școală", "Școală") is None

    long = "început " * 60 + "ținta căutată " + "final " * 60
    piece = excerpt("tinta", long)
    assert "ținta căutată" in piece
    assert piece.startswith("…") and piece.endswith("…")
    assert len(piece) <= 182
    assert excerpt("lipsa", "Primul   text\n aici", "al doilea") == "Primul text aici"
    assert excerpt("x", None, "  ") == ""


def test_access_log_drops_search_queries() -> None:
    logger = logging.getLogger("uvicorn.access")

    def logged(path: str) -> str:
        record = logger.makeRecord(
            logger.name, logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
            ("127.0.0.1", "GET", path, "1.1", 200), None,
        )
        logger.filter(record)
        return record.getMessage()

    assert "secret" not in logged("/api/v1/search?q=secret")
    assert "/api/v1/search" in logged("/api/v1/search?q=secret")
    assert "/api/v1/posts?limit=3" in logged("/api/v1/posts?limit=3")
