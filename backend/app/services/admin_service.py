import time
from typing import List, Optional, Tuple
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from backend.app.models.entities import User, Department, AuditLog, Document, DocumentSection, Task
from backend.app.schemas.schemas import (
    UserDTO, DepartmentDTO, AdminUserCreateRequest, AdminUserPatchRequest,
    ActiveLockDTO, DepartmentRef
)
from backend.app.services.lock_manager import lock_store
from backend.app.services.audit_logger import AuditLogger
from backend.app.core.security import (
    hash_password,
    bump_user_authz_version,
    revoke_user_sessions,
    get_scopes_for_user,
)
from backend.app.core.errors import NotFoundError, ForbiddenActionError, ValidationError

ALLOWED_SYSTEM_ROLES = {"ADMIN", "LEADER", "STAFF", "REVIEWER"}

class AdminService:
    @staticmethod
    async def list_users(db: AsyncSession) -> List[UserDTO]:
        q = select(User).order_by(User.full_name)
        res = await db.execute(q)
        users = res.scalars().all()
        dtos = []
        for u in users:
            dept = u.department
            dept_ref = DepartmentRef(
                id=dept.id if dept else "",
                code=dept.code if dept else "",
                name=dept.name if dept else "Văn phòng Thành ủy"
            )
            dtos.append(UserDTO(
                id=u.id,
                username=u.username,
                full_name=u.full_name,
                position_title=u.position_title,
                system_role=u.system_role,
                department=dept_ref,
                is_active=u.is_active
            ))
        return dtos

    @staticmethod
    async def create_user(db: AsyncSession, req: AdminUserCreateRequest, actor: Optional[User] = None) -> UserDTO:
        if req.system_role not in ALLOWED_SYSTEM_ROLES:
            raise ValidationError("Vai trò hệ thống không hợp lệ")
        if not req.username or not req.username.strip():
            raise ValidationError("Tên đăng nhập không được để trống")
        dup = (await db.execute(select(User.id).where(User.username == req.username.strip()))).scalar_one_or_none()
        if dup:
            raise ValidationError("Tên đăng nhập đã tồn tại trong hệ thống")

        user = User(
            username=req.username.strip(),
            password_hash=hash_password(req.password),
            full_name=req.full_name,
            position_title=req.position_title,
            system_role=req.system_role,
            department_id=req.department_id,
            is_active=req.is_active,
            authz_version=1,
        )
        db.add(user)
        await db.flush()

        q_d = select(Department).where(Department.id == user.department_id)
        res_d = await db.execute(q_d)
        dept = res_d.scalar_one_or_none()
        user.department = dept

        await AuditLogger.log(
            db=db,
            user_id=actor.id if actor else user.id,
            user_name=actor.full_name if actor else "Hệ thống",
            action="ADMIN_CREATE_USER",
            entity="User",
            entity_id=user.id,
            detail={
                "target_username": user.username,
                "system_role": user.system_role,
                "department_id": user.department_id,
                "is_active": user.is_active,
            },
        )

        return UserDTO(
            id=user.id,
            username=user.username,
            full_name=user.full_name,
            position_title=user.position_title,
            system_role=user.system_role,
            department=DepartmentRef(
                id=dept.id if dept else "",
                code=dept.code if dept else "",
                name=dept.name if dept else ""
            ),
            is_active=user.is_active,
            authz_version=user.authz_version,
            scopes=get_scopes_for_user(user),
        )

    @staticmethod
    async def patch_user(
        db: AsyncSession, user_id: str, req: AdminUserPatchRequest, actor: Optional[User] = None
    ) -> UserDTO:
        q = select(User).where(User.id == user_id)
        res = await db.execute(q)
        user = res.scalar_one_or_none()
        if not user:
            raise NotFoundError("Không tìm thấy người dùng")

        changed_fields: dict = {}
        authz_changed = False
        must_revoke_sessions = False

        if req.full_name is not None and req.full_name != user.full_name:
            user.full_name = req.full_name
            changed_fields["full_name"] = req.full_name
        if req.position_title is not None and req.position_title != user.position_title:
            user.position_title = req.position_title
            changed_fields["position_title"] = req.position_title
        if req.system_role is not None and req.system_role != user.system_role:
            if req.system_role not in ALLOWED_SYSTEM_ROLES:
                raise ValidationError("Vai trò hệ thống không hợp lệ")
            if actor and actor.id == user.id and req.system_role != "ADMIN":
                raise ForbiddenActionError("Quản trị viên không thể tự hạ quyền của chính mình")
            changed_fields["old_role"] = user.system_role
            changed_fields["new_role"] = req.system_role
            user.system_role = req.system_role
            authz_changed = True
        if req.department_id is not None and req.department_id != user.department_id:
            changed_fields["department_id"] = req.department_id
            user.department_id = req.department_id
            authz_changed = True
        if req.is_active is not None and req.is_active != user.is_active:
            if actor and actor.id == user.id and not req.is_active:
                raise ForbiddenActionError("Quản trị viên không thể tự vô hiệu hóa tài khoản của chính mình")
            changed_fields["is_active"] = req.is_active
            user.is_active = req.is_active
            authz_changed = True
            if not req.is_active:
                must_revoke_sessions = True
        if req.password:
            user.password_hash = hash_password(req.password)
            changed_fields["password_reset"] = True
            authz_changed = True
            must_revoke_sessions = True

        await db.flush()

        if authz_changed:
            await bump_user_authz_version(db, user.id)
        if must_revoke_sessions:
            await revoke_user_sessions(
                db, user.id, reason="USER_DEACTIVATED_OR_PASSWORD_RESET"
            )

        if changed_fields:
            await AuditLogger.log(
                db=db,
                user_id=actor.id if actor else user.id,
                user_name=actor.full_name if actor else "Hệ thống",
                action="ADMIN_UPDATE_USER",
                entity="User",
                entity_id=user.id,
                detail={"target_username": user.username, **changed_fields},
            )

        q_d = select(Department).where(Department.id == user.department_id)
        res_d = await db.execute(q_d)
        dept = res_d.scalar_one_or_none()
        user.department = dept

        return UserDTO(
            id=user.id,
            username=user.username,
            full_name=user.full_name,
            position_title=user.position_title,
            system_role=user.system_role,
            department=DepartmentRef(
                id=dept.id if dept else "",
                code=dept.code if dept else "",
                name=dept.name if dept else ""
            ),
            is_active=user.is_active,
            authz_version=int(getattr(user, "authz_version", 1) or 1),
            scopes=get_scopes_for_user(user),
        )

    @staticmethod
    async def list_departments(db: AsyncSession) -> List[DepartmentDTO]:
        q = select(Department).order_by(Department.name)
        res = await db.execute(q)
        depts = res.scalars().all()
        return [
            DepartmentDTO(
                id=d.id,
                code=d.code,
                name=d.name,
                is_internal=d.is_internal
            )
            for d in depts
        ]

    @staticmethod
    async def list_active_locks(db: AsyncSession) -> List[ActiveLockDTO]:
        active_dict = await lock_store.list_active_locks()
        dtos = []
        for sid, lk in active_dict.items():
            q_s = (
                select(DocumentSection, Task.task_code)
                .join(Document, DocumentSection.document_id == Document.id)
                .join(Task, Document.task_id == Task.id)
                .where(DocumentSection.id == sid)
            )
            row = (await db.execute(q_s)).first()
            sec_title = row[0].title if row else sid
            t_code = row[1] if row else "—"
            raw_exp = lk.get("expires_at")
            exp_iso = (
                time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(raw_exp))
                if isinstance(raw_exp, (int, float))
                else str(raw_exp or "")
            )

            dtos.append(ActiveLockDTO(
                section_id=sid,
                section_title=sec_title,
                task_code=t_code,
                user_name=lk["user_name"],
                expires_at=exp_iso
            ))
        return dtos

    @staticmethod
    async def release_lock_force(
        section_id: str, db: Optional[AsyncSession] = None, actor: Optional[User] = None
    ):
        await lock_store.force_release(section_id)
        if db is not None and actor is not None:
            await AuditLogger.log(
                db=db,
                user_id=actor.id,
                user_name=actor.full_name,
                action="FORCE_RELEASE_LOCK",
                entity="SectionLock",
                entity_id=section_id,
            )

    @staticmethod
    async def list_audit_logs(
        db: AsyncSession,
        task_id: Optional[str] = None,
        user_id: Optional[str] = None,
        page: int = 1,
        size: int = 20
    ) -> Tuple[List[dict], int]:
        query = select(AuditLog)
        if task_id:
            query = query.where(AuditLog.task_id == task_id)
        if user_id:
            query = query.where(AuditLog.user_id == user_id)

        count_q = select(func.count()).select_from(query.subquery())
        res_cnt = await db.execute(count_q)
        total = res_cnt.scalar() or 0

        query = query.order_by(AuditLog.created_at.desc()).offset((page - 1) * size).limit(size)
        res = await db.execute(query)
        logs = res.scalars().all()

        items = [
            {
                "id": l.id,
                "task_id": l.task_id,
                "user_id": l.user_id,
                "user_name": l.user_name,
                "action": l.action,
                "entity": l.entity,
                "entity_id": l.entity_id,
                "detail": l.detail,
                "created_at": l.created_at.isoformat()
            }
            for l in logs
        ]
        return items, total
