import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column, String, Boolean, Text, Integer, Float, ForeignKey, DateTime, BigInteger, JSON, LargeBinary, UniqueConstraint
)
from sqlalchemy.orm import relationship, backref
from backend.app.models.base import Base

def gen_uuid_str():
    return str(uuid.uuid4())

def utc_now_naive():
    return datetime.now(timezone.utc).replace(tzinfo=None)

class Department(Base):
    __tablename__ = "departments"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    code = Column(String(50), unique=True, nullable=False, index=True)
    name = Column(String(255), nullable=False)
    is_internal = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    users = relationship("User", back_populates="department")

class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    department_id = Column(String(36), ForeignKey("departments.id"), nullable=False)
    username = Column(String(100), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    position_title = Column(String(255), default="Chuyên viên", nullable=False)
    system_role = Column(String(50), default="STAFF", nullable=False)  # LEADER, STAFF, CLERK, ADMIN
    digital_cert_id = Column(String(255), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    authz_version = Column(Integer, default=1, nullable=False)
    created_at = Column(DateTime, default=utc_now_naive, nullable=False)

    department = relationship("Department", back_populates="users", lazy="joined")
    task_memberships = relationship("TaskMember", back_populates="user", cascade="all, delete-orphan")
    leading_tasks = relationship("Task", foreign_keys="Task.leader_id", back_populates="leader")
    author_tasks = relationship("Task", foreign_keys="Task.lead_author_id", back_populates="lead_author")
    sessions = relationship("UserSession", back_populates="user", cascade="all, delete-orphan")


class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    family_id = Column(String(36), nullable=False, index=True)
    refresh_token_hash = Column(String(64), unique=True, nullable=False, index=True)
    parent_token_hash = Column(String(64), nullable=True)
    is_revoked = Column(Boolean, default=False, nullable=False)
    revoked_reason = Column(String(100), nullable=True)
    revoked_at = Column(DateTime, nullable=True)
    last_used_at = Column(DateTime, default=utc_now_naive, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=utc_now_naive, nullable=False)

    user = relationship("User", back_populates="sessions")

class Task(Base):
    __tablename__ = "tasks"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    task_code = Column(String(100), unique=True, nullable=False, index=True)
    title = Column(String(500), nullable=False)
    document_type = Column(String(50), nullable=False)  # KE_HOACH, NGHI_QUYET, CHI_THI, QUY_DINH, DE_AN, TO_TRINH, BAO_CAO
    assignment_ref = Column(String(255), nullable=True)
    orientation_text = Column(Text, nullable=True)
    outline_content = Column(Text, nullable=True)
    deadline = Column(DateTime, nullable=True)
    
    leader_id = Column(String(36), ForeignKey("users.id"), nullable=False)
    lead_author_id = Column(String(36), ForeignKey("users.id"), nullable=False)
    
    workflow_state = Column(String(50), default="INITIAL", nullable=False)
    pending_gate = Column(String(50), default="NONE", nullable=False)
    gate_note = Column(Text, nullable=True)
    
    is_baseline_locked = Column(Boolean, default=False, nullable=False)
    baseline_approved_at = Column(DateTime, nullable=True)
    v2_synced_at = Column(DateTime, nullable=True)
    
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    leader = relationship("User", foreign_keys=[leader_id], back_populates="leading_tasks")
    lead_author = relationship("User", foreign_keys=[lead_author_id], back_populates="author_tasks")
    members = relationship("TaskMember", back_populates="task", cascade="all, delete-orphan")
    references = relationship("ReferenceDocument", back_populates="task", cascade="all, delete-orphan")
    documents = relationship("Document", back_populates="task", cascade="all, delete-orphan")
    feedback_items = relationship("FeedbackItem", back_populates="task", cascade="all, delete-orphan")
    compliance_reports = relationship("ComplianceReport", back_populates="task", cascade="all, delete-orphan")
    package = relationship("DossierPackage", uselist=False, back_populates="task", cascade="all, delete-orphan")

class TaskMember(Base):
    __tablename__ = "task_members"
    __table_args__ = (UniqueConstraint('task_id', 'user_id', name='uq_task_user'),)

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    task_id = Column(String(36), ForeignKey("tasks.id"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False)
    task_role = Column(String(50), nullable=False)  # LEAD_AUTHOR, SECTION_AUTHOR, REVIEWER
    added_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    task = relationship("Task", back_populates="members")
    user = relationship("User", back_populates="task_memberships")

class ReferenceDocument(Base):
    __tablename__ = "reference_documents"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    task_id = Column(String(36), ForeignKey("tasks.id"), nullable=False)
    ref_type = Column(String(30), nullable=False)  # LEGAL, DIRECTIVE, GUIDANCE
    doc_number = Column(String(100), nullable=False)
    title = Column(String(500), nullable=False)
    issued_date = Column(DateTime, nullable=True)
    effective_status = Column(String(20), default="ACTIVE", nullable=False)  # ACTIVE, EXPIRED
    file_url = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    task = relationship("Task", back_populates="references")

class Document(Base):
    __tablename__ = "documents"
    __table_args__ = (UniqueConstraint('task_id', 'kind', 'version', name='uq_task_doc_version'),)

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    task_id = Column(String(36), ForeignKey("tasks.id"), nullable=False)
    kind = Column(String(50), default="DU_THAO", nullable=False)  # DU_THAO, TO_TRINH
    version = Column(String(20), default="V1", nullable=False)  # V1, V2
    title = Column(String(500), nullable=False)
    is_frozen = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    task = relationship("Task", back_populates="documents")
    sections = relationship("DocumentSection", back_populates="document", cascade="all, delete-orphan", order_by="DocumentSection.order_index")

class DocumentSection(Base):
    __tablename__ = "document_sections"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    document_id = Column(String(36), ForeignKey("documents.id"), nullable=False)
    code = Column(String(50), nullable=False)  # SEC_I, SEC_II...
    title = Column(String(255), nullable=False)
    description = Column(Text, default="", nullable=False)
    order_index = Column(Integer, default=0, nullable=False)
    assignee_user_id = Column(String(36), ForeignKey("users.id"), nullable=True)
    content_html = Column(Text, default="", nullable=False)
    yjs_state = Column(LargeBinary, nullable=True)
    version_no = Column(Integer, default=1, nullable=False)
    updated_by = Column(String(36), nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    document = relationship("Document", back_populates="sections")
    assignee = relationship("User", foreign_keys=[assignee_user_id])
    permissions = relationship("SectionPermission", back_populates="section", cascade="all, delete-orphan")
    revisions = relationship("SectionRevision", back_populates="section", cascade="all, delete-orphan", order_by="desc(SectionRevision.version_no)")
    comments = relationship("Comment", back_populates="section", cascade="all, delete-orphan")

class SectionPermission(Base):
    __tablename__ = "section_permissions"
    __table_args__ = (UniqueConstraint('section_id', 'user_id', name='uq_section_user_perm'),)

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    section_id = Column(String(36), ForeignKey("document_sections.id"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False)
    permission = Column(String(20), default="VIEW", nullable=False)  # VIEW, COMMENT, EDIT
    granted_by = Column(String(36), ForeignKey("users.id"), nullable=True)
    granted_at = Column(DateTime, default=utc_now_naive, nullable=False)

    section = relationship("DocumentSection", back_populates="permissions")
    user = relationship("User", foreign_keys=[user_id])

class SectionRevision(Base):
    __tablename__ = "section_revisions"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    section_id = Column(String(36), ForeignKey("document_sections.id"), nullable=False)
    version_no = Column(Integer, nullable=False)
    content_html = Column(Text, nullable=False)
    yjs_state = Column(LargeBinary, nullable=True)
    edited_by = Column(String(36), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    section = relationship("DocumentSection", back_populates="revisions")
    editor = relationship("User", foreign_keys=[edited_by])

class SectionLock(Base):
    __tablename__ = "section_locks"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    section_id = Column(String(36), unique=True, nullable=False, index=True)
    user_id = Column(String(36), nullable=False)
    user_name = Column(String(255), nullable=False)
    lock_token = Column(String(100), nullable=False)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

class Comment(Base):
    __tablename__ = "comments"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    task_id = Column(String(36), ForeignKey("tasks.id"), nullable=False)
    section_id = Column(String(36), ForeignKey("document_sections.id"), nullable=False)
    parent_id = Column(String(36), ForeignKey("comments.id"), nullable=True)
    author_id = Column(String(36), ForeignKey("users.id"), nullable=False)
    anchor_text = Column(Text, nullable=False)
    start_offset = Column(Integer, default=0, nullable=False)
    end_offset = Column(Integer, default=0, nullable=False)
    content = Column(Text, nullable=False)
    status = Column(String(30), default="OPEN", nullable=False)  # OPEN, RESOLVED
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    section = relationship("DocumentSection", back_populates="comments")
    author = relationship("User", foreign_keys=[author_id])
    suggestions = relationship("AIDiffSuggestion", back_populates="comment", cascade="all, delete-orphan")
    replies = relationship("Comment", backref=backref("parent", remote_side=[id]), cascade="all, delete-orphan")

class AIDiffSuggestion(Base):
    __tablename__ = "ai_diff_suggestions"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    comment_id = Column(String(36), ForeignKey("comments.id"), nullable=False)
    original_excerpt = Column(Text, nullable=False)
    suggested_text = Column(Text, nullable=False)
    diff_ops = Column(JSON, nullable=True)
    justification = Column(Text, nullable=False)
    legal_citations = Column(JSON, nullable=True)
    confidence = Column(Float, default=0.9, nullable=False)
    nli_passed = Column(Boolean, default=True, nullable=False)
    decision = Column(String(30), default="PENDING", nullable=False)  # PENDING, ACCEPTED, MODIFIED, REJECTED
    final_text = Column(Text, nullable=True)
    decided_by = Column(String(36), ForeignKey("users.id"), nullable=True)
    decided_at = Column(DateTime, nullable=True)

    comment = relationship("Comment", back_populates="suggestions")

class FeedbackItem(Base):
    __tablename__ = "feedback_items"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    task_id = Column(String(36), ForeignKey("tasks.id"), nullable=False)
    comment_id = Column(String(36), ForeignKey("comments.id"), nullable=True)
    section_id = Column(String(36), ForeignKey("document_sections.id"), nullable=False)
    source_name = Column(String(255), nullable=False)
    source_unit = Column(String(255), nullable=False)
    content = Column(Text, nullable=False)
    anchor_text = Column(Text, default="", nullable=False)
    resolution = Column(String(50), default="PENDING", nullable=False)  # PENDING, ACCEPTED, PARTIAL, EXPLAINED
    explanation = Column(Text, nullable=True)
    revised_text = Column(Text, nullable=True)
    conflict_group = Column(String(50), nullable=True)
    leader_decision = Column(String(50), nullable=True)  # APPROVED_THIS, REJECTED_THIS
    leader_note = Column(Text, nullable=True)
    applied_to_v2 = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    task = relationship("Task", back_populates="feedback_items")
    section = relationship("DocumentSection")

class ComplianceReport(Base):
    __tablename__ = "compliance_reports"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    task_id = Column(String(36), ForeignKey("tasks.id"), nullable=False)
    document_kind = Column(String(50), default="DU_THAO", nullable=False)
    run_by = Column(String(36), ForeignKey("users.id"), nullable=False)
    score = Column(Integer, default=100, nullable=False)
    error_count = Column(Integer, default=0, nullable=False)
    warning_count = Column(Integer, default=0, nullable=False)
    is_passed = Column(Boolean, default=True, nullable=False)
    violations = Column(JSON, default=list, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    task = relationship("Task", back_populates="compliance_reports")
    runner = relationship("User", foreign_keys=[run_by])

class DossierPackage(Base):
    __tablename__ = "dossier_packages"

    id = Column(String(36), primary_key=True, default=gen_uuid_str)
    task_id = Column(String(36), ForeignKey("tasks.id"), unique=True, nullable=False)
    signed_by = Column(String(36), ForeignKey("users.id"), nullable=False)
    signed_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    items = Column(JSON, nullable=False)
    checksum = Column(String(64), nullable=False)

    task = relationship("Task", back_populates="package")
    signer = relationship("User", foreign_keys=[signed_by])

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    task_id = Column(String(36), nullable=True, index=True)
    user_id = Column(String(36), nullable=False)
    user_name = Column(String(255), nullable=True)
    action = Column(String(100), nullable=False)
    entity = Column(String(50), nullable=False)
    entity_id = Column(String(36), nullable=False)
    detail = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
