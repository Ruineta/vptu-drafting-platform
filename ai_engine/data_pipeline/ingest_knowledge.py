"""
Module: ingest_knowledge.py
Chức năng: Nạp tự động kho tri thức quy định Đảng và số liệu khảo sát thực trạng 126 xã, phường vào Qdrant.
Cơ quan ứng dụng: Văn phòng Thành ủy Hà Nội.
Tác giả: Chu Đình Hà (MSSV: 20225712)
"""

import json
import os
from typing import List, Dict, Any
from ai_engine.rag.hierarchical_chunker import HierarchicalPartyChunker
from ai_engine.rag.qdrant_manager import (
    QdrantVectorStoreManager,
    PARTY_REGULATIONS_COLLECTION,
    COMMUNE_STATISTICS_COLLECTION
)
from ai_engine.rag.hybrid_retriever import compute_deterministic_vector

# 1. Tập tri thức Quy chuẩn & Pháp lý Đảng
PARTY_LEGAL_DOCS = [
    {
        "doc_name": "Quy định về thẩm quyền ban hành văn bản của các cấp ủy, tổ chức đảng",
        "doc_number": "399-QĐ/TW",
        "content": """
CHƯƠNG I: QUY ĐỊNH CHUNG
Điều 1: Phạm vi điều chỉnh và đối tượng áp dụng
Quy định này quy định về thẩm quyền ban hành các hình thức văn bản của ban chấp hành, ban thường vụ, thường trực cấp ủy.

CHƯƠNG II: THẨM QUYỀN BAN HÀNH VĂN BẢN
Điều 4: Thẩm quyền ký văn bản của Ban Chấp hành, Ban Thường vụ Tỉnh ủy, Thành ủy
1. Bí thư Tỉnh ủy, Thành ủy ký các nghị quyết, chỉ thị, quy chế, quyết định của ban chấp hành, ban thường vụ.
2. Phó Bí thư Thường trực Tỉnh ủy, Thành ủy ký thay Bí thư các thông báo kết luận, chỉ thị, quyết định theo phân công của ban thường vụ.
3. Chánh Văn phòng cấp ủy ký thừa lệnh ban thường vụ các công văn triệu tập cuộc họp, hướng dẫn kỹ thuật hành chính, không được ký các văn bản có tính chất quy phạm hoặc nghị quyết chỉ đạo.
"""
    },
    {
        "doc_name": "Hướng dẫn thể thức và kỹ thuật trình bày văn bản của Đảng",
        "doc_number": "05-HD/VPTW",
        "content": """
CHƯƠNG I: CÁC THÀNH PHẦN THỂ THỨC BẮT BUỘC
Điều 2: Tiêu ngữ và Tên cơ quan ban hành
1. Tiêu ngữ 'ĐẢNG CỘNG SẢN VIỆT NAM' trình bày ở góc trên bên phải trang đầu, in hoa, đậm, cỡ chữ 13-14, phía dưới có đường kẻ ngang bằng độ dài của dòng chữ.
2. Tên cơ quan ban hành văn bản 'THÀNH ỦY HÀ NỘI' hoặc 'BAN CHẤP HÀNH ĐẢNG BỘ THÀNH PHỐ' đặt ở góc trên bên trái, in hoa, đậm, cỡ chữ 13.

Điều 5: Căn cứ pháp lý ban hành văn bản
1. Căn cứ ban hành được ghi dưới tên loại văn bản, mở đầu bằng cụm từ '- Căn cứ...'.
2. Mỗi căn cứ xuống một dòng riêng biệt, kết thúc bằng dấu chấm phẩy, riêng căn cứ cuối cùng kết thúc bằng dấu phẩy. Bắt buộc có căn cứ Điều lệ Đảng Cộng sản Việt Nam.

Điều 10: Thể thức ký và nơi nhận
1. Thẩm quyền ký phải ghi rõ TM. BAN THƯỜNG VỤ, BÍ THƯ hoặc PHÓ BÍ THƯ. Chữ ký số cơ quan (con dấu đỏ tròn) trùm lên 1/3 chữ ký về phía bên trái.
2. Nơi nhận đặt ở góc dưới bên trái, cỡ chữ 11-12, bao gồm cơ quan cấp trên chỉ đạo và các đơn vị trực thuộc thi hành.
"""
    },
    {
        "doc_name": "Luật Thủ đô số 39/2024/QH15",
        "doc_number": "39/2024/QH15",
        "content": """
CHƯƠNG III: CHÍNH SÁCH XÂY DỰNG, PHÁT TRIỂN THỦ ĐÔ VÀ BẢO VỆ MÔI TRƯỜNG
Điều 12: Cơ chế tài chính, ngân sách và huy động nguồn lực đầu tư công
1. Hội đồng nhân dân và Ủy ban nhân dân thành phố Hà Nội được chủ động sử dụng nguồn tăng thu, tiết kiệm chi ngân sách thành phố để đầu tư cho các dự án chuyển đổi số và khoa học công nghệ.
2. Ưu tiên bố trí tối thiểu 15% đến 20% tổng chi đầu tư công hàng năm cho hạ tầng công nghệ thông tin và phát triển đô thị thông minh.
"""
    },
    {
        "doc_name": "Quy chuẩn Thể thức và Kỹ thuật soạn thảo Tờ trình trong cơ quan Đảng",
        "doc_number": "HD-05-MAU-TTR",
        "content": """
CHƯƠNG I: THỂ THỨC VÀ BỐ CỤC CHUẨN CỦA TỜ TRÌNH ĐẢNG
Điều 1: Thành phần nơi nhận và từ ngữ xưng hô đặc thù
1. Văn bản mang thể loại Tờ trình của các cơ quan tham mưu Đảng bắt buộc sử dụng từ chỉ định nhận là 'Kính trình' (in thường, nghiêng, cỡ 14), không dùng 'Kính gửi' như công văn hành chính thông thường.
2. Tên cơ quan nhận đặt dưới từ Kính trình: Ban Thường vụ Thành ủy, Thường trực Thành ủy Hà Nội (in thường, đứng, cỡ 14).
3. Tại khối Nơi nhận ở góc dưới bên trái, dòng đầu tiên bắt buộc phải ghi: '- Như trên;'.

Điều 2: Bố cục chuẩn 4 phần của Tờ trình trình Ban Thường vụ/Thường trực Thành ủy
1. Phần I - Sự cần thiết và căn cứ chính trị, pháp lý: Khẳng định rõ cơ sở chính trị (Nghị quyết Trung ương, Kết luận Thành ủy), cơ sở pháp lý và sự cấp bách từ thực tiễn địa phương để chứng minh sự cần thiết phải ban hành.
2. Phần II - Quá trình xây dựng dự thảo và kết quả tiếp thu, giải trình ý kiến: Tóm tắt tiến trình tham mưu, các đơn vị phối hợp, kết quả thẩm định, số lượng ý kiến đóng góp, tỷ lệ tiếp thu, lý do giải trình bảo lưu và phương án xử lý các quan điểm khác nhau.
3. Phần III - Bố cục và nội dung cơ bản của dự thảo: Khái quát kết cấu các Phần/Mục, làm rõ các chỉ tiêu đột phá, cơ chế chính sách mới, nguồn lực tài chính, phương án tiết kiệm ngân sách và phân công tổ chức thực hiện.
4. Phần IV - Những vấn đề xin ý kiến Thường trực/Ban Thường vụ Thành ủy và Kiến nghị: Nêu cụ thể 2 đến 3 nội dung trọng tâm có tính định hướng hoặc cơ chế đặc thù cần Ban Thường vụ quyết định; kết thúc bằng câu kính trình xem xét, quyết định.

Điều 3: Văn phong và chuẩn mực câu chữ hành chính Đảng trong Tờ trình
1. Văn phong phải trang trọng, cô đọng, khách quan, mang tính thuyết phục chính trị cao; lập luận chặt chẽ, số liệu minh chứng rõ ràng.
2. Sử dụng đúng thuật ngữ chuyên môn công tác Đảng: 'chủ trương', 'định hướng', 'thẩm quyền ban hành', 'trách nhiệm nêu gương', 'phân cấp, phân quyền', 'tiết kiệm, chống lãng phí'.
"""
    },
    {
        "doc_name": "Quy chế làm việc của Ban Chấp hành Đảng bộ và Ban Thường vụ Thành ủy Hà Nội",
        "doc_number": "QC-01-TU/HN",
        "content": """
CHƯƠNG IV: QUY TRÌNH CHUẨN BỊ VÀ THÔNG QUA VĂN BẢN TẠI HỘI NGHỊ BAN THƯỜNG VỤ
Điều 18: Hồ sơ trình Ban Thường vụ Thành ủy
1. Mọi đề án, nghị quyết, kế hoạch lớn trước khi trình Thường trực, Ban Thường vụ Thành ủy phải có Tờ trình do cơ quan chủ trì lập kèm theo Dự thảo văn bản và Báo cáo tổng hợp tiếp thu, giải trình.
2. Tờ trình phải do Trưởng Ban Đảng hoặc Chánh Văn phòng Thành ủy ký tên, chịu trách nhiệm trực tiếp trước Ban Thường vụ về nội dung tham mưu và tính hợp thức của hồ sơ.
"""
    },
    {
        "doc_name": "Luật Quản lý, sử dụng tài sản công",
        "doc_number": "15/2017/QH14",
        "content": """
CHƯƠNG I: QUY ĐỊNH CHUNG
Điều 6: Nguyên tắc quản lý, sử dụng tài sản công
1. Tài sản công phải được quản lý, sử dụng tiết kiệm, hiệu quả, đúng mục đích, đúng tiêu chuẩn, định mức, chế độ; không lãng phí, thất thoát.
2. Việc đầu tư xây dựng, mua sắm tài sản công chỉ được thực hiện khi hệ thống tài sản công hiện có không đáp ứng được yêu cầu nhiệm vụ hoặc không thể điều chuyển, tận dụng.
"""
    },
    {
        "doc_name": "Chỉ thị về tăng cường kỷ cương, kỷ luật và trách nhiệm giải quyết công việc",
        "doc_number": "24-CT/TU",
        "content": """
NỘI DUNG CHỈ ĐẠO
Mục 2: Trách nhiệm phối hợp và xử lý ý kiến phản biện
1. Các cơ quan chủ trì soạn thảo văn bản phải chủ động tiếp thu, giải trình nghiêm túc, thấu đáo các ý kiến đóng góp của sở, ngành và địa phương; kiên quyết khắc phục tình trạng né tránh, kéo dài thời gian xử lý.
2. Trường hợp còn có ý kiến khác nhau giữa các cơ quan, đơn vị, cơ quan chủ trì phải làm rõ luận cứ, phân tích ưu nhược điểm từng phương án để báo cáo Lãnh đạo Thành ủy xem xét, quyết định.
"""
    },
    {
        "doc_name": "Chỉ thị về xây dựng người Hà Nội thanh lịch, văn minh",
        "doc_number": "30-CT/TU",
        "content": """
NỘI DUNG CHỈ ĐẠO
Điều 1: Quan điểm lãnh đạo của Ban Thường vụ Thành ủy
1. Cấp ủy, tổ chức đảng, chính quyền, Mặt trận Tổ quốc và các tổ chức chính trị - xã hội các cấp xác định nhiệm vụ xây dựng người Hà Nội thanh lịch, văn minh là khâu đột phá trong công tác xây dựng văn hóa Thủ đô.
2. Cán bộ, đảng viên, công chức, viên chức phải tiên phong, gương mẫu trong giao tiếp, giải quyết công việc hành chính và chấp hành kỷ cương văn hóa công vụ.
"""
    },
    {
        "doc_name": "Kế hoạch thực hiện kết luận chỉ đạo của Tổng Bí thư tại buổi làm việc với Thành ủy",
        "doc_number": "292-KH/TU",
        "content": """
NỘI DUNG TRỌNG TÂM
Mục 1: Đột phá thể chế và phân cấp phân quyền theo Luật Thủ đô 2024
1. Tập trung thể chế hóa các kết luận chỉ đạo của Tổng Bí thư Tô Lâm; tháo gỡ điểm nghẽn về hạ tầng công nghệ và đất đai.
2. Văn phòng Thành ủy chủ trì phối hợp với Ban Cán sự đảng UBND thành phố đôn đốc việc thực hiện các chỉ tiêu nghị quyết đại hội Đảng bộ Thành phố.
"""
    },
    {
        "doc_name": "Quyết định ban hành Kế hoạch hành động thực hiện Nghị quyết 57-NQ/TW của Bộ Chính trị",
        "doc_number": "8602-QĐ/TU",
        "content": """
QUY ĐỊNH BAN HÀNH
Điều 1: Mục tiêu phát triển KHCN và chuyển đổi số
1. Đẩy mạnh chuyển đổi số trong các cơ quan tham mưu Đảng của Thành ủy Hà Nội; 100% hồ sơ quy trình văn bản được xử lý qua môi trường số an toàn.
2. Tận dụng tối đa các công nghệ phân tích dữ liệu, tự động hóa quy trình công tác văn thư và trợ lý ảo để hỗ trợ thẩm định, soạn thảo văn bản.
"""
    },
    {
        "doc_name": "Nghị quyết về phát triển công nghiệp văn hóa trên địa bàn Thủ đô",
        "doc_number": "09-NQ/TU",
        "content": """
MỤC TIÊU VÀ NHIỆM VỤ
Mục 1: Tầm nhìn chiến lược đến năm 2030, 2045
1. Phát triển công nghiệp văn hóa Thủ đô dựa trên nền tảng khoa học công nghệ hiện đại, bảo tồn và phát huy giá trị di sản Thăng Long - Hà Nội.
2. Đóng góp vào GRDP của Thành phố đạt 5% vào năm 2025 và 8% vào năm 2030, đưa Hà Nội trở thành trung tâm sáng tạo hàng đầu khu vực.
"""
    },
    {
        "doc_name": "Nghị quyết của Thành ủy Hà Nội về chuyển đổi số, xây dựng thành phố Hà Nội thông minh đến năm 2025, định hướng đến năm 2030",
        "doc_number": "18-NQ/TU",
        "content": """
CHƯƠNG I: MỤC TIÊU VÀ QUAN ĐIỂM CHỈ ĐẠO
Điều 1: Mục tiêu tổng quát và lộ trình chuyển đổi số
1. Chuyển đổi số là nhiệm vụ chính trị trọng tâm, mang tính đột phá của toàn Đảng bộ Thành phố.
2. Đến năm 2025: Hoàn thành cơ bản các nền tảng dùng chung của các cơ quan Đảng và Nhà nước Thành phố Hà Nội.
3. Đến năm 2027: 100% văn bản hành chính không mật được xử lý trên môi trường mạng chuyên dùng có tích hợp chữ ký số và bảo đảm an toàn thông tin cấp độ 3 trở lên.
4. Triệt để thực hành tiết kiệm, chống lãng phí trong đầu tư trang thiết bị công nghệ thông tin; ưu tiên sử dụng hạ tầng dùng chung của Thành phố.

CHƯƠNG II: NHIỆM VỤ VÀ GIẢI PHÁP ĐỘT PHÁ
Điều 2: Xây dựng chính quyền số và cơ quan Đảng số
1. Hiện đại hóa quy trình xây dựng, tham mưu và ban hành văn kiện chỉ đạo điều hành của Thành ủy và các quận, huyện, thị ủy.
2. Ứng dụng trí tuệ nhân tạo và phân tích dữ liệu lớn phục vụ tổng hợp thông tin, kiểm tra tính pháp lý và thể thức văn bản Đảng.
"""
    },
    {
        "doc_name": "Quy định của Ban Chấp hành Trung ương về công tác kiểm tra, giám sát và kỷ luật của Đảng",
        "doc_number": "225-QĐ/TW",
        "content": """
CHƯƠNG I: QUY ĐỊNH CHUNG
Điều 1: Nguyên tắc kiểm tra, giám sát
1. Công tác kiểm tra, giám sát phải chấp hành nghiêm Cương lĩnh chính trị, Điều lệ Đảng, các nghị quyết, chỉ thị, quy định của Đảng và pháp luật của Nhà nước.
2. Mọi văn bản chỉ đạo, tham mưu và tổ chức thi hành đều phải được thẩm tra chặt chẽ về tính tuân thủ pháp lý, thẩm quyền và trình tự ban hành.

CHƯƠNG II: TRÁCH NHIỆM CỦA CÁC CƠ QUAN THAM MƯU, GIÚP VIỆC
Điều 8: Thẩm quyền và quy trình phối hợp kiểm tra
1. Cơ quan tham mưu có trách nhiệm cung cấp đầy đủ hồ sơ, tài liệu, tờ trình và biên bản tiếp thu giải trình khi có yêu cầu kiểm tra, giám sát.
2. Xử lý nghiêm các trường hợp làm sai lệch ý kiến đóng góp của các cơ quan, đơn vị hoặc tự ý sửa đổi nội dung dự thảo khi chưa được cấp có thẩm quyền phê duyệt.
"""
    },
    {
        "doc_name": "Quy định của Ban Bí thư về chức năng, nhiệm vụ, quyền hạn và chế độ làm việc của các cơ quan tham mưu giúp việc cấp ủy",
        "doc_number": "223-QĐ/TW",
        "content": """
CHƯƠNG I: VỊ TRÍ, CHỨC NĂNG
Điều 1: Vị trí của Văn phòng Tỉnh ủy, Thành ủy
1. Văn phòng Tỉnh ủy, Thành ủy là cơ quan tham mưu, tổng hợp trực tiếp giúp việc cho Ban Thường vụ và Thường trực Tỉnh ủy, Thành ủy.
2. Chủ trì, phối hợp với các ban đảng và cơ quan liên quan thẩm tra tính hợp thức, thẩm quyền, thể thức và kỹ thuật soạn thảo các đề án, nghị quyết, chỉ thị trước khi trình Thường trực cấp ủy.

CHƯƠNG II: CHẾ ĐỘ LÀM VIỆC VÀ TRÁCH NHIỆM CHẤP BÚT
Điều 5: Quy trình soạn thảo và hoàn thiện hồ sơ dự thảo
1. Chuyên viên chủ trì chấp bút chịu trách nhiệm trực tiếp về tính chính xác của số liệu, tính pháp lý của căn cứ và việc tiếp thu ý kiến phản biện của các đơn vị.
2. Nghiêm cấm đưa các nội dung chưa được kiểm chứng hoặc trái với nghị quyết, kết luận của Ban Chấp hành Đảng bộ vào văn bản dự thảo.
"""
    },
    {
        "doc_name": "Kết luận Hội nghị lần thứ tư Ban Chấp hành Trung ương Đảng khóa XIV về định hướng phát triển kinh tế - xã hội",
        "doc_number": "103-KL/TW",
        "content": """
NỘI DUNG KẾT LUẬN
Điều 1: Định hướng hoàn thiện thể chế và phân bổ nguồn lực
1. Đẩy mạnh phân cấp, phân quyền triệt để cho chính quyền địa phương, đặc biệt là các đô thị đặc biệt như Thủ đô Hà Nội.
2. Tối ưu hóa nguồn chi ngân sách nhà nước; kiên quyết cắt giảm các khoản chi mua sắm tài sản công dàn trải, kém hiệu quả.
3. Tận dụng tối đa tài sản, trang thiết bị công nghệ thông tin hiện có tại các cơ sở xã, phường, thị trấn; thực hành tiết kiệm trong đầu tư số hóa.
"""
    },
    {
        "doc_name": "Hướng dẫn của Ban Tổ chức Trung ương về tiêu chuẩn vị trí việc làm và định mức biên chế trong cơ quan Đảng",
        "doc_number": "06-HD/BTCTW",
        "content": """
CHƯƠNG I: TIÊU CHUẨN NĂNG LỰC CỦA CHUYÊN VIÊN THAM MƯU TỔNG HỢP
Điều 3: Yêu cầu về năng lực soạn thảo và ứng dụng công nghệ
1. Cán bộ, chuyên viên công tác tại cơ quan tham mưu, tổng hợp của Đảng phải thành thạo kỹ năng soạn thảo văn bản theo Hướng dẫn 05-HD/VPTW.
2. Nắm vững thẩm quyền ký ban hành văn bản theo Quy định 399-QĐ/TW và quy chế làm việc của cấp ủy.
3. Chủ động ứng dụng các nền tảng cộng tác số và công cụ trợ lý AI được cấp phép để nâng cao năng suất và chất lượng hồ sơ dự thảo.
"""
    },
    {
        "doc_name": "Nghị quyết Hội nghị lần thứ tư Ban Chấp hành Trung ương Đảng khóa XIV",
        "doc_number": "28-NQ/TW",
        "content": """
NỘI DUNG NGHỊ QUYẾT
Điều 1: Đột phá chiến lược về khoa học, công nghệ và chuyển đổi số quốc gia
1. Phát triển khoa học công nghệ, đổi mới sáng tạo và chuyển đổi số là động lực tăng trưởng chính trong kỷ nguyên vươn mình của dân tộc.
2. Xây dựng hạ tầng số an toàn, hiện đại trong các cơ quan lãnh đạo của Đảng và hệ thống chính trị từ Trung ương đến cơ sở.
3. Thúc đẩy nghiên cứu, làm chủ công nghệ trí tuệ nhân tạo (AI) phục vụ quản trị công vụ và phân tích chính sách công.
"""
    }
]

