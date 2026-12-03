from typing import Any, List, Optional, Tuple
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.models.entities import (
    Document,
    DocumentSection,
    SectionPermission,
    Task,
    TaskMember,
    User,
)


class PermissionService:
    """
    Centralized Policy Layer (RBAC + ABAC theo ngữ cảnh tài nguyên và trạng thái FSM).
    Tách biệt logic kiểm tra quyền khỏi router và controller.
    """

    @staticmethod
    def is_admin(user: User) -> bool:
        return user.system_role == "ADMIN"

    @staticmethod
    def can_create_task(user: User) -> Tuple[bool, Optional[str]]:
        if user.system_role not in ("STAFF", "LEADER", "ADMIN"):
            return (
                False,
                "Chỉ Chuyên viên các phòng chuyên môn nội bộ hoặc Lãnh đạo mới có quyền khởi tạo hồ sơ dự thảo",
            )
        if user.system_role == "STAFF" and user.department and not user.department.is_internal:
            return (
                False,
                f"Cán bộ thuộc {user.department.name} (đơn vị ngoài) chỉ tham gia Tổ Biên tập góp ý phản biện, không có quyền chủ trì khởi tạo hồ sơ dự thảo.",
            )
        return True, None

    @staticmethod
    def can_resolve_comment(task: Task, user: User) -> bool:
        return (
            task.lead_author_id == user.id
            or task.leader_id == user.id
            or user.system_role == "ADMIN"
        )

    @staticmethod
    async def can_resolve_section_comment(
        db: AsyncSession, task: Task, section_id: Optional[str], user: User
    ) -> bool:
        if PermissionService.can_resolve_comment(task, user):
            return True
        if not section_id:
            return False

        q_sec = select(DocumentSection).where(DocumentSection.id == section_id)
        sec = (await db.execute(q_sec)).scalar_one_or_none()
        if sec and sec.assignee_user_id == user.id:
            return True

        q_sp = select(SectionPermission).where(
            SectionPermission.section_id == section_id,
            SectionPermission.user_id == user.id,
        )
        sp = (await db.execute(q_sp)).scalar_one_or_none()
        if sp and sp.permission == "EDIT":
            return True

        return False

    @staticmethod
    def can_sign_package(task: Task, user: User) -> bool:
        return (
            task.workflow_state == "V2_REVISING"
            and task.pending_gate == "READY_TO_SIGN"
            and task.leader_id == user.id
        )

    @staticmethod
    async def get_task_role(db: AsyncSession, task: Task, user: User) -> Optional[str]:
        if task.leader_id == user.id:
            return "LEADER"
        if task.lead_author_id == user.id:
            return "LEAD_AUTHOR"

        q = select(TaskMember).where(TaskMember.task_id == task.id, TaskMember.user_id == user.id)
        res = await db.execute(q)
        member = res.scalar_one_or_none()
        if member:
            return member.task_role

        if user.system_role == "CLERK":
            return "CLERK"
        return None

    @staticmethod
    async def can_view_task(db: AsyncSession, task: Task, user: User) -> bool:
        if user.system_role == "ADMIN":
            return True
        if task.workflow_state == "V2_FINALIZED":
            return True
        if task.leader_id == user.id:
            return True
        if task.lead_author_id == user.id:
            return True
        if user.system_role == "CLERK" and task.pending_gate == "COMPLIANCE_REVIEW":
            return True

        q = select(TaskMember).where(TaskMember.task_id == task.id, TaskMember.user_id == user.id)
        res = await db.execute(q)
        if res.scalar_one_or_none():
            return True
        return False

    @staticmethod
    async def get_allowed_actions(db: AsyncSession, task: Task, user: User) -> List[str]:
        actions = []
        state = task.workflow_state
        gate = task.pending_gate
        is_leader = task.leader_id == user.id
        is_lead_author = task.lead_author_id == user.id

        q = select(TaskMember).where(TaskMember.task_id == task.id, TaskMember.user_id == user.id)
        res = await db.execute(q)
        member = res.scalar_one_or_none()
        task_role = member.task_role if member else None

        is_clerk = user.system_role == "CLERK"
        is_admin = user.system_role == "ADMIN"

        if is_admin:
            actions.append("ADMIN_FULL_ACCESS")

        if await PermissionService.can_view_task(db, task, user):
            actions.append("VIEW_HISTORY")

        if state == "INITIAL":
            if gate == "NONE":
                if is_leader:
                    actions.append("EDIT_TASK_INFO")
                if is_lead_author:
                    actions.extend(["EDIT_TASK_INFO", "MANAGE_MEMBERS", "MANAGE_REFERENCES", "EDIT_OUTLINE", "SUBMIT_OUTLINE"])
            elif gate == "OUTLINE_REVIEW":
                if is_leader:
                    actions.extend(["APPROVE_OUTLINE", "RETURN_OUTLINE"])

        elif state == "OUTLINE_LOCKED":
            if gate == "NONE":
                if is_leader:
                    actions.append("REOPEN_OUTLINE")
                if is_lead_author:
                    actions.extend(["EDIT_OUTLINE", "START_DRAFTING", "MANAGE_REFERENCES", "MANAGE_MEMBERS"])

        elif state == "V1_DRAFTING":
            if gate == "NONE":
                if is_leader or is_lead_author or task_role in ("SECTION_AUTHOR", "REVIEWER", "COLLABORATOR"):
                    actions.append("COMMENT")
                if is_lead_author:
                    actions.extend(["EDIT_DRAFT", "EDIT_OUTLINE", "MANAGE_REFERENCES", "MANAGE_MEMBERS", "SUBMIT_V1"])
                elif task_role == "SECTION_AUTHOR":
                    actions.extend(["EDIT_DRAFT"])
            elif gate == "V1_RELEASE_REVIEW":
                if is_leader:
                    actions.extend(["RELEASE_V1", "RETURN_V1"])

        elif state == "FEEDBACK_COLLECTED":
            if gate == "NONE":
                if is_leader or is_lead_author or task_role in ("SECTION_AUTHOR", "REVIEWER", "COLLABORATOR"):
                    actions.append("COMMENT")
                if is_lead_author:
                    actions.extend([
                        "EDIT_DRAFT", "EDIT_OUTLINE", "MANAGE_REFERENCES", "MANAGE_MEMBERS",
                        "RESOLVE_FEEDBACK", "CLOSE_FEEDBACK", "SUBMIT_V2"
                    ])
                elif task_role == "SECTION_AUTHOR":
                    actions.extend(["EDIT_DRAFT", "RESOLVE_FEEDBACK"])

        elif state == "V2_REVISING":
            if gate == "NONE":
                if is_leader or is_lead_author or task_role in ("SECTION_AUTHOR", "REVIEWER", "COLLABORATOR"):
                    actions.append("COMMENT")
                if is_leader:
                    actions.extend(["REQUEST_REDRAFT"])
                if is_lead_author:
                    actions.extend([
                        "EDIT_DRAFT", "USE_COPILOT", "RESOLVE_FEEDBACK",
                        "SUBMIT_V2", "RUN_LINTER", "SUBMIT_COMPLIANCE", "MANAGE_REFERENCES"
                    ])
                elif task_role == "SECTION_AUTHOR":
                    actions.extend(["EDIT_DRAFT", "USE_COPILOT", "RESOLVE_FEEDBACK"])
            elif gate == "COMPLIANCE_REVIEW":
                if is_clerk:
                    actions.extend(["RUN_LINTER", "PASS_COMPLIANCE", "RETURN_COMPLIANCE"])
            elif gate == "READY_TO_SIGN":
                if is_leader:
                    actions.extend(["SIGN_PACKAGE", "REQUEST_REDRAFT"])

        elif state == "V2_FINALIZED":
            if await PermissionService.can_view_task(db, task, user):
                actions.append("VIEW_PACKAGE")

        return list(set(actions))

    @staticmethod
    async def get_section_permission(
        db: AsyncSession,
        section: DocumentSection,
        doc: Document,
        task: Task,
        user: User,
    ) -> Tuple[str, bool]:
        """
        Returns (permission: VIEW | COMMENT | EDIT, can_edit: bool)
        """
        perm = "VIEW"
        if doc.kind == "TO_TRINH":
            # Tờ trình do Chuyên viên chủ trì trực tiếp phụ trách khởi tạo và biên soạn
            if task.lead_author_id == user.id:
                perm = "EDIT"
            elif task.leader_id == user.id:
                perm = "COMMENT"
            else:
                perm = "VIEW"
            is_right_stage = task.workflow_state in ("OUTLINE_LOCKED", "V1_DRAFTING", "FEEDBACK_COLLECTED", "V2_REVISING")
        else:
            q = select(SectionPermission).where(
                SectionPermission.section_id == section.id,
                SectionPermission.user_id == user.id,
            )
            res = await db.execute(q)
            sp = res.scalar_one_or_none()
            if sp:
                perm = sp.permission
            elif task.lead_author_id == user.id:
                perm = "EDIT"
            elif task.leader_id == user.id:
                perm = "COMMENT"
            elif section.assignee_user_id == user.id:
                perm = "EDIT"

            is_right_stage = (
                (task.workflow_state in ("V1_DRAFTING", "FEEDBACK_COLLECTED") and doc.version == "V1")
                or (task.workflow_state == "V2_REVISING" and doc.version == "V2")
            )
        can_edit = (
            is_right_stage
            and task.pending_gate == "NONE"
            and not doc.is_frozen
            and perm == "EDIT"
        )
        return perm, can_edit

    @staticmethod
    async def can_lock_section(
        db: AsyncSession,
        section: DocumentSection,
        doc: Document,
        task: Task,
        user: User,
    ) -> bool:
        if not await PermissionService.can_view_task(db, task, user):
            return False
        _, can_edit = await PermissionService.get_section_permission(db, section, doc, task, user)
        return can_edit

    @staticmethod
    async def can_apply_transition(db: AsyncSession, task: Task, action: str, user: User) -> bool:
        allowed = await PermissionService.get_allowed_actions(db, task, user)
        return action in allowed

    @staticmethod
    async def authorize(
        db: AsyncSession,
        user: User,
        action: str,
        resource: Optional[Any] = None,
    ) -> bool:
        if action == "ADMIN_MANAGE":
            return PermissionService.is_admin(user)
        if action == "CREATE_TASK":
            ok, _ = PermissionService.can_create_task(user)
            return ok
        if isinstance(resource, Task):
            if action == "VIEW_TASK":
                return await PermissionService.can_view_task(db, resource, user)
            if action == "RESOLVE_COMMENT":
                return PermissionService.can_resolve_comment(resource, user)
            if action == "SIGN_PACKAGE":
                return PermissionService.can_sign_package(resource, user)
            return action in await PermissionService.get_allowed_actions(db, resource, user)
        return False
