import asyncio
from collections import Counter
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
import json
import logging
import sqlite3

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.engine import make_url
from sqlalchemy.exc import OperationalError

from app.core import monitoring, observability
from app.core.config import settings
from app.core.db import get_db
from app.main import app

ADMIN = ("admin-watch", "admin-watch-password", "admin")
PRESIDENT = ("president-watch", "president-watch-password", "president")
EMAILS = {ADMIN[0]: "admin@example.test"}


@pytest.fixture(autouse=True)
def clean_slate(monkeypatch: pytest.MonkeyPatch, seed_accounts):
    monkeypatch.setattr(settings, "auth_secret_key", "monitoring-tests-secret-key-32-chars-min")
    seed_accounts((ADMIN, PRESIDENT), emails=EMAILS)
    with database() as connection:
        for table in ("metric_buckets", "email_deliveries", "notifications"):
            connection.execute(f"DELETE FROM {table}")
    monitoring.reset()
    yield
    monitoring.reset()


def database():
    connection = sqlite3.connect(make_url(settings.database_url).database, isolation_level=None)
    connection.execute("PRAGMA foreign_keys=ON")
    return closing(connection)


def signed_in(account) -> TestClient:
    client = TestClient(app, client=("127.0.0.1", 5000))
    response = client.post("/api/v1/auth/login", json={"username": account[0], "password": account[1]})
    assert response.status_code == 200
    return client


def visitor() -> TestClient:
    return TestClient(app, client=("127.0.0.1", 5000))


def vital(**changes):
    return {"name": "LCP", "value": 1800, "page": "home", "device": "mobile", **changes}


def queue_email(created: datetime, *, status="pending", attempts=0, next_attempt: datetime | None = None):
    with database() as connection:
        admin_id = connection.execute("SELECT id FROM users WHERE role = 'admin'").fetchone()[0]
        notification = connection.execute(
            "INSERT INTO notifications (user_id, title, message) VALUES (?, 'Test', 'Test')", (admin_id,)
        ).lastrowid
        connection.execute(
            "INSERT INTO email_deliveries (notification_id, status, attempts, created_at, next_attempt_at)"
            " VALUES (?, ?, ?, ?, ?)",
            (
                notification, status, attempts,
                created.strftime("%Y-%m-%d %H:%M:%S.%f"),
                (next_attempt or created).strftime("%Y-%m-%d %H:%M:%S.%f"),
            ),
        )


def test_every_response_has_a_request_id_and_the_log_uses_it(caplog) -> None:
    with caplog.at_level(logging.INFO, logger="app"):
        caplog.handler.addFilter(observability.RequestIdFilter())
        first = visitor().get("/api/v1/faq")
        second = visitor().get("/api/v1/faq", headers={"X-Request-ID": "from-the-proxy-123"})
        unsafe = visitor().get("/api/v1/faq", headers={"X-Request-ID": "bad id\twith spaces"})

    assert first.headers["x-request-id"] != second.headers["x-request-id"]
    assert second.headers["x-request-id"] == "from-the-proxy-123"
    assert unsafe.headers["x-request-id"] != "bad id\twith spaces"
    logged = {record.request_id for record in caplog.records if record.name == "app.requests"}
    assert {first.headers["x-request-id"], "from-the-proxy-123"} <= logged


def test_request_logs_hold_the_route_template_and_no_query(caplog) -> None:
    with caplog.at_level(logging.INFO, logger="app"):
        visitor().get("/api/v1/search?q=secret-words")
        visitor().get("/api/v1/posts/987654")
        visitor().get("/api/v1/health")

    messages = [record.getMessage() for record in caplog.records if record.name == "app.requests"]
    assert any("route=/api/v1/search status=200" in message for message in messages)
    assert any("route=/api/v1/posts/{post_id} status=404" in message for message in messages)
    assert not any("secret-words" in message or "987654" in message or "health" in message for message in messages)


def test_an_unhandled_error_gives_the_visitor_only_the_request_id(caplog) -> None:
    async def broken():
        raise RuntimeError("database detail that stays on the server")
        yield  # pragma: no cover

    app.dependency_overrides[get_db] = broken
    try:
        with caplog.at_level(logging.INFO, logger="app"):
            response = visitor().get("/api/v1/faq", headers={"X-Request-ID": "failing-request-1"})
    finally:
        app.dependency_overrides.pop(get_db)

    assert response.status_code == 500
    assert response.headers["x-request-id"] == "failing-request-1"
    assert response.headers["cache-control"] == "no-store"
    assert "failing-request-1" in response.json()["detail"]
    assert "database detail" not in response.text
    assert any(record.exc_info for record in caplog.records if record.name == "app.requests")


