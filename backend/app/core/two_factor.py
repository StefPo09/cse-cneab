"""Second-step verification: authenticator codes (RFC 6238), e-mail codes, recovery codes.

TOTP uses HMAC-SHA-1, six digits and 30-second steps, which every common app
supports, and accepts one step either side of the server's clock. Secrets are
encrypted with TWO_FACTOR_ENCRYPTION_KEY; codes are stored only as keyed hashes.
"""

import asyncio
import base64
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import io
import logging
import secrets

from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
import pyotp
import segno
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import email
from app.core.config import settings
from app.core.security import utc as aware
from app.models.two_factor import (
    RecoveryCode,
    TotpCredential,
    TwoFactorChallenge,
    TwoFactorEmailSend,
    TwoFactorSettings,
)
from app.models.user import User

logger = logging.getLogger(__name__)

CHALLENGE_LIFETIME = timedelta(minutes=10)
CHALLENGE_ATTEMPTS = 5
PENDING_TOTP_LIFETIME = timedelta(minutes=10)
ACCOUNT_FAILURES = 10
ACCOUNT_WINDOW = timedelta(minutes=15)
ACCOUNT_LOCK = timedelta(minutes=15)
RESEND_COOLDOWN = timedelta(seconds=60)
SEND_WINDOW = timedelta(hours=1)
SENDS_PER_USER = 5
SENDS_PER_BROWSER = 5
SENDS_PER_IP = 20
RECOVERY_CODE_COUNT = 10
MAX_AUTHENTICATORS = 5
TOTP_STEP = 30
ISSUER = "CȘE CNEAB"
NOT_CONFIGURED = "Autentificarea în doi pași nu este configurată pe server. Contactează administratorul."


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def configured() -> bool:
    return bool(settings.two_factor_encryption_key)


def _key() -> str:
    if not settings.two_factor_encryption_key:
        raise HTTPException(status_code=503, detail=NOT_CONFIGURED)
    return settings.two_factor_encryption_key


def _keyed_hash(purpose: str, *parts: str) -> str:
    # A key of its own, derived so that it is never used for encryption too.
    key = hmac.new(_key().encode(), b"two-factor-verifiers", hashlib.sha256).digest()
    return hmac.new(key, "\0".join((purpose, *parts)).encode(), hashlib.sha256).hexdigest()


def encrypt_secret(secret: str) -> str:
    return Fernet(_key()).encrypt(secret.encode()).decode()


def decrypt_secret(value: str) -> str:
    try:
        return Fernet(_key()).decrypt(value.encode()).decode()
    except InvalidToken as error:
        logger.error("An authenticator secret cannot be decrypted: was the encryption key changed?")
        raise HTTPException(status_code=503, detail=NOT_CONFIGURED) from error


def provisioning(secret: str, username: str) -> tuple[str, str]:
    """The otpauth URI and a QR image of it."""
    uri = pyotp.TOTP(secret).provisioning_uri(name=username, issuer_name=ISSUER)
    image = io.BytesIO()
    segno.make(uri, error="m").save(image, kind="svg", scale=5, border=4, light="#fff")
    return uri, "data:image/svg+xml;base64," + base64.b64encode(image.getvalue()).decode()


def matching_step(secret: str, code: str, now: datetime) -> int | None:
    current = int(now.timestamp()) // TOTP_STEP
    generator = pyotp.TOTP(secret)
    for step in (current, current - 1, current + 1):
        if hmac.compare_digest(generator.generate_otp(step), code):
            return step
    return None


async def get_settings(db: AsyncSession, user_id: int, now: datetime) -> TwoFactorSettings:
    row = await db.get(TwoFactorSettings, user_id)
    if row is None:
        row = TwoFactorSettings(user_id=user_id, failed_attempts=0, created_at=now, updated_at=now)
        db.add(row)
        await db.flush()
    return row


async def authenticators(db: AsyncSession, user_id: int) -> list[TotpCredential]:
    return list(await db.scalars(
        select(TotpCredential)
        .where(TotpCredential.user_id == user_id, TotpCredential.confirmed_at.is_not(None))
        .order_by(TotpCredential.id)
    ))


async def is_enabled(db: AsyncSession, user_id: int) -> bool:
    row = await db.get(TwoFactorSettings, user_id)
    return (row is not None and row.email_enabled_at is not None) or bool(await authenticators(db, user_id))


def email_usable(row: TwoFactorSettings | None, user: User) -> bool:
    return bool(
        row and row.email_enabled_at and user.email
        and (row.email_address or "").casefold() == user.email.casefold()
    )


async def remaining_recovery_codes(db: AsyncSession, user_id: int) -> int:
    return await db.scalar(
        select(func.count()).select_from(RecoveryCode)
        .where(RecoveryCode.user_id == user_id, RecoveryCode.used_at.is_(None))
    )


