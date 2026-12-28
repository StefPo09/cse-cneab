import os
from pathlib import Path

from cryptography.fernet import Fernet
from pydantic import EmailStr, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


PUBLIC_SITE_ORIGIN = "https://cse-cneab.adv.ro"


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
