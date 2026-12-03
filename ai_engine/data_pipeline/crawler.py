"""
Module: crawler.py
Chức năng: Pipeline thu thập, bóc tách cấu trúc và nạp tự động tri thức văn kiện, quy định Đảng từ tulieuvankien.dangcongsan.vn vào Qdrant.
Cơ quan ứng dụng: Văn phòng Thành ủy Hà Nội.
Tác giả: Chu Đình Hà (MSSV: 20225712)
"""

import asyncio
import logging
import re
from typing import List, Dict, Any, Optional
from bs4 import BeautifulSoup
import httpx

from ai_engine.rag.hierarchical_chunker import HierarchicalPartyChunker
from ai_engine.rag.qdrant_manager import (
    QdrantVectorStoreManager,
    PARTY_REGULATIONS_COLLECTION
)
from ai_engine.rag.hybrid_retriever import compute_deterministic_vector

logger = logging.getLogger(__name__)

class PartyDocumentCrawlerPipeline:
    """
    Crawler & Ingestion Pipeline tích hợp trực tiếp cho kho tri thức Đảng.
    Hỗ trợ crawl từ Cổng Tư liệu Văn kiện Đảng (tulieuvankien.dangcongsan.vn),
    chuẩn hóa Metadata và nạp trực tiếp vào Qdrant Vector Store.
    """
    BASE_URL = "https://tulieuvankien.dangcongsan.vn"
    HEADERS = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8"
    }

    def __init__(self, qdrant_manager: Optional[QdrantVectorStoreManager] = None):
        self.qdrant_manager = qdrant_manager or QdrantVectorStoreManager()
        self.chunker = HierarchicalPartyChunker()
        self.qdrant_manager.init_collections()

    async def fetch_html(self, url: str) -> Optional[str]:
        """Tải mã HTML của trang với xử lý lỗi mạng và bỏ qua proxy nội bộ."""
        try:
            transport = httpx.AsyncHTTPTransport(proxy=None)
            async with httpx.AsyncClient(transport=transport, headers=self.HEADERS, timeout=15.0, follow_redirects=True) as client:
                resp = await client.get(url)
                if resp.status_code == 200:
                    return resp.text
                logger.warning(f"Lỗi tải URL {url}: HTTP {resp.status_code}")
                return None
        except Exception as e:
            logger.error(f"Ngoại lệ khi tải {url}: {e}")
            return None

    def parse_document_page(self, html: str, source_url: str) -> Optional[Dict[str, Any]]:
        """
        Bóc tách cấu trúc trang bài viết văn kiện Đảng:
        - Số hiệu văn bản
        - Trích yếu / Tên văn bản
        - Cơ quan ban hành, ngày ban hành
        - Toàn văn nội dung
        """
        soup = BeautifulSoup(html, "html.parser")

        # 1. Tìm tiêu đề văn bản (h1, h2, meta og:title, hoặc title trang)
        title = ""
        title_tag = soup.find(["h1", "h2"], class_=re.compile(r"title|detail-title|head", re.I))
        if not title_tag:
            title_tag = soup.find("h1")
        if title_tag:
            title = title_tag.get_text(strip=True)
        if not title:
            og_title = soup.find("meta", property="og:title")
            if og_title and og_title.get("content"):
                title = og_title["content"].strip()
            elif soup.title and soup.title.string:
                title = soup.title.string.strip()
            else:
                title = "Văn bản Đảng"

        # 2. Tìm trích xuất Số hiệu (VD: 399-QĐ/TW, 05-HD/VPTW, 28-NQ/TW)
        doc_number = ""
        doc_number_match = re.search(r'(\d+[\-\/][A-ZĐa-zđ]+(?:\/[A-ZĐa-zđ]+)?)', title)
        if doc_number_match:
            doc_number = doc_number_match.group(1)
        else:
            doc_num_tag = soup.find(string=re.compile(r"(?:Số|Số hiệu)\s*:\s*\d+"))
            if doc_num_tag:
                m = re.search(r'(?:Số|Số hiệu)\s*:\s*([^\s,;]+)', doc_num_tag)
                if m:
                    doc_number = m.group(1)
            if not doc_number:
                m2 = re.search(r'(\d+[\-\/][A-ZĐa-zđ]+(?:\/[A-ZĐa-zđ]+)?)', html[:3000])
                if m2:
                    doc_number = m2.group(1)
        if not doc_number:
            doc_number = "VB-DANG"

        # 3. Tìm vùng chứa toàn văn nội dung
        content_container = (
            soup.find("div", class_=re.compile(r"content|detail-content|article-body|body-content", re.I))
            or soup.find("article")
            or soup.find("div", id=re.compile(r"content", re.I))
        )
        if not content_container:
            return None

        # Làm sạch các thẻ rác (script, style, quảng cáo, liên kết ngoài)
        for tag in content_container(["script", "style", "nav", "footer", "aside"]):
            tag.decompose()

        # Chuẩn hóa văn bản thành chuỗi có cấu trúc phân dòng
        paragraphs = []
        for p in content_container.find_all(["p", "div", "h3", "h4"]):
            text = p.get_text(strip=True)
            if text and len(text) > 5:
                paragraphs.append(text)

        raw_content = "\n\n".join(paragraphs)
        if len(raw_content) < 50:
            return None

        return {
            "doc_name": title,
            "doc_number": doc_number,
            "content": raw_content,
            "source_url": source_url
        }

    async def ingest_single_document(self, doc_data: Dict[str, Any]) -> int:
        """
        Nạp một văn bản hoàn chỉnh vào Qdrant thông qua Hierarchical AST Chunker.
        Trả về số lượng chunk đã được nạp.
        """
        doc_name = doc_data["doc_name"]
        doc_number = doc_data["doc_number"]
        content = doc_data["content"]
        source_url = doc_data.get("source_url", "")

        # 1. Phân mảnh theo thứ bậc Đảng (Chương -> Điều -> Khoản)
        chunks = self.chunker.chunk_legal_document(doc_name, doc_number, content)
        if not chunks:
            # Fallback nếu văn bản ngắn
            chunks = [{
                "doc_name": doc_name,
                "doc_number": doc_number,
                "section": "Văn bản chung",
                "article": "Toàn văn",
                "clause": "",
                "chunk_text": content[:1500]
            }]

        records = []
        import hashlib
        for idx, chunk in enumerate(chunks):
            text_content = chunk.get("text") or chunk.get("chunk_text") or ""
            if not text_content.strip():
                continue

            # Tạo hash id ổn định
            unique_str = f"{doc_number}_{chunk.get('article', '')}_{idx}_{text_content[:50]}"
            point_id = int(hashlib.md5(unique_str.encode("utf-8")).hexdigest()[:8], 16)

            # Tính vector embedding 1024 chiều (BGE-M3 deterministic)
            vector = compute_deterministic_vector(text_content, dim=1024)

            payload = {
                "doc_name": doc_name,
                "doc_number": doc_number,
                "section": chunk.get("section", ""),
                "article": chunk.get("article", ""),
                "clause": chunk.get("clause", ""),
                "content": text_content,
                "source_url": source_url
            }

            records.append({
                "id": point_id,
                "vector": vector,
                "payload": payload
            })

        self.qdrant_manager.upsert_records(PARTY_REGULATIONS_COLLECTION, records)
        logger.info(f"Đã nạp {len(records)} chunks của văn bản [{doc_number}] vào Qdrant.")
        return len(records)

    async def discover_document_urls(self, category_url: str = "https://dangcongsan.vn/van-ban-cua-dang") -> List[str]:
        """Tự động tìm kiếm các đường dẫn văn bản mới nhất từ trang chuyên mục."""
        html = await self.fetch_html(category_url)
        if not html:
            return []
        soup = BeautifulSoup(html, "html.parser")
        links = []
        for a in soup.find_all("a", href=True):
            href = a["href"]
            if href.startswith("/van-ban-cua-dang/") and len(href) > 25 and href.endswith(".html"):
                full_url = f"https://dangcongsan.vn{href}" if not href.startswith("http") else href
                if full_url not in links:
                    links.append(full_url)
        return links

    async def crawl_and_sync(self, urls: Optional[List[str]] = None, max_items: int = 10) -> Dict[str, Any]:
        """
        Hàm điều phối toàn bộ pipeline: Crawl -> Parse -> Chunk -> Index.
        Tự động phát hiện URL nếu không truyền tham số.
        """
        target_urls = urls
        if not target_urls:
            target_urls = await self.discover_document_urls()

        synced_docs = 0
        total_chunks = 0
        details = []

        for url in target_urls:
            html = await self.fetch_html(url)
            if not html:
                continue

            # Bóc tách bài viết
            doc_data = self.parse_document_page(html, url)
            if doc_data:
                chunks_count = await self.ingest_single_document(doc_data)
                synced_docs += 1
                total_chunks += chunks_count
                details.append({
                    "doc_number": doc_data["doc_number"],
                    "doc_name": doc_data["doc_name"],
                    "chunks": chunks_count
                })

            if synced_docs >= max_items:
                break

        return {
            "status": "SUCCESS",
            "synced_documents": synced_docs,
            "total_chunks_indexed": total_chunks,
            "details": details
        }

async def main():
    """Hỗ trợ chạy CLI trực tiếp: python -m ai_engine.data_pipeline.crawler"""
    pipeline = PartyDocumentCrawlerPipeline()
    res = await pipeline.crawl_and_sync()
    print("Crawling and Vector DB ingestion completed.")
    print(f"Total documents: {res.get('synced_documents', 0)}, Total chunks indexed: {res.get('total_chunks_indexed', 0)}")

if __name__ == "__main__":
    asyncio.run(main())
