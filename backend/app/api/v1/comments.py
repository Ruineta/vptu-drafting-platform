from typing import List, Optional, Dict
from fastapi import APIRouter, Body, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.core.security import get_current_user
from backend.app.models.entities import User
from backend.app.schemas.schemas import CommentDTO, CommentCreateRequest, CommentResolveRequest
from backend.app.services.comment_service import CommentService

router = APIRouter(tags=["Comments"])

@router.get("/tasks/{task_id}/comments", response_model=List[CommentDTO])
async def list_task_comments(
    task_id: str,
    section_id: Optional[str] = None,
    status: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC08, SC07: Danh sách các ý kiến phản biện gắn neo của hồ sơ
    """
    return await CommentService.list_comments(db, task_id, section_id, status, current_user)

@router.post("/tasks/{task_id}/comments", response_model=CommentDTO)
async def create_comment(
    task_id: str,
    req: CommentCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC08, SC07: Thêm ý kiến phản biện gắn tọa độ văn bản
    """
    return await CommentService.create_comment(db, task_id, req, current_user)

@router.post("/comments/{comment_id}/resolve", response_model=CommentDTO)
async def resolve_comment(
    comment_id: str,
    req: Optional[CommentResolveRequest] = Body(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC08, SC07: Đánh dấu đã tiếp thu/xử lý xong ý kiến góp ý và tự động đồng bộ vào Bảng tiếp thu - giải trình
    """
    return await CommentService.resolve_comment(db, comment_id, current_user, req)

@router.patch("/comments/{comment_id}", response_model=CommentDTO)
async def patch_comment_status(
    comment_id: str,
    payload: Dict[str, str],
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC08: Cập nhật trạng thái phản biện (RESOLVED / WONTFIX)
    """
    status_val = payload.get("status", "RESOLVED")
    return await CommentService.patch_status(db, comment_id, status_val, current_user)
