from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, Query
from backend.app.core.security import get_current_user
from backend.app.models.entities import User
from ai_engine.data_pipeline.ingest_knowledge import PARTY_LEGAL_DOCS

router = APIRouter(prefix="/legal-documents", tags=["Legal Documents"])

@router.get("", response_model=List[Dict[str, Any]])
async def list_legal_documents(
    q: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user)
):
    """
    UC02, SC05: Tra cứu danh mục văn bản quy phạm Đảng tĩnh, lọc từ khóa thuần túy (KHÔNG dùng AI)
    """
    results = []
    term = q.lower().strip() if q else ""

    for doc in PARTY_LEGAL_DOCS:
        num = doc.get("doc_number", "")
        name = doc.get("doc_name", "")
        content = doc.get("content", "")

        if not term or term in num.lower() or term in name.lower() or term in content.lower():
            results.append({
                "doc_number": num,
                "title": name,
                "issuer": "Ban Chấp hành Trung ương / Ban Bí thư",
                "issued_date": "2021-01-01",
                "summary": content[:200] + "..." if len(content) > 200 else content
            })

    return results