async def usable_methods(db: AsyncSession, user: User) -> list[str]:
    """The preferred method comes first."""
    row = await db.get(TwoFactorSettings, user.id)
    methods = []
    if await authenticators(db, user.id):
        methods.append("totp")
    if email_usable(row, user):
        methods.append("email")
    if row is not None and row.preferred_method in methods:
        methods.sort(key=lambda method: method != row.preferred_method)
    if await remaining_recovery_codes(db, user.id):
        methods.append("recovery")
    return methods


async def new_recovery_codes(db: AsyncSession, user_id: int, now: datetime) -> list[str]:
    """Replace every earlier code. The plain codes exist only in the return value."""
    await db.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user_id))
    codes = []
    for _ in range(RECOVERY_CODE_COUNT):
        raw = base64.b32encode(secrets.token_bytes(10)).decode()  # 80 bits
        db.add(RecoveryCode(code_hash=_keyed_hash("recovery", str(user_id), raw), user_id=user_id, created_at=now))
        codes.append("-".join(raw[start:start + 4] for start in range(0, 16, 4)))
    return codes


async def check_lock(db: AsyncSession, user_id: int, now: datetime) -> None:
    row = await db.get(TwoFactorSettings, user_id)
    if row is None or row.locked_until is None or aware(row.locked_until) <= now:
        return
    seconds = max(1, int((aware(row.locked_until) - now).total_seconds()))
    raise HTTPException(
        status_code=429,
        detail="Prea multe coduri greșite pentru acest cont. Încearcă din nou peste câteva minute.",
        headers={"Retry-After": str(seconds)},
    )


async def note_failure(db: AsyncSession, user_id: int, now: datetime) -> None:
    await get_settings(db, user_id, now)
    where = update(TwoFactorSettings).where(TwoFactorSettings.user_id == user_id)
    await db.execute(where.where(or_(
        TwoFactorSettings.window_started_at.is_(None),
        TwoFactorSettings.window_started_at <= now - ACCOUNT_WINDOW,
    )).values(window_started_at=now, failed_attempts=0))
    await db.execute(where.values(failed_attempts=TwoFactorSettings.failed_attempts + 1))
    await db.execute(
        where.where(TwoFactorSettings.failed_attempts >= ACCOUNT_FAILURES)
        .values(locked_until=now + ACCOUNT_LOCK, failed_attempts=0, window_started_at=None)
    )


async def clear_failures(db: AsyncSession, user_id: int) -> None:
    await db.execute(
        update(TwoFactorSettings).where(TwoFactorSettings.user_id == user_id)
        .values(failed_attempts=0, window_started_at=None, locked_until=None)
    )


async def create_challenge(
    db: AsyncSession, user_id: int, purpose: str, bound_to: str, now: datetime
) -> tuple[str, TwoFactorChallenge]:
    """Replace an earlier challenge of the same kind from the same place."""
    await db.execute(delete(TwoFactorChallenge).where(or_(
        TwoFactorChallenge.expires_at <= now,
        (TwoFactorChallenge.user_id == user_id)
        & (TwoFactorChallenge.purpose == purpose)
        & (TwoFactorChallenge.bound_to == bound_to),
    )))
    token = secrets.token_urlsafe(32)
    challenge = TwoFactorChallenge(
        token_hash=challenge_hash(token), user_id=user_id, purpose=purpose, bound_to=bound_to,
        created_at=now, expires_at=now + CHALLENGE_LIFETIME, attempts=0,
    )
    db.add(challenge)
    return token, challenge


def challenge_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def find_challenge(
    db: AsyncSession, user_id: int, purpose: str, bound_to: str, now: datetime
) -> TwoFactorChallenge | None:
    return await db.scalar(select(TwoFactorChallenge).where(
        TwoFactorChallenge.user_id == user_id,
        TwoFactorChallenge.purpose == purpose,
        TwoFactorChallenge.bound_to == bound_to,
        TwoFactorChallenge.expires_at > now,
    ))


