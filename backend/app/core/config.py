from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "NLG Freight Pricing System"
    APP_ENV: str = "development"
    API_PREFIX: str = "/api/v1"

    DATABASE_URL: str = "sqlite:///./nlg_pricing.db"
    JWT_SECRET_KEY: str = "change-this-secret-in-production-at-least-32-chars-long"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    COOKIE_SECURE: bool = False

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080"

    UPLOAD_DIR: str = "./storage/uploads"
    MAX_UPLOAD_MB: int = 20

    # Optional Cloudflare R2 / S3-compatible persistent upload storage
    R2_BUCKET_NAME: str = ""
    R2_ENDPOINT_URL: str = ""
    R2_ACCESS_KEY_ID: str = ""
    R2_SECRET_ACCESS_KEY: str = ""

    FX_SCHEDULER_ENABLED: bool = True
    FX_SYNC_INTERVAL_HOURS: int = 6
    FRANKFURTER_BASE_URL: str = "https://api.frankfurter.dev/v2"
    FX_HTTP_TIMEOUT_SECONDS: float = 15.0
    INTERNAL_CRON_SECRET: str = ""

    BRAND_LOGO_LIGHT_PATH: str = str(Path(__file__).resolve().parent.parent / "assets" / "naver-line-logo-light.jpg")
    BRAND_LEGAL_NAME: str = "NAVER LINE (NLG)"

    @property
    def normalized_database_url(self) -> str:
        url = self.DATABASE_URL.strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url[len("postgres://"):]
        if url.startswith("postgresql://") and not url.startswith("postgresql+"):
            return "postgresql+psycopg://" + url[len("postgresql://"):]
        return url

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_MB * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
