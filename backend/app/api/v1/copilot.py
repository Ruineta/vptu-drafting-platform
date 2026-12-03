from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.core.security import get_current_user
from backend.app.models.entities import User
from backend.app.schemas.schemas import SuggestionDTO, DiffDecisionRequest
from backend.app.services.copilot_service import CopilotService

router = APIRouter(tags=["AI Copilot"])

@router.post("/comments/{comment_id}/copilot-suggestions", response_model=SuggestionDTO)
async def generate_copilot_suggestion(
    comment_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC09, SC07/PNL01: Kích hoạt Trợ lý AI Copilot phân tích đối chiếu kho quy phạm Đảng và đề xuất Diff câu chữ
    """
    return await CopilotService.generate_suggestion(db, comment_id, current_user)

@router.post("/copilot-suggestions/{suggestion_id}/decision", response_model=SuggestionDTO)
async def decide_copilot_suggestion(
    suggestion_id: str,
    req: DiffDecisionRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC09, SC07/PNL01: Chấp thuận / Chỉnh sửa / Bác bỏ đề xuất của AI Copilot
    """
    return await CopilotService.decide_suggestion(db, suggestion_id, req, current_user)
