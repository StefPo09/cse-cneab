from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from sqlalchemy import case, delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.accounts import (
    MAX_LOGIN_FAILURES,
    cancel_reset_links,
    end_user_access,
    find_user,
    revoke_sessions,
)
from app.core.auth import (
    SESSION_COOKIE,
    CurrentUser,
    browser_identifier_hash,
    get_authenticated_user,
    validate_request_origin,
    _decode_session_token,
)
from app.core import two_factor
from app.core.config import settings
from app.core.email import configuration_problem
from app.core.passkeys import user_passkeys
from app.core.password_reset import create_reset_links, send_reset_emails, token_hash
from app.core.notifications import add_staff_notifications, describe, local_time
from app.core.db import get_db
from app.core.login_delay import (
    FREE_ACCOUNT_FAILURES,
    account_key,
    client_ip_key,
    is_known_browser,
    release_attempt,
    reserve_attempt,
)
from app.core.passwords import hash_password, needs_rehash, password_weakness, verify_password
from app.core.security import check_current_password, describe_browser, notify_owner, record_event, utc
from app.core.sessions import start_session
from app.models.auth_session import AuthSession
from app.models.password_reset_token import PasswordResetToken
from app.models.login_attempt import LoginAttempt
from app.models.two_factor import TwoFactorChallenge
from app.models.team_member import TeamMember
from app.models.user import User
from app.schemas.auth import (
    LoginRequest,
    PasswordChangeRequest,
    PasswordForgotRequest,
    PasswordForgotResponse,
    PasswordResetRequest,
    TwoFactorRequired,
    TwoFactorVerifyRequest,
    UserResponse,
)

router = APIRouter()
LOGIN_FAILURE_WINDOW = timedelta(minutes=15)
LOGIN_ATTEMPT_RETENTION = timedelta(days=1)
CHALLENGE_COOKIE = "cse_2fa_challenge"
CHALLENGE_COOKIE_PATH = "/api/v1/auth"
CHALLENGE_EXPIRED = "Verificarea a expirat. Autentifică-te din nou."
WRONG_CODE = "Codul este incorect sau a expirat."
LAST_ATTEMPT = " ATENȚIE: aceasta a fost a patra încercare nereușită în 15 minute. Mai ai o singură încercare înainte ca acest browser să fie blocat permanent."
BANNED_DETAIL = "Acest browser a fost blocat permanent după cinci încercări nereușite. Contactează administratorul."


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _login_client_hash(request: Request) -> str:
    browser_id = getattr(request.state, "browser_id", None)
    if not isinstance(browser_id, str):
        raise HTTPException(status_code=503, detail="Identitatea browserului nu a putut fi inițializată.")
    return browser_identifier_hash(browser_id)


def _increment_failed_attempt(browser_hash: str, now: datetime):
    expired = LoginAttempt.window_started_at <= now - LOGIN_FAILURE_WINDOW
    return update(LoginAttempt).where(
        LoginAttempt.browser_id_hash == browser_hash,
        LoginAttempt.failed_attempts < MAX_LOGIN_FAILURES,
    ).values(
        window_started_at=case((expired, now), else_=LoginAttempt.window_started_at),
        failed_attempts=case((expired, 1), else_=LoginAttempt.failed_attempts + 1),
    ).execution_options(synchronize_session=False)


async def _record_failed_attempt(db: AsyncSession, browser_hash: str, now: datetime) -> int:
    await db.execute(delete(LoginAttempt).where(
        LoginAttempt.window_started_at <= now - LOGIN_ATTEMPT_RETENTION,
        LoginAttempt.failed_attempts < MAX_LOGIN_FAILURES,
    ))
    attempts_query = select(LoginAttempt.failed_attempts).where(
        LoginAttempt.browser_id_hash == browser_hash
    )
    result = await db.execute(_increment_failed_attempt(browser_hash, now))
    if result.rowcount:
        attempts = await db.scalar(attempts_query)
        await db.commit()
        return int(attempts or 0)
    db.add(LoginAttempt(
        browser_id_hash=browser_hash,
        failed_attempts=1,
        window_started_at=now,
    ))
    try:
        await db.commit()
        return 1
    except IntegrityError:
        await db.rollback()
        result = await db.execute(_increment_failed_attempt(browser_hash, now))
        attempts = await db.scalar(attempts_query)
        await db.commit()
        if result.rowcount != 1 and attempts is None:
            raise
        return int(attempts or 0)


