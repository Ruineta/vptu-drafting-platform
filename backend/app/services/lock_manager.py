import asyncio
import time
import uuid
from typing import Optional, Dict, Any
from backend.app.core.errors import SectionLockedError

class InMemoryLockStore:
    def __init__(self):
        self._locks: Dict[str, Dict[str, Any]] = {}
        self._mutex = asyncio.Lock()

    async def acquire(self, section_id: str, user_id: str, user_name: str, ttl: int = 30) -> Optional[str]:
        async with self._mutex:
            now = time.time()
            current = self._locks.get(section_id)
            if current and current["expires_at"] > now:
                if current["user_id"] != user_id:
                    return None  # Locked by another
                # Re-acquire/extend by same user
                current["expires_at"] = now + ttl
                return current["token"]
                
            token = str(uuid.uuid4())
            self._locks[section_id] = {
                "token": token,
                "user_id": user_id,
                "user_name": user_name,
                "expires_at": now + ttl
            }
            return token

    async def heartbeat(self, section_id: str, token: str, ttl: int = 30) -> bool:
        async with self._mutex:
            now = time.time()
            current = self._locks.get(section_id)
            if current and current["expires_at"] > now and current["token"] == token:
                current["expires_at"] = now + ttl
                return True
            return False

    async def release(self, section_id: str, token: str) -> bool:
        async with self._mutex:
            current = self._locks.get(section_id)
            if current and current["token"] == token:
                del self._locks[section_id]
                return True
            return False

    async def force_release(self, section_id: str):
        async with self._mutex:
            if section_id in self._locks:
                del self._locks[section_id]

    async def get_lock(self, section_id: str) -> Optional[Dict[str, Any]]:
        async with self._mutex:
            now = time.time()
            current = self._locks.get(section_id)
            if current and current["expires_at"] > now:
                return current
            elif current:
                del self._locks[section_id]
            return None

    async def list_active_locks(self) -> Dict[str, Dict[str, Any]]:
        async with self._mutex:
            now = time.time()
            active = {}
            for sid, lk in list(self._locks.items()):
                if lk["expires_at"] > now:
                    active[sid] = lk
                else:
                    del self._locks[sid]
            return active

# Global Singleton Lock Store
lock_store = InMemoryLockStore()

class SectionLockManager:
    TTL_SECONDS = 120
    HEARTBEAT_SECONDS = 15

    @staticmethod
    async def acquire_lock(section_id: str, user_id: str, user_name: str) -> Dict[str, Any]:
        token = await lock_store.acquire(section_id, user_id, user_name, SectionLockManager.TTL_SECONDS)
        if not token:
            curr = await lock_store.get_lock(section_id)
            holder = curr["user_name"] if curr else "người khác"
            raise SectionLockedError(locked_by_name=holder)
            
        expires_at = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + SectionLockManager.TTL_SECONDS))
        return {
            "lock_token": token,
            "expires_at": expires_at,
            "ttl_seconds": SectionLockManager.TTL_SECONDS,
            "heartbeat_seconds": SectionLockManager.HEARTBEAT_SECONDS
        }

    @staticmethod
    async def renew_heartbeat(section_id: str, token: str, user_id: Optional[str] = None) -> Dict[str, Any]:
        curr = await lock_store.get_lock(section_id)
        if curr and user_id and curr["user_id"] != user_id:
            raise SectionLockedError(locked_by_name=curr["user_name"], message="Bạn không phải chủ sở hữu khóa mềm hiện tại")
        ok = await lock_store.heartbeat(section_id, token, SectionLockManager.TTL_SECONDS)
        if not ok:
            raise SectionLockedError(locked_by_name="người khác", message="Khóa mềm đã hết hạn hoặc bị giải phóng")
        expires_at = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + SectionLockManager.TTL_SECONDS))
        return {"expires_at": expires_at}

    @staticmethod
    async def release_lock(section_id: str, token: str, user_id: Optional[str] = None, is_admin: bool = False) -> bool:
        curr = await lock_store.get_lock(section_id)
        if curr and user_id and curr["user_id"] != user_id and not is_admin:
            return False
        return await lock_store.release(section_id, token)

    @staticmethod
    async def get_lock_info(section_id: str, current_user_id: str) -> Optional[Dict[str, Any]]:
        curr = await lock_store.get_lock(section_id)
        if not curr:
            return None
        expires_at = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(curr["expires_at"]))
        return {
            "user_id": curr["user_id"],
            "user_name": curr["user_name"],
            "expires_at": expires_at,
            "is_mine": (curr["user_id"] == current_user_id)
        }

    @staticmethod
    async def release_for_sections(section_ids: list[str]):
        if not section_ids:
            return
        async with lock_store._mutex:
            for sid in section_ids:
                lock_store._locks.pop(sid, None)

    @staticmethod
    async def release_all():
        async with lock_store._mutex:
            lock_store._locks.clear()
