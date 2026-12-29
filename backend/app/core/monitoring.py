"""Measures requests, queries, Web Vitals and the e-mail queue, and alerts admins.

Measurements are added up in memory into daily histogram counts and written once a
minute, so no request waits for them and the table stays small whatever the traffic.
See reference/monitoring.md.
"""

import asyncio
from bisect import bisect_left
from collections import Counter
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import logging
from time import monotonic, perf_counter

from sqlalchemy import delete, event, func, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import SessionLocal, engine
from app.core.notifications import add_staff_notifications
from app.core.observability import job_context
from app.models.email_delivery import EmailDelivery
from app.models.metric_bucket import MetricBucket
from app.models.notification import Notification
from app.models.user import User

logger = logging.getLogger(__name__)

RETENTION_DAYS = 30
FLUSH_SECONDS = 60
SLOW_QUERY_MS = 500

# Upper bounds of each range; anything larger goes into one more. The "good" and
# "poor" limits of the Web Vitals are bounds, so they are counted exactly.
LATENCY_BOUNDS = (5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000)
VITAL_BOUNDS = {
    "LCP": (500, 1000, 1500, 2000, 2500, 3000, 4000, 6000, 10000),
    "INP": (50, 100, 200, 300, 500, 1000),
    "CLS": (0.01, 0.05, 0.1, 0.15, 0.25, 0.5),
}
VITAL_LIMITS = {"LCP": (2500, 4000), "INP": (200, 500), "CLS": (0.1, 0.25)}
# Beyond this many reports a minute the rest are dropped, so nobody can grow
# the work by sending them in a loop.
VITALS_PER_MINUTE = 600

# Alerts: what happened in the last 15 minutes, and how often one may repeat.
ALERT_WINDOW_MINUTES = 15
ALERT_MIN_SERVER_ERRORS = 5
ALERT_ERROR_RATE = 0.05
ALERT_LOCK_ERRORS = 5
ALERT_OVERDUE = timedelta(minutes=15)
ALERT_PENDING = 200
ALERT_COOLDOWN = timedelta(hours=6)
ALERT_HREF = "/admin#monitorizare"

# The route of the current request; queries outside one are not timed.
current_request: ContextVar[dict | None] = ContextVar("current_request", default=None)

_pending: Counter = Counter()
# minute -> requests, server errors, lock errors
_recent: dict[int, list[int]] = {}
_vitals_window = [0, 0]


def reset() -> None:
    _pending.clear()
    _recent.clear()
    _vitals_window[:] = [0, 0]


def _today() -> date:
    return datetime.now(timezone.utc).date()


def _count(kind: str, name: str, label: str = "", bucket: int = 0) -> None:
    _pending[(_today(), kind, name[:120], label[:40], settings.app_release, bucket)] += 1


