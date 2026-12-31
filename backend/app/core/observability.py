"""Request IDs and structured logs (see reference/monitoring.md).

Nothing here records query strings, bodies, addresses or account names.
"""

from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
import json
import logging
from logging.handlers import TimedRotatingFileHandler
import re
import secrets

from starlette.requests import Request

from app.core.config import settings

REQUEST_ID_HEADER = "X-Request-ID"
# An ID set by the reverse proxy is kept, so both logs can be matched.
_ACCEPTED_ID = re.compile(r"[A-Za-z0-9-]{8,64}")
_FIELDS = ("method", "route", "status", "duration_ms")

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")


def new_request_id(incoming: str | None = None) -> str:
    if incoming and _ACCEPTED_ID.fullmatch(incoming):
        return incoming
    return secrets.token_hex(8)


def request_id_for(request: Request) -> str:
    return new_request_id(request.headers.get(REQUEST_ID_HEADER))


def route_template(scope) -> str:
    """"/api/v1/posts/{post_id}", never the address that was asked for."""
    # For an included router FastAPI keeps the full template here; the route
    # itself only knows its own part.
    context = scope.get("fastapi", {}).get("effective_route_context")
    path = getattr(context, "path", None) or getattr(scope.get("route"), "path", None)
    return path or "unmatched"


@contextmanager
def job_context(name: str):
    """Give one run of a background job its own ID in the logs."""
    token = request_id_var.set(f"{name}-{secrets.token_hex(4)}")
    try:
        yield
    finally:
        request_id_var.reset(token)


class RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_var.get()
        return True


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "time": datetime.fromtimestamp(record.created, timezone.utc).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "request_id": getattr(record, "request_id", "-"),
            "message": record.getMessage(),
        }
        entry.update({name: getattr(record, name) for name in _FIELDS if hasattr(record, name)})
        if record.exc_info:
            entry["exception"] = self.formatException(record.exc_info)
        return json.dumps(entry, ensure_ascii=False, default=str)


_TEXT_FORMAT = "%(levelname)s [%(name)s] [%(request_id)s] %(message)s"


def configure_logging() -> None:
    """Send the application's logs to stderr and, if set, to a rotating file."""
    app_logger = logging.getLogger("app")
    for handler in list(app_logger.handlers):
        if getattr(handler, "_cse", False):
            app_logger.removeHandler(handler)
            handler.close()

    formatter = (
        JsonFormatter() if settings.environment == "production" else logging.Formatter(_TEXT_FORMAT)
    )
    handlers: list[logging.Handler] = [logging.StreamHandler()]
    file_problem = None
    if settings.log_file:
        try:
            settings.log_file.parent.mkdir(parents=True, exist_ok=True)
            handlers.append(TimedRotatingFileHandler(
                settings.log_file,
                when="midnight",
                backupCount=settings.log_retention_days,
                encoding="utf-8",
                utc=True,
            ))
        except OSError as error:
            file_problem = error
    for handler in handlers:
        handler._cse = True
        handler.addFilter(RequestIdFilter())
        handler.setFormatter(formatter)
        app_logger.addHandler(handler)
    app_logger.setLevel(logging.INFO)
    app_logger.propagate = False
    if file_problem:
        app_logger.warning("The log file cannot be written: %s", file_problem)
