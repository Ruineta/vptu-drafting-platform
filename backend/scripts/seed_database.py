import asyncio
import os
import sys
from datetime import datetime

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from backend.app.core.database import AsyncSessionLocal, init_db
from backend.app.core.security import hash_password
from backend.app.models.entities import (
    Department, User, Task, TaskMember, ReferenceDocument, Document,
    DocumentSection, SectionPermission, Comment, FeedbackItem
)
from sqlalchemy import select

async def backfill_seed_tasks_content(session):
    """Bổ sung nội dung đề cương, văn bản, đề mục và thành viên cho 7 hồ sơ mẫu (idempotent)."""
    seed_specs = {
        "task-init-none": {
            "outline_html": (
                "<p><strong>I. Sự cần thiết và mục tiêu phát triển nguồn nhân lực</strong></p>"
                "<p>Đánh giá thực trạng đội ngũ cán bộ, công chức các cơ quan Đảng bộ TP Hà Nội và xác định mục tiêu chuẩn hóa đến năm 2030.</p>"
                "<p><strong>II. Nhiệm vụ trọng tâm đào tạo, bồi dưỡng</strong></p>"
                "<p>Đổi mới chương trình đào tạo lý luận chính trị, kỹ năng số và quản trị công vụ hiện đại.</p>"
                "<p><strong>III. Lộ trình và nguồn lực thực hiện</strong></p>"
                "<p>Phân kỳ thực hiện giai đoạn 2026 - 2030 gắn với phân bổ ngân sách đào tạo hằng năm.</p>"
                "<p><strong>IV. Tổ chức thực hiện</strong></p>"
                "<p>Phân công trách nhiệm của Ban Tổ chức Thành ủy, Văn phòng Thành ủy và các quận, huyện ủy.</p>"
            ),
            "co_authors": ["user-nam", "user-lan"],
            "sections": [],
        },
        "task-init-review": {
            "outline_html": (
                "<p><strong>I. Mục đích, yêu cầu kiểm tra, giám sát</strong></p>"
                "<p>Tăng cường kỷ luật, kỷ cương hành chính và trách nhiệm nêu gương của người đứng đầu theo Chỉ thị số 24-CT/TU.</p>"
                "<p><strong>II. Nội dung và đối tượng kiểm tra</strong></p>"
                "<p>Kiểm tra việc chấp hành quy chế làm việc, tiến độ giải quyết hồ sơ công việc và cải cách thủ tục hành chính.</p>"
                "<p><strong>III. Phương pháp và thời gian tiến hành</strong></p>"
                "<p>Kết hợp kiểm tra định kỳ và kiểm tra đột xuất tại các cơ quan, đơn vị trực thuộc.</p>"
                "<p><strong>IV. Tổ chức thực hiện</strong></p>"
                "<p>Giao Ủy ban Kiểm tra Thành ủy phối hợp Văn phòng Thành ủy tổng hợp, báo cáo Thường trực Thành ủy.</p>"
            ),
            "co_authors": ["user-nam"],
            "sections": [],
        },
        "task-outline-locked": {
            "task_code": "NV-2026-QDI-003",
            "preamble_html": (
                "<p>Căn cứ Điều lệ Đảng; Quy định số 399-QĐ/TW của Trung ương về phân cấp quản lý cán bộ; "
                "Quy chế làm việc của Ban Chấp hành Đảng bộ Thành phố khóa XVIII; xét đề nghị của Ban Tổ chức Thành ủy, "
                "Ban Thường vụ Thành ủy ban hành Quy định tiêu chuẩn chức danh cán bộ lãnh đạo, quản lý diện Ban Thường vụ Thành ủy quản lý như sau:</p>"
            ),
            "outline_html": (
                "<p><strong>I. Quy định chung về tiêu chuẩn chức danh</strong></p>"
                "<p>Phạm vi điều chỉnh, đối tượng áp dụng và nguyên tắc đánh giá cán bộ diện Ban Thường vụ Thành ủy quản lý.</p>"
                "<p><strong>II. Tiêu chuẩn chung về chính trị, đạo đức, năng lực</strong></p>"
                "<p>Cụ thể hóa các tiêu chí về bản lĩnh chính trị, phẩm chất đạo đức, lối sống và năng lực lãnh đạo, điều hành.</p>"
                "<p><strong>III. Tiêu chuẩn cụ thể từng nhóm chức danh</strong></p>"
                "<p>Quy định khung tiêu chuẩn đối với lãnh đạo các ban Đảng, sở, ngành và bí thư cấp ủy trực thuộc.</p>"
                "<p><strong>IV. Điều khoản thi hành</strong></p>"
                "<p>Hiệu lực thi hành và trách nhiệm hướng dẫn, kiểm tra việc thực hiện quy định.</p>"
            ),
            "co_authors": ["user-ha", "user-nam"],
            "sections": [
                (
                    "SEC_I",
                    "I. Quy định chung về phạm vi và nguyên tắc áp dụng",
                    "user-lan",
                    "<p>Quy định này xác định khung tiêu chuẩn chức danh đối với cán bộ lãnh đạo, quản lý thuộc diện Ban Thường vụ Thành ủy Hà Nội xem xét, bổ nhiệm và giới thiệu ứng cử.</p><p>Việc đánh giá, bổ nhiệm cán bộ bảo đảm nguyên tắc tập trung dân chủ, công khai, minh bạch và gắn với kết quả thực hiện nhiệm vụ chính trị.</p>",
                ),
                (
                    "SEC_II",
                    "II. Tiêu chuẩn chung về phẩm chất chính trị và năng lực",
                    "user-ha",
                    "<p>Cán bộ lãnh đạo, quản lý phải có bản lĩnh chính trị vững vàng, tuyệt đối trung thành với mục tiêu lý tưởng của Đảng; có tư duy đổi mới, tầm nhìn chiến lược và năng lực cụ thể hóa chủ trương, nghị quyết thành chương trình hành động khả thi.</p>",
                ),
                (
                    "SEC_III",
                    "III. Tiêu chuẩn cụ thể và điều khoản thi hành",
                    "user-nam",
                    "<p>Giao Ban Tổ chức Thành ủy chủ trì phối hợp Văn phòng Thành ủy hướng dẫn, theo dõi và định kỳ báo cáo Ban Thường vụ Thành ủy kết quả thực hiện quy định.</p>",
                ),
            ],
        },
        "task-v1-drafting": {
            "task_code": "NV-2026-DA-004",
            "preamble_html": (
                "<p>Thực hiện Nghị quyết Đại hội đại biểu toàn quốc lần thứ XIV của Đảng; Nghị quyết Đại hội đại biểu Đảng bộ thành phố Hà Nội lần thứ XVIII; "
                "Chương trình hành động của Thành ủy về đẩy mạnh cải cách hành chính, chuyển đổi số trong các cơ quan Đảng; "
                "căn cứ tình hình thực tiễn của Đảng bộ Thành phố, Ban Thường vụ Thành ủy ban hành Đề án “Cải cách hành chính trong các cơ quan Đảng, đoàn thể TP Hà Nội” như sau:</p>"
            ),
            "outline_html": (
                "<p><strong>I. Thực trạng và sự cần thiết cải cách hành chính</strong></p>"
                "<p>Đánh giá kết quả chuẩn hóa quy trình nội bộ và những tồn tại về xử lý văn bản giấy hiện nay.</p>"
                "<p><strong>II. Mục tiêu và chỉ tiêu đến năm 2030</strong></p>"
                "<p>100% văn bản không mật được trao đổi, xử lý và ký số trên môi trường điện tử.</p>"
                "<p><strong>III. Nhiệm vụ và giải pháp đột phá</strong></p>"
                "<p>Đơn giản hóa quy trình phối hợp, triển khai phòng họp không giấy tờ và liên thông dữ liệu dùng chung.</p>"
                "<p><strong>IV. Tổ chức thực hiện</strong></p>"
                "<p>Phân công Văn phòng Thành ủy chủ trì đôn đốc, kiểm tra các ban Đảng và đoàn thể Thành phố.</p>"
            ),
            "co_authors": ["user-nam", "user-lan"],
            "with_to_trinh": True,
            "sections": [
                (
                    "SEC_I",
                    "I. Sự cần thiết và mục tiêu cải cách hành chính",
                    "user-ha",
                    "<p>Công tác cải cách hành chính trong các cơ quan Đảng, đoàn thể Thành phố thời gian qua đã đạt nhiều chuyển biến tích cực, song tỷ lệ xử lý hồ sơ hoàn toàn trên môi trường số vẫn cần được nâng cao đồng bộ.</p><p>Đề án hướng tới mục tiêu tinh gọn đầu mối quy trình, giảm thời gian luân chuyển văn bản ít nhất 35% và nâng cao chất lượng tham mưu tổng hợp.</p>",
                ),
                (
                    "SEC_II",
                    "II. Nhiệm vụ trọng tâm và mô hình phòng họp không giấy tờ",
                    "user-nam",
                    "<p>Triển khai thống nhất hệ thống điều hành tác nghiệp và ký số tài liệu họp tại Thường trực, Ban Thường vụ Thành ủy và các cơ quan chuyên trách tham mưu, giúp việc.</p>",
                ),
                (
                    "SEC_III",
                    "III. Giải pháp bảo đảm hạ tầng và an toàn thông tin",
                    "user-lan",
                    "<p>Đầu tư nâng cấp hạ tầng mạng chuyên dùng, chuẩn hóa cơ chế xác thực tập trung và tổ chức tập huấn kỹ năng số cho toàn thể cán bộ, công chức cơ quan Đảng.</p>",
                ),
                (
                    "SEC_IV",
                    "IV. Kinh phí và tổ chức thực hiện",
                    "user-ha",
                    "<p>Văn phòng Thành ủy chủ trì xây dựng kế hoạch triển khai hằng năm, phối hợp các cơ quan liên quan kiểm tra, đánh giá định kỳ 6 tháng một lần.</p>",
                ),
            ],
        },
        "task-feedback-coll": {
            "task_code": "NV-2026-CT-005",
            "preamble_html": (
                "<p>Thực hiện Nghị quyết số 15-NQ/TW của Bộ Chính trị về phương hướng, nhiệm vụ phát triển Thủ đô Hà Nội; "
                "trước yêu cầu cấp bách về kiểm soát ô nhiễm không khí, cải tạo môi trường nước các dòng sông nội đô, "
                "Ban Thường vụ Thành ủy yêu cầu các cấp ủy, tổ chức Đảng tập trung lãnh đạo, chỉ đạo thực hiện tốt các nhiệm vụ trọng tâm sau đây:</p>"
            ),
            "outline_html": (
                "<p><strong>I. Bối cảnh và quan điểm chỉ đạo bảo vệ môi trường</strong></p>"
                "<p>Khẳng định vai trò lãnh đạo toàn diện của các cấp ủy Đảng đối với công tác bảo vệ môi trường Thủ đô.</p>"
                "<p><strong>II. Nhiệm vụ cấp bách xử lý ô nhiễm không khí và nguồn nước</strong></p>"
                "<p>Tập trung cải tạo các dòng sông nội đô, kiểm soát khí thải giao thông và bụi xây dựng.</p>"
                "<p><strong>III. Cơ chế phối hợp liên ngành và giám sát</strong></p>"
                "<p>Gắn trách nhiệm người đứng đầu cấp ủy, chính quyền địa phương với các chỉ tiêu chất lượng môi trường.</p>"
                "<p><strong>IV. Tổ chức thực hiện</strong></p>"
                "<p>Các cấp ủy trực thuộc xây dựng chương trình hành động cụ thể và định kỳ báo cáo Thành ủy.</p>"
            ),
            "co_authors": ["user-ha", "user-lan"],
            "with_reviewer": True,
            "sections": [
                (
                    "SEC_I",
                    "I. Quan điểm chỉ đạo và yêu cầu cấp bách",
                    "user-nam",
                    "<p>Các cấp ủy Đảng, chính quyền Thành phố xác định bảo vệ môi trường, cải thiện chất lượng không khí và phục hồi các dòng sông nội đô là nhiệm vụ chính trị trọng tâm, cấp bách.</p>",
                ),
                (
                    "SEC_II",
                    "II. Nhiệm vụ kiểm soát ô nhiễm không khí và nước thải đô thị",
                    "user-ha",
                    "<p>Đến năm 2028, hoàn thành lắp đặt hệ thống quan trắc tự động tại 100% khu công nghiệp, cụm công nghiệp và kiểm soát chặt chẽ nguồn xả thải ra sông Tô Lịch, sông Nhuệ, sông Đáy.</p>",
                ),
                (
                    "SEC_III",
                    "III. Trách nhiệm phối hợp và tổ chức thực hiện",
                    "user-lan",
                    "<p>Ban Cán sự đảng UBND Thành phố chỉ đạo các sở, ngành bố trí nguồn lực đầu tư các nhà máy xử lý nước thải tập trung và báo cáo tiến độ hằng quý.</p>",
                ),
            ],
        },
        "task-comp-review": {
            "task_code": "NV-2026-QDI-006",
            "preamble_html": (
                "<p>Căn cứ Luật Quản lý, sử dụng tài sản công; các quy định của Trung ương về chế độ quản lý tài chính, tài sản của Đảng; "
                "xét đề nghị của Văn phòng Thành ủy, Ban Thường vụ Thành ủy ban hành Quy định quản lý tài chính, tài sản công tại các cơ quan khối Đảng TP Hà Nội như sau:</p>"
            ),
            "outline_html": (
                "<p><strong>I. Quy định chung về quản lý tài chính, tài sản công</strong></p>"
                "<p>Nguyên tắc sử dụng ngân sách, quản lý trụ sở, phương tiện và trang thiết bị làm việc trong các cơ quan Đảng.</p>"
                "<p><strong>II. Định mức, tiêu chuẩn và thực hành tiết kiệm</strong></p>"
                "<p>Quy định phân cấp thẩm quyền quyết định mua sắm, sửa chữa và xử lý tài sản công.</p>"
                "<p><strong>III. Công khai, minh bạch và kiểm tra, giám sát</strong></p>"
                "<p>Chế độ báo cáo tài chính định kỳ và trách nhiệm giải trình của thủ trưởng đơn vị dự toán.</p>"
                "<p><strong>IV. Tổ chức thực hiện</strong></p>"
                "<p>Văn phòng Thành ủy chủ trì hướng dẫn nghiệp vụ và kiểm tra việc chấp hành tại các đơn vị trực thuộc.</p>"
            ),
            "co_authors": ["user-ha"],
            "with_reviewer": True,
            "with_to_trinh": True,
            "sections": [
                (
                    "SEC_I",
                    "I. Phạm vi điều chỉnh và nguyên tắc quản lý",
                    "user-nam",
                    "<p>Quy định này áp dụng đối với toàn bộ cơ quan chuyên trách tham mưu, giúp việc Thành ủy và các đơn vị dự toán trực thuộc sử dụng ngân sách Đảng và tài sản công.</p>",
                ),
                (
                    "SEC_II",
                    "II. Phân cấp thẩm quyền mua sắm, quản lý và xử lý tài sản",
                    "user-ha",
                    "<p>Việc mua sắm, sửa chữa tài sản công phải bảo đảm đúng tiêu chuẩn, định mức, thực hiện đấu thầu công khai qua mạng và ưu tiên dùng chung hạ tầng công nghệ thông tin.</p>",
                ),
                (
                    "SEC_III",
                    "III. Chế độ kiểm tra, công khai và tổ chức thực hiện",
                    "user-nam",
                    "<p>Các đơn vị thực hiện công khai dự toán, quyết toán ngân sách hằng năm; Văn phòng Thành ủy định kỳ kiểm tra việc chấp hành tại các cơ quan khối Đảng.</p>",
                ),
            ],
        },
        "task-v2-finalized": {
            "task_code": "NV-2026-BC-007",
            "preamble_html": (
                "<p>Thực hiện kế hoạch tổng kết nhiệm kỳ Đại hội Đảng bộ thành phố Hà Nội lần thứ XVII; "
                "trên cơ sở báo cáo của các cấp ủy trực thuộc, Ban Cán sự đảng, Đảng đoàn và các sở, ban, ngành Thành phố, "
                "Thành ủy Hà Nội báo cáo kết quả sơ kết 05 năm thực hiện Nghị quyết Đại hội XVII như sau:</p>"
            ),
            "outline_html": (
                "<p><strong>I. Đánh giá kết quả thực hiện các chỉ tiêu kinh tế - xã hội</strong></p>"
                "<p>Tổng hợp kết quả tăng trưởng kinh tế, thu ngân sách, chuyển dịch cơ cấu và phát triển hạ tầng đô thị.</p>"
                "<p><strong>II. Công tác xây dựng Đảng và hệ thống chính trị</strong></p>"
                "<p>Kết quả nâng cao năng lực lãnh đạo của tổ chức cơ sở Đảng và chất lượng đội ngũ cán bộ.</p>"
                "<p><strong>III. Hạn chế, nguyên nhân và bài học kinh nghiệm</strong></p>"
                "<p>Chỉ rõ các điểm nghẽn trong giải phóng mặt bằng, đầu tư công và cải cách hành chính.</p>"
                "<p><strong>IV. Nhiệm vụ, giải pháp trọng tâm giai đoạn tiếp theo</strong></p>"
                "<p>Đề xuất các nhóm giải pháp đột phá hoàn thành toàn diện mục tiêu Nghị quyết Đại hội XVII.</p>"
            ),
            "co_authors": ["user-nam", "user-lan"],
            "with_reviewer": True,
            "with_to_trinh": True,
            "sections": [
                (
                    "SEC_I",
                    "I. Kết quả nổi bật thực hiện Nghị quyết Đại hội XVII",
                    "user-ha",
                    "<p>Trong 05 năm qua, kinh tế Thủ đô duy trì tốc độ tăng trưởng cao hơn bình quân chung cả nước, cơ cấu kinh tế chuyển dịch tích cực theo hướng dịch vụ chất lượng cao và kinh tế số.</p>",
                ),
                (
                    "SEC_II",
                    "II. Kết quả công tác xây dựng Đảng và chỉnh đốn hệ thống chính trị",
                    "user-lan",
                    "<p>Năng lực lãnh đạo, sức chiến đấu của các cấp ủy Đảng tiếp tục được nâng lên; kỷ luật, kỷ cương hành chính và tinh thần phục vụ Nhân dân có chuyển biến rõ nét.</p>",
                ),
                (
                    "SEC_III",
                    "III. Phương hướng, nhiệm vụ trọng tâm giai đoạn tới",
                    "user-nam",
                    "<p>Tập trung hoàn thiện thể chế phát triển Thủ đô, đẩy mạnh chuyển đổi số toàn diện và đầu tư đồng bộ hạ tầng giao thông kết nối vùng.</p>",
                ),
            ],
        },
    }

    changed = False
    for task_id, spec in seed_specs.items():
        task = (await session.execute(select(Task).where(Task.id == task_id))).scalar_one_or_none()
        if not task:
            continue

        desired_code = spec.get("task_code")
        if desired_code and task.task_code != desired_code:
            conflict = (
                await session.execute(select(Task.id).where(Task.task_code == desired_code, Task.id != task.id))
            ).scalar_one_or_none()
            if not conflict:
                task.task_code = desired_code
                changed = True

        if not (task.outline_content and task.outline_content.strip()):
            task.outline_content = spec["outline_html"]
            changed = True

        if task.id == "task-feedback-coll" and not task.feedback_deadline:
            task.feedback_deadline = datetime(2026, 12, 31, 17, 0)
            changed = True

        # Đảm bảo TaskMember đầy đủ theo vai trò
        existing_members = {
            m.user_id: m
            for m in (await session.execute(select(TaskMember).where(TaskMember.task_id == task.id))).scalars().all()
        }
        if task.lead_author_id not in existing_members:
            session.add(TaskMember(task_id=task.id, user_id=task.lead_author_id, task_role="LEAD_AUTHOR"))
            changed = True
        for uid in spec.get("co_authors", []):
            if uid not in existing_members and uid != task.lead_author_id and uid != task.leader_id:
                session.add(TaskMember(task_id=task.id, user_id=uid, task_role="SECTION_AUTHOR"))
                changed = True
        if spec.get("with_reviewer") and "user-tuan" not in existing_members:
            session.add(TaskMember(task_id=task.id, user_id="user-tuan", task_role="REVIEWER"))
            changed = True

        sections_spec = spec.get("sections", [])
        if not sections_spec:
            continue

        target_version = "V2" if task.workflow_state in ("V2_REVISING", "V2_FINALIZED") else "V1"
        doc = (
            await session.execute(
                select(Document).where(
                    Document.task_id == task.id,
                    Document.kind == "DU_THAO",
                    Document.version == target_version,
                )
            )
        ).scalar_one_or_none()

        if not doc:
            doc = Document(
                id=f"doc-{task.id}-{target_version.lower()}",
                task_id=task.id,
                kind="DU_THAO",
                version=target_version,
                title=f"Dự thảo {task.title}",
                is_frozen=(task.workflow_state == "V2_FINALIZED"),
            )
            session.add(doc)
            await session.flush()
            changed = True

        existing_secs = (
            await session.execute(select(DocumentSection).where(DocumentSection.document_id == doc.id))
        ).scalars().all()
        created_secs = list(existing_secs)
        if len(existing_secs) == 0:
            for idx, (sec_code, sec_title, assignee_id, sec_html) in enumerate(sections_spec, start=1):
                sec = DocumentSection(
                    id=f"sec-{task.id}-{idx:02d}-{target_version.lower()}",
                    document_id=doc.id,
                    code=sec_code,
                    title=sec_title,
                    order_index=idx,
                    assignee_user_id=assignee_id,
                    content_html=sec_html,
                    version_no=1,
                )
                session.add(sec)
                created_secs.append(sec)
                if assignee_id:
                    session.add(SectionPermission(section_id=sec.id, user_id=assignee_id, permission="EDIT"))
            await session.flush()
            changed = True

        # Đảm bảo luôn có phần Lời mở đầu / Căn cứ ban hành (SEC_PREAMBLE) ở đầu văn bản
        preamble_html = spec.get("preamble_html")
        if preamble_html and not any(s.code == "SEC_PREAMBLE" for s in created_secs):
            pre_sec = DocumentSection(
                id=f"sec-{task.id}-00-{target_version.lower()}",
                document_id=doc.id,
                code="SEC_PREAMBLE",
                title="Lời mở đầu / Căn cứ ban hành",
                order_index=0,
                assignee_user_id=task.lead_author_id,
                content_html=preamble_html,
                version_no=1,
            )
            session.add(pre_sec)
            session.add(SectionPermission(section_id=pre_sec.id, user_id=task.lead_author_id, permission="EDIT"))
            await session.flush()
            changed = True

        # Seed Tờ trình kèm theo nếu cấu hình
        if spec.get("with_to_trinh") and task.document_type != "TO_TRINH":
            doc_tt = (
                await session.execute(
                    select(Document).where(
                        Document.task_id == task.id,
                        Document.kind == "TO_TRINH",
                        Document.version == target_version,
                    )
                )
            ).scalar_one_or_none()
            if not doc_tt:
                doc_tt = Document(
                    id=f"doc-tt-{task.id}-{target_version.lower()}",
                    task_id=task.id,
                    kind="TO_TRINH",
                    version=target_version,
                    title=f"Tờ trình về việc ban hành {task.title}",
                    is_frozen=(task.workflow_state == "V2_FINALIZED"),
                )
                session.add(doc_tt)
                await session.flush()
                changed = True

            existing_tt_secs = (
                await session.execute(select(DocumentSection).where(DocumentSection.document_id == doc_tt.id))
            ).scalars().all()
            if len(existing_tt_secs) == 0:
                tt_templates = [
                    ("SEC_TT_I", "I. Sự cần thiết và căn cứ xây dựng văn bản", f"<p>Căn cứ chủ trương của Thành ủy, việc ban hành văn bản nhằm đáp ứng yêu cầu thực tiễn công tác chỉ đạo, điều hành của Đảng bộ Thành phố.</p>"),
                    ("SEC_TT_II", "II. Quá trình chuẩn bị và xây dựng dự thảo", "<p>Tổ soạn thảo đã xây dựng đề cương, phối hợp các phòng ban chuyên môn hoàn thiện dự thảo theo đúng quy trình.</p>"),
                    ("SEC_TT_III", "III. Bố cục và nội dung cơ bản của dự thảo văn bản", f"<p>Dự thảo gồm {len(created_secs)} phần chính, bảo đảm tính khả thi và thống nhất với các quy định hiện hành.</p>"),
                    ("SEC_TT_IV", "IV. Những vấn đề xin ý kiến và kiến nghị, đề xuất", "<p>Kính trình Thường trực, Ban Thường vụ Thành ủy xem xét, cho ý kiến chỉ đạo và ban hành văn bản.</p>"),
                ]
                for idx, (tt_code, tt_title, tt_html) in enumerate(tt_templates, start=1):
                    session.add(
                        DocumentSection(
                            id=f"sec-tt-{task.id}-{idx:02d}-{target_version.lower()}",
                            document_id=doc_tt.id,
                            code=tt_code,
                            title=tt_title,
                            order_index=idx,
                            assignee_user_id=task.lead_author_id,
                            content_html=tt_html,
                            version_no=1,
                        )
                    )
                changed = True

        # Seed góp ý & tiếp thu giải trình mẫu cho task-feedback-coll và task-comp-review
        if task.id == "task-feedback-coll" and created_secs:
            existing_cmts = (
                await session.execute(select(Comment).where(Comment.task_id == task.id))
            ).scalars().all()
            if len(existing_cmts) == 0:
                sec_target = created_secs[1] if len(created_secs) > 1 else created_secs[0]
                cmt = Comment(
                    id="cmt-fbcoll-01",
                    task_id=task.id,
                    section_id=sec_target.id,
                    author_id="user-tuan",
                    anchor_text="lắp đặt hệ thống quan trắc tự động tại 100% khu công nghiệp",
                    start_offset=0,
                    end_offset=60,
                    content="Đề nghị bổ sung lộ trình phân kỳ đầu tư hệ thống quan trắc để phù hợp cân đối ngân sách giai đoạn 2026 - 2028.",
                    status="OPEN",
                )
                session.add(cmt)
                await session.flush()
                session.add(
                    FeedbackItem(
                        id="fb-fbcoll-01",
                        task_id=task.id,
                        comment_id=cmt.id,
                        section_id=sec_target.id,
                        source_name="Đỗ Minh Tuấn",
                        source_unit="Sở Tài chính Hà Nội",
                        content=cmt.content,
                        anchor_text=cmt.anchor_text,
                        resolution="PENDING",
                    )
                )
                changed = True

        if task.id == "task-comp-review" and created_secs:
            existing_fbs = (
                await session.execute(select(FeedbackItem).where(FeedbackItem.task_id == task.id))
            ).scalars().all()
            if len(existing_fbs) == 0:
                sec_target = created_secs[1] if len(created_secs) > 1 else created_secs[0]
                session.add_all([
                    FeedbackItem(
                        id="fb-compreq-01",
                        task_id=task.id,
                        comment_id=None,
                        section_id=sec_target.id,
                        source_name="Đỗ Minh Tuấn",
                        source_unit="Sở Tài chính Hà Nội",
                        content="Đề nghị làm rõ ngưỡng phân cấp thẩm quyền mua sắm tài sản công giữa Văn phòng Thành ủy và các đơn vị dự toán trực thuộc.",
                        anchor_text="đúng tiêu chuẩn, định mức, thực hiện đấu thầu công khai",
                        resolution="ACCEPTED",
                        revised_text="đúng tiêu chuẩn, định mức, phân cấp rõ hạn mức phê duyệt và thực hiện đấu thầu công khai",
                        explanation="Đã tiếp thu và bổ sung quy định ngưỡng phân cấp phê duyệt dự toán mua sắm tại Mục II.",
                    ),
                    FeedbackItem(
                        id="fb-compreq-02",
                        task_id=task.id,
                        comment_id=None,
                        section_id=created_secs[0].id,
                        source_name="Chu Đình Hà",
                        source_unit="Phòng Tổng hợp",
                        content="Đề nghị thống nhất thuật ngữ 'đơn vị dự toán trực thuộc' xuyên suốt toàn bộ dự thảo.",
                        anchor_text="các đơn vị dự toán trực thuộc",
                        resolution="ACCEPTED",
                        explanation="Đã rà soát và chuẩn hóa thuật ngữ đồng bộ trong các đề mục.",
                    ),
                ])
                changed = True

    # Bổ sung SEC_PREAMBLE cho hồ sơ chủ đạo task-2026-kh-088 nếu chưa có
    doc_088 = (
        await session.execute(
            select(Document).where(
                Document.task_id == "task-2026-kh-088",
                Document.kind == "DU_THAO",
                Document.version == "V2",
            )
        )
    ).scalar_one_or_none()
    if doc_088:
        secs_088 = (
            await session.execute(select(DocumentSection).where(DocumentSection.document_id == doc_088.id))
        ).scalars().all()
        if secs_088 and not any(s.code == "SEC_PREAMBLE" for s in secs_088):
            pre_088 = DocumentSection(
                id="sec-088-00",
                document_id=doc_088.id,
                code="SEC_PREAMBLE",
                title="Lời mở đầu / Căn cứ ban hành",
                order_index=0,
                assignee_user_id="user-ha",
                content_html=(
                    "<p>Thực hiện Nghị quyết số 18-NQ/TU ngày 30/12/2022 của Thành ủy Hà Nội về chuyển đổi số, xây dựng thành phố Hà Nội thông minh đến năm 2025, định hướng đến năm 2030; "
                    "Thông báo số 125-TB/TU ngày 15/01/2026 của Ban Thường vụ Thành ủy và Quy định số 399-QĐ/TW về phân cấp thẩm quyền; "
                    "căn cứ tình hình thực tiễn tại 126 xã, phường trên địa bàn Thủ đô, Thành ủy Hà Nội ban hành Kế hoạch triển khai thực hiện như sau:</p>"
                ),
                version_no=1,
            )
            session.add(pre_088)
            session.add(SectionPermission(section_id=pre_088.id, user_id="user-ha", permission="EDIT"))
            changed = True

    # Khóa mẫu 1 đề mục (Mục III) trong Đề án CCHC (task-v1-drafting) đối với tài khoản chudinhha (user-ha)
    doc_cchc = (
        await session.execute(
            select(Document).where(
                Document.task_id == "task-v1-drafting",
                Document.kind == "DU_THAO",
                Document.version == "V1",
            )
        )
    ).scalar_one_or_none()
    if doc_cchc:
        sec_iii = (
            await session.execute(
                select(DocumentSection).where(
                    DocumentSection.document_id == doc_cchc.id,
                    DocumentSection.code == "SEC_III",
                )
            )
        ).scalar_one_or_none()
        if sec_iii:
            sp_ha = (
                await session.execute(
                    select(SectionPermission).where(
                        SectionPermission.section_id == sec_iii.id,
                        SectionPermission.user_id == "user-ha",
                    )
                )
            ).scalar_one_or_none()
            if sp_ha is None:
                session.add(
                    SectionPermission(
                        section_id=sec_iii.id,
                        user_id="user-ha",
                        permission="VIEW",
                    )
                )
                changed = True
            elif sp_ha.permission != "VIEW":
                sp_ha.permission = "VIEW"
                changed = True

    if changed:
        await session.commit()


