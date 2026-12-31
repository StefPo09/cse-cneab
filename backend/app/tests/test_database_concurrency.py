"""Simultaneous voting, editing, notification creation and e-mail sending.

The test checks that nothing is lost or duplicated, so writers wait longer than
in production: a slow CI runner must not fail it. To measure instead, choose the
workload and keep the production timeout; `-s` prints the latencies:

    CONCURRENCY_SCALE=10 CONCURRENCY_IN_FLIGHT=50 CONCURRENCY_BUSY_TIMEOUT_MS=5000 \
        uv run pytest -q -s app/tests/test_database_concurrency.py -k concurrent
"""

import asyncio
from collections import Counter
from contextlib import closing
import logging
import os
import sqlite3
from time import perf_counter

from fastapi.testclient import TestClient
import httpx
import pytest
from sqlalchemy.exc import OperationalError

from app.core import database_maintenance as maintenance, db, email, monitoring
from app.core.config import settings
from app.core.email_queue import process_due_emails
from app.main import app

SCALE = int(os.environ.get("CONCURRENCY_SCALE", "1"))
VOTERS = 30 * SCALE
MESSAGES = 15 * SCALE
EDITS = 15 * SCALE
IN_FLIGHT = int(os.environ.get("CONCURRENCY_IN_FLIGHT", "25"))
BUSY_TIMEOUT_MS = int(os.environ.get("CONCURRENCY_BUSY_TIMEOUT_MS", "30000"))
_TABLES = ("notifications", "feedback", "polls", "posts")


def query(sql: str, *parameters):
    with closing(sqlite3.connect(maintenance.current_database())) as connection:
        return connection.execute(sql, parameters).fetchall()


def clear() -> None:
    with closing(sqlite3.connect(maintenance.current_database())) as connection, connection:
        connection.execute("PRAGMA foreign_keys=ON")
        for table in _TABLES:
            connection.execute(f"DELETE FROM {table}")


@pytest.fixture(autouse=True)
def accounts(seed_accounts, monkeypatch):
    monkeypatch.setattr(settings, "auth_secret_key", "database-test-secret-key-that-is-long-enough")
    seed_accounts(
        [
            ("admin-test", "admin-test-password-123", "admin"),
            ("president-test", "president-test-password", "president"),
        ],
        {"admin-test": "admin@example.org", "president-test": "president@example.org"},
    )
    clear()
    monitoring.reset()
    yield
    clear()
    monitoring.reset()


def locks_counted() -> int:
    return sum(count for key, count in monitoring._pending.items() if key[2] == "database_locked")


def browser(number: int) -> httpx.AsyncClient:
    """A visitor with an address of their own."""
    transport = httpx.ASGITransport(app=app, client=(f"10.{number // 250}.{number % 250}.7", 5000))
    return httpx.AsyncClient(transport=transport, base_url="http://testserver")


async def workload(sent: list[str]) -> tuple[Counter, list[float]]:
    statuses: Counter = Counter()
    durations: list[float] = []
    gate = asyncio.Semaphore(IN_FLIGHT)

    async def call(kind: str, client: httpx.AsyncClient, method: str, url: str, **options):
        async with gate:
            started = perf_counter()
            response = await client.request(method, url, **options)
            durations.append((perf_counter() - started) * 1000)
        statuses[kind, response.status_code] += 1
        return response

    admin = browser(0)
    voters = [browser(number) for number in range(1, VOTERS + 1)]
    writers = [browser(number) for number in range(VOTERS + 1, VOTERS + MESSAGES + 1)]
    try:
        await admin.post(
            "/api/v1/auth/login",
            json={"username": "admin-test", "password": "admin-test-password-123"},
        )
        poll = (await admin.post("/api/v1/polls", json={
            "question": "Test de sarcină?",
            "status": "open",
            "options": [{"text": "Da"}, {"text": "Nu"}],
        })).json()
        post = (await admin.post("/api/v1/posts", json={
            "title": "Articol", "slug": "articol-sarcina", "content": "Text", "status": "published",
        })).json()

        def vote(number: int):
            option = poll["options"][number % 2]["id"]
            url = f"/api/v1/polls/{poll['id']}/options/{option}/vote"
            return call("vote", voters[number], "POST", url)

        async def drain_queue():
            for _ in range(5):
                await process_due_emails()
                await asyncio.sleep(0)

        async def check():
            assert await asyncio.to_thread(maintenance.check_integrity, maintenance.current_database()) == []

        await asyncio.gather(
            # Everybody votes twice at once: a double click must count once.
            *(vote(number) for number in range(VOTERS) for _ in range(2)),
            *(
                call("message", client, "POST", "/api/v1/feedback", json={
                    "category": "altele", "message": f"Ideea numărul {number} pentru consiliu.",
                })
                for number, client in enumerate(writers)
            ),
            *(
                call("edit", admin, "PATCH", f"/api/v1/posts/{post['id']}", json={"excerpt": f"v{number}"})
                for number in range(EDITS)
            ),
            *(call("notifications", admin, "GET", "/api/v1/notifications") for _ in range(EDITS)),
            drain_queue(),
            drain_queue(),
            check(),
        )
        while await process_due_emails():
            pass
    finally:
        for client in (admin, *voters, *writers):
            await client.aclose()
        await db.engine.dispose()
    return statuses, durations


