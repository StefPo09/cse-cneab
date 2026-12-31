import asyncio
from contextlib import asynccontextmanager
import logging
from time import perf_counter

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.requests import Request
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import OperationalError

from app.api.v1.router import api_router
from app.core import monitoring
from app.core.cache_policy import apply_cache_policy
from app.core.config import settings
from app.core.database_maintenance import run_maintenance_worker
from app.core.auth import (
    BROWSER_COOKIE,
    BROWSER_COOKIE_MAX_AGE,
    browser_identifier_hash,
    issue_browser_id,
    sign_browser_id,
    verify_browser_cookie,
)
from app.core.db import SessionLocal
from app.core.db_monitoring import is_lock_error
from app.core.email_queue import run_worker
from app.core.media import MAX_BYTES
from app.core.media_files import MEDIA_URL_PREFIX
from app.core.observability import (
    REQUEST_ID_HEADER,
    configure_logging,
    request_id_for,
    request_id_var,
    route_template,
)
from app.core.feedback_retention import run_retention_worker
from app.models.login_attempt import LoginAttempt
from app.models.two_factor import TwoFactorSettings

logger = logging.getLogger("app.requests")

production = settings.environment == "production"


class _HideSearchQueries(logging.Filter):
    """What visitors search for is not kept in the access log."""

    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        if isinstance(args, tuple) and len(args) == 5:
            path = str(args[2])
            if path.startswith("/api/v1/search?"):
                record.args = (*args[:2], "/api/v1/search", *args[3:])
        return True


logging.getLogger("uvicorn.access").addFilter(_HideSearchQueries())


async def _warn_if_two_factor_key_is_missing() -> None:
    """Accounts that use two-factor sign-in cannot sign in without the key."""
    if settings.two_factor_encryption_key:
        return
    async with SessionLocal() as db:
        try:
            enrolled = await db.scalar(select(TwoFactorSettings.user_id).limit(1))
        except OperationalError:  # the tables are not migrated yet
            return
    if enrolled is not None:
        logger.error("TWO_FACTOR_ENCRYPTION_KEY is missing, but accounts use two-factor sign-in.")


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings.environment != "test":
        configure_logging()
    await _warn_if_two_factor_key_is_missing()
    # Sends queued e-mails in the background, so requests never wait for SMTP,
    # deletes ideas and complaints past their retention period and checks the
    # health of the database.
    workers = [
        asyncio.create_task(run_worker()),
        asyncio.create_task(run_retention_worker()),
        asyncio.create_task(run_maintenance_worker()),
        asyncio.create_task(monitoring.run_monitoring_worker()),
    ]
    try:
        yield
    finally:
        for worker in workers:
            worker.cancel()
        await asyncio.gather(*workers, return_exceptions=True)
        try:
            await monitoring.flush()
        except Exception:
            logger.exception("The last measurements could not be saved.")


app = FastAPI(
    lifespan=lifespan,
    title="CȘE CNEAB API",
    version="0.1.0",
    docs_url=None if production else "/docs",
    redoc_url=None if production else "/redoc",
    openapi_url=None if production else "/openapi.json",
)

@app.exception_handler(OperationalError)
async def database_busy(_: Request, error: OperationalError) -> JSONResponse:
    """A writer waited the whole busy timeout. Nothing is retried here: the
    request may not be safe to repeat, so the person decides."""
    if not is_lock_error(error.orig):
        raise error
    return JSONResponse(
        status_code=503,
        content={"detail": "Serverul este ocupat momentan. Încearcă din nou în câteva secunde."},
        headers={"Retry-After": "5"},
    )


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-Requested-With", "X-File-Name", "X-Alt-Text", "X-Decorative"],
)


