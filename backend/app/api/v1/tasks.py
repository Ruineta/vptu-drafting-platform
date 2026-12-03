from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.core.database import get_db
from backend.app.core.security import get_current_user, require_scopes
from backend.app.models.entities import User, AuditLog, Task
from backend.app.core.errors import NotFoundError, ForbiddenActionError
from backend.app.services.permission_service import PermissionService
from backend.app.schemas.schemas import (
    TaskSummaryDTO, TaskDetailDTO, TaskCreateRequest, TaskPatchRequest,
    TransitionRequest, MemberDTO, AddMemberRequest, TimelineItemDTO,
    ReferenceDTO, ReferenceCreateInput
)
from backend.app.services.task_service import TaskService
from backend.app.services.workflow_service import WorkflowService
from backend.app.services.outline_service import OutlineService

router = APIRouter(prefix="/tasks", tags=["Tasks & Workflow"])

@router.get("", response_model=Dict[str, Any])
async def list_tasks(
    scope: str = Query("mine", regex="^(mine|archive)$"),
    state: Optional[str] = None,
    q: Optional[str] = None,
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    SC02, SC12: Danh sách hồ sơ văn bản theo phân quyền, bộ lọc và phân trang
    """
    items, total = await TaskService.list_tasks(db, current_user, scope, state, q, page, size)
    return {
        "items": items,
        "total": total,
        "page": page,
        "size": size
    }

@router.post("", response_model=TaskDetailDTO)
async def create_task(
    req: TaskCreateRequest,
    current_user: User = Depends(require_scopes("task:create")),
    db: AsyncSession = Depends(get_db)
):
    """
    UC01, SC03: Lãnh đạo giao nhiệm vụ và khởi tạo hồ sơ dự thảo mới
    """
    task = await TaskService.create_task(db, req, current_user)
    return await TaskService.get_task_detail(db, task.id, current_user)

@router.get("/archive", response_model=Dict[str, Any])
async def list_archive_tasks_direct(
    state: Optional[str] = None,
    q: Optional[str] = None,
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    SC12: API danh sách hồ sơ kho lưu trữ trực tiếp
    """
    items, total = await TaskService.list_tasks(db, current_user, "archive", state, q, page, size)
    return {
        "items": items,
        "total": total,
        "page": page,
        "size": size
    }

@router.get("/{task_id}", response_model=TaskDetailDTO)
async def get_task_detail(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    SC04: Chi tiết tổng quan hồ sơ nhiệm vụ, danh sách allowed_actions
    """
    return await TaskService.get_task_detail(db, task_id, current_user)

@router.patch("/{task_id}", response_model=TaskDetailDTO)
async def patch_task(
    task_id: str,
    req: TaskPatchRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC01: Chỉnh sửa thông tin chung của hồ sơ
    """
    task = await TaskService.patch_task(db, task_id, req, current_user)
    return await TaskService.get_task_detail(db, task.id, current_user)

@router.post("/{task_id}/transitions", response_model=TaskDetailDTO)
async def execute_transition(
    task_id: str,
    req: TransitionRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Endpoint duy nhất xử lý chuyển trạng thái FSM (14 hành động) với Guard & Side-effects
    """
    from backend.app.models.entities import Task
    from backend.app.core.errors import NotFoundError, ForbiddenActionError
    from backend.app.services.permission_service import PermissionService

    q = select(Task).where(Task.id == task_id)
    res = await db.execute(q)
    task = res.scalar_one_or_none()
    if not task:
        raise NotFoundError("Không tìm thấy nhiệm vụ")

    allowed = await PermissionService.get_allowed_actions(db, task, current_user)
    if req.action not in allowed:
        raise ForbiddenActionError(f"Bạn không có quyền thực hiện hành động '{req.action}' trên hồ sơ này")

    await WorkflowService.apply_transition(db, task, req.action, current_user, req.note, req.payload)
    return await TaskService.get_task_detail(db, task.id, current_user)

@router.get("/{task_id}/timeline", response_model=List[TimelineItemDTO])
async def get_task_timeline(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC13, SC11: Lịch sử hoạt động và các mốc chuyển trạng thái hồ sơ
    """
    res_t = await db.execute(select(Task).where(Task.id == task_id))
    task = res_t.scalar_one_or_none()
    if not task:
        raise NotFoundError("Không tìm thấy nhiệm vụ")
    if not await PermissionService.can_view_task(db, task, current_user):
        raise ForbiddenActionError("Bạn không có quyền xem tiến trình của hồ sơ này")

    q = select(AuditLog).where(AuditLog.task_id == task_id).order_by(AuditLog.created_at.desc()).limit(30)
    res = await db.execute(q)
    logs = res.scalars().all()
    return [
        TimelineItemDTO(
            at=l.created_at.isoformat(),
            user_name=l.user_name or "Hệ thống",
            action=l.action,
            detail=l.detail
        )
        for l in logs
    ]

@router.post("/{task_id}/members", response_model=List[MemberDTO])
async def add_task_member(
    task_id: str,
    req: AddMemberRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC03, SC06: Thêm thành viên phối hợp hoặc thành viên góp ý vào hồ sơ
    """
    return await OutlineService.add_member(db, task_id, req.user_id, req.task_role, current_user)

@router.delete("/{task_id}/members/{user_id}", response_model=List[MemberDTO])
async def remove_task_member(
    task_id: str,
    user_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC03, SC06: Loại bỏ thành viên khỏi hồ sơ
    """
    return await OutlineService.remove_member(db, task_id, user_id, current_user)

@router.post("/{task_id}/references", response_model=ReferenceDTO)
async def add_task_reference(
    task_id: str,
    req: ReferenceCreateInput,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Đính kèm bổ sung tài liệu liên quan vào hồ sơ dự thảo
    """
    return await TaskService.add_reference(db, task_id, req, current_user)

@router.delete("/{task_id}/references/{ref_id}")
async def delete_task_reference(
    task_id: str,
    ref_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Xóa tệp tài liệu liên quan khỏi hồ sơ
    """
    await TaskService.delete_reference(db, task_id, ref_id, current_user)
    return {"ok": True, "message": "Đã xóa tệp tài liệu liên quan"}
