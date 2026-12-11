import os
from typing import List

class Settings:
    PROJECT_NAME: str = "Nền tảng cộng tác soạn thảo số"
    API_V1_PREFIX: str = "/api/v1"
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite+aiosqlite:///backend/vptu_app.db")
    JWT_SECRET: str = os.getenv("JWT_SECRET", "vptu_hanoi_secret_key_2026_super_secure")
    COLLAB_JWT_SECRET: str = os.getenv("COLLAB_JWT_SECRET", "vptu_hanoi_collab_secret_key_2026_scoped")
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "15"))
    COLLAB_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("COLLAB_TOKEN_EXPIRE_MINUTES", "10"))
    REFRESH_TOKEN_EXPIRE_HOURS: int = int(os.getenv("REFRESH_TOKEN_EXPIRE_HOURS", "8"))
    IDLE_TIMEOUT_MINUTES: int = int(os.getenv("IDLE_TIMEOUT_MINUTES", "60"))
    JWT_EXPIRE_HOURS: int = 8  # Giữ tương thích ngược nếu nơi khác tham chiếu
    JWT_ISSUER: str = os.getenv("JWT_ISSUER", "vptu-hanoi-copilot")
    JWT_AUDIENCE: str = os.getenv("JWT_AUDIENCE", "vptu-web-client")
    COLLAB_JWT_AUDIENCE: str = os.getenv("COLLAB_JWT_AUDIENCE", "vptu-collab")
    REFRESH_COOKIE_NAME: str = os.getenv("REFRESH_COOKIE_NAME", "vptu_refresh_token")
    COOKIE_SECURE: bool = os.getenv("COOKIE_SECURE", "false").lower() in ("true", "1", "yes")
    COOKIE_SAMESITE: str = os.getenv("COOKIE_SAMESITE", "lax")
    DEMO_MODE: bool = os.getenv("DEMO_MODE", "true").lower() in ("true", "1", "yes")
    SINGLE_ACCOUNT_PER_DEVICE: bool = os.getenv("SINGLE_ACCOUNT_PER_DEVICE", "true").lower() in ("true", "1", "yes")
    CORS_ORIGINS: List[str] = [
        origin.strip() 
        for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://localhost:3001").split(",")
        if origin.strip()
    ]
    REDIS_URL: str = os.getenv("REDIS_URL", "")
    WS_IDLE_TIMEOUT_SECONDS: float = float(os.getenv("WS_IDLE_TIMEOUT_SECONDS", "75"))

settings = Settings()
