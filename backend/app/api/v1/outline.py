from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.core.security import get_current_user
from backend.app.models.entities import User
from backend.app.schemas.schemas import (
    OutlineDTO, OutlineUpdateRequest, SectionPermSettingDTO
)
from backend.app.services.outline_service import OutlineService

router = APIRouter(prefix="/tasks/{task_id}", tags=["Outline & Permissions"])

@router.get("/outline", response_model=OutlineDTO)
async def get_outline(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC03, UC04, SC06: Xem đề cương chi tiết, cây đề mục và phân quyền cán bộ
    """
    return await OutlineService.get_outline(db, task_id, current_user)

@router.put("/outline", response_model=OutlineDTO)
async def update_outline(
    task_id: str,
    req: OutlineUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC04, SC06: Chuyên viên chủ trì cập nhật khung đề cương chi tiết
    """
    return await OutlineService.update_outline(db, task_id, req, current_user)

@router.put("/section-permissions", response_model=OutlineDTO)
async def update_section_permissions(
    task_id: str,
    req: List[SectionPermSettingDTO],
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC03, SC06: Thiết lập ma trận quyền xem/góp ý/sửa theo từng đề mục
    """
    return await OutlineService.update_permissions(db, task_id, req, current_user)
