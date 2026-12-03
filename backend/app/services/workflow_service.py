import hashlib
import json
import re
import uuid
from datetime import datetime
from typing import Dict, Any, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from backend.app.models.entities import (
    Task, TaskMember, Document, DocumentSection, SectionPermission,
    Comment, FeedbackItem, ComplianceReport, DossierPackage, User
)
from backend.app.core.errors import GuardFailedError, InvalidTransitionError, ForbiddenActionError
from backend.app.services.audit_logger import AuditLogger
from backend.app.services.lock_manager import SectionLockManager
from backend.app.services.permission_service import PermissionService

class WorkflowService:
    # 14 Transitions theo bảng 3.4
    TRANSITIONS = {
        "SUBMIT_OUTLINE": {
            "from_state": "INITIAL",
            "from_gate": "NONE",
            "to_state": "INITIAL",
            "to_gate": "OUTLINE_REVIEW",
            "actor": "LEAD_AUTHOR"
        },
        "RETURN_OUTLINE": {
            "from_state": "INITIAL",
            "from_gate": "OUTLINE_REVIEW",
            "to_state": "INITIAL",
            "to_gate": "NONE",
            "actor": "LEADER"
        },
        "APPROVE_OUTLINE": {
            "from_state": "INITIAL",
            "from_gate": "OUTLINE_REVIEW",
            "to_state": "OUTLINE_LOCKED",
            "to_gate": "NONE",
            "actor": "LEADER"
        },
        "REOPEN_OUTLINE": {
            "from_state": "OUTLINE_LOCKED",
            "from_gate": "NONE",
            "to_state": "INITIAL",
            "to_gate": "NONE",
            "actor": "LEADER"
        },
        "START_DRAFTING": {
            "from_state": "OUTLINE_LOCKED",
            "from_gate": "NONE",
            "to_state": "V1_DRAFTING",
            "to_gate": "NONE",
            "actor": "LEAD_AUTHOR"
        },
        "SUBMIT_V1": {
            "from_state": "V1_DRAFTING",
            "from_gate": "NONE",
            "to_state": "V1_DRAFTING",
            "to_gate": "V1_RELEASE_REVIEW",
            "actor": "LEAD_AUTHOR"
        },
        "RETURN_V1": {
            "from_state": "V1_DRAFTING",
            "from_gate": "V1_RELEASE_REVIEW",
            "to_state": "V1_DRAFTING",
            "to_gate": "NONE",
            "actor": "LEADER"
        },
        "RELEASE_V1": {
            "from_state": "V1_DRAFTING",
            "from_gate": "V1_RELEASE_REVIEW",
            "to_state": "FEEDBACK_COLLECTED",
            "to_gate": "NONE",
            "actor": "LEADER"
        },
        "CLOSE_FEEDBACK": {
            "from_state": "FEEDBACK_COLLECTED",
            "from_gate": "NONE",
            "to_state": "V2_REVISING",
            "to_gate": "NONE",
            "actor": "LEAD_AUTHOR"
        },
        "SUBMIT_V2": {
            "from_state": ("FEEDBACK_COLLECTED", "V2_REVISING"),
            "from_gate": "NONE",
            "to_state": "V2_REVISING",
            "to_gate": "READY_TO_SIGN",
            "actor": "LEAD_AUTHOR"
        },
        "SUBMIT_COMPLIANCE": {
            "from_state": "V2_REVISING",
            "from_gate": "NONE",
            "to_state": "V2_REVISING",
            "to_gate": "COMPLIANCE_REVIEW",
            "actor": "LEAD_AUTHOR"
        },
        "RETURN_COMPLIANCE": {
            "from_state": "V2_REVISING",
            "from_gate": "COMPLIANCE_REVIEW",
            "to_state": "V2_REVISING",
            "to_gate": "NONE",
            "actor": "CLERK"
        },
        "PASS_COMPLIANCE": {
            "from_state": "V2_REVISING",
            "from_gate": "COMPLIANCE_REVIEW",
            "to_state": "V2_REVISING",
            "to_gate": "READY_TO_SIGN",
            "actor": "CLERK"
        },
        "REQUEST_REDRAFT": {
            "from_state": "V2_REVISING",
            "from_gate": None,  # NONE or READY_TO_SIGN
            "to_state": "V1_DRAFTING",
            "to_gate": "NONE",
            "actor": "LEADER"
        },
        "SIGN_PACKAGE": {
            "from_state": "V2_REVISING",
            "from_gate": "READY_TO_SIGN",
            "to_state": "V2_FINALIZED",
            "to_gate": "NONE",
            "actor": "LEADER"
        }
    }

    @staticmethod
    async def apply_transition(
        db: AsyncSession,
        task: Task,
        action: str,
        user: User,
        note: Optional[str] = None,
        payload: Optional[Dict[str, Any]] = None
    ) -> Task:
        cfg = WorkflowService.TRANSITIONS.get(action)
        if not cfg:
            raise InvalidTransitionError(f"Hành động '{action}' không nằm trong danh mục chuyển trạng thái")

        # Defense-in-depth: Xác minh quyền trong Policy Layer ngay tại tầng Service
        if not await PermissionService.can_apply_transition(db, task, action, user):
            raise ForbiddenActionError(f"Bạn không có quyền thực hiện hành động '{action}' trên hồ sơ này")

        # 1. Check current state and gate
        from_st = cfg["from_state"]
        from_gt = cfg["from_gate"]
        if isinstance(from_st, (list, tuple)):
            if task.workflow_state not in from_st:
                raise InvalidTransitionError(f"Hồ sơ đang ở trạng thái {task.workflow_state}, không thể thực hiện {action}")
        elif task.workflow_state != from_st:
            raise InvalidTransitionError(f"Hồ sơ đang ở trạng thái {task.workflow_state}, không thể thực hiện {action}")
        if from_gt is not None and task.pending_gate != from_gt:
            raise InvalidTransitionError(f"Cổng chờ hiện tại là {task.pending_gate}, không khớp yêu cầu ({from_gt})")

        # 2. Check Guards
        failed_guards = await WorkflowService._check_guards(db, task, action, note, payload)
        if failed_guards:
            raise GuardFailedError(failed_guards=failed_guards)

        # 3. Apply state changes & side effects
        task.workflow_state = cfg["to_state"]
        task.pending_gate = cfg["to_gate"]
        if note:
            task.gate_note = note

        await WorkflowService._apply_side_effects(db, task, action, user, note, payload)

        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action=action,
            entity="Task",
            entity_id=task.id,
            task_id=task.id,
            detail={"workflow_state": task.workflow_state, "pending_gate": task.pending_gate, "note": note}
        )

        await db.flush()
        return task

    @staticmethod
    async def _check_guards(
        db: AsyncSession,
        task: Task,
        action: str,
        note: Optional[str],
        payload: Optional[Dict[str, Any]]
    ) -> List[str]:
        failed = []

        if action in ("RETURN_OUTLINE", "REOPEN_OUTLINE", "RETURN_V1", "RETURN_COMPLIANCE", "REQUEST_REDRAFT"):
            if not note or not note.strip():
                failed.append("Bắt buộc phải nhập lý do/ghi chú khi trả lại hoặc mở lại hồ sơ")

        if action == "SUBMIT_OUTLINE":
            # Guard UC02: Có nội dung Đề cương dự thảo (outline_content) hoặc đã thiết lập sẵn đề mục hợp lệ
            q = select(Document).where(Document.task_id == task.id, Document.kind == "DU_THAO", Document.version == "V1")
            res = await db.execute(q)
            doc = res.scalar_one_or_none()
            sections = []
            if doc:
                q_sec = select(DocumentSection).where(DocumentSection.document_id == doc.id)
                res_sec = await db.execute(q_sec)
                sections = res_sec.scalars().all()

            plain_outline = re.sub(r"<[^>]+>", " ", task.outline_content or "").strip()
            has_outline_text = len(plain_outline) >= 5
            if not has_outline_text and len(sections) == 0:
                failed.append("Vui lòng soạn nội dung Đề cương dự thảo trước khi trình Lãnh đạo phê duyệt")

            # Nếu có đề mục thiết lập sẵn trước khi trình duyệt thì mọi đề mục phải có người phụ trách
            for s in sections:
                if not s.assignee_user_id:
                    failed.append(f"Đề mục '{s.title}' chưa phân công cán bộ phụ trách")

        elif action == "START_DRAFTING":
            # Guard UC04: Trước khi chuyển sang soạn thảo phải có >= 1 đề mục và 100% đề mục có cán bộ phụ trách
            q = select(Document).where(Document.task_id == task.id, Document.kind == "DU_THAO", Document.version == "V1")
            res = await db.execute(q)
            doc = res.scalar_one_or_none()
            sections = []
            if doc:
                q_sec = select(DocumentSection).where(DocumentSection.document_id == doc.id)
                res_sec = await db.execute(q_sec)
                sections = res_sec.scalars().all()
            if len(sections) == 0:
                failed.append("Vui lòng thiết lập ít nhất một đề mục và phân công cán bộ biên soạn trước khi bắt đầu soạn thảo")
            for s in sections:
                if not s.assignee_user_id:
                    failed.append(f"Đề mục '{s.title}' chưa được phân công cán bộ biên soạn")

        elif action == "SUBMIT_V1":
            # Guard: Mọi đề mục DU_THAO có nội dung; không còn khóa mềm
            q = select(Document).where(Document.task_id == task.id, Document.kind == "DU_THAO", Document.version == "V1")
            res = await db.execute(q)
            doc = res.scalar_one_or_none()
            if doc:
                q_sec = select(DocumentSection).where(DocumentSection.document_id == doc.id)
                res_sec = await db.execute(q_sec)
                sections = res_sec.scalars().all()
                for s in sections:
                    if not s.content_html or len(s.content_html.strip()) < 10:
                        failed.append(f"Đề mục '{s.title}' chưa hoàn thiện nội dung soạn thảo")

        elif action == "RELEASE_V1":
            p = payload or {}
            reviewer_ids = p.get("reviewer_ids", [])
            deadline = p.get("feedback_deadline")
            if not reviewer_ids or len(reviewer_ids) == 0:
                failed.append("Phải chọn ít nhất một thành viên/đơn vị để lấy ý kiến phản biện")
            if not deadline:
                failed.append("Bắt buộc phải ấn định thời hạn thu nhận ý kiến đóng góp")

        elif action == "SUBMIT_V2":
            # Guard Phase cuối: Mọi góp ý trong Bảng tiếp thu - giải trình phải đã được tiếp thu hoặc giải trình trước khi trình Lãnh đạo
            await WorkflowService._sync_missing_feedback_items(db, task.id)
            await db.flush()
            q_fb = select(FeedbackItem).where(FeedbackItem.task_id == task.id)
            res_fb = await db.execute(q_fb)
            feedbacks = res_fb.scalars().all()
            for fb in feedbacks:
                if fb.resolution == "PENDING":
                    failed.append(f"Ý kiến góp ý '{fb.content[:40]}...' chưa được tiếp thu hoặc giải trình")

        elif action == "SUBMIT_COMPLIANCE":
            # Guard: Mọi FeedbackItem đã được ghi nhận trạng thái tiếp thu/giải trình
            q_fb = select(FeedbackItem).where(FeedbackItem.task_id == task.id)
            res_fb = await db.execute(q_fb)
            feedbacks = res_fb.scalars().all()
            for fb in feedbacks:
                if fb.resolution == "PENDING":
                    failed.append(f"Ý kiến phản biện '{fb.content[:30]}...' chưa được tiếp thu/giải trình")

        elif action == "PASS_COMPLIANCE":
            # Guard: Báo cáo Linter mới nhất error_count = 0
            q_rep = select(ComplianceReport).where(
                ComplianceReport.task_id == task.id
            ).order_by(ComplianceReport.created_at.desc())
            res_rep = await db.execute(q_rep)
            latest_rep = res_rep.scalars().first()
            if not latest_rep:
                failed.append("Văn bản chưa được chạy thẩm tra thể thức Hướng dẫn 05")
            elif latest_rep.error_count > 0:
                failed.append(f"Văn bản còn {latest_rep.error_count} lỗi thể chế nghiêm trọng chưa đạt chuẩn")

        return failed

    @staticmethod
    async def _apply_side_effects(
        db: AsyncSession,
        task: Task,
        action: str,
        user: User,
        note: Optional[str],
        payload: Optional[Dict[str, Any]]
    ):
        p = payload or {}

        if action == "APPROVE_OUTLINE":
            task.is_baseline_locked = True
            task.baseline_approved_at = datetime.utcnow()

        elif action == "REOPEN_OUTLINE":
            task.is_baseline_locked = False

        elif action == "START_DRAFTING":
            # Khởi tạo khung tài liệu TO_TRINH rỗng (0 đề mục) để Chuyên viên chủ trì chủ động tạo Tờ trình kèm theo
            q_tt = select(Document).where(Document.task_id == task.id, Document.kind == "TO_TRINH", Document.version == "V1")
            res_tt = await db.execute(q_tt)
            if not res_tt.scalar_one_or_none():
                doc_tt = Document(
                    id=f"doc-tt-v1-{uuid.uuid4().hex[:6]}",
                    task_id=task.id,
                    kind="TO_TRINH",
                    version="V1",
                    title=f"Tờ trình về việc ban hành {task.title}",
                    is_frozen=False,
                    created_at=datetime.utcnow()
                )
                db.add(doc_tt)
                await db.flush()

        elif action == "SUBMIT_V1":
            await SectionLockManager.release_all()

        elif action == "RELEASE_V1":
            # Mở khóa sau khi duyệt phát hành để vừa sửa vừa góp ý phản biện
            q_v1 = select(Document).where(Document.task_id == task.id, Document.version == "V1")
            res_v1 = await db.execute(q_v1)
            for d in res_v1.scalars().all():
                d.is_frozen = False
            # Thêm REVIEWERs
            reviewer_ids = p.get("reviewer_ids", [])
            for rid in reviewer_ids:
                q_mem = select(TaskMember).where(TaskMember.task_id == task.id, TaskMember.user_id == rid)
                res_mem = await db.execute(q_mem)
                if not res_mem.scalar_one_or_none():
                    mem = TaskMember(
                        task_id=task.id,
                        user_id=rid,
                        task_role="REVIEWER",
                        added_at=datetime.utcnow()
                    )
                    db.add(mem)
            # Đồng bộ các góp ý gốc đã có (nếu có) sang bảng tiếp thu - giải trình
            await WorkflowService._sync_missing_feedback_items(db, task.id)

        elif action in ("CLOSE_FEEDBACK", "SUBMIT_V2"):
            await WorkflowService._clone_v1_to_v2_if_needed(db, task, user)
            await WorkflowService._sync_missing_feedback_items(db, task.id)
            if action == "SUBMIT_V2":
                await SectionLockManager.release_all()

        elif action == "SUBMIT_COMPLIANCE":
            await SectionLockManager.release_all()

        elif action == "REQUEST_REDRAFT":
            # Mở băng V1
            q_v1 = select(Document).where(Document.task_id == task.id, Document.version == "V1")
            res_v1 = await db.execute(q_v1)
            for d in res_v1.scalars().all():
                d.is_frozen = False

        elif action == "SIGN_PACKAGE":
            # Đóng băng V2
            q_v2 = select(Document).where(Document.task_id == task.id, Document.version == "V2")
            res_v2 = await db.execute(q_v2)
            for d in res_v2.scalars().all():
                d.is_frozen = True

            items_list = [
                {"code": "DU_THAO_V2", "title": f"Dự thảo V2 - {task.title}", "signed": True},
                {"code": "TO_TRINH", "title": f"Tờ trình - {task.title}", "signed": True},
                {"code": "BANG_GIAI_TRINH", "title": "Bảng tổng hợp tiếp thu - giải trình", "signed": True},
                {"code": "TAI_LIEU_LIEN_QUAN", "title": "Danh mục tài liệu liên quan", "signed": True}
            ]
            raw_hash_data = f"{task.id}-{user.id}-{datetime.utcnow().isoformat()}"
            checksum = hashlib.sha256(raw_hash_data.encode('utf-8')).hexdigest()

            pkg = DossierPackage(
                id=f"pkg-{uuid.uuid4().hex[:6]}",
                task_id=task.id,
                signed_by=user.id,
                signed_at=datetime.utcnow(),
                items=items_list,
                checksum=checksum
            )
            db.add(pkg)

    @staticmethod
    async def _clone_v1_to_v2_if_needed(db: AsyncSession, task: Task, user: User):
        """Nhân bản tài liệu V1 sang V2 nếu chưa có và chuyển tiếp toàn bộ liên kết Comment, FeedbackItem, SectionPermission."""
        q_v1_docs = select(Document).where(Document.task_id == task.id, Document.version == "V1")
        res_docs = await db.execute(q_v1_docs)
        for v1_doc in res_docs.scalars().all():
            q_existing_v2 = select(Document).where(
                Document.task_id == task.id,
                Document.kind == v1_doc.kind,
                Document.version == "V2"
            )
            if (await db.execute(q_existing_v2)).scalar_one_or_none():
                continue

            v2_doc = Document(
                id=f"doc-{v1_doc.kind.lower()}-v2-{uuid.uuid4().hex[:6]}",
                task_id=task.id,
                kind=v1_doc.kind,
                version="V2",
                title=f"{v1_doc.title} (Dự thảo hoàn thiện)",
                is_frozen=False,
                created_at=datetime.utcnow()
            )
            db.add(v2_doc)
            await db.flush()

            q_secs = select(DocumentSection).where(DocumentSection.document_id == v1_doc.id).order_by(DocumentSection.order_index)
            res_secs = await db.execute(q_secs)
            for s in res_secs.scalars().all():
                new_sec = DocumentSection(
                    id=f"sec-v2-{uuid.uuid4().hex[:6]}",
                    document_id=v2_doc.id,
                    code=s.code,
                    title=s.title,
                    description=s.description,
                    order_index=s.order_index,
                    assignee_user_id=s.assignee_user_id,
                    content_html=s.content_html,
                    version_no=1,
                    updated_by=user.id,
                    updated_at=datetime.utcnow()
                )
                db.add(new_sec)
                await db.flush()

                # Sao chép toàn bộ phân quyền đề mục (SectionPermission) sang đề mục hoàn thiện
                q_perms = select(SectionPermission).where(SectionPermission.section_id == s.id)
                for sp in (await db.execute(q_perms)).scalars().all():
                    db.add(SectionPermission(
                        section_id=new_sec.id,
                        user_id=sp.user_id,
                        permission=sp.permission,
                        granted_by=sp.granted_by,
                        granted_at=sp.granted_at
                    ))

                # Chuyển tiếp liên kết section_id của Comment và FeedbackItem sang đề mục hoàn thiện để giữ nguyên highlight & bảng tiếp thu
                q_cmts = select(Comment).where(Comment.section_id == s.id)
                for cmt in (await db.execute(q_cmts)).scalars().all():
                    cmt.section_id = new_sec.id

                q_fbs = select(FeedbackItem).where(FeedbackItem.section_id == s.id)
                for fb in (await db.execute(q_fbs)).scalars().all():
                    fb.section_id = new_sec.id

    @staticmethod
    async def _sync_missing_feedback_items(db: AsyncSession, task_id: str):
        """Đồng bộ các góp ý gốc chưa có trong bảng tiếp thu - giải trình."""
        from sqlalchemy.orm import selectinload
        q_existing = select(FeedbackItem.comment_id).where(FeedbackItem.task_id == task_id)
        existing_cmt_ids = set((await db.execute(q_existing)).scalars().all())

        q_cmt = select(Comment).where(Comment.task_id == task_id, Comment.parent_id == None)
        res_cmt = await db.execute(q_cmt)
        for cmt in res_cmt.scalars().all():
            if cmt.id in existing_cmt_ids:
                continue
            q_u = select(User).options(selectinload(User.department)).where(User.id == cmt.author_id)
            c_user = (await db.execute(q_u)).scalar_one_or_none()
            s_name = c_user.full_name if c_user else "Thành viên góp ý"
            s_unit = c_user.department.name if c_user and c_user.department else "Đơn vị phối hợp"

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
                anchor_text=cmt.anchor_text,
                resolution=auto_res,
                explanation=auto_expl,
                created_at=datetime.utcnow()
            )
            db.add(fb)
