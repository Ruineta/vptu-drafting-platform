import asyncio
import time
from typing import Dict, Optional
from backend.app.core.config import settings


class TokenStateStore:
    """
    Quản lý blacklist jti (Access Token đã thu hồi) và cache authz_version của người dùng.
    Ưu tiên Redis nếu REDIS_URL được cấu hình, tự động fallback In-Memory TTL khi chạy local.
    """

    def __init__(self):
        self._revoked_jtis: Dict[str, float] = {}
        self._authz_versions: Dict[str, int] = {}
        self._task_authz_versions: Dict[str, int] = {}
        self._mutex = asyncio.Lock()
        self._redis = None
        self._redis_init_attempted = False

    async def _get_redis(self):
        if self._redis is not None:
            return self._redis
        if self._redis_init_attempted or not settings.REDIS_URL:
            return None
        self._redis_init_attempted = True
        try:
            import redis.asyncio as aioredis
            client = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
            await client.ping()
            self._redis = client
        except Exception:
            self._redis = None
        return self._redis

    async def revoke_jti(self, jti: str, ttl_seconds: int) -> None:
        if not jti:
            return
        ttl = max(int(ttl_seconds), 1)
        redis_client = await self._get_redis()
        if redis_client:
            try:
                await redis_client.setex(f"jwt:revoked:{jti}", ttl, "1")
                return
            except Exception:
                pass
        async with self._mutex:
            self._revoked_jtis[jti] = time.time() + ttl

    async def is_jti_revoked(self, jti: str) -> bool:
        if not jti:
            return False
        redis_client = await self._get_redis()
        if redis_client:
            try:
                return bool(await redis_client.exists(f"jwt:revoked:{jti}"))
            except Exception:
                pass
        async with self._mutex:
            exp_at = self._revoked_jtis.get(jti)
            if exp_at is None:
                return False
            if time.time() > exp_at:
                del self._revoked_jtis[jti]
                return False
            return True

    async def get_authz_version(self, user_id: str) -> Optional[int]:
        if not user_id:
            return None
        redis_client = await self._get_redis()
        if redis_client:
            try:
                raw = await redis_client.get(f"authz:ver:{user_id}")
                return int(raw) if raw is not None else None
            except Exception:
                pass
        async with self._mutex:
            return self._authz_versions.get(user_id)

    async def set_authz_version(self, user_id: str, version: int) -> None:
        if not user_id:
            return
        redis_client = await self._get_redis()
        if redis_client:
            try:
                await redis_client.set(f"authz:ver:{user_id}", str(version))
                return
            except Exception:
                pass
        async with self._mutex:
            self._authz_versions[user_id] = int(version)

    async def invalidate_authz_version(self, user_id: str) -> None:
        if not user_id:
            return
        redis_client = await self._get_redis()
        if redis_client:
            try:
                await redis_client.delete(f"authz:ver:{user_id}")
            except Exception:
                pass
        async with self._mutex:
            self._authz_versions.pop(user_id, None)

    async def get_task_authz_version(self, task_id: str) -> int:
        if not task_id:
            return 1
        redis_client = await self._get_redis()
        if redis_client:
            try:
                raw = await redis_client.get(f"authz:task_ver:{task_id}")
                return int(raw) if raw is not None else 1
            except Exception:
                pass
        async with self._mutex:
            return self._task_authz_versions.get(task_id, 1)

    async def bump_task_authz_version(self, task_id: str) -> int:
        if not task_id:
            return 1
        redis_client = await self._get_redis()
        if redis_client:
            try:
                new_ver = await redis_client.incr(f"authz:task_ver:{task_id}")
                return int(new_ver)
            except Exception:
                pass
        async with self._mutex:
            new_ver = self._task_authz_versions.get(task_id, 1) + 1
            self._task_authz_versions[task_id] = new_ver
            return new_ver

    async def clear(self) -> None:
        async with self._mutex:
            self._revoked_jtis.clear()
            self._authz_versions.clear()
            self._task_authz_versions.clear()


token_store = TokenStateStore()
