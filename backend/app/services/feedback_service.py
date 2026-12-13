import uuid
from datetime import datetime
from typing import List, Optional, Dict, Any
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.models.entities import (
    FeedbackItem, Task, User, Document, DocumentSection, SectionRevision, Comment
)
from backend.app.schemas.schemas import (
    FeedbackItemDTO, FeedbackUpdateRequest, FeedbackAdjudicateRequest
)
from backend.app.services.permission_service import PermissionService
from backend.app.services.audit_logger import AuditLogger
from backend.app.core.errors import NotFoundError, ForbiddenActionError, ValidationError

class FeedbackService:
    @staticmethod
    async def list_feedback_items(db: AsyncSession, task_id: str, user: User) -> List[FeedbackItemDTO]:
        q_t = select(Task).where(Task.id == task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

        can_view = await PermissionService.can_view_task(db, task, user)
        if not can_view:
            raise ForbiddenActionError("Không có quyền truy cập bảng tiếp thu - giải trình")

        # Tự động đồng bộ các góp ý gốc (parent_id=None) sang bảng tiếp thu - giải trình trong suốt quá trình lấy ý kiến và hoàn thiện
        if task.workflow_state in ("FEEDBACK_COLLECTED", "V2_REVISING", "V2_FINALIZED"):
            from sqlalchemy.orm import selectinload
            q_existing = select(FeedbackItem.comment_id).where(FeedbackItem.task_id == task_id)
            existing_cmt_ids = set((await db.execute(q_existing)).scalars().all())

            q_cmt = select(Comment).where(Comment.task_id == task_id, Comment.parent_id == None).order_by(Comment.created_at)
            res_cmt = await db.execute(q_cmt)
            added_any = False
            for cmt in res_cmt.scalars().all():
                if cmt.id in existing_cmt_ids:
                    continue
                q_u = select(User).options(selectinload(User.department)).where(User.id == cmt.author_id)
                c_user = (await db.execute(q_u)).scalar_one_or_none()
                s_name = c_user.full_name if c_user else "Thành viên góp ý"
                s_unit = c_user.department.name if c_user and c_user.department else "Đơn vị phối hợp"

                # Nếu thread comment đã có reply hoặc đã RESOLVED, tự động lấy comment reply của chuyên viên làm giải trình
                q_rep = select(Comment).where(Comment.parent_id == cmt.id).order_by(Comment.created_at.asc())
                replies = (await db.execute(q_rep)).scalars().all()
                author_replies = [r for r in replies if r.author_id != cmt.author_id and (r.content or "").strip()]
                auto_expl = None
                if author_replies:
                    auto_expl = author_replies[-1].content.strip()
                elif replies and (replies[-1].content or "").strip():
                    auto_expl = replies[-1].content.strip()

                auto_res = "ACCEPTED" if cmt.status == "RESOLVED" else "PENDING"
                if auto_res != "PENDING" and not auto_expl:
                    auto_expl = "Tiếp thu ý kiến góp ý và đã chỉnh sửa, bổ sung trực tiếp vào nội dung đề mục dự thảo."

                fb = FeedbackItem(
                    id=f"fb-{uuid.uuid4().hex[:6]}",
                    task_id=task_id,
                    comment_id=cmt.id,
                    section_id=cmt.section_id,
                    source_name=s_name,
                    source_unit=s_unit,
                    content=cmt.content,
                    anchor_text=cmt.anchor_text or "",
                    resolution=auto_res,
                    explanation=auto_expl,
                    created_at=cmt.created_at or datetime.utcnow()
                )
                db.add(fb)
                added_any = True
            if added_any:
                await db.flush()

        q_fb = select(FeedbackItem).where(FeedbackItem.task_id == task_id).order_by(FeedbackItem.created_at)
        res_fb = await db.execute(q_fb)
        items = res_fb.scalars().all()

        dtos = []
        for item in items:
            q_s = select(DocumentSection).where(DocumentSection.id == item.section_id)
            res_s = await db.execute(q_s)
            sec = res_s.scalar_one_or_none()
            sec_title = sec.title if sec else ""

            dtos.append(FeedbackItemDTO(
                id=item.id,
                comment_id=item.comment_id,
                section_id=item.section_id,
                section_title=sec_title,
                source_name=item.source_name,
                source_unit=item.source_unit,
                content=item.content,
                anchor_text=item.anchor_text or "",
                resolution=item.resolution,
                explanation=item.explanation,
                revised_text=item.revised_text,
                conflict_group=item.conflict_group,
                leader_decision=item.leader_decision,
                leader_note=item.leader_note,
                applied_to_v2=item.applied_to_v2
            ))
        return dtos

    @staticmethod
    async def update_feedback_item(
        db: AsyncSession,
        item_id: str,
        req: FeedbackUpdateRequest,
        user: User,
        task_id: Optional[str] = None
    ) -> FeedbackItemDTO:
        q_fb = select(FeedbackItem).where(FeedbackItem.id == item_id)
        res_fb = await db.execute(q_fb)
        item = res_fb.scalar_one_or_none()
        if not item:
            raise NotFoundError("Không tìm thấy mục trong bảng tiếp thu")
        if task_id is not None and item.task_id != task_id:
            raise NotFoundError("Mục tiếp thu không thuộc hồ sơ dự thảo này")

        if req.resolution not in ("PENDING", "ACCEPTED", "PARTIAL", "EXPLAINED"):
            raise ValidationError("Phân loại tiếp thu - giải trình không hợp lệ")

        q_t = select(Task).where(Task.id == item.task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ dự thảo")

        if task.workflow_state not in ("FEEDBACK_COLLECTED", "V2_REVISING") or task.pending_gate != "NONE":
            raise ForbiddenActionError("Chỉ được cập nhật bảng tiếp thu - giải trình trong giai đoạn lấy ý kiến hoặc hoàn thiện khi hồ sơ không bị khóa duyệt")

        allowed = await PermissionService.get_allowed_actions(db, task, user)
        can_resolve_sec = await PermissionService.can_resolve_section_comment(db, task, item.section_id, user)
        if "RESOLVE_FEEDBACK" not in allowed and not can_resolve_sec:
            raise ForbiddenActionError("Bạn không có quyền cập nhật phương án tiếp thu - giải trình cho đề mục này")

        item.resolution = req.resolution
        item.explanation = req.explanation
        item.revised_text = req.revised_text
        if req.conflict_group is not None:
            item.conflict_group = req.conflict_group

        # Đồng bộ ngược sang trạng thái của Thread Comment gốc
        if item.comment_id:
            q_cmt = select(Comment).where(Comment.id == item.comment_id)
            cmt = (await db.execute(q_cmt)).scalar_one_or_none()
            if cmt:
                if req.resolution in ("ACCEPTED", "PARTIAL", "EXPLAINED"):
                    cmt.status = "RESOLVED"
                elif req.resolution == "PENDING":
                    cmt.status = "OPEN"

        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action="RESOLVE_FEEDBACK",
            entity="FeedbackItem",
            entity_id=item.id,
            task_id=task.id,
            detail={"resolution": item.resolution}
        )

        await db.flush()

        q_s = select(DocumentSection).where(DocumentSection.id == item.section_id)
        res_s = await db.execute(q_s)
        sec = res_s.scalar_one_or_none()

        return FeedbackItemDTO(
            id=item.id,
            comment_id=item.comment_id,
            section_id=item.section_id,
            section_title=sec.title if sec else "",
            source_name=item.source_name,
            source_unit=item.source_unit,
            content=item.content,
            anchor_text=item.anchor_text or "",
            resolution=item.resolution,
            explanation=item.explanation,
            revised_text=item.revised_text,
            conflict_group=item.conflict_group,
            leader_decision=item.leader_decision,
            leader_note=item.leader_note,
            applied_to_v2=item.applied_to_v2
        )
