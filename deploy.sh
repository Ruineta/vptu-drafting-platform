#!/usr/bin/env bash
# ==============================================================================
# Production Deployment Script: Hệ thống AI Copilot Văn phòng Thành ủy Hà Nội
# ==============================================================================

set -e

echo "======================================================================"
echo " [DEPLOY] Bắt đầu quy trình triển khai hệ thống AI Copilot VPTU"
echo "======================================================================"

# 1. Check prerequisites
command -v docker >/dev/null 2>&1 || { echo >&2 "[ERROR] Docker chưa được cài đặt. Dừng triển khai."; exit 1; }
command -v docker compose >/dev/null 2>&1 || { echo >&2 "[ERROR] Docker Compose plugin chưa sẵn sàng. Dừng triển khai."; exit 1; }

# 2. Pull base images & build custom containers
echo "[1/4] Build và chuẩn bị các Docker images..."
docker compose build --parallel

# 3. Start data infrastructure services first
echo "[2/4] Khởi động hạ tầng dữ liệu (PostgreSQL, Redis, Qdrant, MinIO)..."
docker compose up -d postgres redis qdrant minio

# 4. Wait for database and redis health
echo "[3/4] Chờ cơ sở dữ liệu và bộ đệm sẵn sàng..."
docker compose run --rm backend python backend/scripts/seed_database.py

# 5. Start application servers and reverse proxy
echo "[4/4] Khởi động Backend, Frontend và Nginx Gateway..."
docker compose up -d backend frontend nginx

echo "======================================================================"
echo " [SUCCESS] Triển khai thành công toàn bộ hệ thống!"
echo " - Nginx Reverse Proxy (Cổng giao tiếp chính): http://localhost"
echo " - Next.js 15 Web Portal:                      http://localhost:3000"
echo " - FastAPI API & Swagger Docs:                 http://localhost:8000/docs"
echo " - Qdrant Vector Engine:                       http://localhost:6333/dashboard"
echo " - MinIO S3 Console:                           http://localhost:9001"
echo "======================================================================"
