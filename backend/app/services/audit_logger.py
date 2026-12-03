from datetime import datetime
from typing import List, Optional, Any, Dict
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.models.entities import AuditLog

class AuditLogger:
    @staticmethod
    async def log(
        db: AsyncSession,
        user_id: str,
        user_name: str,
        action: str,
        entity: str,
        entity_id: str,
        task_id: Optional[str] = None,
        detail: Optional[Dict[str, Any]] = None
    ) -> AuditLog:
        audit = AuditLog(
            task_id=task_id,
            user_id=user_id,
            user_name=user_name,
            action=action,
            entity=entity,
            entity_id=entity_id,
            detail=detail or {},
            created_at=datetime.utcnow()
        )
        db.add(audit)
        await db.flush()
        return audit
