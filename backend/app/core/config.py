import os
from typing import List

_IS_VERCEL = bool(os.getenv("VERCEL"))
_DEFAULT_DB_URL = (
    "sqlite+aiosqlite:////tmp/vptu_app.db"
    if _IS_VERCEL
    else "sqlite+aiosqlite:///backend/vptu_app.db"
)


def _build_cors_origins() -> List[str]:
    origins = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://localhost:3001").split(",")
        if origin.strip()
    ]
    vercel_url = os.getenv("VERCEL_URL")
    if vercel_url:
        origins.append(f"https://{vercel_url}")
    return list(dict.fromkeys(origins))


class Settings:
    PROJECT_NAME: str = "Nền tảng cộng tác soạn thảo số"
    API_V1_PREFIX: str = "/api/v1"
    DATABASE_URL: str = (
        os.getenv("DATABASE_URL")
        or os.getenv("POSTGRES_URL")
        or _DEFAULT_DB_URL
    )
    JWT_SECRET: str = os.getenv("JWT_SECRET", "change_this_jwt_secret_in_production")
    COLLAB_JWT_SECRET: str = os.getenv("COLLAB_JWT_SECRET", "change_this_collab_secret_in_production")
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "15"))
    COLLAB_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("COLLAB_TOKEN_EXPIRE_MINUTES", "10"))
    REFRESH_TOKEN_EXPIRE_HOURS: int = int(os.getenv("REFRESH_TOKEN_EXPIRE_HOURS", "8"))
    IDLE_TIMEOUT_MINUTES: int = int(os.getenv("IDLE_TIMEOUT_MINUTES", "60"))
    JWT_EXPIRE_HOURS: int = 8
    JWT_ISSUER: str = os.getenv("JWT_ISSUER", "vptu-drafting-platform")
    JWT_AUDIENCE: str = os.getenv("JWT_AUDIENCE", "vptu-web-client")
    COLLAB_JWT_AUDIENCE: str = os.getenv("COLLAB_JWT_AUDIENCE", "vptu-collab")
    REFRESH_COOKIE_NAME: str = os.getenv("REFRESH_COOKIE_NAME", "vptu_refresh_token")
    COOKIE_SECURE: bool = os.getenv(
        "COOKIE_SECURE", "true" if _IS_VERCEL else "false"
    ).lower() in ("true", "1", "yes")
    COOKIE_SAMESITE: str = os.getenv("COOKIE_SAMESITE", "lax")
    CORS_ORIGINS: List[str] = _build_cors_origins()
    REDIS_URL: str = os.getenv("REDIS_URL", "")


settings = Settings()