@app.middleware("http")
async def enforce_browser_bans(request: Request, call_next):
    if not settings.auth_secret_key or len(settings.auth_secret_key) < 32:
        return await call_next(request)
    # Public files may be cached, so they set no cookie, and a ban on signing
    # in does not hide the pictures of public pages.
    if request.url.path.startswith(MEDIA_URL_PREFIX):
        return await call_next(request)
    # Web Vitals are anonymous: no cookie, no ban lookup, and a tiny body.
    if request.url.path == "/api/v1/vitals":
        if int(request.headers.get("content-length") or 0) > 1_000:
            return JSONResponse(status_code=413, content={"detail": "Cererea depășește dimensiunea maximă permisă."})
        return await call_next(request)
    browser_id = verify_browser_cookie(request.cookies.get(BROWSER_COOKIE))
    new_browser_cookie = browser_id is None
    if browser_id is None:
        browser_id = issue_browser_id()
    request.state.browser_id = browser_id

    # Uploads are the one larger request; the endpoint applies the exact limit.
    upload = request.method == "POST" and request.url.path == "/api/v1/media"
    size_limit = max(MAX_BYTES.values()) if upload else 1_000_000
    content_length = request.headers.get("content-length")
    if content_length and content_length.isdigit() and int(content_length) > size_limit:
        return JSONResponse(status_code=413, content={"detail": "Cererea depășește dimensiunea maximă permisă."})

    origin = request.headers.get("origin")
    trusted_origin = not origin or origin.rstrip("/") in {
        allowed.rstrip("/") for allowed in settings.cors_origins
    }

    path = request.url.path
    if path.startswith("/api/v1/") and not path.startswith("/api/v1/health"):
        browser_hash = browser_identifier_hash(browser_id)
        async with SessionLocal() as db:
            attempt = await db.get(LoginAttempt, browser_hash)
            if attempt is not None and attempt.failed_attempts >= 5:
                response = JSONResponse(
                    status_code=403,
                    content={"detail": "Acest browser a fost blocat permanent după cinci încercări nereușite. Contactează administratorul."},
                )
                if new_browser_cookie and trusted_origin:
                    response.set_cookie(
                        key=BROWSER_COOKIE,
                        value=sign_browser_id(browser_id),
                        max_age=BROWSER_COOKIE_MAX_AGE,
                        httponly=True,
                        secure=production,
                        samesite="lax",
                        path="/",
                    )
                return response

    response = await call_next(request)
    if new_browser_cookie and trusted_origin:
        response.set_cookie(
            key=BROWSER_COOKIE,
            value=sign_browser_id(browser_id),
            max_age=BROWSER_COOKIE_MAX_AGE,
            httponly=True,
            secure=production,
            samesite="lax",
            path="/",
        )
    return response


# Added after the others, so it sees the final response, cookies included.
app.middleware("http")(apply_cache_policy)


# Outermost: every log line of a request carries its ID.
@app.middleware("http")
async def observe_requests(request: Request, call_next):
    request_id = request_id_for(request)
    id_token = request_id_var.set(request_id)
    measured = {"queries": []}
    request_token = monitoring.current_request.set(measured)
    started_at = perf_counter()

    def finish(status_code: int, level: int, message: str, **log_options) -> None:
        duration_ms = (perf_counter() - started_at) * 1000
        route = route_template(request.scope)
        name = f"{request.method} {route}"
        # Uptime checks and Web Vitals reports would drown everything else.
        path = request.url.path
        if path.startswith(("/api/v1/health", "/api/v1/vitals")) and status_code < 500:
            return
        monitoring.record_request(name, status_code, duration_ms)
        monitoring.record_queries(name, measured["queries"])
        fields = {
            "method": request.method,
            "route": route,
            "status": status_code,
            "duration_ms": round(duration_ms, 1),
        }
        logger.log(
            level,
            f"{message} method=%s route=%s status=%d duration_ms=%.1f",
            *fields.values(),
            extra=fields,
            **log_options,
        )

    try:
        try:
            response = await call_next(request)
        except Exception:
            finish(500, logging.ERROR, "Unhandled request failure", exc_info=True)
            # The visitor gets the ID to quote, never the error itself.
            response = JSONResponse(
                status_code=500,
                content={"detail": f"A apărut o eroare. Cod pentru asistență: {request_id}"},
                headers={"Cache-Control": "no-store"},
            )
        else:
            if response.status_code >= 500:
                finish(response.status_code, logging.ERROR, "Request failed")
            else:
                finish(response.status_code, logging.INFO, "Request")
        response.headers[REQUEST_ID_HEADER] = request_id
        return response
    finally:
        monitoring.current_request.reset(request_token)
        request_id_var.reset(id_token)

app.include_router(api_router, prefix="/api/v1")
