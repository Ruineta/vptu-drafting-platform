"""
Script sinh tập dữ liệu lớn (>50 hồ sơ dự thảo văn bản Thành ủy Hà Nội)
Đảm bảo mỗi người dùng có từ 20+ hồ sơ (người nhiều, người ít) để kiểm tra phân trang (Pagination).
Tác giả: Chu Đình Hà - MSSV 20225712
"""

import asyncio
import os
import sys
import io
from datetime import datetime, timedelta

if sys.platform == "win32":
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", errors="replace")

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from backend.app.core.database import AsyncSessionLocal
from backend.app.models.entities import Task, TaskMember, Document, DocumentSection
from sqlalchemy import select

TASKS_DATA = [
    {
        "code": "NV-2026-NQ-010",
        "title": "Nghị quyết của Thành ủy về phương hướng, nhiệm vụ phát triển Thủ đô Hà Nội đến năm 2030, tầm nhìn đến năm 2045",
        "doc_type": "NGHI_QUYET",
        "ref": "Nghị quyết số 15-NQ/TW của Bộ Chính trị",
        "orientation": "Phát triển Thủ đô Văn hiến - Văn minh - Hiện đại, trung tâm kinh tế - văn hóa hàng đầu cả nước.",
        "author": "user-ha", "members": ["user-nam", "user-tuan"],
        "state": "V1_DRAFTING", "gate": "NONE", "locked": True, "deadline_days": 45
    },
    {
        "code": "NV-2026-CT-011",
        "title": "Chỉ thị của Ban Thường vụ Thành ủy về tăng cường kỷ cương, kỷ luật và trách nhiệm giải quyết công việc",
        "doc_type": "CHI_THI",
        "ref": "Chỉ thị số 24-CT/TU ngày 07/08/2023 của Ban Thường vụ Thành ủy",
        "orientation": "Kiên quyết thay thế, điều chuyển cán bộ né tránh, đùn đẩy trách nhiệm.",
        "author": "user-ha", "members": ["user-lan"],
        "state": "FEEDBACK_COLLECTED", "gate": "NONE", "locked": True, "deadline_days": 15
    },
    {
        "code": "NV-2026-KH-012",
        "title": "Kế hoạch của Ban Chấp hành Đảng bộ Thành phố thực hiện Nghị quyết Trung ương về xây dựng, chỉnh đốn Đảng",
        "doc_type": "KE_HOACH",
        "ref": "Kết luận số 21-KL/TW của Hội nghị Trung ương 4 khóa XIII",
        "orientation": "Xây dựng Đảng bộ Thành phố trong sạch, vững mạnh tiêu biểu.",
        "author": "user-ha", "members": ["user-nam", "user-lan"],
        "state": "V2_REVISING", "gate": "COMPLIANCE_REVIEW", "locked": True, "deadline_days": 20
    },
    {
        "code": "NV-2026-DA-013",
        "title": "Đề án nâng cao chất lượng sinh hoạt chi bộ trong các cơ quan hành chính nhà nước giai đoạn 2026 - 2030",
        "doc_type": "DE_AN",
        "ref": "Hướng dẫn số 12-HD/BTCTW",
        "orientation": "Đổi mới nội dung sinh hoạt gắn với thực hiện nhiệm vụ chính trị cơ quan.",
        "author": "user-ha", "members": ["user-tuan"],
        "state": "OUTLINE_LOCKED", "gate": "NONE", "locked": True, "deadline_days": 60
    },
    {
        "code": "NV-2026-QD-014",
        "title": "Quy định của Thành ủy Hà Nội về phân cấp quản lý cán bộ và bổ nhiệm, giới thiệu cán bộ ứng cử",
        "doc_type": "QUY_DINH",
        "ref": "Quy định số 80-QĐ/TW của Bộ Chính trị",
        "orientation": "Phân công, phân cấp gắn với kiểm soát quyền lực chặt chẽ trong công tác cán bộ.",
        "author": "user-ha", "members": ["user-lan"],
        "state": "INITIAL", "gate": "OUTLINE_REVIEW", "locked": False, "deadline_days": 30
    },
    {
        "code": "NV-2026-QC-015",
        "title": "Quyết định ban hành Quy chế làm việc của Ban Chấp hành Đảng bộ thành phố Hà Nội khóa XVIII",
        "doc_type": "QUY_CHE",
        "ref": "Điều lệ Đảng Cộng sản Việt Nam",
        "orientation": "Thực hiện nghiêm nguyên tắc tập trung dân chủ, tập thể lãnh đạo, cá nhân phụ trách.",
        "author": "user-ha", "members": ["user-nam"],
        "state": "V2_REVISING", "gate": "READY_TO_SIGN", "locked": True, "deadline_days": 10
    },
    {
        "code": "NV-2026-TT-016",
        "title": "Thông tri của Ban Thường vụ Thành ủy về tổ chức Tết Nguyên đán năm 2027 trên địa bàn Thành phố",
        "doc_type": "THONG_TRI",
        "ref": "Chỉ thị của Ban Bí thư Trung ương Đảng",
        "orientation": "Tổ chức Tết vui tươi, lành mạnh, an toàn, tiết kiệm; chăm lo chu đáo cho các đối tượng chính sách.",
        "author": "user-ha", "members": ["user-tuan"],
        "state": "INITIAL", "gate": "NONE", "locked": False, "deadline_days": 90
    },
    {
        "code": "NV-2026-BC-017",
        "title": "Báo cáo sơ kết 03 năm thực hiện Nghị quyết số 09-NQ/TU về phát triển công nghiệp văn hóa Thủ đô",
        "doc_type": "BAO_CAO",
        "ref": "Nghị quyết số 09-NQ/TU ngày 22/02/2022 của Thành ủy",
        "orientation": "Đánh giá các mô hình không gian sáng tạo, di sản văn hóa gắn với kinh tế đêm.",
        "author": "user-ha", "members": ["user-lan", "user-nam"],
        "state": "V2_FINALIZED", "gate": "NONE", "locked": True, "deadline_days": None
    },
    {
        "code": "NV-2026-KH-018",
        "title": "Kế hoạch cải cách thủ tục hành chính nội bộ trong các cơ quan tham mưu, giúp việc Thành ủy",
        "doc_type": "KE_HOACH",
        "ref": "Kế hoạch số 118/KH-VPTU",
        "orientation": "Cắt giảm ít nhất 30% thời gian xử lý văn bản liên cơ quan.",
        "author": "user-ha", "members": ["user-tuan"],
        "state": "V1_DRAFTING", "gate": "NONE", "locked": True, "deadline_days": 40
    },
    {
        "code": "NV-2026-QD-019",
        "title": "Quy định về giám sát của Mặt trận Tổ quốc và các tổ chức chính trị - xã hội đối với cán bộ, đảng viên",
        "doc_type": "QUY_DINH",
        "ref": "Quy định số 124-QĐ/TW của Ban Bí thư",
        "orientation": "Phát huy vai trò nhân dân trong giám sát việc tu dưỡng đạo đức, lối sống của cán bộ.",
        "author": "user-ha", "members": ["user-lan"],
        "state": "FEEDBACK_COLLECTED", "gate": "NONE", "locked": True, "deadline_days": 25
    },
    {
        "code": "NV-2026-DA-020",
        "title": "Đề án chuyển đổi số công tác văn thư, lưu trữ và bảo mật hồ sơ tài liệu cơ quan Thành ủy",
        "doc_type": "DE_AN",
        "ref": "Quyết định số 27/QĐ-VPTW",
        "orientation": "Số hóa 100% tài liệu lưu trữ vĩnh viễn, ứng dụng chữ ký số chuyên dùng Đảng - Nhà nước.",
        "author": "user-ha", "members": ["user-nam"],
        "state": "V2_REVISING", "gate": "NONE", "locked": True, "deadline_days": 18
    },
    {
        "code": "NV-2026-CT-021",
        "title": "Chỉ thị về tiếp tục tăng cường sự lãnh đạo của Đảng đối với công tác bảo đảm an ninh kinh tế Thủ đô",
        "doc_type": "CHI_THI",
        "ref": "Chỉ thị số 12-CT/TW của Bộ Chính trị",
        "orientation": "Chủ động phòng ngừa vi phạm trong đấu thầu, quản lý đất đai và tài chính ngân sách.",
        "author": "user-ha", "members": ["user-tuan"],
        "state": "OUTLINE_LOCKED", "gate": "NONE", "locked": True, "deadline_days": 50
    },
    {
        "code": "NV-2026-KH-022",
        "title": "Kế hoạch đào tạo, bồi dưỡng cán bộ lãnh đạo diện Ban Thường vụ Thành ủy quản lý năm 2026 - 2027",
        "doc_type": "KE_HOACH",
        "ref": "Kế hoạch số 45-KH/TU của Ban Thường vụ Thành ủy",
        "orientation": "Bồi dưỡng kỹ năng lãnh đạo trong kỷ nguyên số và quản trị rủi ro công cộng.",
        "author": "user-ha", "members": ["user-lan"],
        "state": "INITIAL", "gate": "OUTLINE_REVIEW", "locked": False, "deadline_days": 35
    },
    {
        "code": "NV-2026-BC-023",
        "title": "Báo cáo đánh giá giữa nhiệm kỳ thực hiện các chương trình công tác toàn khóa của Thành ủy Hà Nội",
        "doc_type": "BAO_CAO",
        "ref": "Nghị quyết Đại hội Đảng bộ TP lần thứ XVII",
        "orientation": "Rà soát 10 chương trình công tác trọng tâm, chỉ rõ các chỉ tiêu khó đạt để tập trung chỉ đạo.",
        "author": "user-ha", "members": ["user-nam", "user-lan"],
        "state": "V2_FINALIZED", "gate": "NONE", "locked": True, "deadline_days": None
    },
    {
        "code": "NV-2026-NQ-024",
        "title": "Nghị quyết về phát triển khoa học công nghệ, đổi mới sáng tạo và chuyển đổi xanh trên địa bàn Hà Nội",
        "doc_type": "NGHI_QUYET",
        "ref": "Nghị quyết số 52-NQ/TW của Bộ Chính trị",
        "orientation": "Xây dựng Khu công nghệ cao Hòa Lạc thành trung tâm nghiên cứu và khởi nghiệp sáng tạo tầm khu vực.",
        "author": "user-ha", "members": ["user-tuan"],
        "state": "V1_DRAFTING", "gate": "V1_RELEASE_REVIEW", "locked": True, "deadline_days": 28
    },
    {
        "code": "NV-2026-QC-025",
        "title": "Quy chế phối hợp công tác giữa Ban cán sự Đảng UBND Thành phố và Thường trực Thành ủy Hà Nội",
        "doc_type": "QUY_CHE",
        "ref": "Quy chế làm việc của Thành ủy số 05-QC/TU",
        "orientation": "Quy định rõ thời hạn xin ý kiến và trách nhiệm giải trình của UBND thành phố.",
        "author": "user-ha", "members": ["user-nam"],
        "state": "V2_REVISING", "gate": "COMPLIANCE_REVIEW", "locked": True, "deadline_days": 12
    },
    {
        "code": "NV-2026-QD-026",
        "title": "Quyết định thành lập Ban Chỉ đạo xây dựng Đề án sắp xếp tổ chức bộ máy các cơ quan chuyên trách Thành ủy",
        "doc_type": "QUYET_DINH",
        "ref": "Nghị quyết số 18-NQ/TW Trung ương 6 khóa XII",
        "orientation": "Sắp xếp theo hướng tinh gọn, hiệu lực, hiệu quả, giảm cấp phó.",
        "author": "user-ha", "members": ["user-lan"],
        "state": "V2_FINALIZED", "gate": "NONE", "locked": True, "deadline_days": None
    },
    {
        "code": "NV-2026-CT-027",
        "title": "Chỉ thị tăng cường công tác phòng cháy, chữa cháy và cứu nạn, cứu hộ tại các khu dân cư cao tầng",
        "doc_type": "CHI_THI",
        "ref": "Chỉ thị số 47-CT/TW của Ban Bí thư",
        "orientation": "Gắn trách nhiệm của người đứng đầu cấp ủy, chính quyền địa bàn nếu để xảy ra cháy lớn.",
        "author": "user-ha", "members": ["user-nam", "user-tuan"],
        "state": "INITIAL", "gate": "NONE", "locked": False, "deadline_days": 60
    },

    # --- NHÓM CỦA CHUYÊN VIÊN LÊ VĂN NAM (user-nam) CHỦ TRÌ ---
    {
        "code": "NV-2026-KH-028",
        "title": "Kế hoạch phục hồi và phát triển kinh tế ban đêm tại 5 quận trung tâm thành phố Hà Nội",
        "doc_type": "KE_HOACH",
        "ref": "Đề án phát triển kinh tế ban đêm của Thủ tướng Chính phủ",
        "orientation": "Mở rộng thí điểm các tuyến phố đi bộ, phát triển dịch vụ ẩm thực, văn hóa nghệ thuật đêm.",
        "author": "user-nam", "members": ["user-ha", "user-tuan"],
        "state": "V1_DRAFTING", "gate": "NONE", "locked": True, "deadline_days": 30
    },
    {
        "code": "NV-2026-DA-029",
        "title": "Đề án cơ cấu lại ngân sách và quản lý nợ chính quyền địa phương giai đoạn 2026 - 2030",
        "doc_type": "DE_AN",
        "ref": "Luật Ngân sách nhà nước",
        "orientation": "Bảo đảm cân đối ngân sách vững chắc, ưu tiên chi đầu tư phát triển hạ tầng khung.",
        "author": "user-nam", "members": ["user-tuan"],
        "state": "FEEDBACK_COLLECTED", "gate": "NONE", "locked": True, "deadline_days": 20
    },
    {
        "code": "NV-2026-QD-030",
        "title": "Quy định tiêu chí phân bổ vốn đầu tư công trung hạn các dự án liên kết vùng Thủ đô",
        "doc_type": "QUY_DINH",
        "ref": "Luật Đầu tư công và Nghị quyết của HĐND thành phố",
        "orientation": "Ưu tiên tuyến vành đai 4, cầu vượt sông Hồng và hạ tầng kết nối các tỉnh lân cận.",
        "author": "user-nam", "members": ["user-ha"],
        "state": "OUTLINE_LOCKED", "gate": "NONE", "locked": True, "deadline_days": 40
    },
    {
        "code": "NV-2026-NQ-031",
        "title": "Nghị quyết của Thành ủy về thu hút nguồn lực FDI công nghệ cao và bán dẫn vào Hà Nội",
        "doc_type": "NGHI_QUYET",
        "ref": "Nghị quyết số 50-NQ/TW của Bộ Chính trị",
        "orientation": "Thu hút các tập đoàn công nghệ toàn cầu, chuẩn bị sẵn sàng quỹ đất sạch và hạ tầng điện lực.",
        "author": "user-nam", "members": ["user-tuan", "user-ha"],
        "state": "V2_REVISING", "gate": "COMPLIANCE_REVIEW", "locked": True, "deadline_days": 15
    },
    {
        "code": "NV-2026-BC-032",
        "title": "Báo cáo tình hình giải ngân kế hoạch vốn đầu tư công và tiến độ các công trình trọng điểm quý II/2026",
        "doc_type": "BAO_CAO",
        "ref": "Báo cáo số 88/BC-UBND",
        "orientation": "Làm rõ nguyên nhân chậm giải phóng mặt bằng, xử lý nghiêm các chủ đầu tư yếu kém.",
        "author": "user-nam", "members": ["user-ha"],
        "state": "V2_FINALIZED", "gate": "NONE", "locked": True, "deadline_days": None
    },
    {
        "code": "NV-2026-CT-033",
        "title": "Chỉ thị về đẩy mạnh giải phóng mặt bằng đường Vành đai 4 - Vùng Thủ đô đoạn qua Hà Nội",
        "doc_type": "CHI_THI",
        "ref": "Nghị quyết số 56/2022/QH15 của Quốc hội",
        "orientation": "Cả hệ thống chính trị vào cuộc, bảo đảm tái định cư tốt nhất cho người dân.",
        "author": "user-nam", "members": ["user-tuan"],
        "state": "INITIAL", "gate": "OUTLINE_REVIEW", "locked": False, "deadline_days": 25
    },
    {
        "code": "NV-2026-KH-034",
        "title": "Kế hoạch xúc tiến thương mại, du lịch và quảng bá sản phẩm OCOP Thủ đô năm 2026",
        "doc_type": "KE_HOACH",
        "ref": "Kế hoạch số 202/KH-UBND",
        "orientation": "Kết nối chuỗi cung ứng nông sản an toàn vào hệ thống siêu thị và thị trường quốc tế.",
        "author": "user-nam", "members": ["user-lan"],
        "state": "V1_DRAFTING", "gate": "NONE", "locked": True, "deadline_days": 35
    },
    {
        "code": "NV-2026-QD-035",
        "title": "Quyết định phê duyệt danh mục các khu công nghiệp sinh thái giai đoạn 2026 - 2030",
        "doc_type": "QUYET_DINH",
        "ref": "Quy hoạch phát triển công nghiệp thành phố",
        "orientation": "Không chấp thuận dự án công nghệ lạc hậu, nguy cơ gây ô nhiễm nguồn nước.",
        "author": "user-nam", "members": ["user-tuan"],
        "state": "V2_REVISING", "gate": "READY_TO_SIGN", "locked": True, "deadline_days": 10
    },
    {
        "code": "NV-2026-QC-036",
        "title": "Quy chế quản lý và sử dụng Quỹ hỗ trợ sáng tạo khoa học kỹ thuật Hà Nội",
        "doc_type": "QUY_CHE",
        "ref": "Nghị quyết HĐND Thành phố",
        "orientation": "Tạo điều kiện tối đa cho các nhà khoa học trẻ và sáng kiến cải tiến kỹ thuật công vụ.",
        "author": "user-nam", "members": ["user-ha"],
        "state": "INITIAL", "gate": "NONE", "locked": False, "deadline_days": 50
    },
    {
        "code": "NV-2026-TT-037",
        "title": "Thông tri về phối hợp kiểm soát giá cả hàng hóa, bảo đảm cung ứng dịch vụ thiết yếu",
        "doc_type": "THONG_TRI",
        "ref": "Chỉ thị của Thủ tướng Chính phủ về bình ổn giá",
        "orientation": "Chủ động phương án điều tiết thị trường, ngăn chặn hành vi đầu cơ găm hàng tăng giá.",
        "author": "user-nam", "members": ["user-tuan"],
        "state": "FEEDBACK_COLLECTED", "gate": "NONE", "locked": True, "deadline_days": 14
    },
    {
        "code": "NV-2026-DA-038",
        "title": "Đề án phát triển mạng lưới logistics thông minh và trung tâm trung chuyển hàng hóa quốc tế",
        "doc_type": "DE_AN",
        "ref": "Quy hoạch tổng thể logistics vùng Thủ đô",
        "orientation": "Hình thành cảng cạn ICD và các trung tâm logistics quy mô lớn tại Gia Lâm, Sóc Sơn.",
        "author": "user-nam", "members": ["user-ha", "user-tuan"],
        "state": "OUTLINE_LOCKED", "gate": "NONE", "locked": True, "deadline_days": 45
    },
    {
        "code": "NV-2026-BC-039",
        "title": "Báo cáo sơ kết 02 năm thực hiện cơ chế tự chủ tài chính tại các đơn vị sự nghiệp công lập khối Đảng",
        "doc_type": "BAO_CAO",
        "ref": "Nghị định số 60/2021/NĐ-CP",
        "orientation": "Đánh giá việc nâng mức độ tự bảo đảm chi thường xuyên và chế độ đãi ngộ viên chức.",
        "author": "user-nam", "members": ["user-lan"],
        "state": "V2_FINALIZED", "gate": "NONE", "locked": True, "deadline_days": None
    },
    {
        "code": "NV-2026-NQ-040",
        "title": "Nghị quyết của Ban Thường vụ Thành ủy về bảo tồn làng nghề truyền thống gắn với du lịch sinh thái",
        "doc_type": "NGHI_QUYET",
        "ref": "Chương trình số 04-CTr/TU của Thành ủy",
        "orientation": "Bảo tồn thương hiệu gốm Bát Tràng, lụa Vạn Phúc, khảm trai Chuyên Mỹ.",
        "author": "user-nam", "members": ["user-lan"],
        "state": "V1_DRAFTING", "gate": "NONE", "locked": True, "deadline_days": 28
    },
    {
        "code": "NV-2026-KH-041",
        "title": "Kế hoạch kiểm tra việc chấp hành định mức khoán chi hành chính tại các ban Thành ủy năm 2026",
        "doc_type": "KE_HOACH",
        "ref": "Quy định số 399-QĐ/TW",
        "orientation": "Thực hành tiết kiệm triệt để kinh phí hội nghị, khánh tiết, đi công tác nước ngoài.",
        "author": "user-nam", "members": ["user-tuan"],
        "state": "INITIAL", "gate": "NONE", "locked": False, "deadline_days": 60
    },
    {
        "code": "NV-2026-QD-042",
        "title": "Quyết định ban hành tiêu chuẩn định mức xe ô tô chuyên dùng phục vụ công tác khối Đảng, đoàn thể",
        "doc_type": "QUYET_DINH",
        "ref": "Nghị định số 72/2023/NĐ-CP",
        "orientation": "Sắp xếp, quản lý tập trung xe công vụ, không mua sắm vượt tiêu chuẩn.",
        "author": "user-nam", "members": ["user-ha"],
        "state": "V2_FINALIZED", "gate": "NONE", "locked": True, "deadline_days": None
    },

    # --- NHÓM CỦA CHUYÊN VIÊN PHẠM THU LAN (user-lan) CHỦ TRÌ ---
    {
        "code": "NV-2026-KH-043",
        "title": "Kế hoạch tổ chức các hoạt động kỷ niệm 72 năm Ngày Giải phóng Thủ đô (10/10/1954 - 10/10/2026)",
        "doc_type": "KE_HOACH",
        "ref": "Thông báo kết luận số 55-TB/TU của Thường trực Thành ủy",
        "orientation": "Tổ chức trang trọng, ý nghĩa, khơi dậy niềm tự hào và tình yêu Hà Nội trong các tầng lớp nhân dân.",
        "author": "user-lan", "members": ["user-ha", "user-nam"],
        "state": "V1_DRAFTING", "gate": "NONE", "locked": True, "deadline_days": 40
    },
    {
        "code": "NV-2026-CT-044",
        "title": "Chỉ thị của Ban Thường vụ Thành ủy về xây dựng người Hà Nội thanh lịch, văn minh thời kỳ mới",
        "doc_type": "CHI_THI",
        "ref": "Nghị quyết số 09-NQ/TU",
        "orientation": "Hình thành hệ giá trị chuẩn mực văn hóa ứng xử nơi công cộng, cơ quan công quyền.",
        "author": "user-lan", "members": ["user-ha"],
        "state": "FEEDBACK_COLLECTED", "gate": "NONE", "locked": True, "deadline_days": 20
    },
    {
        "code": "NV-2026-DA-045",
        "title": "Đề án nâng cao chất lượng giáo dục toàn diện và đổi mới phương pháp giảng dạy tại các trường công lập",
        "doc_type": "DE_AN",
        "ref": "Nghị quyết số 29-NQ/TW về đổi mới căn bản, toàn diện giáo dục",
        "orientation": "Đầu tư xây dựng trường chuẩn quốc gia, phổ cập tiếng Anh và kỹ năng số cho học sinh.",
        "author": "user-lan", "members": ["user-nam"],
        "state": "OUTLINE_LOCKED", "gate": "NONE", "locked": True, "deadline_days": 45
    },
    {
        "code": "NV-2026-QD-046",
        "title": "Quy định tiêu chí công nhận danh hiệu Thôn, Làng, Tổ dân phố văn hóa kiểu mẫu Thủ đô",
        "doc_type": "QUY_DINH",
        "ref": "Quyết định của Thủ tướng Chính phủ",
        "orientation": "Thực chất, không chạy theo thành tích, gắn với nếp sống văn minh và giữ gìn vệ sinh môi trường.",
        "author": "user-lan", "members": ["user-ha"],
        "state": "V2_REVISING", "gate": "COMPLIANCE_REVIEW", "locked": True, "deadline_days": 15
    },
    {
        "code": "NV-2026-BC-047",
        "title": "Báo cáo công tác y tế dự phòng và kiểm soát an toàn thực phẩm trên địa bàn thành phố năm 2026",
        "doc_type": "BAO_CAO",
        "ref": "Báo cáo Sở Y tế Hà Nội",
        "orientation": "Kiểm soát chặt chẽ bếp ăn tập thể trường học và các cơ sở kinh doanh dịch vụ ăn uống.",
        "author": "user-lan", "members": ["user-nam"],
        "state": "V2_FINALIZED", "gate": "NONE", "locked": True, "deadline_days": None
    },
    {
        "code": "NV-2026-NQ-048",
        "title": "Nghị quyết của Thành ủy về chiến lược phát triển mạng lưới an sinh xã hội bao trùm và bền vững",
        "doc_type": "NGHI_QUYET",
        "ref": "Nghị quyết số 42-NQ/TW Trung ương 8 khóa XIII",
        "orientation": "Bảo đảm người dân tiếp cận bình đẳng dịch vụ y tế, bảo hiểm và nhà ở xã hội.",
        "author": "user-lan", "members": ["user-tuan", "user-ha"],
        "state": "INITIAL", "gate": "OUTLINE_REVIEW", "locked": False, "deadline_days": 35
    },
    {
        "code": "NV-2026-QC-049",
        "title": "Quy chế xét tặng Giải thưởng Văn học - Nghệ thuật Thủ đô định kỳ 5 năm",
        "doc_type": "QUY_CHE",
        "ref": "Nghị quyết HĐND thành phố",
        "orientation": "Tôn vinh các tác phẩm xuất sắc phản ánh chiều sâu lịch sử, con người và khát vọng vươn lên của Thủ đô.",
        "author": "user-lan", "members": ["user-ha"],
        "state": "V1_DRAFTING", "gate": "NONE", "locked": True, "deadline_days": 30
    },
    {
        "code": "NV-2026-KH-050",
        "title": "Kế hoạch bảo tồn và phát huy giá trị di sản văn hóa phi vật thể ca trù và hát chèo truyền thống",
        "doc_type": "KE_HOACH",
        "ref": "Công ước UNESCO và Luật Di sản văn hóa",
        "orientation": "Hỗ trợ truyền dạy nghệ nhân dân gian tại các câu lạc bộ ngoại thành.",
        "author": "user-lan", "members": ["user-nam"],
        "state": "FEEDBACK_COLLECTED", "gate": "NONE", "locked": True, "deadline_days": 18
    },
    {
        "code": "NV-2026-TT-051",
        "title": "Thông tri về phối hợp phòng chống bạo lực gia đình và bảo vệ chăm sóc trẻ em có hoàn cảnh đặc biệt",
        "doc_type": "THONG_TRI",
        "ref": "Luật Trẻ em và Chỉ thị của Thành ủy",
        "orientation": "Phát huy mạng lưới cộng tác viên cơ sở, can thiệp kịp thời các vụ việc bạo hành trẻ em.",
        "author": "user-lan", "members": ["user-ha"],
        "state": "V2_REVISING", "gate": "READY_TO_SIGN", "locked": True, "deadline_days": 8
    },
    {
        "code": "NV-2026-DA-052",
        "title": "Đề án nâng cấp các trạm y tế xã, phường thành trung tâm chăm sóc sức khỏe ban đầu đạt chuẩn quốc gia",
        "doc_type": "DE_AN",
        "ref": "Chỉ thị số 25-CT/TW của Ban Bí thư",
        "orientation": "Đầu tư trang thiết bị và bác sĩ cơ hữu khám chữa bệnh bảo hiểm y tế tại tuyến cơ sở.",
        "author": "user-lan", "members": ["user-tuan", "user-nam"],
        "state": "INITIAL", "gate": "NONE", "locked": False, "deadline_days": 60
    },
    {
        "code": "NV-2026-BC-053",
        "title": "Báo cáo tổng kết 05 năm phong trào Toàn dân đoàn kết xây dựng đời sống văn hóa khu dân cư",
        "doc_type": "BAO_CAO",
        "ref": "Báo cáo liên ngành Văn hóa - Mặt trận Tổ quốc",
        "orientation": "Nhân rộng các mô hình tổ dân phố không rác, ngõ phố bích họa và nếp sống văn minh.",
        "author": "user-lan", "members": ["user-ha"],
        "state": "V2_FINALIZED", "gate": "NONE", "locked": True, "deadline_days": None
    },
    {
        "code": "NV-2026-QD-054",
        "title": "Quyết định công nhận các di tích lịch sử - văn hóa cấp thành phố đợt 1 năm 2026",
        "doc_type": "QUYET_DINH",
        "ref": "Hồ sơ khoa học xếp hạng di tích",
        "orientation": "Khoanh vùng bảo vệ nghiêm ngặt, gắn biển và xây dựng phương án tu bổ chống xuống cấp.",
        "author": "user-lan", "members": ["user-ha"],
        "state": "V2_FINALIZED", "gate": "NONE", "locked": True, "deadline_days": None
    },
    {
        "code": "NV-2026-CT-055",
        "title": "Chỉ thị về đẩy mạnh ứng dụng công nghệ thông tin và chuyển đổi số trong các trường đại học Thủ đô",
        "doc_type": "CHI_THI",
        "ref": "Nghị quyết của Thành ủy",
        "orientation": "Khuyến khích hợp tác giữa đại học và doanh nghiệp trong nghiên cứu và thương mại hóa sản phẩm.",
        "author": "user-lan", "members": ["user-tuan"],
        "state": "OUTLINE_LOCKED", "gate": "NONE", "locked": True, "deadline_days": 45
    }
]

