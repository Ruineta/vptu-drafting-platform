"""
Module: hierarchical_chunker.py
Chức năng: Phân mảnh văn bản hành chính Đảng có cấu trúc phân cấp (Hierarchical AST Chunking).
Cơ quan ứng dụng: Văn phòng Thành ủy Hà Nội.
Tác giả: Chu Đình Hà (MSSV: 20225712)
"""

import re
from typing import List, Dict, Any

class HierarchicalPartyChunker:
    """
    Phân mảnh văn bản Đảng theo thứ bậc quy chuẩn:
    Văn bản gốc -> Phần/Chương (Parent) -> Điều (Intermediate) -> Khoản/Điểm (Leaf Chunk).
    Bảo toàn toàn vẹn tính pháp lý và ngữ cảnh điều khoản.
    """
    def __init__(self):
        self.article_pattern = re.compile(r'^(Điều\s+\d+[\.\:]?\s*.*?)$', re.MULTILINE)
        self.clause_pattern = re.compile(r'^(\d+\.\s+.*?)$', re.MULTILINE)
        self.point_pattern = re.compile(r'^([a-zđ]\)\s+.*?)$', re.MULTILINE)

    def chunk_legal_document(self, doc_name: str, doc_number: str, raw_text: str) -> List[Dict[str, Any]]:
        chunks = []
        lines = raw_text.split('\n')
        
        current_section = "Tổng thể"
        current_article = "Căn cứ chung"
        current_clause = ""
        buffer = []

        for line in lines:
            stripped = line.strip()
            if not stripped:
                continue

            # Phát hiện Chương / Phần
            if stripped.upper().startswith("CHƯƠNG ") or stripped.upper().startswith("PHẦN "):
                current_section = stripped
                continue

            # Phát hiện Điều
            if stripped.startswith("Điều ") or stripped.startswith("ĐIỀU "):
                if buffer and current_article:
                    chunks.append(self._create_chunk(
                        doc_name, doc_number, current_section, current_article, current_clause, "\n".join(buffer)
                    ))
                    buffer = []
                current_article = stripped
                current_clause = "Toàn điều"
                continue

            # Phát hiện Khoản (1. ..., 2. ...)
            if re.match(r'^\d+\.\s', stripped):
                if buffer:
                    chunks.append(self._create_chunk(
                        doc_name, doc_number, current_section, current_article, current_clause, "\n".join(buffer)
                    ))
                    buffer = []
                current_clause = stripped[:30] # Lấy tiêu đề khoản
                buffer.append(stripped)
                continue

            buffer.append(stripped)

        if buffer:
            chunks.append(self._create_chunk(
                doc_name, doc_number, current_section, current_article, current_clause, "\n".join(buffer)
            ))

        return chunks

    def _create_chunk(self, doc_name: str, doc_number: str, section: str, article: str, clause: str, text: str) -> Dict[str, Any]:
        return {
            "doc_name": doc_name,
            "doc_number": doc_number,
            "section": section,
            "article": article,
            "clause": clause,
            "path": f"{doc_number} > {section} > {article} > {clause}",
            "text": text,
            "char_count": len(text)
        }
