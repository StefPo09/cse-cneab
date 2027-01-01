"""HTTP cache headers for the API (see reference/public-caching.md).

Everything is `no-store` unless it is listed here as public content, asked for
without a session. `private` keeps the copy in the visitor's own browser, so no
proxy can hand one person's answer to another.
"""

import re

from starlette.requests import Request
from starlette.responses import Response

from app.core.auth import SESSION_COOKIE
from app.core.media_files import MEDIA_URL_PREFIX

PUBLIC_MAX_AGE_SECONDS = 60

# Polls are left out on purpose: the answer depends on the voter and must be fresh.
_PUBLIC_PATHS = re.compile(
    r"/api/v1/(?:"
    r"(?:posts|events)(?:/feed|/\d+|/by-slug/[^/]+)?"
    r"|documents(?:/feed|/\d+)?"
    r"|team-members(?:/\d+)?"
    r"|team-presentation"
    r"|faq"
    r")"
)


async def apply_cache_policy(request: Request, call_next) -> Response:
    response = await call_next(request)
    path = request.url.path
    if not path.startswith("/api/v1/"):
        return response
    # Next.js adds no headers of its own to what it proxies.
    response.headers["X-Content-Type-Options"] = "nosniff"
    # A delivered upload already says who may keep it; an error still gets no-store.
    if path.startswith(MEDIA_URL_PREFIX) and response.status_code < 400:
        return response

    if (
        request.method == "GET"
        and response.status_code == 200
        and _PUBLIC_PATHS.fullmatch(path)
        and SESSION_COOKIE not in request.cookies
        and "set-cookie" not in response.headers
    ):
        response.headers["Cache-Control"] = f"private, max-age={PUBLIC_MAX_AGE_SECONDS}"
        response.headers.add_vary_header("Cookie")
    else:
        response.headers["Cache-Control"] = "no-store"
    return response
