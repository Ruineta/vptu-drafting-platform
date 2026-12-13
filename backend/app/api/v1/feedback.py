from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.core.security import get_current_user
from backend.app.models.entities import User
from backend.app.schemas.schemas import (
    FeedbackItemDTO, FeedbackUpdateRequest
)
from backend.app.services.feedback_service import FeedbackService

router = APIRouter(tags=["Feedback Matrix"])

@router.get("/tasks/{task_id}/feedback-items", response_model=List[FeedbackItemDTO])
async def list_feedback_items(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Danh sách các mục trong Bảng tổng hợp tiếp thu - giải trình ý kiến góp ý
    """
    return await FeedbackService.list_feedback_items(db, task_id, current_user)

@router.put("/feedback-items/{item_id}", response_model=FeedbackItemDTO)
@router.put("/tasks/{task_id}/feedback-items/{item_id}", response_model=FeedbackItemDTO)
async def update_feedback_item(
    item_id: str,
    req: FeedbackUpdateRequest,
    task_id: str = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Chuyên viên cập nhật phân loại tiếp thu và nội dung giải trình
    """
    return await FeedbackService.update_feedback_item(db, item_id, req, current_user, task_id=task_id)
