"""Manage staff accounts from the server: python -m app.core.users --help"""

import argparse
import asyncio
import getpass
import os
from pathlib import Path
import sys

from dotenv import dotenv_values
from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select

from app.core import two_factor
from app.core.accounts import (
    RoleLimitError,
    cancel_reset_links,
    check_role_limit,
    end_user_access,
    find_user,
    list_bans,
    remove_ban,
    username_key,
)
from app.core.db import SessionLocal, engine
from app.core.email import EmailFailed, EmailNotConfigured, send_email
from app.core.passkeys import remove_all_passkeys
from app.core.passwords import check_new_password, hash_password_sync, password_weakness
from app.core.recovery import reset_two_factor
from app.core.security import record_event
from app.models.team_member import TeamMember
from app.models.two_factor import AccountRecoveryRequest
from app.models.user import User

# The six .env slots, in the order that used to decide each account's role. The
# administrator's name has no default: it must come from .env.
ENV_ACCOUNTS = (
    ("ADMIN", "admin", None, None),
    ("BEX_1", "president", "Iustinian", "Munteanu"),
    ("BEX_2", "vice_president", "Briana-Alexandra", "Ster"),
    ("BEX_3", "vice_president", "Mihai-Darius", "Hărdălău"),
    ("BEX_4", "vice_president", "Matei", "Udrea"),
    ("BEX_5", "secretary", "Alessia-Gabriela", "Briciu"),
)


class AccountError(Exception):
    pass


def _read_env(env_file: Path) -> dict[str, str]:
    values = {}
    if env_file.is_file():
        values = {key.upper(): value or "" for key, value in dotenv_values(env_file, encoding="utf-8").items()}
    values.update({key.upper(): value for key, value in os.environ.items()})
    return values


def _email(value: str, label: str) -> str | None:
    if not value.strip():
        return None
    try:
        return TypeAdapter(EmailStr).validate_python(value.strip())
    except ValidationError as error:
        raise AccountError(f"{label}: adresa de e-mail nu este validă.") from error


def _password(value: str, label: str, username: str | None = None) -> str:
    """With a username the password is new, so it also has to be hard to guess."""
    if username is not None and (weakness := password_weakness(value, username)):
        raise AccountError(f"{label}: {weakness}")
    try:
        check_new_password(value)
    except ValueError as error:
        raise AccountError(f"{label}: {error}") from error
    return value


async def _check_limit(db, role: str, label: str) -> None:
    try:
        await check_role_limit(db, role)
    except RoleLimitError as error:
        raise AccountError(f"{label}: {error}") from error


async def _import_account(db, values, prefix, role, default_first, default_last, seen) -> str:
    username = values.get(f"{prefix}_USERNAME", "").strip()
    password = values.get(f"{prefix}_PASSWORD", "")
    if not username or not password:
        raise AccountError(f"{prefix}: lipsește numele de utilizator sau parola.")
    if username_key(username) in seen:
        raise AccountError(f"{prefix}: numele de utilizator se repetă.")
    seen.add(username_key(username))
    if await find_user(db, username) is not None:
        return f"{prefix}: contul există deja, omis."

    first_name = values.get(f"{prefix}_FIRST_NAME", "").strip() or default_first
    last_name = values.get(f"{prefix}_LAST_NAME", "").strip() or default_last
    if not first_name or not last_name:
        raise AccountError(f"{prefix}: completează {prefix}_FIRST_NAME și {prefix}_LAST_NAME.")

    member_id = None
    if role != "admin":
        # Team profiles are named "last name, then first names".
        member_name = f"{last_name} {first_name}"
        member_id = await db.scalar(select(TeamMember.id).where(TeamMember.name == member_name))
        if member_id is None:
            names = ", ".join(await db.scalars(select(TeamMember.name).order_by(TeamMember.display_order)))
            raise AccountError(
                f"{prefix}: nu există membrul „{member_name}”. Corectează {prefix}_FIRST_NAME și "
                f"{prefix}_LAST_NAME; membrii existenți: {names}."
            )
        if await db.scalar(select(User.id).where(User.member_id == member_id)) is not None:
            raise AccountError(f"{prefix}: „{member_name}” are deja un cont.")

    db.add(User(
        username=username,
        username_key=username_key(username),
        password_hash=hash_password_sync(_password(password, prefix)),
        first_name=first_name,
        last_name=last_name,
        email=_email(values.get(f"{prefix}_EMAIL", ""), prefix),
        role=role,
        member_id=member_id,
    ))
    await db.flush()
    await _check_limit(db, role, prefix)
    return f"{prefix}: cont creat ({role})."