def _window(index: int) -> None:
    minute = int(monotonic() // 60)
    for old in [key for key in _recent if key <= minute - ALERT_WINDOW_MINUTES]:
        del _recent[old]
    _recent.setdefault(minute, [0, 0, 0])[index] += 1


def record_request(route: str, status: int, duration_ms: float) -> None:
    _count("api", route, f"{status // 100}xx", bisect_left(LATENCY_BOUNDS, duration_ms))
    _window(0)
    if status >= 500:
        _window(1)


def record_vital(name: str, value: float, page: str, device: str) -> None:
    minute = int(monotonic() // 60)
    if _vitals_window[0] != minute:
        _vitals_window[:] = [minute, 0]
    _vitals_window[1] += 1
    if _vitals_window[1] <= VITALS_PER_MINUTE:
        _count("vital", name, f"{page}/{device}", bisect_left(VITAL_BOUNDS[name], value))


def record_event(name: str) -> None:
    _count("event", name)


@event.listens_for(engine.sync_engine, "before_cursor_execute")
def _query_started(_conn, _cursor, _statement, _parameters, context, _many) -> None:
    context._cse_started = perf_counter()


@event.listens_for(engine.sync_engine, "after_cursor_execute")
def _query_finished(_conn, _cursor, statement, _parameters, context, _many) -> None:
    started = getattr(context, "_cse_started", None)
    request = current_request.get()
    if started is None or request is None:
        return
    duration_ms = (perf_counter() - started) * 1000
    # The route is known only once the request has been matched.
    request["queries"].append(duration_ms)
    if duration_ms >= SLOW_QUERY_MS:
        # The statement has placeholders only; the values are never logged.
        logger.warning("Slow query duration_ms=%.0f sql=%s", duration_ms, " ".join(statement.split())[:300])


@event.listens_for(engine.sync_engine, "handle_error")
def _query_failed(context) -> None:
    message = str(context.original_exception).lower()
    if "database is locked" in message or "database is busy" in message:
        record_event("database_locked")
        _window(2)
        logger.error("The database is locked.")


def record_queries(route: str, durations: list[float]) -> None:
    for duration_ms in durations:
        _count("db", route, bucket=bisect_left(LATENCY_BOUNDS, duration_ms))


async def flush() -> None:
    if not _pending:
        return
    counts = dict(_pending)
    _pending.clear()
    keys = ("day", "kind", "name", "label", "release", "bucket")
    try:
        async with SessionLocal() as db:
            for key, count in counts.items():
                statement = insert(MetricBucket).values(**dict(zip(keys, key)), count=count)
                await db.execute(statement.on_conflict_do_update(
                    index_elements=list(keys),
                    set_={"count": MetricBucket.count + statement.excluded.count},
                ))
            await db.commit()
    except Exception:
        _pending.update(counts)  # kept for the next run
        raise


async def purge_old_metrics(today: date | None = None) -> None:
    async with SessionLocal() as db:
        await db.execute(delete(MetricBucket).where(
            MetricBucket.day <= (today or _today()) - timedelta(days=RETENTION_DAYS)
        ))
        await db.commit()


def percentile(buckets: Counter, bounds: tuple, share: float) -> tuple[float | None, bool]:
    """The upper bound of the range holding that share, and whether it is beyond the last."""
    total = sum(buckets.values())
    if not total:
        return None, False
    needed, seen = total * share, 0
    for index in sorted(buckets):
        seen += buckets[index]
        if seen >= needed:
            break
    return (bounds[-1], True) if index >= len(bounds) else (bounds[index], False)


def rating(metric: str, value: float, over: bool) -> str:
    good, poor = VITAL_LIMITS[metric]
    if over or value > poor:
        return "poor"
    return "good" if value <= good else "needs-improvement"


@dataclass
class EmailQueue:
    pending: int = 0
    retrying: int = 0
    failed: int = 0
    overdue: int = 0
    oldest_pending_minutes: int | None = None


async def email_queue_state(db: AsyncSession, now: datetime | None = None) -> EmailQueue:
    now = now or datetime.now(timezone.utc)
    pending = EmailDelivery.status == "pending"

    async def count(*conditions) -> int:
        return await db.scalar(select(func.count()).select_from(EmailDelivery).where(*conditions))

    oldest = await db.scalar(select(func.min(EmailDelivery.created_at)).where(pending))
    if oldest is not None and oldest.tzinfo is None:
        oldest = oldest.replace(tzinfo=timezone.utc)
    return EmailQueue(
        pending=await count(pending),
        retrying=await count(pending, EmailDelivery.attempts > 0),
        failed=await count(EmailDelivery.status == "failed"),
        overdue=await count(pending, EmailDelivery.next_attempt_at <= now - ALERT_OVERDUE),
        oldest_pending_minutes=None if oldest is None else max(0, int((now - oldest).total_seconds() // 60)),
    )


@dataclass(frozen=True)
class Alert:
    title: str
    message: str
    # Not for the e-mail queue: its alert could not leave through it.
    by_email: bool = True


async def active_alerts(db: AsyncSession) -> list[Alert]:
    minute = int(monotonic() // 60)
    recent = [counts for key, counts in _recent.items() if key > minute - ALERT_WINDOW_MINUTES]
    requests, errors, locks = (sum(column) for column in zip(*recent)) if recent else (0, 0, 0)
    alerts = []
    if errors >= ALERT_MIN_SERVER_ERRORS and errors >= requests * ALERT_ERROR_RATE:
        alerts.append(Alert(
            "Multe erori de server",
            f"{errors} din {requests} cereri au eșuat în ultimele {ALERT_WINDOW_MINUTES} minute.",
        ))
    if locks >= ALERT_LOCK_ERRORS:
        alerts.append(Alert(
            "Baza de date este blocată",
            f"{locks} operații au găsit baza de date blocată în ultimele {ALERT_WINDOW_MINUTES} minute.",
        ))
    queue = await email_queue_state(db)
    if queue.overdue or queue.pending >= ALERT_PENDING:
        alerts.append(Alert(
            "Coada de e-mailuri întârzie",
            f"{queue.pending} e-mailuri așteaptă, dintre care {queue.overdue} au întârziat.",
            by_email=False,
        ))
    return alerts


async def send_alerts(now: datetime | None = None) -> list[str]:
    """One notification per problem, not repeated while unread or within six hours."""
    now = now or datetime.now(timezone.utc)
    cutoff = (now - ALERT_COOLDOWN).replace(tzinfo=None)
    sent = []
    async with SessionLocal() as db:
        for alert in await active_alerts(db):
            repeated = await db.scalar(
                select(Notification.id).where(
                    Notification.href == ALERT_HREF,
                    Notification.title == alert.title,
                    (Notification.read_at.is_(None)) | (Notification.created_at >= cutoff),
                ).limit(1)
            )
            if repeated is not None:
                continue
            details = "Vezi secțiunea „Monitorizare” din panoul de administrare."
            if alert.by_email:
                await add_staff_notifications(
                    db, title=alert.title, message=alert.message, href=ALERT_HREF,
                    details=details, priority="important", kind="warning", roles=("admin",),
                )
            else:
                admins = await db.scalars(
                    select(User.id).where(User.role == "admin", User.is_active.is_(True))
                )
                for admin_id in admins.all():
                    db.add(Notification(
                        user_id=admin_id, title=alert.title, message=alert.message,
                        details=details, priority="important", kind="warning", href=ALERT_HREF,
                    ))
            logger.warning("Alert: %s", alert.message)
            sent.append(alert.title)
        await db.commit()
    return sent


async def run_monitoring_worker() -> None:
    while True:
        await asyncio.sleep(FLUSH_SECONDS)
        with job_context("monitoring"):
            for step in (flush, send_alerts, purge_old_metrics):
                try:
                    await step()
                except Exception:
                    logger.exception("Monitoring step %s failed.", step.__name__)
