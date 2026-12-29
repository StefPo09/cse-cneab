"""Web Vitals from visitors, and the measurements for administrators."""

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import monitoring
from app.core.auth import CurrentUser, require_roles
from app.core.config import settings
from app.core.db import get_db
from app.models.metric_bucket import MetricBucket
from app.schemas.monitoring import (
    DayStats,
    EmailQueueStats,
    MonitoringResponse,
    RouteStats,
    VitalReport,
    VitalStats,
)

vitals_router = APIRouter()
router = APIRouter()
admin_only = require_roles("admin")


@vitals_router.post("", status_code=status.HTTP_204_NO_CONTENT)
async def report_vital(report: VitalReport, request: Request) -> None:
    """Anonymous: no cookie or address is read, and only counts are kept."""
    origin = request.headers.get("origin")
    if origin and origin.rstrip("/") not in {allowed.rstrip("/") for allowed in settings.cors_origins}:
        raise HTTPException(status_code=403, detail="Origine nepermisă.")
    monitoring.record_vital(report.name, report.value, report.page, report.device)


def _p(buckets: Counter, share: float, bounds=monitoring.LATENCY_BOUNDS):
    return monitoring.percentile(buckets, bounds, share)


@router.get("", response_model=MonitoringResponse)
async def monitoring_summary(
    days: int = Query(default=7, ge=1, le=monitoring.RETENTION_DAYS),
    _: CurrentUser = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
) -> MonitoringResponse:
    await monitoring.flush()
    now = datetime.now(timezone.utc)
    rows = await db.scalars(
        select(MetricBucket).where(MetricBucket.day > now.date() - timedelta(days=days))
    )

    latency: dict[str, Counter] = defaultdict(Counter)
    queries: dict[str, Counter] = defaultdict(Counter)
    statuses: dict[str, Counter] = defaultdict(Counter)
    vitals: dict[tuple[str, str], Counter] = defaultdict(Counter)
    events: Counter = Counter()
    day_latency: dict[tuple, Counter] = defaultdict(Counter)
    day_status: dict[tuple, Counter] = defaultdict(Counter)
    day_lcp: dict[tuple, Counter] = defaultdict(Counter)
    for row in rows:
        period = (row.day, row.release)
        if row.kind == "api":
            latency[row.name][row.bucket] += row.count
            statuses[row.name][row.label] += row.count
            day_latency[period][row.bucket] += row.count
            day_status[period][row.label] += row.count
        elif row.kind == "db":
            queries[row.name][row.bucket] += row.count
        elif row.kind == "vital":
            vitals[(row.name, row.label)][row.bucket] += row.count
            if row.name == "LCP":
                day_lcp[period][row.bucket] += row.count
        else:
            events[row.name] += row.count

    routes = []
    for route, buckets in latency.items():
        p75, p75_over = _p(buckets, 0.75)
        p95, p95_over = _p(buckets, 0.95)
        query_p95, query_over = _p(queries.get(route, Counter()), 0.95)
        routes.append(RouteStats(
            route=route,
            requests=sum(buckets.values()),
            server_errors=statuses[route]["5xx"],
            client_errors=statuses[route]["4xx"],
            p75_ms=p75, p75_over=p75_over, p95_ms=p95, p95_over=p95_over,
            query_p95_ms=query_p95, query_p95_over=query_over,
        ))
    routes.sort(key=lambda item: (-item.server_errors, -item.requests, item.route))

    vital_stats = []
    for (metric, label), buckets in sorted(vitals.items()):
        page, _separator, device = label.partition("/")
        value, over = _p(buckets, 0.75, monitoring.VITAL_BOUNDS[metric])
        vital_stats.append(VitalStats(
            metric=metric, page=page, device=device, samples=sum(buckets.values()),
            p75=value, p75_over=over, rating=monitoring.rating(metric, value, over),
        ))

    trend = []
    for period in sorted(set(day_latency) | set(day_lcp), reverse=True):
        p75, over = _p(day_latency.get(period, Counter()), 0.75)
        lcp, lcp_over = _p(day_lcp.get(period, Counter()), 0.75, monitoring.VITAL_BOUNDS["LCP"])
        trend.append(DayStats(
            day=period[0], release=period[1],
            requests=sum(day_latency.get(period, Counter()).values()),
            server_errors=day_status.get(period, Counter())["5xx"],
            p75_ms=p75, p75_over=over, lcp_p75_ms=lcp, lcp_p75_over=lcp_over,
        ))

    queue = await monitoring.email_queue_state(db, now)
    return MonitoringResponse(
        generated_at=now,
        days=days,
        release=settings.app_release,
        alerts=[alert.message for alert in await monitoring.active_alerts(db)],
        requests=sum(item.requests for item in routes),
        server_errors=sum(item.server_errors for item in routes),
        database_locked=events["database_locked"],
        email=EmailQueueStats(
            **vars(queue),
            retries_in_period=events["email_retry"],
            failures_in_period=events["email_failed"],
        ),
        routes=routes[:50],
        vitals=vital_stats,
        trend=trend,
    )
