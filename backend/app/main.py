import sys
from pathlib import Path

# Đảm bảo PYTHONPATH luôn nhận diện thư mục gốc của đồ án dù chạy từ đâu
ROOT_DIR = Path(__file__).resolve().parent.parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from backend.app.core.config import settings
from backend.app.core.database import init_db, get_db
from backend.app.core.security import require_scopes
from backend.app.models.entities import User
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.api.v1.auth import router as auth_router
from backend.app.api.v1.dashboard import router as dashboard_router
from backend.app.api.v1.tasks import router as tasks_router
from backend.app.api.v1.outline import router as outline_router
from backend.app.api.v1.references import router as references_router
from backend.app.api.v1.sections import router as sections_router
from backend.app.api.v1.comments import router as comments_router
from backend.app.api.v1.copilot import router as copilot_router
from backend.app.api.v1.feedback import router as feedback_router
from backend.app.api.v1.compliance import router as compliance_router
from backend.app.api.v1.package import router as package_router
from backend.app.api.v1.legal import router as legal_router
from backend.app.api.v1.users import router as users_router
from backend.app.api.v1.admin import router as admin_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Khởi tạo bảng CSDL và seed dữ liệu nếu DB trống
    try:
        await init_db()
        from backend.scripts.seed_database import seed
        await seed()
    except Exception as e:
        print(f"Lifespan DB setup warning: {e}")
    yield

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Backend API hỗ trợ xây dựng dự thảo văn bản, khóa mềm đề mục, phản biện comment và thẩm tra thể chế",
    version="2.0.0",
    lifespan=lifespan
)

# Cấu hình CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["ETag"],
)

# Đăng ký các Router chuẩn MVC
app.include_router(auth_router, prefix=settings.API_V1_PREFIX)
app.include_router(dashboard_router, prefix=settings.API_V1_PREFIX)
app.include_router(tasks_router, prefix=settings.API_V1_PREFIX)
app.include_router(outline_router, prefix=settings.API_V1_PREFIX)
app.include_router(references_router, prefix=settings.API_V1_PREFIX)
app.include_router(sections_router, prefix=settings.API_V1_PREFIX)
app.include_router(comments_router, prefix=settings.API_V1_PREFIX)
app.include_router(copilot_router, prefix=settings.API_V1_PREFIX)
app.include_router(feedback_router, prefix=settings.API_V1_PREFIX)
app.include_router(compliance_router, prefix=settings.API_V1_PREFIX)
app.include_router(package_router, prefix=settings.API_V1_PREFIX)
app.include_router(legal_router, prefix=settings.API_V1_PREFIX)
app.include_router(users_router, prefix=settings.API_V1_PREFIX)
app.include_router(admin_router, prefix=settings.API_V1_PREFIX)

@app.get("/api/v1/archive")
@app.get("/archive")
async def get_archive_alias(
    q: str = None,
    page: int = 1,
    size: int = 20,
    current_user: User = Depends(require_scopes("archive:read")),
    db: AsyncSession = Depends(get_db)
):
    from backend.app.services.task_service import TaskService
    items, total = await TaskService.list_tasks(db, current_user, "archive", None, q, page, size)
    return {
        "items": items,
        "total": total,
        "page": page,
        "size": size
    }

@app.get("/health")
async def health_check():
    return {
        "status": "HEALTHY",
        "service": "VPTU AI Copilot Core Backend (ITSS - MVC Architecture)",
        "version": "2.0.0",
        "agency": "Văn phòng Thành ủy Hà Nội",
        "author": "Chu Đình Hà - 20225712"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=8000, reload=True, app_dir=str(ROOT_DIR))
