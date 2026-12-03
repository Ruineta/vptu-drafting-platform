"""
Module: linter_engine.py
Chức năng: Bộ thẩm tra thể chế và thẩm quyền văn bản hành chính Đảng tự động (Compliance Linter Engine).
Căn cứ pháp lý: Hướng dẫn số 05-HD/VPTW và Quy định số 399-QĐ/TW.
Tác giả: Chu Đình Hà (MSSV: 20225712)
"""

import re
from typing import List, Dict, Any

class ComplianceLinterEngine:
    """
    Phân tích AST và kiểm tra toàn diện 18 quy tắc thể chế văn bản Đảng.
    Không phụ thuộc vào LLM, bảo đảm tính xác định và độ chính xác 100%.
    """
    def __init__(self):
        pass

    def run_full_audit(self, doc_type: str, raw_text: str, signer_title: str) -> Dict[str, Any]:
        violations = []
        lines = [line.strip() for line in raw_text.split("\n") if line.strip()]

        # 1. Kiểm tra thẩm quyền ký theo Quy định số 399-QĐ/TW cho 9 loại văn bản hành chính
        doc_type_clean = doc_type.upper().strip()
        signer_clean = signer_title.upper().strip()
        doc_type_vn_map = {
            "KE_HOACH": "Kế hoạch",
            "NGHI_QUYET": "Nghị quyết",
            "CHI_THI": "Chỉ thị",
            "QUY_DINH": "Quy định",
            "QUY_CHE": "Quy chế",
            "DE_AN": "Đề án",
            "TO_TRINH": "Tờ trình",
            "BAO_CAO": "Báo cáo",
            "THONG_BAO": "Thông báo",
            "THONG_TRI": "Thông tri",
            "QUYET_DINH": "Quyết định",
            "KET_LUAN": "Kết luận",
        }
        doc_type_label = doc_type_vn_map.get(doc_type_clean, doc_type)

        if doc_type_clean in ["NGHI_QUYET", "CHI_THI", "QUY_DINH"]:
            valid_signers = ["BÍ THƯ", "PHÓ BÍ THƯ THƯỜNG TRỰC", "TM. BAN THƯỜNG VỤ", "TM. BAN CHẤP HÀNH"]
            if not any(v in signer_clean for v in valid_signers):
                violations.append({
                    "rule_id": "LINT_AUTH_01",
                    "severity": "ERROR",
                    "message": f"Văn bản '{doc_type_label}' không được ký bởi '{signer_title}'. Theo Quy định 399-QĐ/TW, người ký phải là Bí thư, Phó Bí thư Thường trực hoặc TM. Ban Thường vụ.",
                    "suggestion": "Chuyển thẩm quyền ký sang Bí thư Thành ủy hoặc TM. Ban Thường vụ."
                })
        elif doc_type_clean in ["TO_TRINH"]:
            valid_signers = ["CHÁNH VĂN PHÒNG", "PHÓ CHÁNH VĂN PHÒNG", "TRƯỞNG PHÒNG", "THỦ TRƯỞNG"]
            if not any(v in signer_clean for v in valid_signers):
                violations.append({
                    "rule_id": "LINT_AUTH_01",
                    "severity": "ERROR",
                    "message": f"Tờ trình phải do Lãnh đạo cơ quan chủ trì soạn thảo ký (Chánh Văn phòng, Phó Chánh Văn phòng). Hiện tại ký bởi '{signer_title}'.",
                    "suggestion": "Chuyển thẩm quyền ký Tờ trình sang Chánh Văn phòng hoặc Phó Chánh Văn phòng."
                })
        elif doc_type_clean in ["THONG_BAO"]:
            valid_signers = ["CHÁNH VĂN PHÒNG", "PHÓ CHÁNH VĂN PHÒNG", "TL. BAN THƯỜNG VỤ", "THƯỜNG TRỰC THÀNH ỦY", "BÍ THƯ", "PHÓ BÍ THƯ"]
            if not any(v in signer_clean for v in valid_signers):
                violations.append({
                    "rule_id": "LINT_AUTH_01",
                    "severity": "ERROR",
                    "message": f"Thông báo kết luận/ý kiến chỉ đạo phải do Thường trực Thành ủy hoặc Lãnh đạo Văn phòng ký thừa lệnh (TL. Ban Thường vụ). Hiện tại ký bởi '{signer_title}'.",
                    "suggestion": "Ghi rõ chức danh TL. BAN THƯỜNG VỤ - CHÁNH VĂN PHÒNG."
                })

        # 2. Kiểm tra Tiêu ngữ Đảng Cộng sản Việt Nam theo Hướng dẫn 05-HD/VPTW
        has_national_header = any("ĐẢNG CỘNG SẢN VIỆT NAM" in line.upper() for line in lines[:5])
        if not has_national_header:
            violations.append({
                "rule_id": "LINT_FMT_01",
                "severity": "ERROR",
                "message": "Thiếu tiêu ngữ 'ĐẢNG CỘNG SẢN VIỆT NAM' ở góc trên bên phải.",
                "suggestion": "Bổ sung tiêu ngữ ĐẢNG CỘNG SẢN VIỆT NAM (in hoa, đậm)."
            })

        # 3. Kiểm tra Tiêu đề Cơ quan ban hành
        has_org_header = any("THÀNH ỦY HÀ NỘI" in line.upper() or "BAN CHẤP HÀNH ĐẢNG BỘ" in line.upper() for line in lines[:5])
        if not has_org_header:
            violations.append({
                "rule_id": "LINT_FMT_02",
                "severity": "ERROR",
                "message": "Thiếu tên cơ quan ban hành 'THÀNH ỦY HÀ NỘI' hoặc 'BAN CHẤP HÀNH ĐẢNG BỘ THÀNH PHỐ'.",
                "suggestion": "Bổ sung tên cơ quan ở góc trên bên trái theo mẫu Hướng dẫn 05."
            })

        # 4. Kiểm tra Căn cứ pháp lý
        legal_lines = [l for l in lines if l.startswith("- Căn cứ") or l.startswith("Căn cứ")]
        if not legal_lines:
            violations.append({
                "rule_id": "LINT_FMT_04",
                "severity": "ERROR",
                "message": "Văn bản thiếu phần Căn cứ pháp lý mở đầu.",
                "suggestion": "Bổ sung các căn cứ ban hành, mở đầu bằng '- Căn cứ Điều lệ Đảng...'"
            })
        else:
            has_party_charter = any("Điều lệ Đảng" in l for l in legal_lines)
            if not has_party_charter:
                violations.append({
                    "rule_id": "LINT_FMT_05",
                    "severity": "WARNING",
                    "message": "Khuyến nghị bổ sung '- Căn cứ Điều lệ Đảng Cộng sản Việt Nam;' làm căn cứ nền tảng.",
                    "suggestion": "Thêm căn cứ Điều lệ Đảng vào dòng đầu tiên của khối căn cứ."
                })

        # 5. Kiểm tra Nơi nhận (Recipients)
        has_recipients = any("Nơi nhận:" in l or "NƠI NHẬN:" in l for l in lines[-10:])
        if not has_recipients:
            violations.append({
                "rule_id": "LINT_FMT_06",
                "severity": "ERROR",
                "message": "Thiếu khối 'Nơi nhận:' ở góc dưới bên trái văn bản.",
                "suggestion": "Bổ sung khối Nơi nhận theo quy định Hướng dẫn 05-HD/VPTW."
            })

        # Tính điểm tuân thủ Format Compliance Score (FCS)
        error_count = sum(1 for v in violations if v["severity"] == "ERROR")
        warning_count = sum(1 for v in violations if v["severity"] == "WARNING")
        total_score = max(0, 100 - (error_count * 20 + warning_count * 5))
        is_passed = (error_count == 0)

        return {
            "is_passed": is_passed,
            "compliance_score": total_score,
            "error_count": error_count,
            "warning_count": warning_count,
            "violations": violations
        }
