# HỆ THỐNG SOẠN THẢO VĂN BẢN CỘNG TÁC TÍCH HỢP TRỢ LÝ AI TẠI VĂN PHÒNG THÀNH ỦY HÀ NỘI

> **Đồ án Tốt nghiệp Đại học**  
> **Sinh viên thực hiện:** Chu Đình Hà (MSSV: 20225712)  
> **Giảng viên hướng dẫn:** PGS.TS. Vũ Tuyết Trinh  
> **Đơn vị:** Trường Công nghệ Thông tin và Truyền thông - Đại học Bách Khoa Hà Nội

---

## 1. TỔ CHỨC CẤU TRÚC THƯ MỤC DỰ ÁN

```
.
├── backend/                   # Dịch vụ Backend (FastAPI, Redis Locking, SQLAlchemy, Linter)
│   ├── app/                   # Mã nguồn chính API và Services
│   ├── database/              # Schema CSDL khởi tạo (PostgreSQL / SQLite)
│   └── tests/                 # Bộ kiểm thử tự động Pytest (12/12 test cases)
│
├── frontend/                  # Giao diện người dùng (Next.js 15, TailwindCSS, Tiptap Editor)
│   ├── src/app/               # Layout và Routing App Router
│   ├── src/components/        # Editor phân quyền, Threaded Comment, Linter, Matrix
│   └── src/context/           # Quản lý State ứng dụng toàn cục (AppContext)
│
├── ai_engine/                 # Phân hệ Trợ lý AI và RAG
│   ├── agents/                # Tác tử vi phân DiffCopilotAgent (Myers Diff, Prompt Guardrails)
│   └── rag/                   # Hierarchical Chunker, Qdrant Vector Manager, Hybrid Search
│
├── docs/                      # TOÀN BỘ TÀI LIỆU ĐỒ ÁN ĐƯỢC TỔ CHỨC TẬP TRUNG
│   ├── chapters/              # Từng chương đồ án (Markdown và file Word đã biên dịch)
│   │   ├── Chuong_1_Gioi_thieu_de_tai.md (.docx)
│   │   ├── Chuong_2_Phan_tich_bai_toan.md (.docx)
│   │   ├── Chuong_3_Thiet_ke_he_thong.md (.docx)
│   │   ├── Chuong_4_Cai_dat_va_Thuc_nghiem.md (.docx)
│   │   └── Ket_luan_va_Huong_phat_trien.md (.docx)
│   ├── quyen_do_an/           # Các bản đóng tập hoàn chỉnh gửi GVHD và Hội đồng
│   │   ├── Quyen_Do_An_Tot_Nghiep_Toan_Tap_Chu_Dinh_Ha.docx
│   │   ├── Quyen_Do_An_Chuong_1_va_2_Chu_Dinh_Ha.docx
│   │   └── Quyen_Do_An_Chuong_1_2_va_3_Chu_Dinh_Ha.docx
│   ├── file_goc_chuong_1/     # Bản gốc Chương I do tác giả viết lại
│   │   └── CHƯƠNG I_ TỔNG QUAN VÀ GIỚI THIỆU BÀI TOÁN.docx
│   ├── assets_diagrams/       # Sơ đồ kiến trúc, BPMN, Sequence, Activity Diagram (PNG & Mermaid)
│   ├── references/            # Sổ tay phản biện và hướng dẫn thẩm tra thể chế
│   └── build_book_chapters.py # Script tự động biên dịch Markdown sang DOCX chuẩn học thuật
│
├── nginx/                     # Cấu hình Reverse Proxy triển khai an toàn
├── docker-compose.yml         # Cấu hình khởi chạy hạ tầng (Postgres, Redis, Qdrant, MinIO)
├── build_docs.bat             # File thực thi 1-click xuất bản lại toàn bộ tài liệu Word
├── run_backend.bat            # File khởi chạy nhanh Backend
├── run_frontend.bat           # File khởi chạy nhanh Frontend
├── deploy.ps1 / deploy.sh     # Script triển khai hệ thống tự động
└── README.md                  # Hướng dẫn tổng quan dự án
```

---

## 2. HƯỚNG DẪN KHỞI CHẠY HỆ THỐNG

### 2.1. Chạy Backend (FastAPI)
```powershell
# Cách 1: Chạy trực tiếp qua bat script tại thư mục gốc (Nhanh nhất)
.\run_backend.bat

# Cách 2: Chạy trực tiếp script python tại thư mục gốc
python run_backend.py

# Cách 3: Chạy từ thư mục backend (với môi trường ảo .venv)
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
python app/main.py
```
* API Documentation (Swagger UI): `http://localhost:8000/docs`

### 2.2. Chạy Frontend (Next.js 15)
```powershell
# Chạy trực tiếp qua bat script
.\run_frontend.bat

# Hoặc qua lệnh terminal
cd frontend
npm install
npm run dev
```
* Web Application: `http://localhost:3000`

### 2.3. Chạy Kiểm thử Hệ thống (Automated Tests)
```powershell
# Chạy kiểm thử Backend Pytest
$env:PYTHONPATH="."
pytest backend/tests -v
```

---

## 3. BIÊN DỊCH TÀI LIỆU VÀ QUYỂN ĐỒ ÁN
Để tạo mới hoặc cập nhật các file `.docx` từ các file `.md` đã chỉnh sửa:
```powershell
# Cách 1: Chạy file bat tại thư mục gốc
.\build_docs.bat

# Cách 2: Chạy trực tiếp script trong docs
python docs/build_book_chapters.py
```
Kết quả xuất bản sẽ nằm toàn bộ trong `docs/chapters/` và `docs/quyen_do_an/`.