async def seed_large():
    print("=" * 60)
    print(" BẮT ĐẦU SINH TẬP DỮ LIỆU LỚN (>50 HỒ SƠ DỰ THẢO VĂN BẢN) ")
    print("=" * 60)

    async with AsyncSessionLocal() as session:
        # Kiểm tra xem các task này đã tồn tại chưa
        existing_codes_res = await session.execute(select(Task.task_code))
        existing_codes = set(existing_codes_res.scalars().all())

        added_tasks = 0
        added_members = 0
        added_docs = 0

        for t_info in TASKS_DATA:
            code = t_info["code"]
            if code in existing_codes:
                continue

            deadline = None
            if t_info["deadline_days"]:
                deadline = datetime.utcnow() + timedelta(days=t_info["deadline_days"])

            task_id = f"task-{code.lower()}"
            task = Task(
                id=task_id,
                task_code=code,
                title=t_info["title"],
                document_type=t_info["doc_type"],
                assignment_ref=t_info["ref"],
                orientation_text=t_info["orientation"],
                leader_id="user-an",  # Lãnh đạo phụ trách
                lead_author_id=t_info["author"],
                workflow_state=t_info["state"],
                pending_gate=t_info["gate"],
                is_baseline_locked=t_info["locked"],
                baseline_approved_at=datetime.utcnow() - timedelta(days=20) if t_info["locked"] else None,
                v2_synced_at=datetime.utcnow() - timedelta(days=5) if t_info["state"] in ("V2_REVISING", "V2_FINALIZED") else None,
                deadline=deadline,
                created_at=datetime.utcnow() - timedelta(days=30),
                updated_at=datetime.utcnow() - timedelta(hours=added_tasks)
            )
            session.add(task)
            added_tasks += 1

            # Thêm TaskMember cho lead author
            m_lead = TaskMember(task_id=task.id, user_id=t_info["author"], task_role="LEAD_AUTHOR")
            session.add(m_lead)
            added_members += 1

            # Thêm các thành viên phối hợp / phản biện
            for m_uid in t_info.get("members", []):
                role = "REVIEWER" if m_uid == "user-tuan" else "COLLABORATOR"
                m_sub = TaskMember(task_id=task.id, user_id=m_uid, task_role=role)
                session.add(m_sub)
                added_members += 1

            # Tạo ít nhất 1 Document cho Task
            doc_id = f"doc-{task_id}-v1"
            doc = Document(
                id=doc_id,
                task_id=task.id,
                kind="DU_THAO",
                version="V1" if t_info["state"] in ("INITIAL", "OUTLINE_LOCKED", "V1_DRAFTING", "FEEDBACK_COLLECTED") else "V2",
                title=t_info["title"],
                is_frozen=t_info["state"] in ("FEEDBACK_COLLECTED", "V2_FINALIZED")
            )
            session.add(doc)
            added_docs += 1

            # Tạo 3 Section cơ bản cho văn bản
            for sec_idx, sec_name in enumerate(["I. Căn cứ và sự cần thiết", "II. Mục tiêu, yêu cầu và chỉ tiêu", "III. Nhiệm vụ, giải pháp trọng tâm và tổ chức thực hiện"], 1):
                sec = DocumentSection(
                    id=f"sec-{task_id}-{sec_idx}",
                    document_id=doc_id,
                    code=f"SEC_{sec_idx}",
                    title=sec_name,
                    description=f"Nội dung phần {sec_idx}",
                    order_index=sec_idx,
                    assignee_user_id=t_info["author"],
                    content_html=f"<p>Nội dung chi tiết phần {sec_name} của văn bản {code}. Các cơ quan, đơn vị liên quan có trách nhiệm phối hợp thực hiện theo đúng định hướng chỉ đạo.</p>",
                    version_no=1
                )
                session.add(sec)

        await session.commit()
        print(f"Đã thêm thành công {added_tasks} Tasks mới!")
        print(f"Đã thêm thành công {added_members} TaskMember phân quyền!")
        print(f"Đã tạo {added_docs} Documents và các Sections tương ứng!")

if __name__ == "__main__":
    asyncio.run(seed_large())