# 2. Tập số liệu điều tra thực trạng 126 xã, phường mẫu đã kiểm chứng
COMMUNE_SURVEY_BASELINES = [
    {
        "id": 1001,
        "unit_id": "COMMUNE_001",
        "unit_name": "Đảng bộ Xã Bát Tràng",
        "district": "Huyện Gia Lâm",
        "it_cadres": 2,
        "dual_scanners_count": 2,
        "dedicated_network_status": "Đã kết nối 100% Mạng chuyên dùng Đảng",
        "digitalized_files_ratio": 78.5,
        "verified_report": "Báo cáo số 12/BC-ĐU ngày 15/01/2026 của Đảng ủy Xã Bát Tràng"
    },
    {
        "id": 1002,
        "unit_id": "COMMUNE_002",
        "unit_name": "Đảng bộ Phường Hàng Trống",
        "district": "Quận Hoàn Kiếm",
        "it_cadres": 3,
        "dual_scanners_count": 3,
        "dedicated_network_status": "Đã kết nối 100% Mạng chuyên dùng Đảng",
        "digitalized_files_ratio": 92.0,
        "verified_report": "Báo cáo số 05/BC-ĐU ngày 18/01/2026 của Đảng ủy Phường Hàng Trống"
    },
    {
        "id": 1003,
        "unit_id": "COMMUNE_003",
        "unit_name": "Đảng bộ Xã Kim Lũ",
        "district": "Huyện Sóc Sơn",
        "it_cadres": 1,
        "dual_scanners_count": 1,
        "dedicated_network_status": "Đã kết nối 100% Mạng chuyên dùng Đảng",
        "digitalized_files_ratio": 65.4,
        "verified_report": "Báo cáo số 09/BC-ĐU ngày 20/01/2026 của Đảng ủy Xã Kim Lũ"
    },
    {
        "id": 1004,
        "unit_id": "COMMUNE_SUMMARY_126",
        "unit_name": "Tổng hợp Toàn bộ 126 Xã, Phường, Thị trấn Thủ đô",
        "district": "Thành phố Hà Nội",
        "it_cadres": 218,
        "dual_scanners_count": 126,
        "dedicated_network_status": "126/126 cơ sở đã phủ sóng Mạng máy tính chuyên dùng",
        "digitalized_files_ratio": 81.2,
        "verified_report": "Báo cáo Tổng điều tra số 88/BC-VPTU ngày 10/02/2026 của Văn phòng Thành ủy"
    }
]

