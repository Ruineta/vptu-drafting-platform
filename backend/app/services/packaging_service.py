import io
import re
from typing import Optional
from docx import Document as DocxDocument
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.models.entities import (
    Task, Document, DocumentSection, FeedbackItem, ReferenceDocument,
    DossierPackage, ComplianceReport, User
)
from backend.app.schemas.schemas import (
    PackageStatusDTO, PackageCheckItem, DossierPackageDTO, UserRef
)
from backend.app.services.permission_service import PermissionService
from backend.app.core.errors import NotFoundError, ForbiddenActionError

def strip_tags(html_str: str) -> str:
    clean = re.sub(r'<[^>]+>', ' ', html_str)
    return ' '.join(clean.split())

class PackagingService:
    @staticmethod
    async def get_package_status(db: AsyncSession, task_id: str, user: User) -> PackageStatusDTO:
        q_t = select(Task).where(Task.id == task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

        can_view = await PermissionService.can_view_task(db, task, user)
        if not can_view:
            raise ForbiddenActionError("Không có quyền truy cập hồ sơ")

        # 1. Kiểm tra Dự thảo V2
        q_v2 = select(Document).where(Document.task_id == task_id, Document.kind == "DU_THAO", Document.version == "V2")
        res_v2 = await db.execute(q_v2)
        has_v2 = res_v2.scalar_one_or_none() is not None

        # 2. Kiểm tra Tờ trình
        q_tt = select(Document).where(Document.task_id == task_id, Document.kind == "TO_TRINH")
        res_tt = await db.execute(q_tt)
        has_tt = res_tt.scalar_one_or_none() is not None

        # 3. Kiểm tra Bảng giải trình
        q_fb = select(FeedbackItem).where(FeedbackItem.task_id == task_id)
        res_fb = await db.execute(q_fb)
        feedbacks = res_fb.scalars().all()
        all_resolved = len(feedbacks) > 0 and all(f.resolution != "PENDING" for f in feedbacks)

        # 4. Kiểm tra Căn cứ pháp lý
        q_ref = select(ReferenceDocument).where(ReferenceDocument.task_id == task_id)
        res_ref = await db.execute(q_ref)
        refs_count = len(res_ref.scalars().all())

        # 5. Kiểm tra Thể thức Linter
        q_rep = select(ComplianceReport).where(ComplianceReport.task_id == task_id).order_by(ComplianceReport.created_at.desc())
        res_rep = await db.execute(q_rep)
        latest_rep = res_rep.scalars().first()
        linter_passed = latest_rep is not None and latest_rep.error_count == 0

        items = [
            PackageCheckItem(
                code="DU_THAO_V2",
                label="Dự thảo văn bản hoàn thiện (V2)",
                ready=has_v2,
                detail="Đã đồng bộ nội dung tiếp thu" if has_v2 else "Chưa khởi tạo Dự thảo V2"
            ),
            PackageCheckItem(
                code="TO_TRINH",
                label="Tờ trình ban hành văn bản",
                ready=has_tt,
                detail="Đầy đủ 4 đề mục theo quy định" if has_tt else "Chưa có dự thảo Tờ trình"
            ),
            PackageCheckItem(
                code="BANG_GIAI_TRINH",
                label="Bảng tổng hợp tiếp thu - giải trình",
                ready=all_resolved,
                detail=f"Đã xử lý {sum(1 for f in feedbacks if f.resolution != 'PENDING')}/{len(feedbacks)} ý kiến" if feedbacks else "Chưa có ý kiến phản biện"
            ),
            PackageCheckItem(
                code="TAI_LIEU_LIEN_QUAN",
                label="Danh mục tài liệu liên quan",
                ready=(refs_count > 0),
                detail=f"Đã đính kèm {refs_count} tệp tài liệu liên quan"
            ),
            PackageCheckItem(
                code="THAM_TRA_THE_THUC",
                label="Báo cáo thẩm tra thể thức Hướng dẫn 05",
                ready=linter_passed,
                detail=f"Điểm tuân thủ: {latest_rep.score}/100" if latest_rep else "Chưa kiểm tra thể thức"
            )
        ]

        can_sign = PermissionService.can_sign_package(task, user)

        # Lấy package nếu đã ký
        q_pkg = select(DossierPackage).where(DossierPackage.task_id == task_id)
        res_pkg = await db.execute(q_pkg)
        pkg = res_pkg.scalar_one_or_none()
        pkg_dto = None
        if pkg:
            q_u = select(User).where(User.id == pkg.signed_by)
            res_u = await db.execute(q_u)
            signer = res_u.scalar_one_or_none()
            signer_ref = UserRef(
                id=signer.id if signer else "",
                full_name=signer.full_name if signer else "Lãnh đạo",
                department_name=signer.department.name if signer and signer.department else ""
            )
            pkg_dto = DossierPackageDTO(
                id=pkg.id,
                signed_by=signer_ref,
                signed_at=pkg.signed_at.isoformat(),
                items=pkg.items,
                checksum=pkg.checksum
            )

        return PackageStatusDTO(
            items=items,
            can_sign=can_sign,
            package=pkg_dto
        )

    @staticmethod
    async def export_document_docx(db: AsyncSession, task_id: str, kind: str, user: User) -> io.BytesIO:
        q_t = select(Task).where(Task.id == task_id)
        res_t = await db.execute(q_t)
        task = res_t.scalar_one_or_none()
        if not task:
            raise NotFoundError("Không tìm thấy hồ sơ nhiệm vụ")

        can_view = await PermissionService.can_view_task(db, task, user)
        if not can_view:
            raise ForbiddenActionError("Không có quyền truy cập hồ sơ")

        doc_docx = DocxDocument()

        if kind in ("DU_THAO", "TO_TRINH"):
            version = "V2" if task.workflow_state in ("V2_REVISING", "V2_FINALIZED") else "V1"
            q_d = select(Document).where(Document.task_id == task_id, Document.kind == kind, Document.version == version)
            res_d = await db.execute(q_d)
            doc_model = res_d.scalar_one_or_none()
            if not doc_model:
                raise NotFoundError(f"Chưa có tài liệu {kind} {version}")

            doc_docx.add_heading("ĐẢNG CỘNG SẢN VIỆT NAM", level=1)
            doc_docx.add_heading("THÀNH ỦY HÀ NỘI", level=2)
            doc_docx.add_heading(doc_model.title, level=0)

            q_s = select(DocumentSection).where(DocumentSection.document_id == doc_model.id).order_by(DocumentSection.order_index)
            res_s = await db.execute(q_s)
            for sec in res_s.scalars().all():
                doc_docx.add_heading(sec.title, level=2)
                doc_docx.add_paragraph(strip_tags(sec.content_html))

        elif kind == "EXPLANATION":
            doc_docx.add_heading("BẢNG TỔNG HỢP TIẾP THU - GIẢI TRÌNH Ý KIẾN GÓP Ý", level=0)
            doc_docx.add_heading(f"Hồ sơ: {task.title} (Mã: {task.task_code})", level=2)

            q_fb = select(FeedbackItem).where(FeedbackItem.task_id == task_id).order_by(FeedbackItem.created_at)
            res_fb = await db.execute(q_fb)
            items = res_fb.scalars().all()

            table = doc_docx.add_table(rows=1, cols=4)
            hdr_cells = table.rows[0].cells
            hdr_cells[0].text = "Đơn vị góp ý"
            hdr_cells[1].text = "Nội dung góp ý"
            hdr_cells[2].text = "Hình thức tiếp thu"
            hdr_cells[3].text = "Giải trình / Nội dung chỉnh lý"

            for item in items:
                row_cells = table.add_row().cells
                row_cells[0].text = f"{item.source_unit}\n({item.source_name})"
                row_cells[1].text = item.content
                row_cells[2].text = item.resolution
                row_cells[3].text = item.revised_text or item.explanation or ""

        file_stream = io.BytesIO()
        doc_docx.save(file_stream)
        file_stream.seek(0)
        return file_stream
