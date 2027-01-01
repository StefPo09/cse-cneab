import ipaddress
import os
from pathlib import Path
from urllib.parse import urlsplit

from cryptography.fernet import Fernet
from pydantic import EmailStr, Field, PrivateAttr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


PUBLIC_SITE_ORIGIN = "https://cse-cneab.adv.ro"


def _check_rp_id(rp_id: str, production: bool) -> None:
    try:
        ipaddress.ip_address(rp_id)
        is_ip = True
    except ValueError:
        is_ip = False
    if (
        is_ip
        or rp_id != rp_id.lower()
        or any(character in rp_id for character in ":/@*? ")
        or rp_id.startswith(".")
        or rp_id.endswith(".")
        or (production and "." not in rp_id)
    ):
        raise ValueError("WEBAUTHN_RP_ID must be a domain name, without scheme, port or path.")


def _check_webauthn_origin(origin: str, rp_id: str, production: bool) -> None:
    parts = urlsplit(origin)
    host = parts.hostname or ""
    local = host == "localhost" or host.endswith(".localhost")
    if (
        parts.scheme not in {"http", "https"}
        # Browsers send the bare origin, so anything more would never match.
        or origin != f"{parts.scheme}://{parts.netloc}"
        or origin != origin.lower()
        or "@" in parts.netloc
        or "*" in origin
        or (parts.scheme == "http" and (production or not local))
        or not (host == rp_id or host.endswith(f".{rp_id}"))
    ):
        raise ValueError(
            "WEBAUTHN_ORIGINS must hold exact origins on WEBAUTHN_RP_ID (HTTPS in production)."
        )


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "CȘE CNEAB API"
    environment: str = "production"
    database_url: str = "sqlite+aiosqlite:///./cse_cneab.db"
    backend_host: str = "127.0.0.1"
    backend_port: int = Field(default=8000, ge=1, le=65535)
    backup_dir: Path = Path("./backups")
    backup_retention_days: int = Field(default=30, ge=1, le=3650)
    restore_database_url: str | None = None
    # Uploaded files. It must survive deployments, so keep it outside build output.
    media_dir: Path = Path("./media")
    media_max_total_mb: int = Field(default=1024, ge=1, le=102400)
    restore_media_dir: Path | None = None
    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        PUBLIC_SITE_ORIGIN,
    ]
    auth_secret_key: str | None = None
    # Encrypts authenticator secrets; without it nobody can enable two-factor sign-in.
    two_factor_encryption_key: str | None = None
    session_ttl_seconds: int = Field(default=28800, ge=300, le=43200)
    smtp_host: str | None = None
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: EmailStr | None = None
    smtp_use_ssl: bool = False
    smtp_starttls: bool = True
    smtp_timeout_seconds: float = Field(default=10, ge=1, le=60)
    frontend_url: str = "http://localhost:3000"
    # Where the contact form's messages are e-mailed.
    contact_email: EmailStr = "contact@csecneab.ro"
    # Logs and measurements (reference/monitoring.md).
    log_file: Path | None = None
    log_retention_days: int = Field(default=14, ge=1, le=365)
    # Names the deployed version in measurements, e.g. a commit hash.
    app_release: str = Field(default="", max_length=40, pattern=r"^[A-Za-z0-9._-]*$")
    # Passkeys. Set the ID and the origins together, or neither.
    webauthn_rp_id: str | None = None
    webauthn_rp_name: str = "CȘE CNEAB"
    webauthn_origins: list[str] | None = None
    webauthn_challenge_ttl_seconds: int = Field(default=300, ge=30, le=600)
    _public_site_passkeys: bool = PrivateAttr(default=False)

    @model_validator(mode="after")
    def require_production_settings(self):
        if self.environment == "production":
            if not self.auth_secret_key or len(self.auth_secret_key) < 32:
                raise ValueError("Production requires AUTH_SECRET_KEY with at least 32 characters.")
            if not self.cors_origins or any(
                not origin.startswith("https://")
                or "localhost" in origin.casefold()
                or "127.0.0.1" in origin
                for origin in self.cors_origins
            ):
                raise ValueError("Production CORS_ORIGINS must contain only explicit HTTPS origins.")
        return self

    @model_validator(mode="after")
    def configure_webauthn(self):
        production = self.environment == "production"
        rp_id = (self.webauthn_rp_id or "").strip() or None
        origins = self.webauthn_origins
        if (rp_id is None) != (origins is None):
            raise ValueError("Set both WEBAUTHN_RP_ID and WEBAUTHN_ORIGINS, or neither.")
        # A deployed server left in development mode must not ask the public
        # site's browsers for a "localhost" passkey.
        self._public_site_passkeys = rp_id is None and not production
        if rp_id is None:
            # Production never falls back to localhost: it uses the public site.
            default = PUBLIC_SITE_ORIGIN if production else "http://localhost:3000"
            rp_id, origins = urlsplit(default).hostname, [default]
        _check_rp_id(rp_id, production)
        if not origins:
            raise ValueError("WEBAUTHN_ORIGINS must list at least one origin.")
        for origin in origins:
            _check_webauthn_origin(origin, rp_id, production)
        self.webauthn_rp_id, self.webauthn_origins = rp_id, origins
        return self

    def webauthn_relying_party(self, origin: str | None) -> tuple[str, list[str]]:
        """The RP ID and accepted origins for a ceremony started from `origin`."""
        if self._public_site_passkeys and origin == PUBLIC_SITE_ORIGIN:
            return urlsplit(PUBLIC_SITE_ORIGIN).hostname, [PUBLIC_SITE_ORIGIN]
        return self.webauthn_rp_id, self.webauthn_origins

    @field_validator("contact_email", mode="before")
    @classmethod
    def blank_contact_email_means_default(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return "contact@csecneab.ro"
        return value

    @field_validator("log_file", mode="before")
    @classmethod
    def empty_path_to_none(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("two_factor_encryption_key")
    @classmethod
    def require_fernet_key(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        try:
            Fernet(value.strip())
        except (ValueError, TypeError) as error:
            raise ValueError("TWO_FACTOR_ENCRYPTION_KEY must be a Fernet key (see .env.example).") from error
        return value.strip()

    @field_validator("database_url")
    @classmethod
    def require_sqlite(cls, value: str) -> str:
        if not value.startswith("sqlite+aiosqlite:"):
            raise ValueError("DATABASE_URL must be a sqlite+aiosqlite URL.")
        return value

    @field_validator("environment")
    @classmethod
    def validate_environment(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in {"development", "test", "production"}:
            raise ValueError("ENVIRONMENT must be development, test, or production")
        return normalized

    @field_validator("cors_origins")
    @classmethod
    def include_public_site_origin(cls, value: list[str]) -> list[str]:
        """Keep the deployed public site trusted even when CORS_ORIGINS is overridden."""
        if PUBLIC_SITE_ORIGIN not in value:
            return [*value, PUBLIC_SITE_ORIGIN]
        return value

    @field_validator(
        "smtp_from_email",
        mode="before",
    )
    @classmethod
    def empty_email_to_none(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value


# Tests must behave the same everywhere, so they never read a developer's .env.
_testing = os.environ.get("ENVIRONMENT", "").strip().lower() == "test"
settings = Settings(_env_file=None if _testing else ".env")
