# ==============================================================================
# Windows Deployment Script: Hệ thống AI Copilot Văn phòng Thành ủy Hà Nội
# ==============================================================================

Write-Host "======================================================================" -ForegroundColor Cyan
Write-Host " [DEPLOY] Bắt đầu triển khai hệ thống AI Copilot VPTU trên Windows" -ForegroundColor Cyan
Write-Host "======================================================================" -ForegroundColor Cyan

# 1. Kiểm tra Docker
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Docker chưa được cài đặt trên máy. Vui lòng cài Docker Desktop." -ForegroundColor Red
    Exit 1
}

# 2. Build Docker images
Write-Host "[1/4] Đang build các dịch vụ Backend & Frontend..." -ForegroundColor Yellow
docker compose build

# 3. Khởi động các dịch vụ cơ sở hạ tầng
Write-Host "[2/4] Khởi động PostgreSQL, Redis, Qdrant, MinIO..." -ForegroundColor Yellow
docker compose up -d postgres redis qdrant minio

# 4. Chạy Seed dữ liệu
Write-Host "[3/4] Đồng bộ và nạp dữ liệu khởi tạo (Database Seeding)..." -ForegroundColor Yellow
docker compose run --rm backend python backend/scripts/seed_database.py

# 5. Khởi động Web Services
Write-Host "[4/4] Khởi động Backend, Frontend và Nginx..." -ForegroundColor Yellow
docker compose up -d backend frontend nginx

Write-Host "======================================================================" -ForegroundColor Green
Write-Host " [SUCCESS] Triển khai thành công toàn bộ hệ thống!" -ForegroundColor Green
Write-Host " - Nginx Reverse Proxy (Cổng giao tiếp chính): http://localhost" -ForegroundColor Green
Write-Host " - Next.js 15 Web Portal:                      http://localhost:3000" -ForegroundColor Green
Write-Host " - FastAPI API & Swagger Docs:                 http://localhost:8000/docs" -ForegroundColor Green
Write-Host " - Qdrant Vector Dashboard:                    http://localhost:6333/dashboard" -ForegroundColor Green
Write-Host " - MinIO S3 Console:                           http://localhost:9001" -ForegroundColor Green
Write-Host "======================================================================" -ForegroundColor Green
