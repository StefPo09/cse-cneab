import sqlite3

from fastapi.testclient import TestClient
import pytest

from app.core.config import settings
from app.main import app

ADMIN = ("admin-test", "admin-test-password-123", "admin")
MEMBER = ("secretary-test", "bex-test-password-5-long", "secretary")
PRESIDENT = ("president-test", "bex-test-password-1-long", "president")


@pytest.fixture(autouse=True)
def accounts(monkeypatch: pytest.MonkeyPatch, seed_accounts):
    monkeypatch.setattr(settings, "auth_secret_key", "faq-test-secret-with-at-least-32-chars")
    seed_accounts([ADMIN, MEMBER, PRESIDENT])
    yield
    admin = login(ADMIN)
    for entry in admin.get("/api/v1/faq?public_only=false").json():
        admin.delete(f"/api/v1/faq/{entry['id']}")


def login(account: tuple[str, str, str]) -> TestClient:
    browser = TestClient(app, client=("127.0.0.1", 5000))
    response = browser.post(
        "/api/v1/auth/login", json={"username": account[0], "password": account[1]}
    )
    assert response.status_code == 200
    return browser


def create(browser: TestClient, **values) -> dict:
    payload = {"question": "Ce este CȘE?", "answer": "Răspuns.", "category": "about"}
    response = browser.post("/api/v1/faq", json={**payload, **values})
    assert response.status_code == 201, response.text
    return response.json()


def questions(browser: TestClient, query: str = "") -> list[str]:
    response = browser.get(f"/api/v1/faq{query}")
    assert response.status_code == 200
    return [entry["question"] for entry in response.json()]


def test_only_published_faqs_are_public_and_they_keep_their_order() -> None:
    admin = login(ADMIN)
    create(admin, question="A doua?", status="published", display_order=2)
    create(admin, question="Ciornă?")
    create(admin, question="Arhivată?", status="archived")
    create(admin, question="Prima?", status="published", display_order=1)

    public = ["Prima?", "A doua?"]
    for browser in (TestClient(app), login(MEMBER)):
        assert questions(browser) == public
        assert questions(browser, "?public_only=false") == public
    assert questions(admin) == public
    assert questions(admin, "?public_only=false") == ["Ciornă?", "Arhivată?", "Prima?", "A doua?"]


def test_president_adds_and_reads_drafts_but_cannot_change_them() -> None:
    president = login(PRESIDENT)
    create(president, question="Publicată?", status="published")
    url = f"/api/v1/faq/{create(president, question='Ciornă?')['id']}"

    assert questions(president) == ["Publicată?"]
    assert questions(president, "?public_only=false") == ["Publicată?", "Ciornă?"]
    assert president.patch(url, json={"status": "published"}).status_code == 403
    assert president.delete(url).status_code == 403


def test_admin_publishes_reorders_archives_and_deletes() -> None:
    admin = login(ADMIN)
    entry = create(admin, question="  Cine este în BEx?  ", category="bex")
    assert entry["question"] == "Cine este în BEx?"
    assert entry["status"] == "draft"
    url = f"/api/v1/faq/{entry['id']}"

    assert admin.patch(url, json={"status": "published"}).status_code == 200
    assert questions(TestClient(app)) == ["Cine este în BEx?"]
    assert admin.patch(url, json={"status": "archived"}).status_code == 200
    assert questions(TestClient(app)) == []

    assert admin.delete(url).status_code == 204
    assert admin.delete(url).status_code == 404
    assert admin.patch(url, json={"status": "draft"}).status_code == 404


def test_updated_date_changes_with_the_text_only() -> None:
    admin = login(ADMIN)
    entry = create(admin)
    url = f"/api/v1/faq/{entry['id']}"
    from app.core.db import engine

    with sqlite3.connect(engine.url.database) as connection:
        connection.execute(
            "UPDATE faqs SET updated_at = '2020-01-01 00:00:00' WHERE id = ?", (entry["id"],)
        )

    moved = admin.patch(url, json={"display_order": 5, "answer": "Răspuns."}).json()
    assert moved["updated_at"].startswith("2020-01-01")
    corrected = admin.patch(url, json={"answer": "Răspuns corectat."}).json()
    assert not corrected["updated_at"].startswith("2020")


@pytest.mark.parametrize(
    "payload",
    [
        {"question": "   "},
        {"answer": ""},
        {"category": "altceva"},
        {"status": "hidden"},
        {"display_order": -1},
        {"question": "x" * 301},
    ],
)
def test_invalid_faqs_are_rejected(payload: dict) -> None:
    admin = login(ADMIN)
    valid = {"question": "Întrebare?", "answer": "Răspuns.", "category": "about"}
    assert admin.post("/api/v1/faq", json={**valid, **payload}).status_code == 422
    url = f"/api/v1/faq/{create(admin)['id']}"
    assert admin.patch(url, json=payload).status_code == 422
    assert admin.patch(url, json={"question": None}).status_code == 422


def test_writing_requires_an_allowed_role_and_a_trusted_origin() -> None:
    admin = login(ADMIN)
    url = f"/api/v1/faq/{create(admin)['id']}"
    payload = {"question": "Nou?", "answer": "Da.", "category": "about"}

    for browser, expected in ((TestClient(app), 401), (login(MEMBER), 403)):
        assert browser.post("/api/v1/faq", json=payload).status_code == expected
        assert browser.patch(url, json={"status": "published"}).status_code == expected
        assert browser.delete(url).status_code == expected

    hostile = {"Origin": "https://example.invalid"}
    assert admin.post("/api/v1/faq", json=payload, headers=hostile).status_code == 403


def test_a_new_faq_notifies_staff() -> None:
    admin = login(ADMIN)
    create(admin, question="Întrebare notificată?")

    notice = login(MEMBER).get("/api/v1/notifications").json()[0]
    assert notice["title"] == "Întrebare frecventă nouă"
    assert notice["href"] == "/admin#intrebari"
    assert "Întrebare notificată?" in notice["message"]
