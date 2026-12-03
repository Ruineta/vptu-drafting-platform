"""
Module: qdrant_manager.py
Chức năng: Quản trị kết nối và lưu trữ chỉ mục Vector Qdrant cho hệ thống RAG Đảng bộ.
Cơ quan ứng dụng: Văn phòng Thành ủy Hà Nội.
Tác giả: Chu Đình Hà (MSSV: 20225712)
"""

import os
from typing import List, Dict, Any, Optional
from qdrant_client import QdrantClient
from qdrant_client.http import models

PARTY_REGULATIONS_COLLECTION = "party_regulations_collection"
COMMUNE_STATISTICS_COLLECTION = "commune_statistics_collection"
VECTOR_DIMENSION = 1024 # BGE-M3 Dense Vector Size

class QdrantVectorStoreManager:
    """
    Quản lý 2 Collection:
    1. party_regulations_collection: Căn cứ pháp lý, Hướng dẫn 05, Quy định 399, Luật Thủ đô.
    2. commune_statistics_collection: Số liệu điều tra thực trạng 126 xã, phường, thị trấn.
    """
    def __init__(self, host: Optional[str] = None, port: int = 6333, in_memory: bool = False, path: Optional[str] = None):
        qdrant_host = host or os.getenv("QDRANT_HOST")
        storage_path = path or os.getenv("QDRANT_STORAGE_PATH")
        
        if in_memory or os.getenv("VERCEL"):
            self.client = QdrantClient(":memory:")
        elif qdrant_host:
            try:
                self.client = QdrantClient(host=qdrant_host, port=port, timeout=2.0)
                self.client.get_collections()
            except Exception:
                self._init_disk_or_memory(storage_path)
        else:
            self._init_disk_or_memory(storage_path)

    def _init_disk_or_memory(self, storage_path: Optional[str]):
        """Khởi tạo Qdrant lưu trực tiếp vào thư mục data, fallback in-memory nếu filesystem chỉ đọc."""
        default_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "qdrant_storage")
        target_path = storage_path or default_dir
        try:
            os.makedirs(target_path, exist_ok=True)
            self.client = QdrantClient(path=target_path)
        except Exception:
            self.client = QdrantClient(":memory:")

    def init_collections(self):
        """Khởi tạo 2 collection với cấu hình khoảng cách Cosine chuẩn."""
        collections = [PARTY_REGULATIONS_COLLECTION, COMMUNE_STATISTICS_COLLECTION]
        existing = [c.name for c in self.client.get_collections().collections]

        for col in collections:
            if col not in existing:
                self.client.create_collection(
                    collection_name=col,
                    vectors_config=models.VectorParams(
                        size=VECTOR_DIMENSION,
                        distance=models.Distance.COSINE
                    )
                )

    def upsert_records(self, collection_name: str, records: List[Dict[str, Any]]):
        """
        Nạp các bản ghi kèm vector và payload chi tiết.
        Mỗi record gồm: id, vector (List[float]), payload (dict).
        """
        points = []
        for r in records:
            points.append(models.PointStruct(
                id=r["id"],
                vector=r["vector"],
                payload=r["payload"]
            ))

        self.client.upsert(
            collection_name=collection_name,
            points=points
        )

    def search_vectors(
        self,
        collection_name: str,
        query_vector: List[float],
        top_k: int = 5,
        score_threshold: Optional[float] = None
    ) -> List[Dict[str, Any]]:
        kwargs = {
            "collection_name": collection_name,
            "query": query_vector,
            "limit": top_k
        }
        if score_threshold is not None and score_threshold > 0:
            kwargs["score_threshold"] = score_threshold

        res = self.client.query_points(**kwargs)
        return [
            {
                "id": str(hit.id),
                "score": hit.score,
                "payload": hit.payload
            }
            for hit in res.points
        ]

    def count(self, collection_name: str) -> int:
        res = self.client.count(collection_name=collection_name)
        return res.count
