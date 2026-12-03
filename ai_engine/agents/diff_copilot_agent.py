"""
Module: diff_copilot_agent.py
Chức năng: Pipeline AI Copilot 5 thành phần đề xuất chỉnh sửa câu chữ theo ý kiến phản biện (Comment-Driven Diff).
Cơ quan ứng dụng: Văn phòng Thành ủy Hà Nội.
Tác giả: Chu Đình Hà (MSSV: 20225712)
"""

import json
from typing import Dict, Any, List

class DiffCopilotAgent:
    """
    Pipeline AI Copilot neo chặt vào 5 thành phần dữ liệu:
    1. Định hướng chỉ đạo của Thành ủy (Baseline)
    2. Kho số liệu thực trạng đã kiểm chứng (126 xã/phường)
    3. Căn cứ pháp lý & quy chuẩn Đảng (QĐ 399, HD 05)
    4. Ngữ cảnh đoạn văn bản gốc
    5. Nội dung ý kiến góp ý / phản biện của cán bộ
    """
    def __init__(self, llm_gateway=None, vector_retriever=None, nli_verifier=None):
        self.llm = llm_gateway
        self.retriever = vector_retriever
        self.nli = nli_verifier

    def build_prompt_5_components(
        self,
        orientation_directive: str,
        verified_statistics: List[str],
        legal_regulations: List[str],
        original_excerpt: str,
        comment_text: str
    ) -> str:
        stats_block = "\n".join([f"  + {s}" for s in verified_statistics]) if verified_statistics else "  (Không có số liệu bổ sung)"
        legal_block = "\n".join([f"  + {l}" for l in legal_regulations]) if legal_regulations else "  (Áp dụng thể thức văn bản Đảng thông thường)"

        prompt = f"""[BỐI CẢNH ĐẦU VÀO 5 THÀNH PHẦN]
THÀNH PHẦN 1 - ĐỊNH HƯỚNG CHỈ ĐẠO CỦA THÀNH ỦY:
{orientation_directive}

THÀNH PHẦN 2 - KHO SỐ LIỆU THỰC TRẠNG ĐÃ KIỂM CHỨNG (126 XÃ/PHƯỜNG):
{stats_block}

THÀNH PHẦN 3 - CĂN CỨ PHÁP LÝ & QUY PHẠM ĐẢNG LIÊN QUAN:
{legal_block}

THÀNH PHẦN 4 - ĐOẠN VĂN BẢN GỐC CẦN TIẾP THU CHỈNH SỬA:
"{original_excerpt}"

THÀNH PHẦN 5 - Ý KIẾN GÓP Ý / PHẢN BIỆN CỦA CÁN BỘ:
"{comment_text}"

YÊU CẦU:
1. Đọc kỹ ý kiến phản biện và đề xuất phương án viết lại hoàn chỉnh cho đoạn văn bản gốc.
2. TUYỆT ĐỐI KHÔNG BỊA ĐẶT SỐ LIỆU: Chỉ sử dụng các con số có trong Thành phần 2 hoặc giữ nguyên ngữ cảnh cũ.
3. Xuất kết quả đúng định dạng JSON có cấu trúc gồm: thought_process, original_excerpt, replacement_text, citations, compliance_confidence.
"""
        return prompt

    def compute_word_diff(self, old_text: str, new_text: str) -> List[Dict[str, str]]:
        """
        Thuật toán vi phân từ ngữ (Word-level Diff) hiển thị màu trực quan dựa trên difflib SequenceMatcher.
        """
        import difflib
        old_words = old_text.split()
        new_words = new_text.split()

        matcher = difflib.SequenceMatcher(None, old_words, new_words)
        diff_ops = []

        for tag, i1, i2, j1, j2 in matcher.get_opcodes():
            if tag == "equal":
                for w in old_words[i1:i2]:
                    diff_ops.append({"op": "EQUAL", "text": w})
            elif tag == "delete":
                for w in old_words[i1:i2]:
                    diff_ops.append({"op": "DELETE", "text": w})
            elif tag == "insert":
                for w in new_words[j1:j2]:
                    diff_ops.append({"op": "INSERT", "text": w})
            elif tag == "replace":
                for w in old_words[i1:i2]:
                    diff_ops.append({"op": "DELETE", "text": w})
                for w in new_words[j1:j2]:
                    diff_ops.append({"op": "INSERT", "text": w})

        return diff_ops