async def seed():
    print("Khởi tạo cấu trúc bảng CSDL...")
    await init_db()

    async with AsyncSessionLocal() as session:
        # Kiểm tra nếu đã có task chủ đạo thì chỉ backfill nội dung cho các hồ sơ mẫu còn thiếu
        result = await session.execute(select(Task).where(Task.id == "task-2026-kh-088"))
        if result.scalar_one_or_none():
            await backfill_seed_tasks_content(session)
            print("CSDL đã có dữ liệu seed (đã kiểm tra backfill nội dung mẫu).")
            return

        print("1. Seed Departments...")
        dept_ld = Department(id="dept-ld", code="LANH_DAO_VPTU", name="Lãnh đạo Văn phòng Thành ủy", is_internal=True)
        dept_th = Department(id="dept-th", code="PHONG_TONG_HOP", name="Phòng Tổng hợp", is_internal=True)
        dept_kt = Department(id="dept-kt", code="PHONG_KINH_TE", name="Phòng Kinh tế", is_internal=True)
        dept_vx = Department(id="dept-vx", code="PHONG_VAN_XA", name="Phòng Văn hóa - Xã hội", is_internal=True)
        dept_cntt = Department(id="dept-cntt", code="TRUNG_TAM_CNTT", name="Trung tâm CNTT & Dữ liệu Đảng bộ", is_internal=True)
        dept_stc = Department(id="dept-stc", code="SO_TAI_CHINH", name="Sở Tài chính Hà Nội", is_internal=False)

        session.add_all([dept_ld, dept_th, dept_kt, dept_vx, dept_cntt, dept_stc])
        await session.flush()

        print("2. Seed 7 Users chuẩn tài khoản demo (mật khẩu Vptu@2026)...")
        pwd = hash_password("Vptu@2026")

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
        user_bao = User(
            id="user-bao", department_id="dept-cntt", username="hoangquocbao", password_hash=pwd,
            full_name="Hoàng Quốc Bảo", position_title="Quản trị viên Hệ thống", system_role="ADMIN"
        )
        user_tuan = User(
            id="user-tuan", department_id="dept-stc", username="stc_reviewer", password_hash=pwd,
            full_name="Đỗ Minh Tuấn", position_title="Đại diện Sở Tài chính", system_role="STAFF"
        )

        session.add_all([user_an, user_ha, user_nam, user_lan, user_bao, user_tuan])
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
            id="task-outline-locked", task_code="NV-2026-QDI-003",
            title="Quy định tiêu chuẩn chức danh cán bộ lãnh đạo, quản lý diện Ban Thường vụ Thành ủy quản lý",
            document_type="QUY_DINH", assignment_ref="Quyết định 399-QĐ/TW",
            orientation_text="Chuẩn hóa theo khung tiêu chuẩn chức danh của Trung ương.",
            leader_id="user-an", lead_author_id="user-lan",
            workflow_state="OUTLINE_LOCKED", pending_gate="NONE", is_baseline_locked=True,
            baseline_approved_at=datetime.utcnow()
        )
        # Hồ sơ 4: task-04 - V1_DRAFTING / NONE
        t4 = Task(
            id="task-v1-drafting", task_code="NV-2026-DA-004",
            title="Đề án cải cách hành chính trong các cơ quan Đảng, đoàn thể TP Hà Nội",
            document_type="DE_AN", assignment_ref="Thông báo 89-TB/VPTU",
            orientation_text="Giảm thiểu văn bản giấy, đẩy mạnh họp không giấy tờ.",
            leader_id="user-an", lead_author_id="user-ha",
            workflow_state="V1_DRAFTING", pending_gate="NONE", is_baseline_locked=True
        )
        # Hồ sơ 5: task-05 - FEEDBACK_COLLECTED / NONE
        t5 = Task(
            id="task-feedback-coll", task_code="NV-2026-CT-005",
            title="Chỉ thị tăng cường sự lãnh đạo của Đảng đối với công tác bảo vệ môi trường Thủ đô",
            document_type="CHI_THI", assignment_ref="Nghị quyết số 15-NQ/TW",
            orientation_text="Xử lý triệt để ô nhiễm không khí và các dòng sông nội đô.",
            leader_id="user-an", lead_author_id="user-nam",
            workflow_state="FEEDBACK_COLLECTED", pending_gate="NONE", is_baseline_locked=True
        )
        # Hồ sơ 6: task-06 - V2_REVISING / NONE
        t6 = Task(
            id="task-comp-review", task_code="NV-2026-QDI-006",
            title="Quy định quản lý tài chính, tài sản công tại các cơ quan khối Đảng TP Hà Nội",
            document_type="QUY_DINH", assignment_ref="Luật Quản lý tài sản công",
            orientation_text="Thực hành tiết kiệm, chống lãng phí, công khai minh bạch.",
            leader_id="user-an", lead_author_id="user-nam",
            workflow_state="V2_REVISING", pending_gate="NONE", is_baseline_locked=True,
            v2_synced_at=datetime.utcnow()
        )
        # Hồ sơ 7: task-07 - V2_FINALIZED / NONE (Kho lưu trữ)
        t7 = Task(
            id="task-v2-finalized", task_code="NV-2026-BC-007",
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

        print("8. Seed Comments...")
        c1 = Comment(
            id="cmt-088-01", task_id=task_088.id, section_id=sec3.id, author_id="user-tuan",
            anchor_text="45.000 tỷ đồng bao gồm mua sắm máy quét tài liệu mới cho toàn bộ các xã, phường",
            start_offset=40, end_offset=120,
            content="Đề nghị giảm dự toán xuống 42.500 tỷ đồng và tận dụng trang thiết bị hiện có tại các cơ sở, triệt để thực hành tiết kiệm.",
            status="OPEN"
        )
        session.add(c1)
        await session.flush()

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
        await backfill_seed_tasks_content(session)
        print(">>> Seed database thành công trọn vẹn 100%!")

if __name__ == "__main__":
    asyncio.run(seed())
