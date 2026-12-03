from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.core.security import get_current_user
from backend.app.models.entities import User
from backend.app.schemas.schemas import PackageStatusDTO
from backend.app.services.packaging_service import PackagingService

router = APIRouter(prefix="/tasks/{task_id}/package", tags=["Dossier & Packaging"])

@router.get("", response_model=PackageStatusDTO)
async def get_package_status(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC12, SC10: Kiểm tra điều kiện đóng gói hồ sơ V2, trạng thái ký số và mã băm SHA-256
    """
    return await PackagingService.get_package_status(db, task_id, current_user)

@router.get("/export")
async def export_document_docx(
    task_id: str,
    kind: str = Query("DU_THAO", regex="^(DU_THAO|TO_TRINH|EXPLANATION)$"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC12, SC10: Xuất bản tài liệu Word (.docx) chuẩn thể thức phục vụ in ấn hoặc trình duyệt
    """
    stream = await PackagingService.export_document_docx(db, task_id, kind, current_user)
    filename = f"{kind.lower()}_{task_id}.docx"
    return StreamingResponse(
        stream,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )
