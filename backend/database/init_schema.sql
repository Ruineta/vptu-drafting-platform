-- ====================================================================
-- CƠ SỞ DỮ LIỆU HỆ THỐNG AI COPILOT VĂN PHÒNG THÀNH ỦY HÀ NỘI
-- Chuẩn hóa: PostgreSQL 16 Enterprise (3NF)
-- Tác giả: Chu Đình Hà - MSSV: 20225712 (Đại học Bách Khoa Hà Nội)
-- ====================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. BẢNG PHÒNG BAN & CƠ QUAN LIÊN QUAN
CREATE TABLE IF NOT EXISTS departments (
    id VARCHAR(36) PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    is_internal_vptu BOOLEAN DEFAULT TRUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 2. BẢNG NGƯỜI DÙNG & TÀI KHOẢN TÁC NGHIỆP
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY,
    department_id VARCHAR(36) NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
    username VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL, -- LEAD_AUTHOR, SECTION_AUTHOR, VAN_THU, LEADERSHIP
    digital_cert_id VARCHAR(255),
    signature_img TEXT,
    is_active BOOLEAN DEFAULT TRUE NOT NULL
);

-- 3. BẢNG NHIỆM VỤ SOẠN THẢO (HỒ SƠ CÔNG VIỆC CTI)
CREATE TABLE IF NOT EXISTS tasks (
    id VARCHAR(36) PRIMARY KEY,
    task_code VARCHAR(100) UNIQUE NOT NULL,
    title VARCHAR(500) NOT NULL,
    document_type VARCHAR(50) NOT NULL, -- NGHI_QUYET, CHI_THI, QUY_DINH, KE_HOACH, TO_TRINH
    workflow_state VARCHAR(50) DEFAULT 'INITIAL' NOT NULL,
    lead_author_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    orientation_text TEXT,
    is_baseline_locked BOOLEAN DEFAULT FALSE NOT NULL,
    deadline TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 4. BẢNG THỰC THỂ TÀI LIỆU DỰ THẢO (V1, V2)
CREATE TABLE IF NOT EXISTS documents (
    id VARCHAR(36) PRIMARY KEY,
    task_id VARCHAR(36) NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    version_tag VARCHAR(20) NOT NULL, -- DRAFT_V1, DRAFT_V2
    title VARCHAR(500) NOT NULL,
    is_frozen BOOLEAN DEFAULT FALSE NOT NULL,
    signed_pdf_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 5. BẢNG PHÂN VÙNG ĐỀ MỤC VĂN BẢN (SECTION-BASED PERMISSION)
CREATE TABLE IF NOT EXISTS document_sections (
    id VARCHAR(36) PRIMARY KEY,
    document_id VARCHAR(36) NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    section_code VARCHAR(50) NOT NULL, -- SEC_I_DANH_GIA, SEC_II_MUC_TIEU, SEC_III_KINH_TE, SEC_IV_TO_CHUC
    title VARCHAR(255) NOT NULL,
    assigned_dept_id VARCHAR(36) NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
    assigned_user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    content_html TEXT DEFAULT '' NOT NULL,
    order_index INTEGER DEFAULT 0 NOT NULL,
    version_counter INTEGER DEFAULT 1 NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 6. BẢNG KHÓA MỀM ĐỀ MỤC (SOFT SECTION LOCKING)
CREATE TABLE IF NOT EXISTS section_locks (
    section_id VARCHAR(36) PRIMARY KEY REFERENCES document_sections(id) ON DELETE CASCADE,
    locked_by_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lock_token VARCHAR(64) NOT NULL,
    acquired_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);

-- 7. BẢNG BÌNH LUẬN PHẢN BIỆN DẠNG THREADED GẮN NEO
CREATE TABLE IF NOT EXISTS comments (
    id VARCHAR(36) PRIMARY KEY,
    section_id VARCHAR(36) NOT NULL REFERENCES document_sections(id) ON DELETE CASCADE,
    author_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    parent_id VARCHAR(36) REFERENCES comments(id) ON DELETE CASCADE,
    anchor_text TEXT NOT NULL,
    start_offset INTEGER DEFAULT 0 NOT NULL,
    end_offset INTEGER DEFAULT 0 NOT NULL,
    comment_text TEXT NOT NULL,
    status VARCHAR(30) DEFAULT 'OPEN' NOT NULL, -- OPEN, AI_SUGGESTED, RESOLVED, REJECTED
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 8. BẢNG ĐỀ XUẤT VI PHÂN AI COPILOT
CREATE TABLE IF NOT EXISTS ai_diff_suggestions (
    id VARCHAR(36) PRIMARY KEY,
    comment_id VARCHAR(36) NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    original_excerpt TEXT NOT NULL,
    suggested_text TEXT NOT NULL,
    diff_patch_json JSONB,
    justification TEXT NOT NULL,
    confidence_score FLOAT DEFAULT 0.95 NOT NULL,
    decision_status VARCHAR(30) DEFAULT 'PENDING' NOT NULL, -- PENDING, ACCEPTED, REJECTED, MODIFIED
    decided_by_user VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    decided_at TIMESTAMP WITH TIME ZONE
);

-- 9. BẢNG MA TRẬN TIẾP THU - GIẢI TRÌNH & XUNG ĐỘT QUAN ĐIỂM
CREATE TABLE IF NOT EXISTS feedback_items (
    id VARCHAR(36) PRIMARY KEY,
    task_id VARCHAR(36) NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    source_agency VARCHAR(255) NOT NULL,
    target_clause VARCHAR(100) NOT NULL,
    content TEXT NOT NULL,
    has_conflict BOOLEAN DEFAULT FALSE NOT NULL,
    conflict_summary TEXT,
    option_1_json JSONB,
    option_2_json JSONB,
    selected_option VARCHAR(20),
    resolution_status VARCHAR(50) DEFAULT 'UNRESOLVED' NOT NULL,
    leader_approved BOOLEAN DEFAULT FALSE NOT NULL
);

-- 10. BẢNG NHẬT KÝ TRUY VẾT AN TOÀN THÔNG TIN (AUDIT TRAIL)
CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGSERIAL PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    action_type VARCHAR(100) NOT NULL,
    entity_name VARCHAR(50) NOT NULL,
    entity_id VARCHAR(36) NOT NULL,
    diff_payload JSONB,
    ip_address VARCHAR(45) DEFAULT '127.0.0.1' NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- CHỈ MỤC TỐI ƯU HÓA TRUY VẤN
CREATE INDEX IF NOT EXISTS idx_sections_document_id ON document_sections(document_id);
CREATE INDEX IF NOT EXISTS idx_comments_section_id ON comments(section_id);
CREATE INDEX IF NOT EXISTS idx_feedback_task_id ON feedback_items(task_id);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at DESC);
