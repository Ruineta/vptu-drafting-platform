import asyncio
import os
import sys
from datetime import datetime

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from backend.app.core.database import AsyncSessionLocal, init_db
from backend.app.core.security import hash_password
from backend.app.models.entities import (
    Department, User, Task, TaskMember, ReferenceDocument, Document,
    DocumentSection, SectionPermission, Comment, AIDiffSuggestion, FeedbackItem
)
from sqlalchemy import select

async def seed():
    print("Khởi tạo cấu trúc bảng CSDL...")
    await init_db()

    async with AsyncSessionLocal() as session:
        # Kiểm tra nếu đã có task chủ đạo thì bỏ qua
        result = await session.execute(select(Task).where(Task.id == "task-2026-kh-088"))
        if result.scalar_one_or_none():
            print("CSDL đã có dữ liệu seed. Bỏ qua.")
            return

        print("1. Seed Departments...")
        dept_ld = Department(id="dept-ld", code="LANH_DAO_VPTU", name="Lãnh đạo Văn phòng Thành ủy", is_internal=True)
        dept_th = Department(id="dept-th", code="PHONG_TONG_HOP", name="Phòng Tổng hợp", is_internal=True)
        dept_kt = Department(id="dept-kt", code="PHONG_KINH_TE", name="Phòng Kinh tế", is_internal=True)
        dept_vx = Department(id="dept-vx", code="PHONG_VAN_XA", name="Phòng Văn hóa - Xã hội", is_internal=True)
        dept_vt = Department(id="dept-vt", code="VAN_THU_LUU_TRU", name="Phòng Hành chính - Lưu trữ", is_internal=True)
        dept_cntt = Department(id="dept-cntt", code="TRUNG_TAM_CNTT", name="Trung tâm CNTT & Dữ liệu Đảng bộ", is_internal=True)
        dept_stc = Department(id="dept-stc", code="SO_TAI_CHINH", name="Sở Tài chính Hà Nội", is_internal=False)

        session.add_all([dept_ld, dept_th, dept_kt, dept_vx, dept_vt, dept_cntt, dept_stc])
        await session.flush()

        print("2. Khởi tạo danh sách tài khoản cán bộ ban đầu...")
        pwd = hash_password(os.getenv("INITIAL_SEED_PASSWORD", "Vptu@2026"))

        user_an = User(
            id="user-an", department_id="dept-ld", username="nguyenvanan", password_hash=pwd,
            full_name="Nguyễn Văn An", position_title="Phó Chánh Văn phòng", system_role="LEADER"
        )
        user_ha = User(
            id="user-ha", department_id="dept-th", username="chudinhha", password_hash=pwd,
            full_name="Chu Đình Hà", position_title="Chuyên viên Chính", system_role="STAFF"
        )
        user_nam = User(
            id="user-nam", department_id="dept-kt", username="levannam", password_hash=pwd,
            full_name="Lê Văn Nam", position_title="Chuyên viên Chuyên trách", system_role="STAFF"
        )
        user_lan = User(
            id="user-lan", department_id="dept-vx", username="phamthulan", password_hash=pwd,
            full_name="Phạm Thu Lan", position_title="Chuyên viên", system_role="STAFF"
        )
        user_mai = User(
            id="user-mai", department_id="dept-vt", username="tranthimai", password_hash=pwd,
            full_name="Trần Thị Mai", position_title="Cán bộ Văn thư - Cơ yếu", system_role="CLERK"
        )
        user_bao = User(
            id="user-bao", department_id="dept-cntt", username="hoangquocbao", password_hash=pwd,
            full_name="Hoàng Quốc Bảo", position_title="Quản trị viên Hệ thống", system_role="ADMIN"
        )
        user_tuan = User(
            id="user-tuan", department_id="dept-stc", username="stc_reviewer", password_hash=pwd,
            full_name="Đỗ Minh Tuấn", position_title="Đại diện Sở Tài chính", system_role="STAFF"
        )

        session.add_all([user_an, user_ha, user_nam, user_lan, user_mai, user_bao, user_tuan])
        await session.flush()

        print("3. Seed 8 Tasks phủ toàn diện các trạng thái FSM...")

        # Hồ sơ 1: task-01 - INITIAL / NONE
        t1 = Task(
            id="task-init-none", task_code="NV-2026-KH-001",
            title="Kế hoạch phát triển nguồn nhân lực chất lượng cao cơ quan Đảng bộ TP Hà Nội giai đoạn 2026 - 2030",
            document_type="KE_HOACH", assignment_ref="Thông báo số 12/TB-TU ngày 10/01/2026",
            orientation_text="Tập trung nâng cao bản lĩnh chính trị và trình độ lý luận.",
            leader_id="user-an", lead_author_id="user-ha",
            workflow_state="INITIAL", pending_gate="NONE", is_baseline_locked=False
        )
        # Hồ sơ 2: task-02 - INITIAL / OUTLINE_REVIEW
        t2 = Task(
            id="task-init-review", task_code="NV-2026-KH-002",
            title="Kế hoạch kiểm tra, giám sát việc thực hiện kỷ luật, kỷ cương hành chính năm 2026",
            document_type="KE_HOACH", assignment_ref="Chỉ thị số 24-CT/TU ngày 07/08/2023",
            orientation_text="Kiểm tra đột xuất tại các cơ sở, xử lý nghiêm cán bộ né tránh trách nhiệm.",
            leader_id="user-an", lead_author_id="user-ha",
            workflow_state="INITIAL", pending_gate="OUTLINE_REVIEW", is_baseline_locked=False
        )
        # Hồ sơ 3: task-03 - OUTLINE_LOCKED / NONE
        t3 = Task(
            id="task-outline-locked", task_code="NV-2026-KH-003",
            title="Quy định tiêu chuẩn chức danh cán bộ lãnh đạo, quản lý diện Ban Thường vụ Thành ủy quản lý",
            document_type="QUY_DINH", assignment_ref="Quyết định 399-QĐ/TW",
            orientation_text="Chuẩn hóa theo khung tiêu chuẩn chức danh của Trung ương.",
            leader_id="user-an", lead_author_id="user-lan",
            workflow_state="OUTLINE_LOCKED", pending_gate="NONE", is_baseline_locked=True,
            baseline_approved_at=datetime.utcnow()
        )
        # Hồ sơ 4: task-04 - V1_DRAFTING / NONE
        t4 = Task(
            id="task-v1-drafting", task_code="NV-2026-KH-004",
            title="Đề án cải cách hành chính trong các cơ quan Đảng, đoàn thể TP Hà Nội",
            document_type="DE_AN", assignment_ref="Thông báo 89-TB/VPTU",
            orientation_text="Giảm thiểu văn bản giấy, đẩy mạnh họp không giấy tờ.",
            leader_id="user-an", lead_author_id="user-ha",
            workflow_state="V1_DRAFTING", pending_gate="NONE", is_baseline_locked=True
        )
        # Hồ sơ 5: task-05 - FEEDBACK_COLLECTED / NONE
        t5 = Task(
            id="task-feedback-coll", task_code="NV-2026-KH-005",
            title="Chỉ thị tăng cường sự lãnh đạo của Đảng đối với công tác bảo vệ môi trường Thủ đô",
            document_type="CHI_THI", assignment_ref="Nghị quyết số 15-NQ/TW",
            orientation_text="Xử lý triệt để ô nhiễm không khí và các dòng sông nội đô.",
            leader_id="user-an", lead_author_id="user-nam",
            workflow_state="FEEDBACK_COLLECTED", pending_gate="NONE", is_baseline_locked=True
        )
        # Hồ sơ 6: task-06 - V2_REVISING / COMPLIANCE_REVIEW
        t6 = Task(
            id="task-comp-review", task_code="NV-2026-KH-006",
            title="Quy định quản lý tài chính, tài sản công tại các cơ quan khối Đảng TP Hà Nội",
            document_type="QUY_DINH", assignment_ref="Luật Quản lý tài sản công",
            orientation_text="Thực hành tiết kiệm, chống lãng phí, công khai minh bạch.",
            leader_id="user-an", lead_author_id="user-nam",
            workflow_state="V2_REVISING", pending_gate="COMPLIANCE_REVIEW", is_baseline_locked=True,
            v2_synced_at=datetime.utcnow()
        )
        # Hồ sơ 7: task-07 - V2_FINALIZED / NONE (Kho lưu trữ)
        t7 = Task(
            id="task-v2-finalized", task_code="NV-2026-KH-007",
            title="Báo cáo sơ kết 05 năm thực hiện Nghị quyết Đại hội Đảng bộ TP Hà Nội lần thứ XVII",
            document_type="BAO_CAO", assignment_ref="Nghị quyết Đại hội XVII",
            orientation_text="Đánh giá khách quan, toàn diện các chỉ tiêu kinh tế - xã hội.",
            leader_id="user-an", lead_author_id="user-ha",
            workflow_state="V2_FINALIZED", pending_gate="NONE", is_baseline_locked=True
        )

        # Hồ sơ 8: HỒ SƠ CHỦ ĐẠO - task-2026-kh-088 (V2_REVISING / NONE)
        task_088 = Task(
            id="task-2026-kh-088",
            task_code="NV-2026-KH-088",
            title="Kế hoạch nâng cao năng lực chuyển đổi số và số hóa quy trình công tác tại 126 xã, phường Thủ đô giai đoạn 2026 - 2030",
            document_type="KE_HOACH",
            assignment_ref="Thông báo số 125-TB/TU ngày 15/01/2026 của Ban Thường vụ Thành ủy",
            orientation_text="Bám sát mục tiêu tiết kiệm, thực hiện phân cấp theo Quy định 399/QĐ-TW, không tăng biên chế.",
            leader_id="user-an",
            lead_author_id="user-ha",
            workflow_state="V2_REVISING",
            pending_gate="NONE",
            is_baseline_locked=True,
            baseline_approved_at=datetime(2026, 2, 10, 8, 30),
            v2_synced_at=datetime(2026, 3, 1, 9, 15),
            deadline=datetime(2026, 12, 31, 17, 0)
        )

        session.add_all([t1, t2, t3, t4, t5, t6, t7, task_088])
        await session.flush()

        print("4. Seed TaskMembers cho hồ sơ chủ đạo...")
        m1 = TaskMember(task_id=task_088.id, user_id="user-ha", task_role="LEAD_AUTHOR")
        m2 = TaskMember(task_id=task_088.id, user_id="user-nam", task_role="SECTION_AUTHOR")
        m3 = TaskMember(task_id=task_088.id, user_id="user-tuan", task_role="REVIEWER")
        session.add_all([m1, m2, m3])

        print("5. Seed Reference Documents...")
        ref1 = ReferenceDocument(
            id="ref-01", task_id=task_088.id, ref_type="LEGAL", doc_number="399-QĐ/TW",
            title="Quy định về phân cấp thẩm quyền ban hành văn bản của các cơ quan Đảng",
            effective_status="ACTIVE", file_url="/refs/399_QD_TW.pdf"
        )
        ref2 = ReferenceDocument(
            id="ref-02", task_id=task_088.id, ref_type="GUIDANCE", doc_number="05-HD/VPTW",
            title="Hướng dẫn về thể thức và kỹ thuật trình bày văn bản của Đảng",
            effective_status="ACTIVE", file_url="/refs/05_HD_VPTW.pdf"
        )
        session.add_all([ref1, ref2])

        print("6. Seed Documents (DU_THAO & TO_TRINH cho V1 và V2)...")
        doc_draft_v1 = Document(
            id="doc-draft-v1-088", task_id=task_088.id, kind="DU_THAO", version="V1",
            title="Dự thảo Kế hoạch số hóa 126 xã phường (V1)", is_frozen=True
        )
        doc_draft_v2 = Document(
            id="doc-draft-v2-088", task_id=task_088.id, kind="DU_THAO", version="V2",
            title="Dự thảo Kế hoạch số hóa 126 xã phường (V2 hoàn thiện)", is_frozen=False
        )
        doc_tt_v1 = Document(
            id="doc-tt-v1-088", task_id=task_088.id, kind="TO_TRINH", version="V1",
            title="Tờ trình về Kế hoạch số hóa 126 xã phường", is_frozen=True
        )
        doc_tt_v2 = Document(
            id="doc-tt-v2-088", task_id=task_088.id, kind="TO_TRINH", version="V2",
            title="Tờ trình về Kế hoạch số hóa 126 xã phường (Hoàn thiện)", is_frozen=False
        )
        session.add_all([doc_draft_v1, doc_draft_v2, doc_tt_v1, doc_tt_v2])
        await session.flush()

        tt_sec1 = DocumentSection(
            id="sec-tt-088-01", document_id=doc_tt_v2.id, code="SEC_TT_I",
            title="I. Sự cần thiết và căn cứ xây dựng văn bản", order_index=1,
            assignee_user_id="user-ha",
            content_html="<p><strong>1. Căn cứ chính trị, pháp lý:</strong> Thực hiện Nghị quyết số 18-NQ/TU ngày 30/12/2022 của Thành ủy Hà Nội về chuyển đổi số, xây dựng thành phố Hà Nội thông minh đến năm 2025, định hướng đến năm 2030.</p><p><strong>2. Sự cần thiết ban hành:</strong> Việc chuẩn hóa và số hóa hồ sơ, quy trình xử lý văn bản tại 126 xã, phường là yêu cầu cấp thiết nhằm đồng bộ hạ tầng dữ liệu dùng chung toàn Đảng bộ Thành phố.</p>",
            version_no=1
        )
        tt_sec2 = DocumentSection(
            id="sec-tt-088-02", document_id=doc_tt_v2.id, code="SEC_TT_II",
            title="II. Quá trình chuẩn bị và xây dựng dự thảo", order_index=2,
            assignee_user_id="user-ha",
            content_html="<p>Văn phòng Thành ủy đã chủ trì phối hợp các phòng, ban chuyên môn xây dựng khung đề cương, tổ chức lấy ý kiến đóng góp của các đơn vị và tổng hợp, tiếp thu giải trình đầy đủ vào dự thảo Kế hoạch.</p>",
            version_no=1
        )
        tt_sec3 = DocumentSection(
            id="sec-tt-088-03", document_id=doc_tt_v2.id, code="SEC_TT_III",
            title="III. Bố cục và nội dung cơ bản của dự thảo văn bản", order_index=3,
            assignee_user_id="user-ha",
            content_html="<p>Dự thảo Kế hoạch gồm 04 phần chính: (I) Sự cần thiết và căn cứ xây dựng kế hoạch; (II) Mục tiêu tổng quát và chỉ tiêu cụ thể đến năm 2030; (III) Nhiệm vụ, giải pháp và phân bổ kinh phí; (IV) Tổ chức thực hiện và trách nhiệm các cơ quan.</p>",
            version_no=1
        )
        tt_sec4 = DocumentSection(
            id="sec-tt-088-04", document_id=doc_tt_v2.id, code="SEC_TT_IV",
            title="IV. Những vấn đề xin ý kiến và kiến nghị, đề xuất", order_index=4,
            assignee_user_id="user-ha",
            content_html="<p><strong>1. Vấn đề xin ý kiến chỉ đạo:</strong> Phương án phân kỳ đầu tư trang thiết bị số hóa cho các xã, phường theo 02 giai đoạn để bảo đảm hiệu quả ngân sách.</p><p><strong>2. Kiến nghị:</strong> Văn phòng Thành ủy kính trình Thường trực Thành ủy, Ban Thường vụ Thành ủy xem xét, phê duyệt và ban hành Kế hoạch.</p>",
            version_no=1
        )
        session.add_all([tt_sec1, tt_sec2, tt_sec3, tt_sec4])
        await session.flush()

        print("7. Seed DocumentSections cho Dự thảo V2...")
        sec1 = DocumentSection(
            id="sec-088-01", document_id=doc_draft_v2.id, code="SEC_I",
            title="I. Sự cần thiết và căn cứ xây dựng kế hoạch", order_index=1,
            assignee_user_id="user-ha", content_html="<p>Hà Nội có 126 xã, phường cần chuyển đổi số đồng bộ theo Nghị quyết 18-NQ/TU.</p>",
            version_no=2
        )
        sec2 = DocumentSection(
            id="sec-088-02", document_id=doc_draft_v2.id, code="SEC_II",
            title="II. Mục tiêu tổng quát và chỉ tiêu cụ thể đến năm 2030", order_index=2,
            assignee_user_id="user-ha", content_html="<p>Đến năm 2028: 100% văn bản hành chính không mật được xử lý trực tuyến trên môi trường mạng.</p>",
            version_no=3
        )
        sec3 = DocumentSection(
            id="sec-088-03", document_id=doc_draft_v2.id, code="SEC_III",
            title="III. Nhiệm vụ, giải pháp và phân bổ kinh phí", order_index=3,
            assignee_user_id="user-nam", content_html="<p>Tổng khái toán kinh phí dự kiến là 45.000 tỷ đồng bao gồm mua sắm máy quét tài liệu mới cho toàn bộ các xã, phường.</p>",
            version_no=4
        )
        sec4 = DocumentSection(
            id="sec-088-04", document_id=doc_draft_v2.id, code="SEC_IV",
            title="IV. Tổ chức thực hiện và trách nhiệm các cơ quan", order_index=4,
            assignee_user_id="user-ha", content_html="<p>Giao Văn phòng Thành ủy chủ trì, phối hợp Sở Thông tin và Truyền thông và các đơn vị liên quan.</p>",
            version_no=1
        )
        session.add_all([sec1, sec2, sec3, sec4])
        await session.flush()

        # Section Permissions
        p1 = SectionPermission(section_id=sec3.id, user_id="user-nam", permission="EDIT")
        p2 = SectionPermission(section_id=sec3.id, user_id="user-tuan", permission="COMMENT")
        session.add_all([p1, p2])

        print("8. Seed Comments và AI Suggestion...")
        c1 = Comment(
            id="cmt-088-01", task_id=task_088.id, section_id=sec3.id, author_id="user-tuan",
            anchor_text="45.000 tỷ đồng bao gồm mua sắm máy quét tài liệu mới cho toàn bộ các xã, phường",
            start_offset=40, end_offset=120,
            content="Đề nghị giảm dự toán xuống 42.500 tỷ đồng và tận dụng trang thiết bị hiện có tại các cơ sở, triệt để thực hành tiết kiệm.",
            status="OPEN"
        )
        session.add(c1)
        await session.flush()

        sug1 = AIDiffSuggestion(
            id="sug-088-01", comment_id=c1.id,
            original_excerpt="45.000 tỷ đồng bao gồm mua sắm máy quét tài liệu mới cho toàn bộ các xã, phường",
            suggested_text="42.500 tỷ đồng và tận dụng trang thiết bị hiện có tại các cơ sở, triệt để thực hành tiết kiệm theo quy định",
            diff_ops=[
                {"op": "DELETE", "text": "45.000"},
                {"op": "INSERT", "text": "42.500"},
                {"op": "EQUAL", "text": " tỷ đồng "},
                {"op": "DELETE", "text": "bao gồm mua sắm máy quét tài liệu mới cho toàn bộ các xã, phường"},
                {"op": "INSERT", "text": "và tận dụng trang thiết bị hiện có tại các cơ sở, triệt để thực hành tiết kiệm theo quy định"}
            ],
            justification="Đã cập nhật mức kinh phí 42.500 tỷ đồng theo định hướng tiết kiệm ngân sách của Thành ủy.",
            legal_citations=[{"doc_number": "399-QĐ/TW", "excerpt": "Quy định về nguyên tắc quản lý và thực hành tiết kiệm.", "score": 0.96}],
            confidence=0.96, nli_passed=True, decision="PENDING"
        )
        session.add(sug1)

        print("9. Seed FeedbackItems (có cặp xung đột cùng conflict_group)...")
        fb1 = FeedbackItem(
            id="fb-088-01", task_id=task_088.id, comment_id=c1.id, section_id=sec3.id,
            source_name="Đỗ Minh Tuấn", source_unit="Sở Tài chính Hà Nội",
            content="Đề nghị giảm dự toán kinh phí xuống 42.500 tỷ đồng để đảm bảo khả năng cân đối ngân sách.",
            anchor_text="45.000 tỷ đồng", resolution="PENDING",
            conflict_group="NHOM_A_KINH_PHI"
        )
        fb2 = FeedbackItem(
            id="fb-088-02", task_id=task_088.id, comment_id=None, section_id=sec3.id,
            source_name="Nguyễn Thị Hà", source_unit="Sở Kế hoạch và Đầu tư",
            content="Đề nghị giữ nguyên khái toán 45.000 tỷ đồng để đảm bảo trang bị đồng bộ máy quét chuyên dụng tốc độ cao cho 100% cơ sở.",
            anchor_text="45.000 tỷ đồng", resolution="PENDING",
            conflict_group="NHOM_A_KINH_PHI"
        )
        fb3 = FeedbackItem(
            id="fb-088-03", task_id=task_088.id, comment_id=None, section_id=sec2.id,
            source_name="Trần Văn Hùng", source_unit="Văn phòng HĐND Thành phố",
            content="Đề nghị rút ngắn lộ trình hoàn thành xử lý trực tuyến văn bản về năm 2027.",
            anchor_text="Đến năm 2028", resolution="ACCEPTED",
            revised_text="Đến năm 2027",
            explanation="Đã tiếp thu rút ngắn 01 năm phù hợp với chỉ tiêu chuyển đổi số."
        )
        session.add_all([fb1, fb2, fb3])

        await session.commit()
        print(">>> Seed database thành công trọn vẹn 100%!")

if __name__ == "__main__":
    asyncio.run(seed())