async def _active_failed_attempts(db: AsyncSession, browser_hash: str, now: datetime) -> int:
    attempt = await db.get(LoginAttempt, browser_hash)
    if attempt is None:
        return 0
    if attempt.failed_attempts >= MAX_LOGIN_FAILURES:
        return MAX_LOGIN_FAILURES
    started = attempt.window_started_at
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    if started <= now - LOGIN_FAILURE_WINDOW:
        await db.delete(attempt)
        await db.commit()
        return 0
    return attempt.failed_attempts


async def _record_ban(
    db: AsyncSession,
    browser_hash: str,
    now: datetime,
    *,
    user_agent: str,
    attempted_user_id: int | None,
) -> None:
    await db.execute(update(LoginAttempt).where(LoginAttempt.browser_id_hash == browser_hash).values(
        banned_at=now,
        browser_label=describe_browser(user_agent),
        attempted_user_id=attempted_user_id,
    ).execution_options(synchronize_session=False))
    attempted = await db.get(User, attempted_user_id) if attempted_user_id else None
    await add_staff_notifications(
        db,
        title="Browser blocat permanent",
        message=(
            f"Un profil de browser a fost blocat permanent după {MAX_LOGIN_FAILURES} "
            f"încercări nereușite în 15 minute. Identificator intern: {browser_hash}. "
            "Îl poți debloca din secțiunea „Browsere blocate”."
        ),
        href="/admin#browsere-blocate",
        priority="important",
        kind="warning",
        roles=("admin",),
        details=describe(
            ("Cont încercat", attempted.username if attempted else "cont inexistent"),
            ("Browser", describe_browser(user_agent)),
            ("Momentul", local_time(now)),
        ),
    )
    await db.commit()


def _challenge_expired() -> HTTPException:
    return HTTPException(status_code=401, detail=CHALLENGE_EXPIRED)


async def _reject(
    db: AsyncSession,
    request: Request,
    browser_hash: str,
    now: datetime,
    user_id: int | None,
    detail: str,
) -> None:
    """Count a wrong password or code against this browser and raise."""
    attempts = await _record_failed_attempt(db, browser_hash, now)
    if attempts >= MAX_LOGIN_FAILURES:
        await _record_ban(
            db,
            browser_hash,
            now,
            user_agent=request.headers.get("user-agent", ""),
            attempted_user_id=user_id,
        )
        raise HTTPException(status_code=403, detail=BANNED_DETAIL)
    if attempts == MAX_LOGIN_FAILURES - 1:
        raise HTTPException(
            status_code=401,
            detail=detail.split(".")[0] + "." + LAST_ATTEMPT,
            headers={"X-Login-Warning": "one-attempt-remaining"},
        )
    raise HTTPException(status_code=401, detail=detail)


async def _check_member(db: AsyncSession, user: User) -> bool:
    if user.member_id is None:
        return True
    member = await db.get(TeamMember, user.member_id)
    return member is not None and member.is_active


def to_response(user: CurrentUser | User) -> UserResponse:
    return UserResponse(
        username=user.username,
        display_name=user.display_name,
        role=user.role,
        member_id=user.member_id,
        must_change_password=user.must_change_password,
    )


@router.post("/login", response_model=UserResponse | TwoFactorRequired)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> UserResponse | TwoFactorRequired:
    validate_request_origin(request)
    browser_hash = _login_client_hash(request)
    ip_key = client_ip_key(request)
    now = _utc_now()
    if await _active_failed_attempts(db, browser_hash, now) >= MAX_LOGIN_FAILURES:
        raise HTTPException(status_code=403, detail=BANNED_DETAIL)

    user = await find_user(db, payload.username)
    user_id = user.id if user else None
    password_hash = user.password_hash if user and user.is_active else None
    # A browser that already signed in to this account skips the IP delay, so
    # that others on the same network cannot hold its owner up.
    reserved = user_id is None or not await is_known_browser(db, browser_hash, user_id, now)
    name_key = account_key(payload.username)
    if reserved:
        await reserve_attempt(db, ip_key, now)
        try:
            await reserve_attempt(db, name_key, now, free=FREE_ACCOUNT_FAILURES)
        except HTTPException:
            # The account is delayed, so this address did not try a password.
            await release_attempt(db, ip_key)
            await db.commit()
            raise
    else:
        await db.commit()

    if not await verify_password(password_hash, payload.password):
        if user_id is not None:
            await record_event(db, user_id, "login", request=request, method="password", success=False)
            await db.commit()
        await _reject(
            db, request, browser_hash, now, user_id,
            "Numele de utilizator sau parola sunt incorecte.",
        )

    user = await db.get(User, user_id, populate_existing=True)
    if not await _check_member(db, user):
        if reserved:
            await release_attempt(db, ip_key)
            await release_attempt(db, name_key)
            await db.commit()
        raise HTTPException(status_code=503, detail="Contul BEx nu este asociat unui membru activ.")
    if needs_rehash(user.password_hash):
        user.password_hash = await hash_password(payload.password)
    if reserved:
        await release_attempt(db, ip_key)
        await release_attempt(db, name_key)

    if await two_factor.is_enabled(db, user.id):
        # No session and no reset of the failure counter until the second step.
        if not two_factor.configured():
            raise HTTPException(status_code=503, detail=two_factor.NOT_CONFIGURED)
        methods = await two_factor.usable_methods(db, user)
        token, _ = await two_factor.create_challenge(db, user.id, "login", browser_hash, now)
        await db.commit()
        response.set_cookie(
            key=CHALLENGE_COOKIE,
            value=token,
            max_age=int(two_factor.CHALLENGE_LIFETIME.total_seconds()),
            httponly=True,
            secure=settings.environment == "production",
            samesite="strict",
            path=CHALLENGE_COOKIE_PATH,
        )
        return TwoFactorRequired(methods=methods)

    await db.execute(delete(LoginAttempt).where(LoginAttempt.browser_id_hash == browser_hash))
    result = to_response(user)
    await start_session(
        db, response, request, user, method="password", browser_hash=browser_hash, now=now
    )
    return result


