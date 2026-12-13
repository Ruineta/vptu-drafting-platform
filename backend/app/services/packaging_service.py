import io
import re
from datetime import datetime
from typing import Optional
from docx import Document as DocxDocument
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.models.entities import (
    Task, Document, DocumentSection, FeedbackItem, ReferenceDocument,
    DossierPackage, User
)
from backend.app.schemas.schemas import (
    PackageStatusDTO, PackageCheckItem, DossierPackageDTO, UserRef
)
from backend.app.services.permission_service import PermissionService
from backend.app.core.errors import NotFoundError, ForbiddenActionError

DOC_TYPE_LABELS = {
    "KE_HOACH": "KẾ HOẠCH",
    "NGHI_QUYET": "NGHỊ QUYẾT",
    "CHI_THI": "CHỈ THỊ",
    "QUY_DINH": "QUY ĐỊNH",
    "QUY_CHE": "QUY CHẾ",
    "DE_AN": "ĐỀ ÁN",
    "TO_TRINH": "TỜ TRÌNH",
    "BAO_CAO": "BÁO CÁO",
    "THONG_BAO": "THÔNG BÁO",
    "THONG_TRI": "THÔNG TRI",
    "QUYET_DINH": "QUYẾT ĐỊNH",
    "KET_LUAN": "KẾT LUẬN",
}

DOC_TYPE_SHORT_CODES = {
    "KE_HOACH": "KH/TU",
    "NGHI_QUYET": "NQ/TU",
    "CHI_THI": "CT/TU",
    "QUY_DINH": "QĐi/TU",
    "QUY_CHE": "QC/TU",
    "DE_AN": "ĐA/TU",
    "TO_TRINH": "TTr/VPTU",
    "BAO_CAO": "BC/TU",
    "THONG_BAO": "TB/TU",
    "THONG_TRI": "TT/TU",
    "QUYET_DINH": "QĐ/TU",
    "KET_LUAN": "KL/TU",
}


def strip_tags(html_str: str) -> str:
    clean = re.sub(r'<[^>]+>', ' ', html_str)
    return ' '.join(clean.split())


def _split_html_paragraphs(html_str: str):
    if not html_str:
        return []
    blocks = re.findall(r'<(?:p|li|h[1-6]|div)[^>]*>(.*?)</(?:p|li|h[1-6]|div)>', html_str, flags=re.IGNORECASE | re.DOTALL)
    if blocks:
        res = [strip_tags(b) for b in blocks if strip_tags(b)]
        if res:
            return res
    text = strip_tags(html_str)
    return [text] if text else []