async def import_env(env_file: Path) -> list[str]:
    """Create the .env accounts. All or nothing; existing usernames are skipped."""
    values = _read_env(env_file)
    report: list[str] = []
    problems: list[str] = []
    async with SessionLocal() as db:
        seen: set[str] = set()
        for prefix, role, first_name, last_name in ENV_ACCOUNTS:
            try:
                report.append(
                    await _import_account(db, values, prefix, role, first_name, last_name, seen)
                )
            except AccountError as error:
                problems.append(str(error))
                # Without the administrator, the next account would take ID 1.
                if role == "admin" and await db.scalar(select(User.id).limit(1)) is None:
                    break
        if problems:
            raise AccountError("\n".join(["Nu s-a importat niciun cont.", *problems]))
        await db.commit()
    return report


async def create_admin(
    username: str,
    password: str,
    email: str | None = None,
    first_name: str = "Administrator",
    last_name: str = "",
) -> None:
    async with SessionLocal() as db:
        if not username.strip():
            raise AccountError("Numele de utilizator nu poate fi gol.")
        if await find_user(db, username) is not None:
            raise AccountError("Numele de utilizator există deja.")
        db.add(User(
            username=username.strip(),
            username_key=username_key(username),
            password_hash=hash_password_sync(_password(password, "Parolă")),
            first_name=first_name.strip() or "Administrator",
            last_name=last_name.strip(),
            email=_email(email or "", "E-mail"),
            role="admin",
        ))
        await db.commit()


async def reset_password(username: str, password: str) -> None:
    async with SessionLocal() as db:
        user = await find_user(db, username)
        if user is None:
            raise AccountError("Contul nu există.")
        user.password_hash = hash_password_sync(_password(password, "Parolă", user.username))
        user.must_change_password = True
        await end_user_access(db, user.id)
        await record_event(db, user.id, "password_reset_by_admin")
        await db.commit()


async def remove_passkeys(username: str) -> int:
    """Recovery from the server, also for the only administrator."""
    async with SessionLocal() as db:
        user = await find_user(db, username)
        if user is None:
            raise AccountError("Contul nu există.")
        removed = await remove_all_passkeys(db, user)
        if not removed:
            raise AccountError("Contul nu are passkey-uri.")
        await db.commit()
        return removed


async def reset_two_factor_for(username: str, reason: str) -> None:
    """The emergency route: whoever runs commands on the server already controls the data."""
    if len(reason.strip()) < 10:
        raise AccountError("Scrie motivul resetării (cel puțin 10 caractere).")
    async with SessionLocal() as db:
        user = await find_user(db, username)
        if user is None:
            raise AccountError("Contul nu există.")
        now = two_factor.utc_now()
        record = AccountRecoveryRequest(
            user_id=user.id, reason=reason.strip()[:500], status="pending", created_at=now
        )
        db.add(record)
        await reset_two_factor(db, user, now, record)
        await db.commit()


async def import_emails(path: Path) -> list[str]:
    """Set addresses from "username=address" lines. All or nothing; blanks are skipped."""
    if not path.is_file():
        raise AccountError(f"Fișierul „{path}” nu există.")
    report: list[str] = []
    problems: list[str] = []
    async with SessionLocal() as db:
        for number, line in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), start=1):
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            username, separator, address = line.partition("=")
            username, address = username.strip(), address.strip()
            if not separator:
                problems.append(f"Linia {number}: folosește forma utilizator=adresa.")
                continue
            user = await find_user(db, username)
            if user is None:
                problems.append(f"Linia {number}: contul „{username}” nu există.")
            elif not address:
                report.append(f"{username}: fără adresă, omis.")
            else:
                try:
                    new_address = _email(address, f"Linia {number}")
                    if new_address != user.email:
                        await cancel_reset_links(db, user.id)
                    user.email = new_address
                    report.append(f"{username}: adresa a fost salvată.")
                except AccountError as error:
                    problems.append(str(error))
        if problems:
            raise AccountError("\n".join(["Nu s-a salvat nicio adresă.", *problems]))
        await db.commit()
    return report


async def send_test_email(address: str) -> None:
    try:
        await asyncio.to_thread(
            send_email,
            _email(address, "Adresă") or "",
            subject="Test e-mail — CȘE CNEAB",
            message="Dacă primești acest mesaj, serverul de e-mail este configurat corect.",
        )
    except (EmailFailed, EmailNotConfigured) as error:
        raise AccountError(str(error)) from error


