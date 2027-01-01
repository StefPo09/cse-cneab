"""Refuses oversized request bodies, counting the bytes that actually arrive.

A request sent in chunks has no Content-Length, so the header alone is not enough.
"""

from fastapi import HTTPException
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.media import MAX_BYTES

DEFAULT_LIMIT = 1_000_000
# Web Vitals reports are tiny and anonymous.
VITALS_LIMIT = 1_000
# Uploads are the one larger request; the endpoint applies the exact limit.
UPLOAD_LIMIT = max(MAX_BYTES.values())
TOO_LARGE = "Cererea depășește dimensiunea maximă permisă."


def _limit_for(scope: Scope) -> int:
    if scope["path"] == "/api/v1/vitals":
        return VITALS_LIMIT
    if scope["method"] == "POST" and scope["path"] == "/api/v1/media":
        return UPLOAD_LIMIT
    return DEFAULT_LIMIT


class BodyLimitMiddleware:
    """Added innermost, so the refusal is logged and marked like any answer."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        limit = _limit_for(scope)
        declared = dict(scope["headers"]).get(b"content-length", b"")
        if declared.isdigit() and int(declared) > limit:
            await JSONResponse({"detail": TOO_LARGE}, status_code=413)(scope, receive, send)
            return
        received = 0

        async def counted() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    # FastAPI passes this on while it reads the body.
                    raise HTTPException(status_code=413, detail=TOO_LARGE)
            return message

        await self.app(scope, counted, send)
