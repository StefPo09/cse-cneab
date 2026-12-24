from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "CSE CNEAB API"
    environment: str = "development"
    database_url: str = "sqlite+aiosqlite:///./cse_cneab.db"
    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    auth_secret_key: str | None = None
    admin_username: str | None = None
    admin_password: str | None = None
    bex_1_username: str | None = None
    bex_1_password: str | None = None
    bex_1_name: str = "Munteanu Iustinian"
    bex_2_username: str | None = None
    bex_2_password: str | None = None
    bex_2_name: str = "Ster Briana"
    bex_3_username: str | None = None
    bex_3_password: str | None = None
    bex_3_name: str = "Hardalau Darius"
    bex_4_username: str | None = None
    bex_4_password: str | None = None
    bex_4_name: str = "Udrea Matei"
    bex_5_username: str | None = None
    bex_5_password: str | None = None
    bex_5_name: str = "Briciu Alessia"
    session_ttl_seconds: int = Field(default=28800, ge=300, le=43200)


settings = Settings()
