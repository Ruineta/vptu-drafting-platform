import uuid
from datetime import datetime
from typing import List, Optional, Dict, Any, Tuple
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_, and_, func
from sqlalchemy.orm import selectinload
from backend.app.models.entities import (
    Task, TaskMember, User, Document, DocumentSection, Department, ReferenceDocument
)
from backend.app.schemas.schemas import (
    TaskSummaryDTO, TaskDetailDTO, TaskCreateRequest, TaskPatchRequest,
    UserRef, MemberDTO, DocumentDTO, ReferenceDTO, ReferenceCreateInput
)
from backend.app.services.permission_service import PermissionService
from backend.app.services.audit_logger import AuditLogger
from backend.app.core.errors import NotFoundError, ForbiddenActionError

class TaskService:
    @staticmethod
    async def list_tasks(
        db: AsyncSession,
        user: User,
        scope: str = "mine",
        state: Optional[str] = None,
        q: Optional[str] = None,
        page: int = 1,
        size: int = 20,
        kpi_filter: Optional[str] = None,
    ) -> Tuple[List[TaskSummaryDTO], int]:
        query = select(Task)
        member_task_ids = select(TaskMember.task_id).where(TaskMember.user_id == user.id)
        is_internal = bool(user.department and user.department.is_internal)

        if scope == "archive":
            query = query.where(Task.workflow_state == "V2_FINALIZED")
            # Đơn vị phối hợp bên ngoài chỉ xem được hồ sơ lưu trữ mà mình từng tham gia
            if user.system_role != "ADMIN" and user.department and not user.department.is_internal:
                query = query.where(
                    or_(
                        Task.leader_id == user.id,
                        Task.lead_author_id == user.id,
                        Task.id.in_(member_task_ids),
                    )
                )
        elif kpi_filter == "waiting_me":
            query = query.where(
                or_(
                    Task.leader_id == user.id,
                    Task.lead_author_id == user.id,
                    Task.id.in_(member_task_ids),
                )
            )
        elif kpi_filter in ("all", "in_progress", "finalized"):
            if user.system_role != "ADMIN":
                if is_internal:
                    query = query.where(
                        or_(
                            Task.leader_id == user.id,
                            Task.lead_author_id == user.id,
                            Task.id.in_(member_task_ids),
                            Task.workflow_state == "V2_FINALIZED",
                        )
                    )
                else:
                    query = query.where(
                        or_(
                            Task.leader_id == user.id,
                            Task.lead_author_id == user.id,
                            Task.id.in_(member_task_ids),
                        )
                    )
            if kpi_filter == "in_progress":
                query = query.where(Task.workflow_state != "V2_FINALIZED")
            elif kpi_filter == "finalized":
                query = query.where(Task.workflow_state == "V2_FINALIZED")
        elif user.system_role != "ADMIN":
            # mine: user is leader, lead_author, or member
            query = query.where(
                or_(
                    Task.leader_id == user.id,
                    Task.lead_author_id == user.id,
                    Task.id.in_(member_task_ids),
                )
            )

        if state:
            query = query.where(Task.workflow_state == state)

        if q and q.strip():
            term = f"%{q.strip()}%"
            query = query.where(or_(Task.title.ilike(term), Task.task_code.ilike(term)))

        if scope == "mine" and kpi_filter == "waiting_me":
            query = query.order_by(Task.updated_at.desc())
            res = await db.execute(query)
            tasks = res.scalars().all()
            waiting: List[TaskSummaryDTO] = []
            for t in tasks:
                summary = await TaskService._build_task_summary(db, t, user)
                if summary.needs_my_action:
                    waiting.append(summary)
            total = len(waiting)
            start = (page - 1) * size
            return waiting[start:start + size], total

        # Count total
        count_q = select(func.count()).select_from(query.subquery())
        total_res = await db.execute(count_q)
        total = total_res.scalar() or 0

        # Pagination
        query = query.order_by(Task.updated_at.desc()).offset((page - 1) * size).limit(size)
        res = await db.execute(query)
        tasks = res.scalars().all()

        summaries = []
        for t in tasks:
            summary = await TaskService._build_task_summary(db, t, user)
            summaries.append(summary)

        return summaries, total

    @staticmethod
    async def get_task_detail(db: AsyncSession, task_id: str, user: User) -> TaskDetailDTO:
        q = select(Task).where(Task.id == task_id)
        res = await db.execute(q)
        task = res.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

        can_view = await PermissionService.can_view_task(db, task, user)
        if not can_view:
            raise ForbiddenActionError("Bạn không có quyền truy cập hồ sơ nhiệm vụ này")

        allowed_actions = await PermissionService.get_allowed_actions(db, task, user)
        summary = await TaskService._build_task_summary(db, task, user)

        # Get members
        q_mem = select(TaskMember).where(TaskMember.task_id == task.id)
        res_mem = await db.execute(q_mem)
        members_data = []
        for m in res_mem.scalars().all():
            q_u = select(User).options(selectinload(User.department)).where(User.id == m.user_id)
            res_u = await db.execute(q_u)
            u = res_u.scalar_one_or_none()
            if u:
                members_data.append(MemberDTO(
                    user=UserRef(
                        id=u.id,
                        full_name=u.full_name,
                        department_name=u.department.name if u.department else ""
                    ),
                    task_role=m.task_role
                ))

        # Get documents
        q_doc = select(Document).where(Document.task_id == task.id).order_by(Document.created_at)
        res_doc = await db.execute(q_doc)
        docs_data = [
            DocumentDTO(
                id=d.id,
                kind=d.kind,
                version=d.version,
                title=d.title,
                is_frozen=d.is_frozen
            )
            for d in res_doc.scalars().all()
        ]

        # Get references / attachments
        q_ref = select(ReferenceDocument).where(ReferenceDocument.task_id == task.id).order_by(ReferenceDocument.created_at.desc())
        res_ref = await db.execute(q_ref)
        refs_data = [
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
            for r in res_ref.scalars().all()
        ]

        return TaskDetailDTO(
            id=task.id,
            task_code=task.task_code,
            title=task.title,
            document_type=task.document_type,
            workflow_state=task.workflow_state,
            pending_gate=task.pending_gate,
            deadline=task.deadline.isoformat() if task.deadline else None,
            feedback_deadline=task.feedback_deadline.isoformat() if task.feedback_deadline else None,
            leader=summary.leader,
            lead_author=summary.lead_author,
            my_task_role=summary.my_task_role,
            needs_my_action=summary.needs_my_action,
            updated_at=task.updated_at.isoformat(),
            assignment_ref=task.assignment_ref,
            orientation_text=task.orientation_text or "",
            outline_content=task.outline_content or "",
            gate_note=task.gate_note,
            is_baseline_locked=task.is_baseline_locked,
            members=members_data,
            allowed_actions=allowed_actions,
            documents=docs_data,
            references=refs_data,
            created_at=task.created_at.isoformat()
        )

    @staticmethod
    async def create_task(db: AsyncSession, req: TaskCreateRequest, user: User) -> Task:
        can_create, deny_msg = PermissionService.can_create_task(user)
        if not can_create:
            raise ForbiddenActionError(deny_msg or "Không có quyền khởi tạo hồ sơ dự thảo")

        if not req.title or not req.title.strip():
            raise ForbiddenActionError("Tên dự thảo văn bản không được để trống")

        # Xác định Chuyên viên chủ trì (lead_author_id) và Lãnh đạo phụ trách (leader_id)
        if user.system_role == "STAFF":
            lead_author_id = req.lead_author_id or user.id
            leader_id = req.leader_id
            if not leader_id:
                q_ld = select(User).where(User.system_role == "LEADER", User.is_active == True).limit(1)
                default_leader = (await db.execute(q_ld)).scalar_one_or_none()
                if not default_leader:
                    raise ForbiddenActionError("Không tìm thấy Lãnh đạo phụ trách hợp lệ trong hệ thống")
                leader_id = default_leader.id
        else:
            leader_id = req.leader_id or (user.id if user.system_role == "LEADER" else None)
            lead_author_id = req.lead_author_id
            if not leader_id:
                q_ld = select(User).where(User.system_role == "LEADER", User.is_active == True).limit(1)
                default_leader = (await db.execute(q_ld)).scalar_one_or_none()
                if not default_leader:
                    raise ForbiddenActionError("Vui lòng chọn Lãnh đạo phụ trách hợp lệ")
                leader_id = default_leader.id
            if not lead_author_id:
                raise ForbiddenActionError("Vui lòng chọn Chuyên viên chủ trì cho hồ sơ dự thảo")

        # Xác thực Lãnh đạo phụ trách và Chuyên viên chủ trì, cấm tự phê duyệt (leader_id == lead_author_id)
        q_check_ld = select(User).where(User.id == leader_id, User.is_active == True)
        ld_user = (await db.execute(q_check_ld)).scalar_one_or_none()
        if not ld_user or ld_user.system_role != "LEADER":
            raise ForbiddenActionError("Người phê duyệt được chọn phải là Lãnh đạo phụ trách hợp lệ")

        q_check_la = select(User).where(User.id == lead_author_id, User.is_active == True)
        la_user = (await db.execute(q_check_la)).scalar_one_or_none()
        if not la_user or la_user.system_role == "ADMIN":
            raise ForbiddenActionError("Chuyên viên chủ trì được chọn không hợp lệ")

        if leader_id == lead_author_id:
            raise ForbiddenActionError("Lãnh đạo phê duyệt và Chuyên viên chủ trì không được là cùng một người")

        deadline_dt = None
        if req.deadline:
            try:
                deadline_dt = datetime.fromisoformat(req.deadline.replace('Z', '+00:00'))
            except Exception:
                raise ForbiddenActionError("Thời hạn hoàn thành không đúng định dạng ngày/giờ hợp lệ")

        doc_type_codes = {
            "KE_HOACH": "KH",
            "NGHI_QUYET": "NQ",
            "CHI_THI": "CT",
            "QUY_DINH": "QDI",
            "QUY_CHE": "QC",
            "DE_AN": "DA",
            "TO_TRINH": "TTR",
            "BAO_CAO": "BC",
            "THONG_BAO": "TB",
            "KET_LUAN": "KL",
            "QUYET_DINH": "QD",
            "CONG_VAN": "CV",
            "THONG_TRI": "TT",
        }
        if req.document_type not in doc_type_codes:
            raise ForbiddenActionError("Loại văn bản không hợp lệ")
        short_doc_code = doc_type_codes.get((req.document_type or "").upper(), "VB")
        new_task_id = f"task-{uuid.uuid4().hex[:8]}"
        task_code = f"NV-{datetime.utcnow().year}-{short_doc_code}-{uuid.uuid4().hex[:4].upper()}"

        task = Task(
            id=new_task_id,
            task_code=task_code,
            title=req.title.strip(),
            document_type=req.document_type,
            assignment_ref=req.assignment_ref,
            orientation_text=req.orientation_text or "",
            outline_content=req.outline_content or "",
            deadline=deadline_dt,
            leader_id=leader_id,
            lead_author_id=lead_author_id,
            workflow_state="INITIAL",
            pending_gate="NONE",
            is_baseline_locked=False,
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow()
        )
        db.add(task)
        await db.flush()

        # Add Lead Author to TaskMember
        mem = TaskMember(
            task_id=task.id,
            user_id=lead_author_id,
            task_role="LEAD_AUTHOR",
            added_at=datetime.utcnow()
        )
        db.add(mem)

        # Thêm các thành viên phối hợp ban đầu (nếu được chọn khi khởi tạo hồ sơ)
        if req.member_ids:
            seen_members = {lead_author_id, leader_id}
            for mid in req.member_ids:
                if mid and mid not in seen_members:
                    seen_members.add(mid)
                    db.add(TaskMember(
                        task_id=task.id,
                        user_id=mid,
                        task_role="SECTION_AUTHOR",
                        added_at=datetime.utcnow()
                    ))

        # Tự động tạo các tệp tài liệu liên quan đính kèm vào hồ sơ
        if req.reference_files and len(req.reference_files) > 0:
            for rf in req.reference_files:
                doc_num = rf.doc_number or (rf.title.split()[0] if rf.title else "Tài liệu liên quan")
                ref_doc = ReferenceDocument(
                    id=f"ref-{uuid.uuid4().hex[:6]}",
                    task_id=task.id,
                    ref_type=rf.ref_type or "DIRECTIVE",
                    doc_number=doc_num,
                    title=rf.title,
                    issued_date=datetime.utcnow(),
                    effective_status="ACTIVE",
                    file_url=rf.file_url or f"/attachments/{task.id}_{rf.file_name or 'tai_lieu'}",
                    created_at=datetime.utcnow()
                )
                db.add(ref_doc)
        elif req.assignment_ref and req.assignment_ref.strip():
            ref_directive = ReferenceDocument(
                id=f"ref-{uuid.uuid4().hex[:6]}",
                task_id=task.id,
                ref_type="DIRECTIVE",
                doc_number=req.assignment_ref.split()[0] if req.assignment_ref else "124-TB/TU",
                title=f"Văn bản giao nhiệm vụ: {req.assignment_ref.strip()}",
                issued_date=datetime.utcnow(),
                effective_status="ACTIVE",
                file_url=f"/attachments/{task.id}_van_ban_giao_viec.pdf",
                created_at=datetime.utcnow()
            )
            db.add(ref_directive)

        # Create Initial Document V1 Draft
        doc_draft = Document(
            id=f"doc-draft-v1-{uuid.uuid4().hex[:6]}",
            task_id=task.id,
            kind="DU_THAO",
            version="V1",
            title=f"Dự thảo {task.title}",
            is_frozen=False,
            created_at=datetime.utcnow()
        )
        db.add(doc_draft)
        await db.flush()

        # UC01: Hồ sơ mới bắt đầu với 0 đề mục (chỉ tạo sẵn nếu caller truyền initial_sections tường minh)
        if req.initial_sections and len(req.initial_sections) > 0:
            for idx, sec_in in enumerate(req.initial_sections):
                sec_item = DocumentSection(
                    id=f"sec-{uuid.uuid4().hex[:6]}",
                    document_id=doc_draft.id,
                    code=sec_in.code,
                    title=sec_in.title,
                    description=sec_in.description or "",
                    order_index=idx + 1,
                    assignee_user_id=lead_author_id,
                    content_html=f"<p>Soạn thảo nội dung {sec_in.title}...</p>",
                    version_no=1,
                    updated_by=user.id,
                    updated_at=datetime.utcnow()
                )
                db.add(sec_item)

        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action="CREATE_TASK",
            entity="Task",
            entity_id=task.id,
            task_id=task.id,
            detail={
                "title": task.title,
                "code": task.task_code,
                "leader_id": leader_id,
                "lead_author_id": lead_author_id,
                "assignment_ref": task.assignment_ref
            }
        )

        await db.flush()
        return task

    @staticmethod
    async def patch_task(db: AsyncSession, task_id: str, req: TaskPatchRequest, user: User) -> Task:
        q = select(Task).where(Task.id == task_id)
        res = await db.execute(q)
        task = res.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy nhiệm vụ")

        allowed_actions = await PermissionService.get_allowed_actions(db, task, user)
        if "EDIT_TASK_INFO" not in allowed_actions:
            raise ForbiddenActionError("Bạn không có quyền chỉnh sửa thông tin hồ sơ")

        if req.title is not None:
            task.title = req.title
        if req.assignment_ref is not None:
            task.assignment_ref = req.assignment_ref
        if req.orientation_text is not None and not task.is_baseline_locked:
            task.orientation_text = req.orientation_text
        if req.outline_content is not None and not task.is_baseline_locked:
            task.outline_content = req.outline_content
        if req.deadline is not None:
            try:
                task.deadline = datetime.fromisoformat(req.deadline.replace('Z', '+00:00'))
            except Exception:
                pass

        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action="EDIT_TASK_INFO",
            entity="Task",
            entity_id=task.id,
            task_id=task.id
        )

        await db.flush()
        return task

    @staticmethod
    async def _build_task_summary(db: AsyncSession, task: Task, user: User) -> TaskSummaryDTO:
        from sqlalchemy.orm import selectinload
        q_l = select(User).options(selectinload(User.department)).where(User.id == task.leader_id)
        res_l = await db.execute(q_l)
        leader = res_l.scalar_one_or_none()

        q_la = select(User).options(selectinload(User.department)).where(User.id == task.lead_author_id)
        res_la = await db.execute(q_la)
        lead_author = res_la.scalar_one_or_none()

        leader_ref = UserRef(
            id=leader.id if leader else "",
            full_name=leader.full_name if leader else "Lãnh đạo",
            department_name=leader.department.name if leader and leader.department else "Văn phòng Thành ủy"
        )
        lead_author_ref = UserRef(
            id=lead_author.id if lead_author else "",
            full_name=lead_author.full_name if lead_author else "Chuyên viên",
            department_name=lead_author.department.name if lead_author and lead_author.department else "Phòng Tổng hợp"
        )

        my_role = await PermissionService.get_task_role(db, task, user)
        allowed_actions = await PermissionService.get_allowed_actions(db, task, user)

        # Check needs_my_action: Có action FSM hoặc action nghiệp vụ chính
        from backend.app.services.workflow_service import WorkflowService
        fsm_actions = set(WorkflowService.TRANSITIONS.keys())
        has_fsm_action = any(act in fsm_actions for act in allowed_actions)
        needs_my_action = has_fsm_action or ("EDIT_DRAFT" in allowed_actions and task.workflow_state == "V1_DRAFTING")

        return TaskSummaryDTO(
            id=task.id,
            task_code=task.task_code,
            title=task.title,
            document_type=task.document_type,
            workflow_state=task.workflow_state,
            pending_gate=task.pending_gate,
            deadline=task.deadline.isoformat() if task.deadline else None,
            feedback_deadline=task.feedback_deadline.isoformat() if task.feedback_deadline else None,
            leader=leader_ref,
            lead_author=lead_author_ref,
            my_task_role=my_role,
            needs_my_action=needs_my_action,
            updated_at=task.updated_at.isoformat()
        )

    @staticmethod
    async def add_reference(
        db: AsyncSession,
        task_id: str,
        req: ReferenceCreateInput,
        current_user: User
    ) -> ReferenceDTO:
        task = await db.get(Task, task_id)
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ")

        allowed_actions = await PermissionService.get_allowed_actions(db, task, current_user)
        if "MANAGE_REFERENCES" not in allowed_actions:
            raise ForbiddenActionError("Bạn không có quyền thêm tài liệu liên quan vào hồ sơ này")

        doc_num = req.doc_number or (req.title.split()[0] if req.title else "Tài liệu liên quan")
        ref_doc = ReferenceDocument(
            id=f"ref-{uuid.uuid4().hex[:6]}",
            task_id=task.id,
            ref_type=req.ref_type or "DIRECTIVE",
            doc_number=doc_num,
            title=req.title,
            issued_date=datetime.utcnow(),
            effective_status="ACTIVE",
            file_url=req.file_url or f"/attachments/{task.id}_{req.file_name or 'tai_lieu'}",
            created_at=datetime.utcnow()
        )
        db.add(ref_doc)
        await AuditLogger.log(
            db=db,
            user_id=current_user.id,
            user_name=current_user.full_name,
            action="MANAGE_REFERENCES",
            entity="ReferenceDocument",
            entity_id=ref_doc.id,
            task_id=task.id,
            detail={"title": ref_doc.title, "doc_number": ref_doc.doc_number}
        )
        await db.flush()
        await db.refresh(ref_doc)
        return ReferenceDTO(
            id=ref_doc.id,
            task_id=ref_doc.task_id,
            ref_type=ref_doc.ref_type,
            doc_number=ref_doc.doc_number,
            title=ref_doc.title,
            issued_date=ref_doc.issued_date.strftime("%d/%m/%Y") if ref_doc.issued_date else None,
            effective_status=ref_doc.effective_status,
            file_url=ref_doc.file_url,
            created_at=ref_doc.created_at.strftime("%d/%m/%Y")
        )

    @staticmethod
    async def delete_reference(
        db: AsyncSession,
        task_id: str,
        ref_id: str,
        current_user: User
    ) -> bool:
        task = await db.get(Task, task_id)
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ")

        allowed_actions = await PermissionService.get_allowed_actions(db, task, current_user)
        if "MANAGE_REFERENCES" not in allowed_actions:
            raise ForbiddenActionError("Bạn không có quyền xóa tài liệu liên quan khỏi hồ sơ này")

        ref = await db.get(ReferenceDocument, ref_id)
        if not ref or ref.task_id != task_id:
            raise NotFoundError("Không tìm thấy tài liệu liên quan")
        await AuditLogger.log(
            db=db,
            user_id=current_user.id,
            user_name=current_user.full_name,
            action="DELETE_REFERENCE",
            entity="ReferenceDocument",
            entity_id=ref.id,
            task_id=task.id,
            detail={"title": ref.title}
        )
        await db.delete(ref)
        await db.flush()
        return True
