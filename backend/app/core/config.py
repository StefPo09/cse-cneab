from pathlib import Path

from pydantic import EmailStr, Field, field_validator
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
    ip_ban_file: Path = Path('./data/ip_bans.json')  # Deprecated; browser bans are stored in the database.
    restore_database_url: str | None = None
    backup_drill_database_url: str | None = None
    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        PUBLIC_SITE_ORIGIN,
    ]
    auth_secret_key: str | None = None
    admin_username: str | None = None
    admin_password: str | None = None
    admin_email: EmailStr | None = None
    bex_1_username: str | None = None
    bex_1_password: str | None = None
    bex_1_name: str = "Munteanu Iustinian"
    bex_1_email: EmailStr | None = None
    bex_2_username: str | None = None
    bex_2_password: str | None = None
    bex_2_name: str = "Ster Briana-Alexandra"
    bex_2_email: EmailStr | None = None
    bex_3_username: str | None = None
    bex_3_password: str | None = None
    bex_3_name: str = "Hărdălău Mihai-Darius"
    bex_3_email: EmailStr | None = None
    bex_4_username: str | None = None
    bex_4_password: str | None = None
    bex_4_name: str = "Udrea Matei"
    bex_4_email: EmailStr | None = None
    bex_5_username: str | None = None
    bex_5_password: str | None = None
    bex_5_name: str = "Briciu Alessia-Gabriela"
    bex_5_email: EmailStr | None = None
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
        "admin_email",
        "bex_1_email",
        "bex_2_email",
        "bex_3_email",
        "bex_4_email",
        "bex_5_email",
        "smtp_from_email",
        mode="before",
    )
    @classmethod
    def empty_email_to_none(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value


settings = Settings()
