import hashlib
import json
import re
import uuid
from datetime import datetime
from typing import Dict, Any, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from backend.app.models.entities import (
    Task, TaskMember, Document, DocumentSection, SectionPermission, SectionRevision,
    Comment, FeedbackItem, DossierPackage, ReferenceDocument, User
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
        "EXTEND_FEEDBACK": {
            "from_state": "FEEDBACK_COLLECTED",
            "from_gate": "NONE",
            "to_state": "FEEDBACK_COLLECTED",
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
        "RETURN_V2": {
            "from_state": "V2_REVISING",
            "from_gate": "READY_TO_SIGN",
            "to_state": "V2_REVISING",
            "to_gate": "NONE",
            "actor": "LEADER"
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

        if action in ("RETURN_OUTLINE", "REOPEN_OUTLINE", "RETURN_V1", "RETURN_V2", "REQUEST_REDRAFT"):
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
            # Guard: Có ít nhất 1 đề mục và mọi đề mục DU_THAO đều có nội dung thực (loại bỏ thẻ HTML rỗng)
            q = select(Document).where(Document.task_id == task.id, Document.kind == "DU_THAO", Document.version == "V1")
            res = await db.execute(q)
            doc = res.scalar_one_or_none()
            if not doc:
                failed.append("Chưa khởi tạo dự thảo văn bản để trình phát hành lấy ý kiến")
            else:
                q_sec = select(DocumentSection).where(DocumentSection.document_id == doc.id)
                res_sec = await db.execute(q_sec)
                sections = res_sec.scalars().all()
                if not sections:
                    failed.append("Dự thảo chưa có đề mục nào để trình phát hành lấy ý kiến")
                for s in sections:
                    plain_text = re.sub(r"<[^>]+>", "", s.content_html or "").replace("&nbsp;", " ").strip()
                    if len(plain_text) < 5:
                        failed.append(f"Đề mục '{s.title}' chưa hoàn thiện nội dung soạn thảo")

        elif action == "RELEASE_V1":
            p = payload or {}
            reviewer_ids = p.get("reviewer_ids", [])
            deadline = p.get("feedback_deadline")
            if not reviewer_ids or len(reviewer_ids) == 0:
                failed.append("Phải chọn ít nhất một thành viên/đơn vị để lấy ý kiến phản biện")
            else:
                q_revs = select(User).where(User.id.in_(reviewer_ids), User.is_active == True)
                valid_revs = {u.id for u in (await db.execute(q_revs)).scalars().all()}
                invalid_revs = [rid for rid in reviewer_ids if rid not in valid_revs]
                if invalid_revs:
                    failed.append("Danh sách người góp ý chứa tài khoản không tồn tại hoặc đã bị khóa")
                if task.leader_id in reviewer_ids or task.lead_author_id in reviewer_ids:
                    failed.append("Không thể chọn Lãnh đạo phê duyệt hoặc Chuyên viên chủ trì làm người góp ý phản biện")
            if not deadline:
                failed.append("Bắt buộc phải ấn định thời hạn thu nhận ý kiến đóng góp")
            elif WorkflowService._parse_deadline(str(deadline)) is None:
                failed.append("Thời hạn thu nhận ý kiến đóng góp không đúng định dạng ngày/giờ hợp lệ")

        elif action == "EXTEND_FEEDBACK":
            p = payload or {}
            deadline = p.get("feedback_deadline")
            if not deadline:
                failed.append("Bắt buộc phải chọn thời hạn gia hạn lấy ý kiến mới")
            else:
                parsed = WorkflowService._parse_deadline(str(deadline))
                if parsed is None:
                    failed.append("Thời hạn gia hạn không đúng định dạng ngày/giờ hợp lệ")
                elif parsed <= datetime.utcnow():
                    failed.append("Thời hạn gia hạn phải lớn hơn thời điểm hiện tại")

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
            # Chỉ khởi tạo khung TO_TRINH kèm theo khi văn bản chính không phải là Tờ trình
            if task.document_type != "TO_TRINH":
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
            q_sids = select(DocumentSection.id).join(Document, DocumentSection.document_id == Document.id).where(Document.task_id == task.id)
            await SectionLockManager.release_for_sections(list((await db.execute(q_sids)).scalars().all()))

        elif action == "RELEASE_V1":
            # Mở khóa sau khi duyệt phát hành để vừa sửa vừa góp ý phản biện
            q_v1 = select(Document).where(Document.task_id == task.id, Document.version == "V1")
            res_v1 = await db.execute(q_v1)
            for d in res_v1.scalars().all():
                d.is_frozen = False
            # Lưu thời hạn lấy ý kiến để kiểm soát đóng quyền tạo góp ý mới khi quá hạn
            raw_deadline = p.get("feedback_deadline")
            if raw_deadline:
                task.feedback_deadline = WorkflowService._parse_deadline(str(raw_deadline))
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

        elif action == "EXTEND_FEEDBACK":
            raw_deadline = p.get("feedback_deadline")
            if raw_deadline:
                task.feedback_deadline = WorkflowService._parse_deadline(str(raw_deadline))

        elif action in ("CLOSE_FEEDBACK", "SUBMIT_V2"):
            await WorkflowService._clone_v1_to_v2_if_needed(db, task, user)
            await WorkflowService._sync_missing_feedback_items(db, task.id)
            if action == "SUBMIT_V2":
                q_sids = select(DocumentSection.id).join(Document, DocumentSection.document_id == Document.id).where(Document.task_id == task.id)
                await SectionLockManager.release_for_sections(list((await db.execute(q_sids)).scalars().all()))

        elif action == "REQUEST_REDRAFT":
            # Mở băng V1, đóng băng V2 cũ (nếu có), xóa hạn lấy ý kiến cũ và trả liên kết Comment/FeedbackItem về V1
            task.feedback_deadline = None
            q_all = select(Document).where(Document.task_id == task.id)
            for d in (await db.execute(q_all)).scalars().all():
                if d.version == "V1":
                    d.is_frozen = False
                elif d.version == "V2":
                    d.is_frozen = True
            await WorkflowService._relink_feedback_to_version(db, task.id, target_version="V1")

        elif action == "SIGN_PACKAGE":
            # Đóng băng toàn bộ tài liệu (V1 & V2, Dự thảo & Tờ trình) khi đã phê duyệt đóng gói
            q_all_docs = select(Document).where(Document.task_id == task.id).order_by(Document.kind, Document.version)
            all_docs = (await db.execute(q_all_docs)).scalars().all()
            for d in all_docs:
                d.is_frozen = True

            items_list = [
                {"code": "DU_THAO_V2", "title": f"Dự thảo hoàn thiện - {task.title}", "signed": True},
            ]
            if task.document_type != "TO_TRINH":
                items_list.append({"code": "TO_TRINH", "title": f"Tờ trình - {task.title}", "signed": True})
            items_list.extend([
                {"code": "BANG_GIAI_TRINH", "title": "Bảng tổng hợp tiếp thu - giải trình", "signed": True},
                {"code": "TAI_LIEU_LIEN_QUAN", "title": "Danh mục tài liệu liên quan", "signed": True}
            ])

            # Băm SHA-256 trên toàn bộ nội dung thực tế của bộ hồ sơ (dự thảo V2, tờ trình, bảng tiếp thu, tài liệu căn cứ)
            v2_doc_ids = [d.id for d in all_docs if d.version == "V2"]
            sec_payload = []
            if v2_doc_ids:
                q_v2_secs = (
                    select(DocumentSection)
                    .where(DocumentSection.document_id.in_(v2_doc_ids))
                    .order_by(DocumentSection.document_id, DocumentSection.order_index)
                )
                for s in (await db.execute(q_v2_secs)).scalars().all():
                    sec_payload.append({"code": s.code, "title": s.title, "html": s.content_html or "", "v": s.version_no})
            q_fbs = select(FeedbackItem).where(FeedbackItem.task_id == task.id).order_by(FeedbackItem.id)
            fb_payload = [
                {"id": f.id, "res": f.resolution, "exp": f.explanation or "", "rev": f.revised_text or ""}
                for f in (await db.execute(q_fbs)).scalars().all()
            ]
            q_refs = select(ReferenceDocument).where(ReferenceDocument.task_id == task.id).order_by(ReferenceDocument.id)
            ref_payload = [
                {"id": r.id, "title": r.title, "num": r.doc_number or ""}
                for r in (await db.execute(q_refs)).scalars().all()
            ]
            canonical = json.dumps(
                {
                    "task_id": task.id,
                    "signed_by": user.id,
                    "sections": sec_payload,
                    "feedbacks": fb_payload,
                    "references": ref_payload,
                },
                ensure_ascii=False,
                sort_keys=True,
            )
            checksum = hashlib.sha256(canonical.encode("utf-8")).hexdigest()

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
    def _parse_deadline(raw_deadline: str) -> Optional[datetime]:
        """Parse ngày/giờ hạn lấy ý kiến về datetime naive UTC (nếu chỉ truyền YYYY-MM-DD thì lấy cuối ngày)."""
        val = (raw_deadline or "").strip()
        if not val:
            return None
        try:
            if len(val) == 10 and val[4] == "-" and val[7] == "-":
                return datetime.fromisoformat(f"{val}T23:59:59")
            dt = datetime.fromisoformat(val.replace("Z", "+00:00"))
            if dt.tzinfo is not None:
                dt = dt.replace(tzinfo=None)
            return dt
        except Exception:
            return None

    @staticmethod
    async def _relink_feedback_to_version(db: AsyncSession, task_id: str, target_version: str = "V1"):
        """Chuyển liên kết section_id của Comment & FeedbackItem về đúng đề mục của version mục tiêu (khớp theo code)."""
        q_target_docs = select(Document).where(Document.task_id == task_id, Document.version == target_version)
        target_docs = (await db.execute(q_target_docs)).scalars().all()
        if not target_docs:
            return
        code_to_target_sec = {}
        for doc in target_docs:
            q_s = select(DocumentSection).where(DocumentSection.document_id == doc.id)
            for s in (await db.execute(q_s)).scalars().all():
                code_to_target_sec[(doc.kind, s.code)] = s.id

        q_all_docs = select(Document).where(Document.task_id == task_id)
        doc_kind_map = {d.id: d.kind for d in (await db.execute(q_all_docs)).scalars().all()}
        q_all_secs = select(DocumentSection).where(DocumentSection.document_id.in_(list(doc_kind_map.keys())))
        sec_info_map = {s.id: (doc_kind_map[s.document_id], s.code) for s in (await db.execute(q_all_secs)).scalars().all()}

        for model in (Comment, FeedbackItem):
            q_items = select(model).where(model.task_id == task_id)
            for item in (await db.execute(q_items)).scalars().all():
                info = sec_info_map.get(item.section_id)
                if info and info in code_to_target_sec:
                    item.section_id = code_to_target_sec[info]

    @staticmethod
    async def _clone_v1_to_v2_if_needed(db: AsyncSession, task: Task, user: User):
        """Nhân bản hoặc đồng bộ cập nhật tài liệu V1 sang V2 và chuyển tiếp liên kết Comment, FeedbackItem, SectionPermission."""
        q_v1_docs = select(Document).where(Document.task_id == task.id, Document.version == "V1")
        res_docs = await db.execute(q_v1_docs)
        for v1_doc in res_docs.scalars().all():
            q_existing_v2 = select(Document).where(
                Document.task_id == task.id,
                Document.kind == v1_doc.kind,
                Document.version == "V2"
            )
            existing_v2 = (await db.execute(q_existing_v2)).scalar_one_or_none()
            q_secs = select(DocumentSection).where(DocumentSection.document_id == v1_doc.id).order_by(DocumentSection.order_index)
            v1_secs = (await db.execute(q_secs)).scalars().all()

            if existing_v2:
                # Nếu V2 đã tồn tại (do quay lại vòng 2 qua REQUEST_REDRAFT), đồng bộ lại nội dung mới nhất từ V1
                existing_v2.is_frozen = False
                q_v2_secs = select(DocumentSection).where(DocumentSection.document_id == existing_v2.id)
                v2_secs_by_code = {vs.code: vs for vs in (await db.execute(q_v2_secs)).scalars().all()}
                seen_v2_codes = set()

                for s in v1_secs:
                    seen_v2_codes.add(s.code)
                    if s.code in v2_secs_by_code:
                        vs = v2_secs_by_code[s.code]
                        vs.title = s.title
                        vs.description = s.description
                        vs.order_index = s.order_index
                        vs.assignee_user_id = s.assignee_user_id
                        if vs.content_html != s.content_html:
                            # Lưu lại mốc lịch sử trước khi ghi đè từ V1 vòng 2
                            db.add(SectionRevision(
                                id=f"rev-{uuid.uuid4().hex[:6]}",
                                section_id=vs.id,
                                version_no=vs.version_no,
                                content_html=vs.content_html,
                                yjs_state=vs.yjs_state,
                                edited_by=vs.updated_by or user.id,
                                created_at=datetime.utcnow()
                            ))
                            vs.content_html = s.content_html
                            vs.yjs_state = s.yjs_state
                            vs.version_no += 1
                            vs.updated_by = user.id
                            vs.updated_at = datetime.utcnow()
                        target_sec_id = vs.id
                    else:
                        new_sec = DocumentSection(
                            id=f"sec-v2-{uuid.uuid4().hex[:6]}",
                            document_id=existing_v2.id,
                            code=s.code,
                            title=s.title,
                            description=s.description,
                            order_index=s.order_index,
                            assignee_user_id=s.assignee_user_id,
                            content_html=s.content_html,
                            yjs_state=s.yjs_state,
                            version_no=1,
                            updated_by=user.id,
                            updated_at=datetime.utcnow()
                        )
                        db.add(new_sec)
                        await db.flush()
                        target_sec_id = new_sec.id

                    # Đồng bộ lại SectionPermission từ V1 sang V2
                    q_v1_perms = select(SectionPermission).where(SectionPermission.section_id == s.id)
                    v1_perms = (await db.execute(q_v1_perms)).scalars().all()
                    q_v2_perms = select(SectionPermission).where(SectionPermission.section_id == target_sec_id)
                    v2_perms_by_user = {p.user_id: p for p in (await db.execute(q_v2_perms)).scalars().all()}
                    for p in v1_perms:
                        if p.user_id in v2_perms_by_user:
                            v2_perms_by_user[p.user_id].permission = p.permission
                        else:
                            db.add(SectionPermission(
                                section_id=target_sec_id,
                                user_id=p.user_id,
                                permission=p.permission,
                                granted_by=p.granted_by,
                                granted_at=datetime.utcnow()
                            ))

                    q_cmts = select(Comment).where(Comment.section_id == s.id)
                    for cmt in (await db.execute(q_cmts)).scalars().all():
                        cmt.section_id = target_sec_id
                    q_fbs = select(FeedbackItem).where(FeedbackItem.section_id == s.id)
                    for fb in (await db.execute(q_fbs)).scalars().all():
                        fb.section_id = target_sec_id

                # Dọn các đề mục V2 dư thừa đã bị gỡ ở V1 (nếu không còn Comment/FeedbackItem)
                for stale_code, stale_sec in v2_secs_by_code.items():
                    if stale_code not in seen_v2_codes:
                        has_cmt = (await db.execute(select(Comment.id).where(Comment.section_id == stale_sec.id).limit(1))).scalar_one_or_none()
                        has_fb = (await db.execute(select(FeedbackItem.id).where(FeedbackItem.section_id == stale_sec.id).limit(1))).scalar_one_or_none()
                        if not has_cmt and not has_fb:
                            await db.delete(stale_sec)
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

            for s in v1_secs:
                new_sec = DocumentSection(
                    id=f"sec-v2-{uuid.uuid4().hex[:6]}",
                    document_id=v2_doc.id,
                    code=s.code,
                    title=s.title,
                    description=s.description,
                    order_index=s.order_index,
                    assignee_user_id=s.assignee_user_id,
                    content_html=s.content_html,
                    yjs_state=s.yjs_state,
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