def test_concurrent_reads_and_writes_lose_and_duplicate_nothing(monkeypatch) -> None:
    sent: list[str] = []
    monkeypatch.setattr(db, "BUSY_TIMEOUT_MS", BUSY_TIMEOUT_MS)
    asyncio.run(db.engine.dispose())  # new connections take this timeout
    monkeypatch.setattr(email, "configuration_problem", lambda: None)
    monkeypatch.setattr(
        email, "send_email", lambda address, *, subject, message: sent.append(f"{address} {subject}")
    )

    statuses, durations = asyncio.run(workload(sent))

    assert statuses == {
        ("vote", 200): VOTERS,
        ("vote", 409): VOTERS,
        ("message", 201): MESSAGES,
        ("edit", 200): EDITS,
        ("notifications", 200): EDITS,
    }
    assert query("SELECT count(*) FROM poll_votes") == [(VOTERS,)]
    assert query("SELECT sum(vote_count) FROM poll_options") == [(VOTERS,)]
    assert query("SELECT count(*) FROM feedback") == [(MESSAGES,)]
    # Each message, the poll and the post notify both members of staff.
    notified = (MESSAGES + 2) * 2
    assert query("SELECT count(*) FROM notifications") == [(notified,)]
    assert query("SELECT status, count(*) FROM email_deliveries GROUP BY status") == [("sent", notified)]
    assert len(sent) == notified
    assert locks_counted() == 0

    ordered = sorted(durations)
    percentile = {p: ordered[min(len(ordered) - 1, len(ordered) * p // 100)] for p in (50, 95, 99)}
    print(
        f"\n{len(ordered)} requests, ms: p50={percentile[50]:.0f} p95={percentile[95]:.0f} "
        f"p99={percentile[99]:.0f} max={ordered[-1]:.0f}; {len(sent)} e-mails"
    )


def test_a_locked_database_answers_503_and_writes_nothing(monkeypatch, caplog) -> None:
    monkeypatch.setattr(db, "BUSY_TIMEOUT_MS", 100)
    asyncio.run(db.engine.dispose())  # new connections take the short timeout
    client = TestClient(app, client=("127.0.0.1", 5000))
    message = {"category": "altele", "message": "Un mesaj care nu trebuie să ajungă în jurnal."}

    try:
        with closing(sqlite3.connect(maintenance.current_database(), isolation_level=None)) as holder:
            holder.execute("BEGIN IMMEDIATE")
            with caplog.at_level(logging.WARNING, "app"):
                response = client.post("/api/v1/feedback", json=message)
            holder.execute("ROLLBACK")

        assert response.status_code == 503
        assert response.headers["retry-after"] == "5"
        assert "ocupat" in response.json()["detail"]
        assert "The database is locked." in caplog.text
        assert "jurnal" not in caplog.text
        assert locks_counted() == 1
        assert query("SELECT count(*) FROM feedback") == [(0,)]

        # Once the lock is gone, the same request works.
        assert client.post("/api/v1/feedback", json=message).status_code == 201
    finally:
        asyncio.run(db.engine.dispose())


def test_other_database_errors_stay_server_errors(monkeypatch) -> None:
    from app.core.db import get_db

    async def broken():
        raise OperationalError("SELECT 1", {}, sqlite3.OperationalError("disk I/O error"))
        yield

    monkeypatch.setitem(app.dependency_overrides, get_db, broken)
    client = TestClient(app, raise_server_exceptions=False)

    assert client.get("/api/v1/faq").status_code == 500