def test_logs_are_json_lines_in_a_rotating_file(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "log_file", tmp_path / "logs" / "api.log")
    monkeypatch.setattr(settings, "log_retention_days", 3)
    app_logger = logging.getLogger("app")
    before = (app_logger.level, app_logger.propagate)
    try:
        observability.configure_logging()
        rotating = next(h for h in app_logger.handlers if hasattr(h, "backupCount"))
        assert rotating.backupCount == 3
        with observability.job_context("email-queue"):
            logging.getLogger("app.core.test").warning("queued")
        entry = json.loads((tmp_path / "logs" / "api.log").read_text(encoding="utf-8").splitlines()[-1])
        assert entry["message"] == "queued"
        assert entry["request_id"].startswith("email-queue-")
    finally:
        for handler in list(app_logger.handlers):
            if getattr(handler, "_cse", False):
                app_logger.removeHandler(handler)
                handler.close()
        app_logger.setLevel(before[0])
        app_logger.propagate = before[1]


def test_vitals_are_counted_without_a_cookie_or_visitor_data() -> None:
    client = visitor()
    for value in (900, 1800, 2200, 5000):
        response = client.post("/api/v1/vitals", json=vital(value=value))
        assert response.status_code == 204
        assert "set-cookie" not in response.headers
    asyncio.run(monitoring.flush())

    with database() as connection:
        rows = connection.execute("SELECT * FROM metric_buckets").fetchall()
        columns = [row[1] for row in connection.execute("PRAGMA table_info(metric_buckets)")]
    assert columns == ["day", "kind", "name", "label", "release", "bucket", "count"]
    assert {(row[1], row[2], row[3]) for row in rows} == {("vital", "LCP", "home/mobile")}
    assert sum(row[6] for row in rows) == 4


@pytest.mark.parametrize(
    "body",
    [
        vital(name="TTFB"),
        vital(page="/noutati/titlu?email=a@b.ro"),
        vital(device="iPhone 15"),
        vital(value=-1),
        vital(email="ana@example.test"),
    ],
)
def test_vitals_reject_anything_outside_the_closed_lists(body) -> None:
    assert visitor().post("/api/v1/vitals", json=body).status_code == 422


def test_vitals_reject_other_sites_large_bodies_and_floods(monkeypatch) -> None:
    other = visitor().post("/api/v1/vitals", json=vital(), headers={"Origin": "https://evil.example"})
    assert other.status_code == 403
    large = visitor().post("/api/v1/vitals", content=b"x" * 2000)
    assert large.status_code == 413

    monkeypatch.setattr(monitoring, "VITALS_PER_MINUTE", 2)
    monkeypatch.setattr(monitoring, "monotonic", lambda: 1000.0)
    monitoring.reset()
    for _ in range(5):
        assert visitor().post("/api/v1/vitals", json=vital()).status_code == 204
    assert sum(monitoring._pending.values()) == 2


def test_summary_is_for_administrators_only() -> None:
    assert visitor().get("/api/v1/monitoring").status_code == 401
    assert signed_in(PRESIDENT).get("/api/v1/monitoring").status_code == 403
    assert signed_in(ADMIN).get("/api/v1/monitoring?days=31").status_code == 422


def test_summary_reports_latency_errors_queries_vitals_and_trend(monkeypatch) -> None:
    monkeypatch.setattr(settings, "app_release", "abc1234")
    admin = signed_in(ADMIN)
    monitoring.reset()
    for duration in (3, 3, 3, 900):
        monitoring.record_request("GET /api/v1/example", 200, duration)
    monitoring.record_request("GET /api/v1/example", 500, 3)
    for value in (0.02, 0.02, 0.3):
        monitoring.record_vital("CLS", value, "home", "desktop")
    admin.get("/api/v1/faq")

    body = admin.get("/api/v1/monitoring").json()

    routes = {item["route"]: item for item in body["routes"]}
    example = routes["GET /api/v1/example"]
    assert (example["requests"], example["server_errors"]) == (5, 1)
    assert (example["p75_ms"], example["p95_ms"]) == (5, 1000)
    # Queries made while answering are timed under the same route.
    assert routes["GET /api/v1/faq"]["query_p95_ms"] is not None
    assert body["vitals"] == [{
        "metric": "CLS", "page": "home", "device": "desktop", "samples": 3,
        "p75": 0.5, "p75_over": False, "rating": "poor",
    }]
    assert body["release"] == "abc1234"
    assert body["trend"][0]["release"] == "abc1234"
    assert body["trend"][0]["server_errors"] == 1


