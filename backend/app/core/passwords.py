import asyncio
import threading

from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 256
MIN_DIFFERENT_CHARACTERS = 5
# Words that guessing tries first, also with digits or signs around them.
_COMMON_WORDS = frozenset((
    "password", "passw0rd", "parola", "parolamea", "parolaparola", "passwordpassword",
    "qwerty", "qwertyuiop", "qwertyqwerty", "asdfghjkl", "abcdefgh", "abcdefghijkl",
    "admin", "administrator", "welcome", "letmein", "iloveyou", "teiubesc",
    "csecneab", "cneab", "andreibarseanu", "consiliulelevilor", "brasov", "romania",
))
_PADDING = "0123456789 !@#$%^&*()-_=+.,?"

# RFC 9106's low-memory profile: Argon2id, 64 MiB, 3 passes, 4 lanes.
hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=4, type=Type.ID)

# Every hash holds 64 MiB, so only a few may run at once. A threading semaphore
# works whichever event loop the request runs on.
_slots = threading.BoundedSemaphore(2)
_dummy_hashes: dict[PasswordHasher, str] = {}


def check_new_password(password: str) -> None:
    if not MIN_PASSWORD_LENGTH <= len(password) <= MAX_PASSWORD_LENGTH:
        raise ValueError(
            f"Parola trebuie să aibă între {MIN_PASSWORD_LENGTH} și "
            f"{MAX_PASSWORD_LENGTH} de caractere."
        )


def password_weakness(password: str, username: str) -> str | None:
    """Why this new password would be guessed early, or None. Length is checked apart."""
    plain = password.casefold()
    name = username.strip().casefold()
    if len(set(plain)) < MIN_DIFFERENT_CHARACTERS or plain.isdigit():
        return "Parola este prea ușor de ghicit. Folosește mai multe caractere diferite, nu doar cifre."
    if len(name) >= 4 and name in plain:
        return "Parola nu poate conține numele de utilizator."
    if plain.strip(_PADDING) in _COMMON_WORDS:
        return "Parola este prea des folosită. Alege, de exemplu, câteva cuvinte fără legătură între ele."
    return None


def hash_password_sync(password: str) -> str:
    with _slots:
        return hasher.hash(password)


def _verify_sync(password_hash: str | None, password: str) -> bool:
    current = hasher
    with _slots:
        if password_hash is None:
            # Unknown accounts cost the same time as a wrong password.
            dummy = _dummy_hashes.get(current)
            if dummy is None:
                dummy = _dummy_hashes[current] = current.hash("no-such-account")
            password_hash, known = dummy, False
        else:
            known = True
        try:
            current.verify(password_hash, password)
        except (VerifyMismatchError, VerificationError, InvalidHashError):
            return False
    return known


async def hash_password(password: str) -> str:
    return await asyncio.to_thread(hash_password_sync, password)


async def verify_password(password_hash: str | None, password: str) -> bool:
    return await asyncio.to_thread(_verify_sync, password_hash, password)


def needs_rehash(password_hash: str) -> bool:
    return hasher.check_needs_rehash(password_hash)