async def spend_attempt(db: AsyncSession, token_hash: str, now: datetime) -> bool:
    """Count a try before checking it, so parallel requests cannot exceed the limit."""
    result = await db.execute(
        update(TwoFactorChallenge)
        .where(
            TwoFactorChallenge.token_hash == token_hash,
            TwoFactorChallenge.expires_at > now,
            TwoFactorChallenge.attempts < CHALLENGE_ATTEMPTS,
        )
        .values(attempts=TwoFactorChallenge.attempts + 1)
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    return bool(result.rowcount)


async def consume_challenge(db: AsyncSession, token_hash: str) -> bool:
    """Deleting is what uses it up, so two requests cannot both succeed."""
    result = await db.execute(
        delete(TwoFactorChallenge).where(TwoFactorChallenge.token_hash == token_hash)
    )
    return bool(result.rowcount)


async def issue_email_code(
    db: AsyncSession,
    user: User,
    challenge: TwoFactorChallenge,
    now: datetime,
    *,
    browser_hash: str,
    ip_hash: str,
) -> tuple[str, str]:
    """Put a new code on the challenge; return (address, code) to send after the commit."""
    if not user.email:
        raise HTTPException(status_code=409, detail="Contul nu are o adresă de e-mail.")
    if email.configuration_problem():
        raise HTTPException(status_code=503, detail="E-mailul nu poate fi trimis momentan. Folosește altă metodă.")
    await db.execute(delete(TwoFactorEmailSend).where(TwoFactorEmailSend.sent_at <= now - SEND_WINDOW))
    latest = await db.scalar(
        select(func.max(TwoFactorEmailSend.sent_at)).where(TwoFactorEmailSend.user_id == user.id)
    )
    if latest is not None and aware(latest) > now - RESEND_COOLDOWN:
        seconds = max(1, int((aware(latest) + RESEND_COOLDOWN - now).total_seconds()))
        raise HTTPException(
            status_code=429,
            detail=f"Poți cere un cod nou peste {seconds} secunde.",
            headers={"Retry-After": str(seconds)},
        )
    for column, value, limit in (
        (TwoFactorEmailSend.user_id, user.id, SENDS_PER_USER),
        (TwoFactorEmailSend.browser_hash, browser_hash, SENDS_PER_BROWSER),
        (TwoFactorEmailSend.ip_hash, ip_hash, SENDS_PER_IP),
    ):
        if await db.scalar(select(func.count()).select_from(TwoFactorEmailSend).where(column == value)) >= limit:
            raise HTTPException(
                status_code=429,
                detail="Ai cerut prea multe coduri. Încearcă din nou peste o oră sau folosește altă metodă.",
                headers={"Retry-After": str(int(SEND_WINDOW.total_seconds()))},
            )
    db.add(TwoFactorEmailSend(user_id=user.id, browser_hash=browser_hash, ip_hash=ip_hash, sent_at=now))
    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge.email_code_hash = _keyed_hash("email", challenge.token_hash, user.email.casefold(), code)
    challenge.email_code_expires_at = challenge.expires_at
    return user.email, code


async def send_code_email(address: str, code: str) -> None:
    """Sent at once and never queued: a queue would have to store the code."""
    message = (
        f"Codul tău de verificare pentru contul CȘE CNEAB este: {code}\n\n"
        f"Este valabil cel mult {int(CHALLENGE_LIFETIME.total_seconds() // 60)} minute și poate fi "
        "folosit o singură dată.\nNu îl spune nimănui. Dacă nu ai cerut tu acest cod, "
        "schimbă-ți parola."
    )
    try:
        await asyncio.to_thread(
            email.send_email, address, subject="Cod de verificare — CȘE CNEAB", message=message
        )
    except (email.EmailFailed, email.EmailNotConfigured) as error:
        logger.error("A verification code e-mail failed: %s", error)


def email_code_matches(
    challenge: TwoFactorChallenge | None, user: User, code: str, now: datetime
) -> bool:
    if (
        challenge is None or not user.email or challenge.email_code_hash is None
        or aware(challenge.email_code_expires_at) <= now
    ):
        return False
    expected = _keyed_hash("email", challenge.token_hash, user.email.casefold(), code)
    return hmac.compare_digest(expected, challenge.email_code_hash)


async def _use_totp(db: AsyncSession, credential: TotpCredential, code: str, now: datetime) -> bool:
    step = matching_step(decrypt_secret(credential.secret_encrypted), code, now)
    if step is None:
        return False
    # Atomic: a step that was already accepted cannot be accepted again.
    result = await db.execute(
        update(TotpCredential)
        .where(
            TotpCredential.id == credential.id,
            or_(TotpCredential.last_step.is_(None), TotpCredential.last_step < step),
        )
        .values(last_step=step, last_used_at=now)
    )
    return bool(result.rowcount)


async def check_code(
    db: AsyncSession,
    user: User,
    method: str,
    code: str,
    now: datetime,
    challenge: TwoFactorChallenge | None = None,
) -> bool:
    """Check and use up a second factor, inside the caller's transaction."""
    _key()
    code = code.replace(" ", "").replace("-", "")
    if method == "recovery":
        result = await db.execute(
            update(RecoveryCode)
            .where(
                RecoveryCode.code_hash == _keyed_hash("recovery", str(user.id), code.upper()),
                RecoveryCode.user_id == user.id,
                RecoveryCode.used_at.is_(None),
            )
            .values(used_at=now)
        )
        return bool(result.rowcount)
    if not (code.isascii() and code.isdigit() and len(code) == 6):
        return False
    if method == "totp":
        for credential in await authenticators(db, user.id):
            if await _use_totp(db, credential, code, now):
                return True
        return False
    row = await db.get(TwoFactorSettings, user.id)
    if method != "email" or not email_usable(row, user) or not email_code_matches(challenge, user, code, now):
        return False
    row.email_last_used_at = now
    return True


async def remove_all(db: AsyncSession, user_id: int) -> None:
    for model in (TotpCredential, RecoveryCode, TwoFactorChallenge, TwoFactorSettings):
        await db.execute(delete(model).where(model.user_id == user_id))
