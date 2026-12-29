"""Signing in with a passkey. Managing passkeys is in security.py."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.endpoints.auth import to_response
from app.core import passkeys
from app.core.auth import validate_request_origin
from app.core.db import get_db
from app.core.login_delay import client_ip_key, release_attempt, reserve_attempt
from app.core.security import record_event
from app.core.sessions import start_session
from app.models.team_member import TeamMember
from app.models.user import STAFF_ROLES, User
from app.schemas.auth import UserResponse
from app.schemas.security import CeremonyOptions, CeremonyResponse

router = APIRouter()
# The same answer whatever went wrong, so nothing about accounts leaks.
REJECTED = "Autentificarea cu passkey nu a reușit. Încearcă din nou sau folosește parola."


async def _eligible(db: AsyncSession, user: User | None) -> bool:
    if user is None or not user.is_active or user.role not in STAFF_ROLES:
        return False
    if user.member_id is None:
        return True
    member = await db.get(TeamMember, user.member_id)
    return member is not None and member.is_active


@router.post("/options", response_model=CeremonyOptions)
async def login_options(request: Request, db: AsyncSession = Depends(get_db)) -> CeremonyOptions:
    validate_request_origin(request)
    ceremony_id, options = await passkeys.authentication_options(db, request, "login")
    return CeremonyOptions(ceremony_id=ceremony_id, public_key=options)


@router.post("/verify", response_model=UserResponse)
async def login_verify(
    payload: CeremonyResponse,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    validate_request_origin(request)
    now = datetime.now(timezone.utc)
    # Its own delay: failed passkeys never slow down or ban password sign-ins.
    ip_key = client_ip_key(request, b"passkey-ip-delay:")
    await reserve_attempt(db, ip_key, now)
    owner_id = None
    try:
        challenge = await passkeys.consume_challenge(db, request, payload.ceremony_id, "login")
        passkey = await passkeys.find_passkey(db, payload.credential)
        if passkey is None:
            raise passkeys.PasskeyRejected("unknown credential")
        owner_id = passkey.user_id
        user = await db.get(User, owner_id)
        if not await _eligible(db, user):
            raise passkeys.PasskeyRejected("account without access")
        await passkeys.verify_assertion(db, request, passkey, payload.credential, challenge)
    except passkeys.PasskeyRejected as error:
        await db.rollback()
        if owner_id is not None:
            await record_event(db, owner_id, "login", request=request, method="passkey", success=False)
            await db.commit()
        raise HTTPException(status_code=401, detail=REJECTED) from error
    await release_attempt(db, ip_key)
    result = to_response(user)
    await start_session(
        db,
        response,
        request,
        user,
        method="passkey",
        browser_hash=passkeys.request_browser_hash(request),
        now=now,
    )
    return result
