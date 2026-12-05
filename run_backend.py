"""
Script khởi động nhanh máy chủ FastAPI Backend
Cơ quan ứng dụng: Văn phòng Thành ủy Hà Nội
Sinh viên thực hiện: Chu Đình Hà - 20225712
"""

import sys
import uvicorn
import io

if sys.platform == "win32":
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", errors="replace")

if __name__ == "__main__":
    print("=" * 70)
    print(" KHOI DONG HE THONG AI COPILOT VAN PHONG THANH UY HA NOI - BACKEND ")
    print("=" * 70)
    print(" Swagger UI Documentation: http://localhost:8000/docs")
    print(" ReDoc Documentation:     http://localhost:8000/redoc")
    print(" Healthcheck API:         http://localhost:8000/health")
    print("=" * 70)
    
    uvicorn.run(
        "backend.app.main:app",
        host="127.0.0.1",
        port=8000,
        reload=True,
        log_level="info"
    )
