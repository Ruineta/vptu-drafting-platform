from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.core.security import get_current_user
from backend.app.models.entities import User
from backend.app.schemas.schemas import ComplianceReportDTO, ComplianceRunRequest
from backend.app.services.compliance_service import ComplianceService

router = APIRouter(prefix="/tasks/{task_id}/compliance-reports", tags=["Compliance Linter"])

@router.get("/latest", response_model=Optional[ComplianceReportDTO])
async def get_latest_compliance_report(
    task_id: str,
    kind: str = Query("DU_THAO"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Lấy kết quả báo cáo thẩm tra thể thức mới nhất
    """
    reports = await ComplianceService.list_reports(db, task_id, current_user)
    filtered = [r for r in reports if r.document_kind == kind]
    return filtered[0] if filtered else None

@router.get("", response_model=List[ComplianceReportDTO])
async def list_compliance_reports(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC11, SC09: Lịch sử các lần chạy thẩm tra thể thức Hướng dẫn 05 và Quyết định 399
    """
    return await ComplianceService.list_reports(db, task_id, current_user)

@router.post("", response_model=ComplianceReportDTO)
async def run_compliance_audit(
    task_id: str,
    req: ComplianceRunRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    UC11, SC09: Chạy bộ máy kiểm tra toàn diện 18 quy tắc thể chế văn bản Đảng tự động
    """
    return await ComplianceService.run_compliance_audit(
        db, task_id, req.document_kind, req.signer_title, current_user
    )