async def describe_users() -> list[str]:
    async with SessionLocal() as db:
        users = await db.scalars(select(User).order_by(User.id))
        return [
            f"{user.code}\t{user.username}\t{user.display_name}\t{user.role}\t"
            f"{'activ' if user.is_active else 'dezactivat'}"
            for user in users
        ]


async def describe_bans() -> list[str]:
    async with SessionLocal() as db:
        return [
            f"{attempt.browser_id_hash}\t{attempt.banned_at}\t{attempt.browser_label or '-'}\t{username or '-'}"
            for attempt, username in await list_bans(db)
        ]


async def unban(identifier: str) -> None:
    """Accepts the full identifier or an unambiguous start of at least 8 characters."""
    async with SessionLocal() as db:
        matches = [
            attempt.browser_id_hash
            for attempt, _ in await list_bans(db)
            if len(identifier) >= 8 and attempt.browser_id_hash.startswith(identifier)
        ]
        if len(matches) != 1:
            raise AccountError("Identificatorul nu corespunde exact unei blocări.")
        await remove_ban(db, matches[0])
        await db.commit()


def _prompt_password() -> str:
    password = getpass.getpass("Parolă nouă: ")
    if password != getpass.getpass("Repetă parola: "):
        raise AccountError("Parolele nu coincid.")
    return password


async def _run(args: argparse.Namespace) -> None:
    try:
        if args.command == "import-env":
            print("\n".join(await import_env(args.env_file)))
        elif args.command == "import-emails":
            print("\n".join(await import_emails(args.file)) or "Fișierul nu conține adrese.")
        elif args.command == "test-email":
            await send_test_email(args.address)
            print("E-mailul de test a fost trimis.")
        elif args.command == "create-admin":
            await create_admin(
                args.username, _prompt_password(), args.email, args.first_name, args.last_name
            )
            print("Administrator creat.")
        elif args.command == "reset-password":
            await reset_password(args.username, _prompt_password())
            print("Parola a fost resetată. Utilizatorul o schimbă la următoarea autentificare.")
        elif args.command == "remove-passkeys":
            removed = await remove_passkeys(args.username)
            print(f"Passkey-uri eliminate: {removed}. Sesiunile au fost închise.")
        elif args.command == "reset-2fa":
            await reset_two_factor_for(args.username, args.reason)
            print("Autentificarea în doi pași a fost resetată și sesiunile au fost închise.")
        elif args.command == "list":
            print("\n".join(await describe_users()) or "Nu există conturi.")
        elif args.command == "list-bans":
            print("\n".join(await describe_bans()) or "Nu există browsere blocate.")
        else:
            await unban(args.identifier)
            print("Browser deblocat.")
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Administrează conturile CȘE CNEAB.")
    commands = parser.add_subparsers(dest="command", required=True)
    importer = commands.add_parser("import-env", help="Importă o singură dată conturile din .env.")
    importer.add_argument("--env-file", type=Path, default=Path(".env"))
    emails = commands.add_parser("import-emails", help="Importă adresele de e-mail dintr-un fișier.")
    emails.add_argument("file", type=Path, nargs="?", default=Path("../emailuri-test.txt"))
    tester = commands.add_parser("test-email", help="Trimite un e-mail de test.")
    tester.add_argument("address")
    creator = commands.add_parser("create-admin", help="Creează un administrator.")
    creator.add_argument("username")
    creator.add_argument("--email")
    creator.add_argument("--first-name", default="Administrator")
    creator.add_argument("--last-name", default="")
    resetter = commands.add_parser("reset-password", help="Setează o parolă temporară.")
    resetter.add_argument("username")
    remover = commands.add_parser("remove-passkeys", help="Elimină passkey-urile unui cont.")
    remover.add_argument("username")
    recover = commands.add_parser("reset-2fa", help="Urgență: dezactivează verificarea în doi pași.")
    recover.add_argument("username")
    recover.add_argument("--reason", required=True)
    commands.add_parser("list", help="Afișează conturile.")
    commands.add_parser("list-bans", help="Afișează browserele blocate.")
    unbanner = commands.add_parser("unban", help="Deblochează un browser.")
    unbanner.add_argument("identifier")

    # A console or log file that cannot encode Romanian letters must not crash a command.
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(errors="replace")

    # Keep the SQL echo used in development out of the command output.
    engine.echo = False
    try:
        asyncio.run(_run(parser.parse_args()))
    except AccountError as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main()
