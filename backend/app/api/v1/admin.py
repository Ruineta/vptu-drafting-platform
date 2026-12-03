from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.core.security import require_scopes
from backend.app.models.entities import User
from backend.app.schemas.schemas import (
    UserDTO, DepartmentDTO, AdminUserCreateRequest, AdminUserPatchRequest, ActiveLockDTO
)
from backend.app.services.admin_service import AdminService
from backend.app.services.permission_service import PermissionService
from backend.app.core.errors import ForbiddenActionError

router = APIRouter(prefix="/admin", tags=["Administration"])

def check_admin(user: User):
    if not PermissionService.is_admin(user):
        raise ForbiddenActionError("Chỉ Quản trị viên hệ thống mới có quyền truy cập phân hệ này")

@router.get("/users", response_model=List[UserDTO])
async def list_admin_users(
    current_user: User = Depends(require_scopes("admin:manage")),
    db: AsyncSession = Depends(get_db)
):
    check_admin(current_user)
    return await AdminService.list_users(db)

@router.post("/users", response_model=UserDTO)
async def create_admin_user(
    req: AdminUserCreateRequest,
    current_user: User = Depends(require_scopes("admin:manage")),
    db: AsyncSession = Depends(get_db)
):
    check_admin(current_user)
    return await AdminService.create_user(db, req, actor=current_user)

@router.patch("/users/{user_id}", response_model=UserDTO)
async def patch_admin_user(
    user_id: str,
    req: AdminUserPatchRequest,
    current_user: User = Depends(require_scopes("admin:manage")),
    db: AsyncSession = Depends(get_db)
):
    check_admin(current_user)
    return await AdminService.patch_user(db, user_id, req, actor=current_user)

@router.get("/departments", response_model=List[DepartmentDTO])
async def list_admin_departments(
    current_user: User = Depends(require_scopes("admin:manage")),
    db: AsyncSession = Depends(get_db)
):
    check_admin(current_user)
    return await AdminService.list_departments(db)

@router.get("/locks", response_model=List[ActiveLockDTO])
@router.get("/active-locks", response_model=List[ActiveLockDTO])
async def list_admin_active_locks(
    current_user: User = Depends(require_scopes("admin:manage")),
    db: AsyncSession = Depends(get_db)
):
    check_admin(current_user)
    return await AdminService.list_active_locks(db)

@router.delete("/locks/{section_id}", status_code=status.HTTP_204_NO_CONTENT)
@router.delete("/active-locks/{section_id}", status_code=status.HTTP_204_NO_CONTENT)
async def force_release_lock(
    section_id: str,
    current_user: User = Depends(require_scopes("admin:manage")),
    db: AsyncSession = Depends(get_db)
):
    check_admin(current_user)
    await AdminService.release_lock_force(section_id, db=db, actor=current_user)
    return None

@router.get("/audit-logs", response_model=Dict[str, Any])
async def list_audit_logs(
    task_id: Optional[str] = Query(None),
    user_id: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    current_user: User = Depends(require_scopes("admin:manage", "audit:read")),
    db: AsyncSession = Depends(get_db)
):
    check_admin(current_user)
    items, total = await AdminService.list_audit_logs(db, task_id, user_id, page, size)
    return {
        "items": items,
        "total": total,
        "page": page,
        "size": size
    }
