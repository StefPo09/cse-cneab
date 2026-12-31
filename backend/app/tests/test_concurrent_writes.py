"""Simultaneous writes, which the load test first showed to break these rules."""

import asyncio

from fastapi.testclient import TestClient
import httpx
import pytest
from sqlalchemy import delete

from app.api.v1.endpoints import events, posts
from app.core.config import settings
from app.core.db import SessionLocal, engine
from app.main import app
from app.models.event import Event
from app.models.post import Post

PASSWORD = "parola-de-test-lunga"
PREFIX = "simultan"


async def _forget() -> None:
    async with SessionLocal() as db:
        await db.execute(delete(Post).where(Post.slug.startswith(PREFIX)))
        await db.execute(delete(Event).where(Event.slug.startswith(PREFIX)))
        await db.commit()
    await engine.dispose()


@pytest.fixture
def admin_cookies(seed_accounts, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(settings, "auth_secret_key", "test-only-secret-key-with-32-characters")
    seed_accounts([("admin", PASSWORD, "admin")])
    with TestClient(app, client=("10.0.0.1", 50000)) as client:
        response = client.post("/api/v1/auth/login", json={"username": "admin", "password": PASSWORD})
        assert response.status_code == 200
        cookies = dict(client.cookies)
    yield cookies
    asyncio.run(_forget())


@pytest.fixture
def meet(monkeypatch: pytest.MonkeyPatch):
    """Hold every request after its first checks until all of them got that far.

    Without this the race depends on timing and a test could pass by luck.
    """
    def arrange(count: int) -> None:
        barrier = asyncio.Barrier(count)

        async def check_media_reference(*_args) -> None:
            await asyncio.wait_for(barrier.wait(), timeout=10)

        for module in (posts, events):
            monkeypatch.setattr(module, "check_media_reference", check_media_reference)

    return arrange


def together(cookies, requests) -> list[int]:
    """Send every (method, url, body) at the same moment; the sorted statuses."""
    async def run() -> list[int]:
        await engine.dispose()
        transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
        async with httpx.AsyncClient(
            transport=transport, base_url="http://testserver", cookies=cookies
        ) as client:
            responses = await asyncio.gather(
                *(client.request(method, url, json=body) for method, url, body in requests)
            )
        await engine.dispose()
        return sorted(response.status_code for response in responses)

    return asyncio.run(run())


def post(slug: str, **fields) -> dict:
    return {"title": "Articol", "slug": slug, "content": "Text", **fields}


def event(slug: str) -> dict:
    return {
        "title": "Eveniment", "slug": slug, "description": "Text",
        "starts_at": "2027-05-01T10:00:00",
    }


@pytest.mark.parametrize(("url", "payload"), [("/api/v1/posts", post), ("/api/v1/events", event)])
def test_the_same_new_slug_is_created_once(admin_cookies, meet, url, payload) -> None:
    meet(6)
    requests = [("POST", url, payload(f"{PREFIX}-nou"))] * 6
    assert together(admin_cookies, requests) == [201] + [409] * 5


@pytest.mark.parametrize(("url", "payload"), [("/api/v1/posts", post), ("/api/v1/events", event)])
def test_two_edits_cannot_take_the_same_slug(admin_cookies, meet, url, payload) -> None:
    with TestClient(app, cookies=admin_cookies) as client:
        ids = [
            client.post(url, json=payload(f"{PREFIX}-{number}")).json()["id"] for number in range(10)
        ]
    meet(10)
    requests = [("PATCH", f"{url}/{item}", {"slug": f"{PREFIX}-ales"}) for item in ids]
    assert together(admin_cookies, requests) == [200] + [409] * 9


def test_pin_limit_holds_for_new_posts(admin_cookies, meet) -> None:
    meet(6)
    requests = [
        ("POST", "/api/v1/posts", post(
            f"{PREFIX}-fixat-{number}", post_type="impact", status="published", is_pinned=True
        ))
        for number in range(6)
    ]
    assert together(admin_cookies, requests) == [201] * 2 + [409] * 4


def test_pin_limit_holds_for_edited_posts(admin_cookies, meet) -> None:
    with TestClient(app, cookies=admin_cookies) as client:
        ids = [
            client.post("/api/v1/posts", json=post(
                f"{PREFIX}-editat-{number}", post_type="impact", status="published"
            )).json()["id"]
            for number in range(10)
        ]
    meet(10)
    requests = [("PATCH", f"/api/v1/posts/{item}", {"is_pinned": True}) for item in ids]
    assert together(admin_cookies, requests) == [200] * 2 + [409] * 8