async def _login_challenge(
    db: AsyncSession, request: Request, browser_hash: str, now: datetime
) -> tuple[TwoFactorChallenge, User]:
    token = request.cookies.get(CHALLENGE_COOKIE)
    challenge = (
        await db.get(TwoFactorChallenge, two_factor.challenge_hash(token)) if token else None
    )
    if (
        challenge is None
        or challenge.purpose != "login"
        or challenge.bound_to != browser_hash
        or utc(challenge.expires_at) <= now
    ):
        raise HTTPException(status_code=401, detail=CHALLENGE_EXPIRED)
    user = await db.get(User, challenge.user_id)
    if user is None or not user.is_active or not await _check_member(db, user):
        raise HTTPException(status_code=401, detail=CHALLENGE_EXPIRED)
    return challenge, user


@router.post("/2fa/email", status_code=status.HTTP_202_ACCEPTED)
async def send_login_code(
    request: Request,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> None:
    validate_request_origin(request)
    browser_hash = _login_client_hash(request)
    now = two_factor.utc_now()
    challenge, user = await _login_challenge(db, request, browser_hash, now)
    if "email" not in await two_factor.usable_methods(db, user):
        raise HTTPException(status_code=409, detail="Codurile pe e-mail nu sunt disponibile pentru acest cont.")
    address, code = await two_factor.issue_email_code(
        db, user, challenge, now,
        browser_hash=browser_hash, ip_hash=client_ip_key(request, b"two-factor-send-ip:"),
    )
    await db.commit()
    background_tasks.add_task(two_factor.send_code_email, address, code)


@router.post("/2fa/verify", response_model=UserResponse)
async def verify_second_factor(
    payload: TwoFactorVerifyRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    validate_request_origin(request)
    browser_hash = _login_client_hash(request)
    now = two_factor.utc_now()
    challenge, user = await _login_challenge(db, request, browser_hash, now)
    token_hash_, user_id = challenge.token_hash, user.id
    await two_factor.check_lock(db, user_id, now)
    ip_key = client_ip_key(request, b"two-factor-ip:")
    await reserve_attempt(db, ip_key, now, "Prea multe încercări de verificare.")
    if not await two_factor.spend_attempt(db, token_hash_, now):
        raise HTTPException(status_code=401, detail=CHALLENGE_EXPIRED)
    challenge = await db.get(TwoFactorChallenge, token_hash_, populate_existing=True)
    user = await db.get(User, user_id, populate_existing=True)
    if not await two_factor.check_code(db, user, payload.method, payload.code, now, challenge):
        await two_factor.note_failure(db, user_id, now)
        await record_event(
            db, user_id, "login", request=request, method=payload.method, success=False
        )
        await db.commit()
        await _reject(db, request, browser_hash, now, user_id, WRONG_CODE)
    if not await two_factor.consume_challenge(db, token_hash_):
        await db.rollback()
        raise HTTPException(status_code=401, detail=CHALLENGE_EXPIRED)
    await release_attempt(db, ip_key)
    await two_factor.clear_failures(db, user_id)
    if payload.method == "recovery":
        await record_event(db, user_id, "recovery_code_used", request=request)
        notify_owner(
            db, user, "Cod de recuperare folosit",
            "Cineva s-a autentificat în contul tău cu un cod de recuperare.",
            request=request,
        )
    await db.execute(delete(LoginAttempt).where(LoginAttempt.browser_id_hash == browser_hash))
    result = to_response(user)
    await start_session(
        db, response, request, user, method=payload.method, browser_hash=browser_hash, now=now
    )
    response.delete_cookie(
        key=CHALLENGE_COOKIE, httponly=True, samesite="strict",
        secure=settings.environment == "production", path=CHALLENGE_COOKIE_PATH,
    )
    return result


@router.get("/me", response_model=UserResponse)
async def get_me(
    user: CurrentUser = Depends(get_authenticated_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    response = to_response(user)
    if user.role == "admin":
        response.second_step_missing = not (
            await two_factor.is_enabled(db, user.id) or await user_passkeys(db, user.id)
        )
    return response


@router.post("/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    payload: PasswordChangeRequest,
    request: Request,
    current: CurrentUser = Depends(get_authenticated_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    validate_request_origin(request)
    user = await db.get(User, current.id)
    await check_current_password(db, user, payload.current_password, _utc_now())
    if payload.new_password == payload.current_password:
        raise HTTPException(status_code=422, detail="Parola nouă trebuie să fie diferită.")
    if weakness := password_weakness(payload.new_password, user.username):
        raise HTTPException(status_code=422, detail=weakness)
    user.password_hash = await hash_password(payload.new_password)
    user.must_change_password = False
    await record_event(db, user.id, "password_changed", request=request)
    await revoke_sessions(db, user.id, keep=current.session_id)
    await cancel_reset_links(db, user.id)
    await db.commit()


RESET_REQUESTED = (
    "Dacă există un cont cu aceste date și are o adresă de e-mail, am trimis un link de resetare."
)
INVALID_LINK = "Linkul de resetare nu mai este valid. Cere unul nou."


@router.post("/password/forgot", response_model=PasswordForgotResponse, status_code=status.HTTP_202_ACCEPTED)
async def forgot_password(
    payload: PasswordForgotRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> PasswordForgotResponse:
    validate_request_origin(request)
    if configuration_problem():
        raise HTTPException(
            status_code=503,
            detail="Resetarea prin e-mail nu este disponibilă momentan. Contactează administratorul.",
        )
    now = _utc_now()
    await reserve_attempt(
        db, client_ip_key(request, b"password-reset-ip:"), now, "Prea multe cereri de resetare."
    )
    links = await create_reset_links(db, payload.identifier, now)
    # Sent after the response, so its timing does not tell whether an account exists.
    background_tasks.add_task(send_reset_emails, links)
    return PasswordForgotResponse(detail=RESET_REQUESTED)


@router.post("/password/reset", status_code=status.HTTP_204_NO_CONTENT)
async def reset_password(
    payload: PasswordResetRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> None:
    validate_request_origin(request)
    hashed = token_hash(payload.token)
    usable = (PasswordResetToken.token_hash == hashed, PasswordResetToken.expires_at > _utc_now())
    username = await db.scalar(
        select(User.username).join(PasswordResetToken, PasswordResetToken.user_id == User.id).where(*usable)
    )
    if username is None:
        raise HTTPException(status_code=400, detail=INVALID_LINK)
    # Checked before the link is used up, so it still works for a better password.
    if weakness := password_weakness(payload.new_password, username):
        raise HTTPException(status_code=422, detail=weakness)
    password_hash = await hash_password(payload.new_password)
    # Deleting is what uses the link up, so two requests cannot both succeed.
    user_id = await db.scalar(
        delete(PasswordResetToken).where(*usable).returning(PasswordResetToken.user_id)
    )
    user = await db.get(User, user_id) if user_id is not None else None
    if user is None or not user.is_active:
        await db.rollback()
        raise HTTPException(status_code=400, detail=INVALID_LINK)
    user.password_hash = password_hash
    user.must_change_password = False
    await end_user_access(db, user.id)
    await record_event(db, user.id, "password_reset", request=request)
    await db.commit()


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> None:
    validate_request_origin(request)
    token = request.cookies.get(SESSION_COOKIE)
    payload = _decode_session_token(token) if token else None
    session_id = payload.get("session_id") if payload else None
    if isinstance(session_id, str):
        session = await db.get(AuthSession, session_id)
        if session is not None and session.revoked_at is None:
            session.revoked_at = _utc_now()
            await db.commit()
    response.delete_cookie(
        key=SESSION_COOKIE,
        httponly=True,
        secure=settings.environment == "production",
        samesite="lax",
        path="/",
    )
