@echo off
title VPTU AI Copilot - Backend Server (FastAPI + PostgreSQL 16)
echo ======================================================================
echo  KHOI DONG POSTGRESQL 16 & BACKEND API (PORT 8000)
echo ======================================================================
if exist "C:\Users\ADMIN\pgsql16\pgsql\bin\pg_ctl.exe" (
    "C:\Users\ADMIN\pgsql16\pgsql\bin\pg_ctl.exe" -D "C:\Users\ADMIN\pgsql16\data" status >nul 2>&1
    if errorlevel 1 (
        call "C:\Users\ADMIN\pgsql16\start_postgres.bat"
    )
    set DATABASE_URL=postgresql+asyncpg://vptu_admin:vptu_secure_password_2026@127.0.0.1:5432/vptu_copilot_db
)
echo  Swagger UI: http://localhost:8000/docs
echo ======================================================================
"backend\.venv\Scripts\python.exe" run_backend.py
pause
