import uuid
from datetime import datetime
from typing import List, Optional, Dict, Any
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.models.entities import (
    Task, TaskMember, User, Document, DocumentSection, SectionPermission, Comment, FeedbackItem
)
from backend.app.schemas.schemas import (
    OutlineDTO, OutlineSectionDTO, SectionPermSettingDTO,
    OutlineUpdateRequest, MemberDTO, UserRef
)
from backend.app.services.permission_service import PermissionService
from backend.app.services.audit_logger import AuditLogger
from backend.app.core.token_store import token_store
from backend.app.core.errors import NotFoundError, ForbiddenActionError, ValidationError

class OutlineService:
    @staticmethod
    async def get_outline(db: AsyncSession, task_id: str, user: User) -> OutlineDTO:
        q = select(Task).where(Task.id == task_id)
        res = await db.execute(q)
        task = res.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy nhiệm vụ")

        can_view = await PermissionService.can_view_task(db, task, user)
        if not can_view:
            raise ForbiddenActionError("Không có quyền truy cập hồ sơ")

        # Lấy Document DU_THAO V1
        q_doc = select(Document).where(Document.task_id == task_id, Document.kind == "DU_THAO", Document.version == "V1")
        res_doc = await db.execute(q_doc)
        doc = res_doc.scalar_one_or_none()

        sections_dto = []
        perms_dto = []
        if doc:
            q_sec = select(DocumentSection).where(DocumentSection.document_id == doc.id).order_by(DocumentSection.order_index)
            res_sec = await db.execute(q_sec)
            sections = res_sec.scalars().all()
            for s in sections:
                assignee_ref = None
                if s.assignee_user_id:
                    q_u = select(User).where(User.id == s.assignee_user_id)
                    res_u = await db.execute(q_u)
                    u = res_u.scalar_one_or_none()
                    if u:
                        assignee_ref = UserRef(
                            id=u.id,
                            full_name=u.full_name,
                            department_name=u.department.name if u.department else ""
                        )
                sections_dto.append(OutlineSectionDTO(
                    id=s.id,
                    code=s.code,
                    title=s.title,
                    description=s.description or "",
                    order_index=s.order_index,
                    assignee=assignee_ref,
                    assignee_user_id=s.assignee_user_id
                ))

                # Lấy permissions của section
                q_p = select(SectionPermission).where(SectionPermission.section_id == s.id)
                res_p = await db.execute(q_p)
                for p in res_p.scalars().all():
                    perms_dto.append(SectionPermSettingDTO(
                        section_id=s.id,
                        user_id=p.user_id,
                        permission=p.permission
                    ))

        return OutlineDTO(
            orientation_text=task.orientation_text or "",
            outline_content=task.outline_content or "",
            sections=sections_dto,
            permissions=perms_dto
        )

    @staticmethod
    async def update_outline(db: AsyncSession, task_id: str, req: OutlineUpdateRequest, user: User) -> OutlineDTO:
        q = select(Task).where(Task.id == task_id)
        res = await db.execute(q)
        task = res.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy nhiệm vụ")

        allowed_actions = await PermissionService.get_allowed_actions(db, task, user)
        if "EDIT_OUTLINE" not in allowed_actions:
            raise ForbiddenActionError("Bạn không có quyền chỉnh sửa đề cương hoặc thiết lập đề mục")

        # Khóa nội dung đề cương gốc sau khi Lãnh đạo đã phê duyệt (trừ khi REOPEN_OUTLINE)
        if not task.is_baseline_locked:
            if req.orientation_text is not None:
                task.orientation_text = req.orientation_text
            if req.outline_content is not None:
                task.outline_content = req.outline_content

        if req.sections is not None:
            # Lấy Document DU_THAO V1
            q_doc = select(Document).where(Document.task_id == task_id, Document.kind == "DU_THAO", Document.version == "V1")
            res_doc = await db.execute(q_doc)
            doc = res_doc.scalar_one_or_none()
            if not doc:
                doc = Document(
                    id=f"doc-draft-v1-{uuid.uuid4().hex[:6]}",
                    task_id=task.id,
                    kind="DU_THAO",
                    version="V1",
                    title=f"Dự thảo {task.title}",
                    is_frozen=False,
                    created_at=datetime.utcnow()
                )
                db.add(doc)
                await db.flush()

            existing_q = select(DocumentSection).where(DocumentSection.document_id == doc.id)
            res_ex = await db.execute(existing_q)
            existing_sections = {s.id: s for s in res_ex.scalars().all()}

            seen_ids = set()
            for idx, sec_input in enumerate(req.sections):
                sec_id = sec_input.id
                if sec_id and sec_id in existing_sections:
                    sec = existing_sections[sec_id]
                    old_assignee = sec.assignee_user_id
                    sec.code = sec_input.code
                    sec.title = sec_input.title
                    sec.description = sec_input.description
                    sec.order_index = idx + 1
                    sec.assignee_user_id = sec_input.assignee_user_id
                    sec.updated_by = user.id
                    sec.updated_at = datetime.utcnow()
                    seen_ids.add(sec_id)

                    # Đồng bộ SectionPermission khi thay đổi người phụ trách
                    if old_assignee != sec_input.assignee_user_id:
                        if old_assignee and old_assignee != task.lead_author_id:
                            res_old = await db.execute(
                                select(SectionPermission).where(
                                    SectionPermission.section_id == sec.id,
                                    SectionPermission.user_id == old_assignee
                                )
                            )
                            old_sp = res_old.scalar_one_or_none()
                            if old_sp:
                                await db.delete(old_sp)
                        if sec_input.assignee_user_id:
                            res_new = await db.execute(
                                select(SectionPermission).where(
                                    SectionPermission.section_id == sec.id,
                                    SectionPermission.user_id == sec_input.assignee_user_id
                                )
                            )
                            new_sp = res_new.scalar_one_or_none()
                            if new_sp:
                                new_sp.permission = "EDIT"
                                new_sp.granted_by = user.id
                                new_sp.granted_at = datetime.utcnow()
                            else:
                                db.add(SectionPermission(
                                    section_id=sec.id,
                                    user_id=sec_input.assignee_user_id,
                                    permission="EDIT",
                                    granted_by=user.id,
                                    granted_at=datetime.utcnow()
                                ))
                else:
                    new_sec_id = f"sec-{uuid.uuid4().hex[:6]}"
                    new_sec = DocumentSection(
                        id=new_sec_id,
                        document_id=doc.id,
                        code=sec_input.code,
                        title=sec_input.title,
                        description=sec_input.description,
                        order_index=idx + 1,
                        assignee_user_id=sec_input.assignee_user_id,
                        content_html="<p></p>",
                        version_no=1,
                        updated_by=user.id,
                        updated_at=datetime.utcnow()
                    )
                    db.add(new_sec)
                    seen_ids.add(new_sec_id)
                    if sec_input.assignee_user_id:
                        db.add(SectionPermission(
                            section_id=new_sec_id,
                            user_id=sec_input.assignee_user_id,
                            permission="EDIT",
                            granted_by=user.id,
                            granted_at=datetime.utcnow()
                        ))

            # Tự động đồng bộ cán bộ được phân công đề mục vào Tổ soạn thảo (TaskMember)
            assigned_user_ids = {
                s_in.assignee_user_id
                for s_in in req.sections
                if s_in.assignee_user_id and s_in.assignee_user_id not in (task.lead_author_id, task.leader_id)
            }
            if assigned_user_ids:
                res_tm = await db.execute(select(TaskMember.user_id).where(TaskMember.task_id == task.id))
                existing_member_ids = {row[0] for row in res_tm.all()}
                for uid in assigned_user_ids:
                    if uid not in existing_member_ids:
                        db.add(TaskMember(
                            task_id=task.id,
                            user_id=uid,
                            task_role="SECTION_AUTHOR",
                            added_at=datetime.utcnow()
                        ))

            # Xóa các section bị loại bỏ khỏi cấu trúc (chặn nếu đề mục đã phát sinh góp ý/tiếp thu)
            for sid, s in existing_sections.items():
                if sid not in seen_ids:
                    has_cmt = (await db.execute(select(Comment.id).where(Comment.section_id == sid).limit(1))).scalar_one_or_none()
                    has_fb = (await db.execute(select(FeedbackItem.id).where(FeedbackItem.section_id == sid).limit(1))).scalar_one_or_none()
                    if has_cmt or has_fb:
                        raise ForbiddenActionError(
                            f"Không thể xóa đề mục '{s.title}' vì đã có ý kiến góp ý hoặc mục trong Bảng tiếp thu - giải trình"
                        )
                    await db.delete(s)

            await token_store.bump_task_authz_version(task.id)

        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action="EDIT_OUTLINE",
            entity="Task",
            entity_id=task.id,
            task_id=task.id
        )

        await db.flush()
        return await OutlineService.get_outline(db, task_id, user)

    @staticmethod
    async def update_permissions(
        db: AsyncSession, 
        task_id: str, 
        perm_list: List[SectionPermSettingDTO], 
        user: User
    ) -> OutlineDTO:
        q = select(Task).where(Task.id == task_id)
        res = await db.execute(q)
        task = res.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy nhiệm vụ")

        allowed_actions = await PermissionService.get_allowed_actions(db, task, user)
        if "EDIT_OUTLINE" not in allowed_actions and "MANAGE_MEMBERS" not in allowed_actions:
            raise ForbiddenActionError("Bạn không có quyền phân quyền đề mục")

        # Xác thực toàn bộ section_id thuộc về hồ sơ task_id để chống IDOR chéo hồ sơ
        q_valid_secs = (
            select(DocumentSection.id)
            .join(Document, DocumentSection.document_id == Document.id)
            .where(Document.task_id == task.id)
        )
        valid_section_ids = set((await db.execute(q_valid_secs)).scalars().all())
        allowed_perms = {"VIEW", "COMMENT", "EDIT"}

        req_user_ids = {p.user_id for p in perm_list}
        valid_user_ids: set[str] = set()
        if req_user_ids:
            q_valid_users = select(User.id).where(User.id.in_(req_user_ids), User.is_active == True)
            valid_user_ids = set((await db.execute(q_valid_users)).scalars().all())

        for p in perm_list:
            if p.section_id not in valid_section_ids:
                raise ForbiddenActionError("Đề mục không thuộc hồ sơ dự thảo này")
            if p.permission not in allowed_perms:
                raise ValidationError("Quyền đề mục không hợp lệ (chỉ chấp nhận VIEW, COMMENT, EDIT)")
            if p.user_id not in valid_user_ids:
                raise NotFoundError("Không tìm thấy cán bộ hợp lệ để phân quyền")

        affected_users = set()
        for p in perm_list:
            q_sp = select(SectionPermission).where(
                SectionPermission.section_id == p.section_id,
                SectionPermission.user_id == p.user_id
            )
            res_sp = await db.execute(q_sp)
            sp = res_sp.scalar_one_or_none()
            if sp:
                sp.permission = p.permission
                sp.granted_by = user.id
                sp.granted_at = datetime.utcnow()
            else:
                new_sp = SectionPermission(
                    section_id=p.section_id,
                    user_id=p.user_id,
                    permission=p.permission,
                    granted_by=user.id,
                    granted_at=datetime.utcnow()
                )
                db.add(new_sp)
            affected_users.add(p.user_id)

        await db.flush()
        if affected_users:
            await token_store.bump_task_authz_version(task.id)

        if perm_list:
            await AuditLogger.log(
                db=db,
                user_id=user.id,
                user_name=user.full_name,
                action="UPDATE_SECTION_PERMISSIONS",
                entity="Task",
                entity_id=task.id,
                task_id=task.id,
                detail={
                    "changes": [
                        {"section_id": p.section_id, "user_id": p.user_id, "permission": p.permission}
                        for p in perm_list
                    ]
                },
            )

        return await OutlineService.get_outline(db, task_id, user)

    @staticmethod
    async def _list_members(db: AsyncSession, task_id: str) -> List[MemberDTO]:
        q_all = select(TaskMember).where(TaskMember.task_id == task_id)
        res_all = await db.execute(q_all)
        result = []
        for m in res_all.scalars().all():
            q_u = select(User).where(User.id == m.user_id)
            res_u = await db.execute(q_u)
            u = res_u.scalar_one_or_none()
            if u:
                result.append(MemberDTO(
                    user=UserRef(id=u.id, full_name=u.full_name, department_name=u.department.name if u.department else ""),
                    task_role=m.task_role
                ))
        return result

    @staticmethod
    async def add_member(db: AsyncSession, task_id: str, user_id: str, task_role: str, current_user: User) -> List[MemberDTO]:
        q = select(Task).where(Task.id == task_id)
        res = await db.execute(q)
        task = res.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy nhiệm vụ")

        allowed_actions = await PermissionService.get_allowed_actions(db, task, current_user)
        if "MANAGE_MEMBERS" not in allowed_actions:
            raise ForbiddenActionError("Bạn không có quyền thêm thành viên")

        q_mem = select(TaskMember).where(TaskMember.task_id == task_id, TaskMember.user_id == user_id)
        res_mem = await db.execute(q_mem)
        mem = res_mem.scalar_one_or_none()
        if mem:
            mem.task_role = task_role
        else:
            new_mem = TaskMember(
                task_id=task_id,
                user_id=user_id,
                task_role=task_role,
                added_at=datetime.utcnow()
            )
            db.add(new_mem)

        await db.flush()
        await token_store.bump_task_authz_version(task_id)
        await AuditLogger.log(
            db=db,
            user_id=current_user.id,
            user_name=current_user.full_name,
            action="ADD_TASK_MEMBER",
            entity="TaskMember",
            entity_id=user_id,
            task_id=task_id,
            detail={"target_user_id": user_id, "task_role": task_role},
        )
        return await OutlineService._list_members(db, task_id)

    @staticmethod
    async def remove_member(db: AsyncSession, task_id: str, user_id: str, current_user: User) -> List[MemberDTO]:
        q = select(Task).where(Task.id == task_id)
        res = await db.execute(q)
        task = res.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy nhiệm vụ")

        allowed_actions = await PermissionService.get_allowed_actions(db, task, current_user)
        if "MANAGE_MEMBERS" not in allowed_actions:
            raise ForbiddenActionError("Bạn không có quyền xóa thành viên")

        if user_id == task.lead_author_id:
            raise ForbiddenActionError("Không thể xóa Chuyên viên chủ trì khỏi hồ sơ")

        q_mem = select(TaskMember).where(TaskMember.task_id == task_id, TaskMember.user_id == user_id)
        res_mem = await db.execute(q_mem)
        mem = res_mem.scalar_one_or_none()
        if mem:
            # Gỡ phân công các đề mục chưa đóng băng nếu xóa thành viên
            res_docs = await db.execute(select(Document).where(Document.task_id == task_id, Document.is_frozen == False))
            for doc in res_docs.scalars().all():
                res_secs = await db.execute(select(DocumentSection).where(DocumentSection.document_id == doc.id))
                for sec in res_secs.scalars().all():
                    if sec.assignee_user_id == user_id:
                        sec.assignee_user_id = None
                    res_sp = await db.execute(
                        select(SectionPermission).where(
                            SectionPermission.section_id == sec.id,
                            SectionPermission.user_id == user_id
                        )
                    )
                    sp = res_sp.scalar_one_or_none()
                    if sp:
                        await db.delete(sp)
            await db.delete(mem)
            await db.flush()
            await token_store.bump_task_authz_version(task_id)
            await AuditLogger.log(
                db=db,
                user_id=current_user.id,
                user_name=current_user.full_name,
                action="REMOVE_TASK_MEMBER",
                entity="TaskMember",
                entity_id=user_id,
                task_id=task_id,
                detail={"target_user_id": user_id},
            )

        return await OutlineService._list_members(db, task_id)
