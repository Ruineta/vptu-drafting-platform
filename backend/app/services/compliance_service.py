import uuid
import re
from datetime import datetime
from typing import List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.models.entities import (
    ComplianceReport, Task, User, Document, DocumentSection
)
from backend.app.schemas.schemas import (
    ComplianceReportDTO, ViolationItem, UserRef
)
from backend.app.services.linter_engine import ComplianceLinterEngine
from backend.app.services.permission_service import PermissionService
from backend.app.services.audit_logger import AuditLogger
from backend.app.core.errors import NotFoundError, ForbiddenActionError

def strip_html(html_text: str) -> str:
    clean = re.sub(r'<[^>]+>', '\n', html_text)
    return "\n".join([line.strip() for line in clean.split('\n') if line.strip()])

class ComplianceService:
    @staticmethod
    async def run_compliance_audit(
        db: AsyncSession,
        task_id: str,
        document_kind: str,
        signer_title: str,
        user: User
    ) -> ComplianceReportDTO:
        q_t = select(Task).where(Task.id == task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

        allowed = await PermissionService.get_allowed_actions(db, task, user)
        if "RUN_LINTER" not in allowed:
            raise ForbiddenActionError("Bạn không có quyền kích hoạt thẩm tra thể chế ở giai đoạn này")

        # Lấy Document V2 tương ứng (hoặc V1 nếu ở V1)
        version = "V2" if task.workflow_state in ("V2_REVISING", "V2_FINALIZED") else "V1"
        q_doc = select(Document).where(
            Document.task_id == task_id,
            Document.kind == document_kind,
            Document.version == version
        )
        res_doc = await db.execute(q_doc)
        doc = res_doc.scalar_one_or_none()
        if not doc:
            raise NotFoundError(f"Chưa có tài liệu {document_kind} {version} để thẩm tra")

        # Ghép text thô từ các section
        q_secs = select(DocumentSection).where(DocumentSection.document_id == doc.id).order_by(DocumentSection.order_index)
        res_secs = await db.execute(q_secs)
        sections = res_secs.scalars().all()

        combined_text = f"ĐẢNG CỘNG SẢN VIỆT NAM\nTHÀNH ỦY HÀ NỘI\n\n{doc.title.upper()}\n\n"
        for s in sections:
            combined_text += f"{s.title}\n{strip_html(s.content_html)}\n\n"
        combined_text += f"\nNơi nhận:\n- Như điều 3;\n- Lưu VT.\n\n{signer_title}"

        linter = ComplianceLinterEngine()
        result = linter.run_full_audit(
            doc_type=task.document_type,
            raw_text=combined_text,
            signer_title=signer_title
        )

        violations_raw = result["violations"]
        violations = [
            ViolationItem(
                rule_id=v["rule_id"],
                severity=v["severity"],
                message=v["message"],
                suggestion=v["suggestion"]
            )
            for v in violations_raw
        ]

        report = ComplianceReport(
            id=f"rep-{uuid.uuid4().hex[:6]}",
            task_id=task_id,
            document_kind=document_kind,
            run_by=user.id,
            score=result["compliance_score"],
            error_count=result["error_count"],
            warning_count=result["warning_count"],
            is_passed=result["is_passed"],
            violations=[{"rule_id": v.rule_id, "severity": v.severity, "message": v.message, "suggestion": v.suggestion} for v in violations],
            created_at=datetime.utcnow()
        )
        db.add(report)

        await AuditLogger.log(
            db=db,
            user_id=user.id,
            user_name=user.full_name,
            action="RUN_LINTER",
            entity="ComplianceReport",
            entity_id=report.id,
            task_id=task_id,
            detail={"score": report.score, "is_passed": report.is_passed}
        )

        await db.flush()

        runner_ref = UserRef(
            id=user.id,
            full_name=user.full_name,
            department_name=user.department.name if user.department else "Văn phòng Thành ủy"
        )

        return ComplianceReportDTO(
            id=report.id,
            document_kind=report.document_kind,
            run_by=runner_ref,
            score=report.score,
            error_count=report.error_count,
            warning_count=report.warning_count,
            is_passed=report.is_passed,
            violations=violations,
            created_at=report.created_at.isoformat()
        )

    @staticmethod
    async def list_reports(db: AsyncSession, task_id: str, user: User) -> List[ComplianceReportDTO]:
        q_t = select(Task).where(Task.id == task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

        can_view = await PermissionService.can_view_task(db, task, user)
        if not can_view:
            raise ForbiddenActionError("Không có quyền truy cập hồ sơ nhiệm vụ này")

        q_rep = select(ComplianceReport).where(ComplianceReport.task_id == task_id).order_by(ComplianceReport.created_at.desc())
        res_rep = await db.execute(q_rep)
        reports = res_rep.scalars().all()

        dtos = []
        for r in reports:
            q_u = select(User).where(User.id == r.run_by)
            res_u = await db.execute(q_u)
            u = res_u.scalar_one_or_none()
            runner_ref = UserRef(
                id=u.id if u else "",
                full_name=u.full_name if u else "Văn thư",
                department_name=u.department.name if u and u.department else ""
            )
            v_items = [
                ViolationItem(
                    rule_id=v["rule_id"],
                    severity=v["severity"],
                    message=v["message"],
                    suggestion=v["suggestion"]
                )
                for v in (r.violations or [])
            ]
            dtos.append(ComplianceReportDTO(
                id=r.id,
                document_kind=r.document_kind,
                run_by=runner_ref,
                score=r.score,
                error_count=r.error_count,
                warning_count=r.warning_count,
                is_passed=r.is_passed,
                violations=v_items,
                created_at=r.created_at.isoformat()
            ))
        return dtos
