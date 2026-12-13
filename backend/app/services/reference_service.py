import uuid
from datetime import datetime
from typing import List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.models.entities import ReferenceDocument, Task, User
from backend.app.schemas.schemas import ReferenceDTO, ReferenceCreateRequest
from backend.app.services.permission_service import PermissionService
from backend.app.services.audit_logger import AuditLogger
from backend.app.core.errors import NotFoundError, ForbiddenActionError

class ReferenceService:
    @staticmethod
    async def list_references(db: AsyncSession, task_id: str, user: User) -> List[ReferenceDTO]:
        q_t = select(Task).where(Task.id == task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy nhiệm vụ")

        can_view = await PermissionService.can_view_task(db, task, user)
        if not can_view:
            raise ForbiddenActionError("Không có quyền truy cập tài liệu liên quan")

        q = select(ReferenceDocument).where(ReferenceDocument.task_id == task_id).order_by(ReferenceDocument.created_at.desc())
        res = await db.execute(q)
        refs = res.scalars().all()

        return [
            ReferenceDTO(
                id=r.id,
                task_id=r.task_id,
                ref_type=r.ref_type,
                doc_number=r.doc_number,
                title=r.title,
                issued_date=r.issued_date.isoformat() if r.issued_date else None,
                effective_status=r.effective_status,
                file_url=r.file_url,
                created_at=r.created_at.isoformat()
            )
            for r in refs
        ]

    @staticmethod
    async def add_reference(db: AsyncSession, task_id: str, req: ReferenceCreateRequest, user: User) -> ReferenceDTO:
        q_t = select(Task).where(Task.id == task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy nhiệm vụ")

        allowed_actions = await PermissionService.get_allowed_actions(db, task, user)
        if "MANAGE_REFERENCES" not in allowed_actions:
            raise ForbiddenActionError("Bạn không có quyền thêm tài liệu liên quan")

        issued_dt = None
        if req.issued_date:
            try:
                issued_dt = datetime.fromisoformat(req.issued_date.replace('Z', '+00:00'))
            except Exception:
                pass

        ref = ReferenceDocument(
            id=f"ref-{uuid.uuid4().hex[:6]}",
            task_id=task_id,
            ref_type=req.ref_type or "DIRECTIVE",
            doc_number=req.doc_number or "Tài liệu liên quan",
            title=req.title,
            issued_date=issued_dt,
            effective_status=req.effective_status,
            file_url=req.file_url or (f"/attachments/{req.file_name}" if req.file_name else ""),
            created_at=datetime.utcnow()
        )
        db.add(ref)

        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action="MANAGE_REFERENCES",
            entity="ReferenceDocument",
            entity_id=ref.id,
            task_id=task_id,
            detail={"doc_number": ref.doc_number, "title": ref.title}
        )

        await db.flush()
        return ReferenceDTO(
            id=ref.id,
            task_id=ref.task_id,
            ref_type=ref.ref_type,
            doc_number=ref.doc_number,
            title=ref.title,
            issued_date=ref.issued_date.isoformat() if ref.issued_date else None,
            effective_status=ref.effective_status,
            file_url=ref.file_url,
            created_at=ref.created_at.isoformat()
        )

    @staticmethod
    async def delete_reference(db: AsyncSession, task_id: str, ref_id: str, user: User) -> bool:
        q_t = select(Task).where(Task.id == task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy nhiệm vụ")

        allowed_actions = await PermissionService.get_allowed_actions(db, task, user)
        if "MANAGE_REFERENCES" not in allowed_actions:
            raise ForbiddenActionError("Bạn không có quyền xóa tài liệu liên quan")

        q = select(ReferenceDocument).where(ReferenceDocument.id == ref_id, ReferenceDocument.task_id == task_id)
        res = await db.execute(q)
        ref = res.scalar_one_or_none()
        if not ref:
            raise NotFoundError("Không tìm thấy tài liệu liên quan")

        await db.delete(ref)
        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action="DELETE_REFERENCE",
            entity="ReferenceDocument",
            entity_id=ref_id,
            task_id=task_id,
            detail={"title": ref.title, "doc_number": ref.doc_number}
        )
        await db.flush()
        return True