def _remove_table_borders(table) -> None:
    tbl_pr = table._tbl.tblPr
    borders = OxmlElement('w:tblBorders')
    for border_name in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        border = OxmlElement(f'w:{border_name}')
        border.set(qn('w:val'), 'none')
        borders.append(border)
    tbl_pr.append(borders)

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
        all_resolved = all(f.resolution != "PENDING" for f in feedbacks)

        # 4. Kiểm tra Tài liệu liên quan
        q_ref = select(ReferenceDocument).where(ReferenceDocument.task_id == task_id)
        res_ref = await db.execute(q_ref)
        refs_count = len(res_ref.scalars().all())

        items = [
            PackageCheckItem(
                code="DU_THAO_V2",
                label="Dự thảo văn bản hoàn thiện",
                ready=has_v2,
                detail="Đã đồng bộ nội dung tiếp thu" if has_v2 else "Chưa khởi tạo bản hoàn thiện"
            ),
        ]
        if task.document_type != "TO_TRINH":
            items.append(
                PackageCheckItem(
                    code="TO_TRINH",
                    label="Tờ trình ban hành văn bản",
                    ready=has_tt,
                    detail="Đầy đủ đề mục theo quy định" if has_tt else "Chưa có dự thảo Tờ trình"
                )
            )
        items.extend([
            PackageCheckItem(
                code="BANG_GIAI_TRINH",
                label="Bảng tổng hợp tiếp thu - giải trình",
                ready=all_resolved,
                detail=f"Đã xử lý {sum(1 for f in feedbacks if f.resolution != 'PENDING')}/{len(feedbacks)} ý kiến" if feedbacks else "Không có ý kiến góp ý tồn đọng"
            ),
            PackageCheckItem(
                code="TAI_LIEU_LIEN_QUAN",
                label="Danh mục tài liệu liên quan",
                ready=(refs_count > 0),
                detail=f"Đã đính kèm {refs_count} tệp tài liệu liên quan"
            ),
        ])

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
        normal_style = doc_docx.styles['Normal']
        normal_style.font.name = 'Times New Roman'
        normal_style.font.size = Pt(13)
        normal_style.font.color.rgb = RGBColor(0, 0, 0)
        for sec_layout in doc_docx.sections:
            sec_layout.top_margin = Cm(2.0)
            sec_layout.bottom_margin = Cm(2.0)
            sec_layout.left_margin = Cm(3.0)
            sec_layout.right_margin = Cm(2.0)

        if kind in ("DU_THAO", "TO_TRINH"):
            version = "V2" if task.workflow_state in ("V2_REVISING", "V2_FINALIZED") else "V1"
            q_d = select(Document).where(Document.task_id == task_id, Document.kind == kind, Document.version == version)
            res_d = await db.execute(q_d)
            doc_model = res_d.scalar_one_or_none()
            if not doc_model:
                q_fallback = select(Document).where(Document.task_id == task_id, Document.kind == kind).order_by(Document.created_at.desc())
                doc_model = (await db.execute(q_fallback)).scalars().first()
            if not doc_model:
                raise NotFoundError(f"Chưa có tài liệu {kind} {version}")

            # Bảng Quốc hiệu & Cơ quan ban hành 2 cột không viền
            hdr_table = doc_docx.add_table(rows=1, cols=2)
            _remove_table_borders(hdr_table)
            left_cell, right_cell = hdr_table.rows[0].cells

            p_left = left_cell.paragraphs[0]
            p_left.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r_org = p_left.add_run("THÀNH ỦY HÀ NỘI\n")
            r_org.bold = True
            r_org.font.size = Pt(13)
            if kind == "TO_TRINH" or task.document_type == "TO_TRINH":
                r_vp = p_left.add_run("VĂN PHÒNG\n")
                r_vp.bold = True
                r_vp.font.size = Pt(13)
            r_star = p_left.add_run("*\n")
            r_star.bold = True
            short_code = "TTr/VPTU" if kind == "TO_TRINH" else DOC_TYPE_SHORT_CODES.get((task.document_type or "").upper(), "VB/TU")
            r_so = p_left.add_run(f"Số ...-{short_code}")
            r_so.font.size = Pt(13)

            now = datetime.now()
            p_right = right_cell.paragraphs[0]
            p_right.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r_party = p_right.add_run("ĐẢNG CỘNG SẢN VIỆT NAM\n")
            r_party.bold = True
            r_party.underline = True
            r_party.font.size = Pt(13)
            r_date = p_right.add_run(f"Hà Nội, ngày {now.day} tháng {now.month} năm {now.year}")
            r_date.italic = True
            r_date.font.size = Pt(13)

            doc_docx.add_paragraph("")

            # Tên loại văn bản & Trích yếu
            p_type = doc_docx.add_paragraph()
            p_type.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p_type.paragraph_format.space_after = Pt(2)
            type_label = "TỜ TRÌNH" if kind == "TO_TRINH" else DOC_TYPE_LABELS.get((task.document_type or "").upper(), "VĂN BẢN")
            r_type = p_type.add_run(type_label)
            r_type.bold = True
            r_type.font.size = Pt(15)

            p_title = doc_docx.add_paragraph()
            p_title.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p_title.paragraph_format.space_after = Pt(2)
            title_text = f"Về việc ban hành {task.title}" if kind == "TO_TRINH" else task.title
            r_title = p_title.add_run(title_text)
            r_title.bold = True
            r_title.font.size = Pt(13)

            p_sep = doc_docx.add_paragraph()
            p_sep.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p_sep.paragraph_format.space_after = Pt(8)
            r_sep = p_sep.add_run("-----")
            r_sep.bold = True
            r_sep.font.size = Pt(13)

            q_s = select(DocumentSection).where(DocumentSection.document_id == doc_model.id).order_by(DocumentSection.order_index)
            res_s = await db.execute(q_s)
            for sec in res_s.scalars().all():
                if (sec.code or "").upper() != "SEC_PREAMBLE":
                    p_sec = doc_docx.add_paragraph()
                    p_sec.paragraph_format.first_line_indent = Cm(1.25)
                    p_sec.paragraph_format.space_before = Pt(6)
                    p_sec.paragraph_format.space_after = Pt(4)
                    r_sec = p_sec.add_run(sec.title)
                    r_sec.bold = True
                    r_sec.font.size = Pt(13)

                for para_text in _split_html_paragraphs(sec.content_html):
                    p_body = doc_docx.add_paragraph(para_text)
                    p_body.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                    p_body.paragraph_format.first_line_indent = Cm(1.25)
                    p_body.paragraph_format.line_spacing = 1.35
                    p_body.paragraph_format.space_after = Pt(4)

        elif kind == "EXPLANATION":
            doc_docx.add_heading("BẢNG TỔNG HỢP TIẾP THU - GIẢI TRÌNH Ý KIẾN GÓP Ý", level=0)
            doc_docx.add_heading(f"Hồ sơ: {task.title} (Mã: {task.task_code})", level=2)

            q_fb = select(FeedbackItem).where(FeedbackItem.task_id == task_id).order_by(FeedbackItem.created_at)
            res_fb = await db.execute(q_fb)
            items = res_fb.scalars().all()

            sec_ids = list({item.section_id for item in items if item.section_id})
            sec_titles = {}
            if sec_ids:
                q_st = select(DocumentSection.id, DocumentSection.title).where(DocumentSection.id.in_(sec_ids))
                sec_titles = {row[0]: row[1] for row in (await db.execute(q_st)).all()}

            table = doc_docx.add_table(rows=1, cols=5)
            hdr_cells = table.rows[0].cells
            hdr_cells[0].text = "Đề mục"
            hdr_cells[1].text = "Đơn vị góp ý"
            hdr_cells[2].text = "Nội dung góp ý"
            hdr_cells[3].text = "Hình thức tiếp thu"
            hdr_cells[4].text = "Giải trình / Nội dung chỉnh lý"

            resolution_labels = {
                "ACCEPTED": "Tiếp thu toàn bộ",
                "PARTIAL": "Tiếp thu một phần",
                "EXPLAINED": "Giải trình bảo lưu",
                "PENDING": "Chờ xử lý",
            }
            for item in items:
                row_cells = table.add_row().cells
                row_cells[0].text = sec_titles.get(item.section_id, "—")
                row_cells[1].text = f"{item.source_unit}\n({item.source_name})"
                row_cells[2].text = item.content
                row_cells[3].text = resolution_labels.get(item.resolution, "Đang xử lý")
                parts = []
                if item.explanation and item.explanation.strip():
                    parts.append(item.explanation.strip())
                if item.revised_text and item.revised_text.strip() and item.revised_text.strip() != (item.explanation or "").strip():
                    parts.append(f"Nội dung chỉnh lý: {item.revised_text.strip()}")
                row_cells[4].text = "\n".join(parts)

        file_stream = io.BytesIO()
        doc_docx.save(file_stream)
        file_stream.seek(0)
        return file_stream
