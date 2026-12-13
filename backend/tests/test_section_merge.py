import anyio
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker

from backend.app.core.errors import ForbiddenActionError
from backend.app.models.base import Base
from backend.app.models.entities import Department, User, Task, Document, DocumentSection, SectionRevision
from backend.app.services.section_service import SectionService


async def _setup_section_with_base(base_html: str, server_html: str, base_version: int = 1):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    SessionLocal = sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    session = SessionLocal()

    dept = Department(id="dept-1", code="PHONG_TH", name="Phòng Tổng hợp")
    user_a = User(
        id="user-a",
        department_id="dept-1",
        username="canbo_a",
        password_hash="x",
        full_name="Nguyễn Văn A",
    )
    user_b = User(
        id="user-b",
        department_id="dept-1",
        username="canbo_b",
        password_hash="x",
        full_name="Trần Thị B",
    )
    task = Task(
        id="task-1",
        task_code="HS-2026-01",
        title="Dự thảo Kế hoạch",
        document_type="KE_HOACH",
        workflow_state="V1_DRAFTING",
        leader_id="user-b",
        lead_author_id="user-a",
    )
    doc = Document(
        id="doc-1",
        task_id="task-1",
        kind="DU_THAO",
        version="V1",
        title="Dự thảo",
    )
    section = DocumentSection(
        id="sec-1",
        document_id="doc-1",
        code="SEC_1",
        title="I. Mục tiêu",
        order_index=1,
        content_html=server_html,
        version_no=base_version + 1,
        updated_by="user-b",
    )
    base_rev = SectionRevision(
        id="rev-1",
        section_id="sec-1",
        version_no=base_version,
        content_html=base_html,
        edited_by="user-a",
    )

    session.add_all([dept, user_a, user_b, task, doc, section, base_rev])
    await session.commit()
    return engine, session, user_a


def test_auto_merge_disjoint_paragraphs_no_duplication():
    """A sửa đoạn 1, B sửa đoạn 2 trên cùng base_version -> gộp sạch 2 đoạn, không nhân đôi đoạn gốc."""
    async def run():
        base_html = "<p>Đoạn 1 gốc.</p><p>Đoạn 2 gốc.</p>"
        server_html = "<p>Đoạn 1 gốc.</p><p>Đoạn 2 do B cập nhật.</p>"
        my_html = "<p>Đoạn 1 do A cập nhật.</p><p>Đoạn 2 gốc.</p>"

        engine, session, user_a = await _setup_section_with_base(base_html, server_html, base_version=1)
        try:
            res = await SectionService.auto_merge_section_content(session, "sec-1", my_html, 1, user_a)
            assert res["has_conflict"] is False
            assert res["merged_content_html"] == "<p>Đoạn 1 do A cập nhật.</p><p>Đoạn 2 do B cập nhật.</p>"
            assert "Đoạn 1 gốc" not in res["merged_content_html"]
            assert "Đoạn 2 gốc" not in res["merged_content_html"]
        finally:
            await session.close()
            await engine.dispose()

    anyio.run(run)


def test_auto_merge_edit_and_append_paragraph():
    """B sửa đoạn 2, A thêm đoạn 3 -> giữ đủ 3 đoạn không mất chữ."""
    async def run():
        base_html = "<p>Đoạn 1 gốc.</p><p>Đoạn 2 gốc.</p>"
        server_html = "<p>Đoạn 1 gốc.</p><p>Đoạn 2 do B sửa.</p>"
        my_html = "<p>Đoạn 1 gốc.</p><p>Đoạn 2 gốc.</p><p>Đoạn 3 do A bổ sung.</p>"

        engine, session, user_a = await _setup_section_with_base(base_html, server_html, base_version=1)
        try:
            res = await SectionService.auto_merge_section_content(session, "sec-1", my_html, 1, user_a)
            assert res["has_conflict"] is False
            assert res["merged_content_html"] == (
                "<p>Đoạn 1 gốc.</p><p>Đoạn 2 do B sửa.</p><p>Đoạn 3 do A bổ sung.</p>"
            )
        finally:
            await session.close()
            await engine.dispose()

    anyio.run(run)


def test_auto_merge_same_paragraph_conflict_preserves_both():
    """A và B cùng sửa đoạn 1 khác nhau -> has_conflict=True và giữ cả hai phương án không mất chữ."""
    async def run():
        base_html = "<p>Đoạn 1 gốc.</p><p>Đoạn 2 gốc.</p>"
        server_html = "<p>Đoạn 1 phương án B.</p><p>Đoạn 2 gốc.</p>"
        my_html = "<p>Đoạn 1 phương án A.</p><p>Đoạn 2 gốc.</p>"

        engine, session, user_a = await _setup_section_with_base(base_html, server_html, base_version=1)
        try:
            res = await SectionService.auto_merge_section_content(session, "sec-1", my_html, 1, user_a)
            assert res["has_conflict"] is True
            assert res["conflict_markers"] is not None
            assert "Đoạn 1 phương án B." in res["merged_content_html"]
            assert "Đoạn 1 phương án A." in res["merged_content_html"]
            assert "<p>Đoạn 2 gốc.</p>" in res["merged_content_html"]
        finally:
            await session.close()
            await engine.dispose()

    anyio.run(run)
