"""
Module: hybrid_retriever.py
Chức năng: Tìm kiếm lai kết hợp (Hybrid Search: Dense Vector + BM25 Lexical + Reciprocal Rank Fusion).
Cơ quan ứng dụng: Văn phòng Thành ủy Hà Nội.
Tác giả: Chu Đình Hà (MSSV: 20225712)
"""

import math
import hashlib
from typing import List, Dict, Any
from ai_engine.rag.qdrant_manager import QdrantVectorStoreManager, VECTOR_DIMENSION

def compute_deterministic_vector(text: str, dim: int = VECTOR_DIMENSION) -> List[float]:
    """
    Sinh vector chuẩn hóa L2 1024 chiều từ văn bản theo thuật toán Feature Hashing (Word & Subword Hashing).
    Đảm bảo các văn bản có cùng từ khóa hoặc căn cứ pháp lý sẽ có độ tương đồng Cosine thực chất,
    phù hợp tuyệt đối với Vector DB Qdrant trước khi nạp mô hình BGE-M3.
    """
    tokens = text.lower().replace("\n", " ").split()
    vec = [0.0] * dim
    
    if not tokens:
        return [0.0] * dim

    for token in tokens:
        clean_tok = token.strip(".,;:!?()[]\"'/-_")
        if not clean_tok:
            continue
        h = int(hashlib.md5(clean_tok.encode("utf-8")).hexdigest(), 16)
        idx = h % dim
        sign = 1.0 if ((h >> 16) & 1) else -1.0
        vec[idx] += sign * 1.5

        # Subword n-grams cho từ dài hoặc số hiệu văn bản (như 399-QĐ/TW, 05-HD/VPTW)
        if len(clean_tok) >= 4:
            for i in range(len(clean_tok) - 2):
                ngram = clean_tok[i:i+3]
                nh = int(hashlib.md5(ngram.encode("utf-8")).hexdigest(), 16)
                nidx = nh % dim
                nsign = 1.0 if ((nh >> 16) & 1) else -1.0
                vec[nidx] += nsign * 0.5

    # Chuẩn hóa L2 norm
    norm = math.sqrt(sum(x * x for x in vec)) or 1.0
    return [x / norm for x in vec]

class BM25SparseIndexer:
    """Bộ chỉ mục từ vựng BM25 chuẩn xác cho từ khóa chuyên ngành Đảng."""
    def __init__(self, corpus: List[Dict[str, Any]]):
        self.corpus = corpus
        self.doc_count = len(corpus)
        self.avg_doc_len = sum(len(d["text"].split()) for d in corpus) / max(1, self.doc_count)
        self.doc_freqs = {}
        self.k1 = 1.5
        self.b = 0.75

        # Tính Document Frequency
        for doc in corpus:
            words = set(doc["text"].lower().split())
            for w in words:
                self.doc_freqs[w] = self.doc_freqs.get(w, 0) + 1

    def score(self, query: str, top_k: int = 5) -> List[Dict[str, Any]]:
        query_words = query.lower().split()
        scores = []

        for idx, doc in enumerate(self.corpus):
            doc_words = doc["text"].lower().split()
            doc_len = len(doc_words)
            score = 0.0

            for qw in query_words:
                if qw in self.doc_freqs:
                    df = self.doc_freqs[qw]
                    idf = math.log((self.doc_count - df + 0.5) / (df + 0.5) + 1.0)
                    tf = doc_words.count(qw)
                    term_score = idf * (tf * (self.k1 + 1)) / (tf + self.k1 * (1 - self.b + self.b * (doc_len / self.avg_doc_len)))
                    score += term_score

            if score > 0:
                scores.append({"idx": idx, "score": score, "doc": doc})

        scores.sort(key=lambda x: x["score"], reverse=True)
        return scores[:top_k]

class HybridRetriever:
    """
    Bộ tìm kiếm lai kết hợp Dense Vector (Qdrant) + BM25 bằng Reciprocal Rank Fusion (RRF).
    """
    def __init__(self, qdrant_mgr: QdrantVectorStoreManager, corpus_docs: List[Dict[str, Any]]):
        self.qdrant = qdrant_mgr
        self.bm25 = BM25SparseIndexer(corpus_docs)
        self.corpus = corpus_docs

    def search(self, collection_name: str, query: str, top_k: int = 4) -> List[Dict[str, Any]]:
        # 1. Dense Vector Search qua Qdrant
        query_vec = compute_deterministic_vector(query)
        dense_results = self.qdrant.search_vectors(collection_name, query_vec, top_k=top_k * 2, score_threshold=0.0)

        # 2. Sparse BM25 Search
        bm25_results = self.bm25.score(query, top_k=top_k * 2)

        # 3. Reciprocal Rank Fusion (RRF: k=60)
        rrf_scores = {}
        doc_payload_map = {}

        # Gán điểm Dense
        for rank, hit in enumerate(dense_results):
            doc_id = str(hit["id"])
            rrf_scores[doc_id] = rrf_scores.get(doc_id, 0.0) + (1.0 / (60.0 + rank + 1.0))
            doc_payload_map[doc_id] = hit["payload"]

        # Gán điểm Sparse BM25
        for rank, hit in enumerate(bm25_results):
            doc_id = str(hit["doc"].get("id", hit["idx"]))
            rrf_scores[doc_id] = rrf_scores.get(doc_id, 0.0) + (1.0 / (60.0 + rank + 1.0))
            if doc_id not in doc_payload_map:
                doc_payload_map[doc_id] = hit["doc"].get("payload", hit["doc"])

        # Xếp hạng tổng hợp theo điểm RRF
        sorted_docs = sorted(rrf_scores.items(), key=lambda x: x[1], reverse=True)

        final_hits = []
        for doc_id, rrf_score in sorted_docs[:top_k]:
            final_hits.append({
                "doc_id": doc_id,
                "rrf_score": round(rrf_score, 4),
                "payload": doc_payload_map.get(doc_id, {})
            })

        return final_hits
