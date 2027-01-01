from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

# Closed lists: nothing a visitor types can reach the measurements.
PageCategory = Literal[
    "home", "news", "news-article", "results", "result-article", "events", "event",
    "documents", "team", "member", "polls", "faq", "get-involved", "search",
    "privacy", "contact", "admin", "other",
]


class VitalReport(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Literal["LCP", "INP", "CLS"]
    value: float = Field(ge=0, le=600_000, allow_inf_nan=False)
    page: PageCategory
    device: Literal["mobile", "desktop"]


class RouteStats(BaseModel):
    route: str
    requests: int
    server_errors: int
    client_errors: int
    p75_ms: float | None
    p75_over: bool
    p95_ms: float | None
    p95_over: bool
    query_p95_ms: float | None
    query_p95_over: bool


class VitalStats(BaseModel):
    metric: str
    page: str
    device: str
    samples: int
    p75: float
    p75_over: bool
    rating: Literal["good", "needs-improvement", "poor"]


class DayStats(BaseModel):
    day: date
    release: str
    requests: int
    server_errors: int
    p75_ms: float | None
    p75_over: bool
    lcp_p75_ms: float | None
    lcp_p75_over: bool


class EmailQueueStats(BaseModel):
    pending: int
    retrying: int
    failed: int
    overdue: int
    oldest_pending_minutes: int | None
    retries_in_period: int
    failures_in_period: int


class MonitoringResponse(BaseModel):
    generated_at: datetime
    days: int
    release: str
    alerts: list[str]
    requests: int
    server_errors: int
    database_locked: int
    email: EmailQueueStats
    routes: list[RouteStats]
    vitals: list[VitalStats]
    trend: list[DayStats]
