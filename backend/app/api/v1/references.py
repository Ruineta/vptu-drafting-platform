from typing import List
from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.core.security import get_current_user
from backend.app.models.entities import User
from backend.app.schemas.schemas import ReferenceDTO, ReferenceCreateRequest
from backend.app.services.reference_service import ReferenceService

router = APIRouter(prefix="/tasks/{task_id}/references", tags=["References"])

@router.get("", response_model=List[ReferenceDTO])
async def list_references(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC02, SC05: Danh sách tài liệu liên quan của hồ sơ nhiệm vụ
    """
    return await ReferenceService.list_references(db, task_id, current_user)

@router.post("", response_model=ReferenceDTO)
async def add_reference(
    task_id: str,
    req: ReferenceCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC02, SC05: Bổ sung tài liệu liên quan vào hồ sơ
    """
    return await ReferenceService.add_reference(db, task_id, req, current_user)

@router.delete("/{ref_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_reference(
    task_id: str,
    ref_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC02, SC05: Xóa tài liệu liên quan khỏi hồ sơ
    """
    await ReferenceService.delete_reference(db, task_id, ref_id, current_user)
    return None