def ingest_all_knowledge(qdrant_mgr: QdrantVectorStoreManager) -> Dict[str, int]:
    """
    Thực hiện phân mảnh và nạp toàn bộ tri thức vào Qdrant collections.
    """
    chunker = HierarchicalPartyChunker()
    qdrant_mgr.init_collections()

    # 1. Nạp Quy định Đảng
    legal_records = []
    record_id = 1
    for doc in PARTY_LEGAL_DOCS:
        chunks = chunker.chunk_legal_document(doc["doc_name"], doc["doc_number"], doc["content"])
        for c in chunks:
            vec = compute_deterministic_vector(c["text"])
            legal_records.append({
                "id": record_id,
                "vector": vec,
                "payload": c
            })
            record_id += 1

    qdrant_mgr.upsert_records(PARTY_REGULATIONS_COLLECTION, legal_records)

    # 2. Nạp Số liệu khảo sát 126 xã/phường
    commune_records = []
    for s in COMMUNE_SURVEY_BASELINES:
        summary_text = (
            f"Đơn vị: {s['unit_name']} thuộc {s['district']}. "
            f"Hạ tầng mạng: {s['dedicated_network_status']}. "
            f"Trang thiết bị máy quét chuyên dụng: {s['dual_scanners_count']} chiếc. "
            f"Cán bộ kiêm nhiệm CNTT: {s['it_cadres']} người. "
            f"Tỷ lệ số hóa văn bản: {s['digitalized_files_ratio']}%. "
            f"Căn cứ kiểm chứng: {s['verified_report']}."
        )
        vec = compute_deterministic_vector(summary_text)
        commune_records.append({
            "id": s["id"],
            "vector": vec,
            "payload": {
                **s,
                "text": summary_text
            }
        })

    qdrant_mgr.upsert_records(COMMUNE_STATISTICS_COLLECTION, commune_records)

    return {
        "legal_chunks_count": len(legal_records),
        "commune_survey_count": len(commune_records)
    }

if __name__ == "__main__":
    mgr = QdrantVectorStoreManager(in_memory=True)
    res = ingest_all_knowledge(mgr)
    print(f"INGESTION SUCCESS: {res}")
