import logging
from time import perf_counter

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.requests import Request
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.client_ip import normalized_client_ip
from app.core.ip_bans import is_ip_banned

logger = logging.getLogger("app.requests")

app = FastAPI(
    title="CȘE CNEAB API",
    version="0.1.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def enforce_permanent_ip_bans(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/v1/") and not path.startswith("/api/v1/health"):
        address = normalized_client_ip(request)
        if address is not None:
            try:
                banned = is_ip_banned(address)
            except (OSError, ValueError):
                return JSONResponse(
                    status_code=503,
                    content={
                        "detail": "Lista blocărilor IP nu poate fi citită. Contactează administratorul."
                    },
                )
            if banned:
                return JSONResponse(
                    status_code=403,
                    content={
                        "detail": "Adresa IP este blocată permanent. Contactează administratorul."
                    },
                )
    return await call_next(request)


@app.middleware("http")
async def log_server_errors(request: Request, call_next):
    started_at = perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        duration_ms = (perf_counter() - started_at) * 1000
        logger.exception(
            "Unhandled request failure method=%s path=%s duration_ms=%.1f",
            request.method,
            request.url.path,
            duration_ms,
        )
        raise

    if response.status_code >= 500:
        duration_ms = (perf_counter() - started_at) * 1000
        logger.error(
            "Request failed method=%s path=%s status=%d duration_ms=%.1f",
            request.method,
            request.url.path,
            response.status_code,
            duration_ms,
        )
    return response


app.include_router(api_router, prefix="/api/v1")