def test_percentiles_and_ratings() -> None:
    bounds = monitoring.VITAL_BOUNDS["LCP"]
    assert monitoring.percentile(Counter(), bounds, 0.75) == (None, False)
    assert monitoring.percentile(Counter({len(bounds): 1}), bounds, 0.75) == (10000, True)
    assert monitoring.rating("LCP", 2500, False) == "good"
    assert monitoring.rating("LCP", 3000, False) == "needs-improvement"
    assert monitoring.rating("INP", 1000, False) == "poor"


def test_email_queue_state_counts_pending_retrying_failed_and_late_work() -> None:
    now = datetime.now(timezone.utc)
    queue_email(now - timedelta(minutes=90), attempts=2, next_attempt=now + timedelta(hours=1))
    queue_email(now - timedelta(minutes=40))
    queue_email(now - timedelta(days=2), status="failed", attempts=6)
    queue_email(now - timedelta(days=3), status="sent")

    body = signed_in(ADMIN).get("/api/v1/monitoring").json()

    email = body["email"]
    assert (email["pending"], email["retrying"], email["failed"], email["overdue"]) == (2, 1, 1, 1)
    assert email["oldest_pending_minutes"] in (90, 91)
    assert any("e-mailuri" in alert for alert in body["alerts"])


def test_database_locks_are_counted() -> None:
    class Failure:
        original_exception = sqlite3.OperationalError("database is locked")

    monitoring._query_failed(Failure())
    assert signed_in(ADMIN).get("/api/v1/monitoring").json()["database_locked"] == 1


def test_an_error_spike_alerts_admins_once() -> None:
    for _ in range(5):
        monitoring.record_request("GET /api/v1/example", 500, 3)

    assert asyncio.run(monitoring.send_alerts()) == ["Multe erori de server"]
    assert asyncio.run(monitoring.send_alerts()) == []
    with database() as connection:
        rows = connection.execute(
            "SELECT u.role, n.href FROM notifications n JOIN users u ON u.id = n.user_id"
        ).fetchall()
        emails = connection.execute("SELECT COUNT(*) FROM email_deliveries").fetchone()[0]
    assert rows == [("admin", "/admin#monitorizare")]
    assert emails == 1

    # Read, but still inside the cooldown; later it may be raised again.
    with database() as connection:
        connection.execute("UPDATE notifications SET read_at = CURRENT_TIMESTAMP")
    assert asyncio.run(monitoring.send_alerts()) == []
    later = datetime.now(timezone.utc) + timedelta(hours=7)
    assert asyncio.run(monitoring.send_alerts(later)) == ["Multe erori de server"]


def test_a_few_errors_among_many_requests_do_not_alert() -> None:
    for index in range(200):
        monitoring.record_request("GET /api/v1/example", 500 if index < 5 else 200, 3)
    assert asyncio.run(monitoring.send_alerts()) == []


def test_a_late_email_queue_alerts_without_queueing_another_email() -> None:
    queue_email(datetime.now(timezone.utc) - timedelta(hours=1))
    assert asyncio.run(monitoring.send_alerts()) == ["Coada de e-mailuri întârzie"]
    with database() as connection:
        assert connection.execute("SELECT COUNT(*) FROM email_deliveries").fetchone()[0] == 1


def test_a_failed_save_breaks_no_request_and_keeps_the_counts(monkeypatch) -> None:
    def no_database():
        raise OperationalError("select", {}, Exception("disk full"))

    monitoring.record_vital("INP", 80, "home", "mobile")
    monkeypatch.setattr(monitoring, "SessionLocal", no_database)
    with pytest.raises(OperationalError):
        asyncio.run(monitoring.flush())
    assert visitor().post("/api/v1/vitals", json=vital()).status_code == 204
    assert visitor().get("/api/v1/faq").status_code == 200
    assert sum(count for key, count in monitoring._pending.items() if key[1] == "vital") == 2


def test_old_measurements_are_deleted() -> None:
    with database() as connection:
        for age in (0, 29, 30, 90):
            connection.execute(
                "INSERT INTO metric_buckets VALUES (?, 'event', 'x', '', '', 0, 1)",
                ((date(2030, 1, 31) - timedelta(days=age)).isoformat(),),
            )
    asyncio.run(monitoring.purge_old_metrics(date(2030, 1, 31)))
    with database() as connection:
        assert connection.execute("SELECT COUNT(*) FROM metric_buckets").fetchone()[0] == 2
