import asyncio
import pytest
from sqlalchemy import update

from backend.app.core.database import AsyncSessionLocal, ensure_db_ready
from backend.app.models.entities import UserSession


@pytest.fixture(autouse=True)
def reset_active_sessions_between_tests():
    """Dọn phiên active trước mỗi test để đảm bảo Chính sách A (1 tài khoản/1 phiên) độc lập giữa các test."""
    async def _cleanup():
        await ensure_db_ready()
        async with AsyncSessionLocal() as session:
            await session.execute(
                update(UserSession)
                .where(UserSession.is_revoked == False)
                .values(is_revoked=True, revoked_reason="TEST_RESET")
            )
            await session.commit()

    asyncio.run(_cleanup())
    yield
