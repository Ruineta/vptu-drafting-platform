from datetime import datetime
from typing import List, Optional, Any, Dict
from pydantic import BaseModel, Field

# --- User & Auth ---
class DepartmentRef(BaseModel):
    id: str
    code: str
    name: str

class UserDTO(BaseModel):
    id: str
    username: str
    full_name: str
    position_title: str
    system_role: str
    department: DepartmentRef
    is_active: bool
    authz_version: int = 1
    scopes: List[str] = []

class UserRef(BaseModel):
    id: str
    full_name: str
    department_name: str

class LoginRequest(BaseModel):
    username: str
    password: str
    force_login: bool = False

class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int = 900
    refresh_token: Optional[str] = None
    scopes: List[str] = []
    user: UserDTO

class RefreshTokenRequest(BaseModel):
    refresh_token: Optional[str] = None

class LogoutResponse(BaseModel):
    revoked: bool = True
    message: str = "Đã đăng xuất và thu hồi phiên làm việc"

class SessionDTO(BaseModel):
    id: str
    family_id: str
    created_at: str
    last_used_at: str
    expires_at: str
    is_current: bool = False

class DemoAccountDTO(BaseModel):
    username: str
    full_name: str
    system_role: str
    position_title: str
    department_name: str

# --- Task & Members ---
class MemberDTO(BaseModel):
    user: UserRef
    task_role: str

class DocumentDTO(BaseModel):
    id: str
    kind: str
    version: str
    title: str
    is_frozen: bool

class TaskSummaryDTO(BaseModel):
    id: str
    task_code: str
    title: str
    document_type: str
    workflow_state: str
    pending_gate: str
    deadline: Optional[str] = None
    feedback_deadline: Optional[str] = None
    leader: UserRef
    lead_author: UserRef
    my_task_role: Optional[str] = None
    needs_my_action: bool
    updated_at: str

class ReferenceDTO(BaseModel):
    id: str
    task_id: str
    ref_type: str
    doc_number: str
    title: str
    issued_date: Optional[str] = None
    effective_status: str
    file_url: Optional[str] = None
    created_at: str

class ReferenceCreateInput(BaseModel):
    title: str
    doc_number: Optional[str] = "Tài liệu liên quan"
    ref_type: Optional[str] = "DIRECTIVE"
    file_name: Optional[str] = None
    file_url: Optional[str] = None

class TaskDetailDTO(TaskSummaryDTO):
    assignment_ref: Optional[str] = None
    orientation_text: Optional[str] = ""
    outline_content: Optional[str] = ""
    gate_note: Optional[str] = None
    is_baseline_locked: bool
    members: List[MemberDTO]
    allowed_actions: List[str]
    documents: List[DocumentDTO]
    references: List[ReferenceDTO] = []
    created_at: str

class OutlineSectionInput(BaseModel):
    code: str
    title: str
    description: Optional[str] = ""

class TaskCreateRequest(BaseModel):
    title: str
    document_type: str
    assignment_ref: Optional[str] = None
    orientation_text: Optional[str] = ""
    outline_content: Optional[str] = ""
    deadline: Optional[str] = None
    leader_id: Optional[str] = None
    lead_author_id: Optional[str] = None
    member_ids: Optional[List[str]] = None
    initial_sections: Optional[List[OutlineSectionInput]] = None
    reference_files: Optional[List[ReferenceCreateInput]] = None

class TaskPatchRequest(BaseModel):
    title: Optional[str] = None
    deadline: Optional[str] = None
    orientation_text: Optional[str] = None
    outline_content: Optional[str] = None
    assignment_ref: Optional[str] = None

class TransitionRequest(BaseModel):
    action: str
    note: Optional[str] = None
    payload: Optional[Dict[str, Any]] = None

class AddMemberRequest(BaseModel):
    user_id: str
    task_role: str

# --- References ---
class ReferenceCreateRequest(BaseModel):
    ref_type: str = "DIRECTIVE"
    doc_number: str = "Tài liệu liên quan"
    title: str
    issued_date: Optional[str] = None
    effective_status: str = "ACTIVE"
    file_name: Optional[str] = None
    file_url: Optional[str] = None

# --- Outline & Sections ---
class OutlineSectionDTO(BaseModel):
    id: Optional[str] = None
    code: str
    title: str
    description: str = ""
    order_index: int = 0
    assignee: Optional[UserRef] = None
    assignee_user_id: Optional[str] = None

class SectionPermSettingDTO(BaseModel):
    section_id: str
    user_id: str
    permission: str

class OutlineDTO(BaseModel):
    orientation_text: Optional[str] = ""
    outline_content: Optional[str] = ""
    sections: List[OutlineSectionDTO]
    permissions: List[SectionPermSettingDTO]

class OutlineUpdateRequest(BaseModel):
    orientation_text: Optional[str] = None
    outline_content: Optional[str] = None
    sections: Optional[List[OutlineSectionDTO]] = None

class SectionLockInfo(BaseModel):
    user_id: str
    user_name: str
    expires_at: str
    is_mine: bool

class SectionDTO(BaseModel):
    id: str
    document_id: str
    code: str
    title: str
    description: str
    order_index: int
    assignee: Optional[UserRef] = None
    content_html: str
    version_no: int
    updated_at: str
    updated_by_name: Optional[str] = None
    my_permission: str
    can_edit: bool
    lock: Optional[SectionLockInfo] = None
    open_comment_count: int = 0

class SectionContentUpdateRequest(BaseModel):
    content_html: str
    lock_token: str
    base_version: int
    force_overwrite: bool = False

class SectionAutoMergeRequest(BaseModel):
    my_content_html: str
    base_version: int

class SectionAutoMergeResponse(BaseModel):
    has_conflict: bool
    merged_content_html: str
    conflict_markers: Optional[List[str]] = None
    server_version: int
    updated_by_name: str

class SectionRevisionDTO(BaseModel):
    id: str
    version_no: int
    content_html: str
    edited_by: Optional[UserRef] = None
    created_at: str


class CollabTokenResponse(BaseModel):
    collab_token: str
    token_type: str = "collab"
    expires_in: int
    task_id: str
    doc_id: str
    section_id: str
    permission: str
    can_edit: bool
    draft_ver: int


class DocumentCollabTokenResponse(BaseModel):
    collab_token: str
    token_type: str = "collab"
    expires_in: int
    task_id: str
    doc_id: str
    editable_section_ids: List[str] = []


class SectionYjsStateResponse(BaseModel):
    section_id: str
    draft_ver: int
    yjs_update_b64: str
    state_vector_b64: str
    content_html: str
    has_yjs_state: bool


class SectionYjsSyncRequest(BaseModel):
    draft_ver: Optional[int] = None
    update_b64: Optional[str] = None
    state_vector_b64: Optional[str] = None
    content_html: Optional[str] = None
    create_revision: bool = False
    force_resolve: bool = False


class SectionYjsSyncResponse(BaseModel):
    section_id: str
    draft_ver: int
    previous_draft_ver: int
    merged_from_stale_ver: bool
    overlap_checked: bool = False
    server_diff_b64: str
    state_vector_b64: str
    content_html: str
    updated_at: str

# --- Comments & AI Copilot ---
class DiffOp(BaseModel):
    op: str  # EQUAL, DELETE, INSERT
    text: str

class CitationItem(BaseModel):
    doc_number: str
    excerpt: str
    score: float

class SuggestionDTO(BaseModel):
    id: str
    comment_id: str
    original_excerpt: str
    suggested_text: str
    diff_ops: List[DiffOp]
    justification: str
    legal_citations: List[CitationItem]
    confidence: float
    nli_passed: bool
    decision: str
    final_text: Optional[str] = None

class CommentCreateRequest(BaseModel):
    section_id: str
    anchor_text: str
    start_offset: int = 0
    end_offset: int = 0
    content: str
    parent_id: Optional[str] = None

class CommentResolveRequest(BaseModel):
    resolution: Optional[str] = "ACCEPTED"  # ACCEPTED, PARTIAL, EXPLAINED
    explanation: Optional[str] = None
    revised_text: Optional[str] = None

class CommentDTO(BaseModel):
    id: str
    section_id: str
    section_title: str
    parent_id: Optional[str] = None
    author: UserRef
    anchor_text: str
    start_offset: int
    end_offset: int
    content: str
    status: str
    created_at: str
    resolution: Optional[str] = None
    explanation: Optional[str] = None
    revised_text: Optional[str] = None
    can_resolve: bool = False
    replies: List['CommentDTO'] = []
    latest_suggestion: Optional[SuggestionDTO] = None

class DiffDecisionRequest(BaseModel):
    decision: str  # ACCEPTED, MODIFIED, REJECTED
    final_text: Optional[str] = None

# --- Feedback & Resolution Matrix ---
class FeedbackItemDTO(BaseModel):
    id: str
    comment_id: Optional[str] = None
    section_id: str
    section_title: str
    source_name: str
    source_unit: str
    content: str
    anchor_text: str
    resolution: str
    explanation: Optional[str] = None
    revised_text: Optional[str] = None
    conflict_group: Optional[str] = None
    leader_decision: Optional[str] = None
    leader_note: Optional[str] = None
    applied_to_v2: bool

class FeedbackUpdateRequest(BaseModel):
    resolution: str
    explanation: Optional[str] = None
    revised_text: Optional[str] = None
    conflict_group: Optional[str] = None

class FeedbackAdjudicateRequest(BaseModel):
    decision: str  # APPROVED_THIS, REJECTED_THIS
    note: Optional[str] = None

# --- Compliance Linter ---
class ViolationItem(BaseModel):
    rule_id: str
    severity: str
    message: str
    suggestion: str

class ComplianceReportDTO(BaseModel):
    id: str
    document_kind: str
    run_by: UserRef
    score: int
    error_count: int
    warning_count: int
    is_passed: bool
    violations: List[ViolationItem]
    created_at: str

class ComplianceRunRequest(BaseModel):
    document_kind: str = "DU_THAO"
    signer_title: str = "TM. BAN THƯỜNG VỤ - BÍ THƯ"

# --- Dossier & Packaging ---
class DossierPackageDTO(BaseModel):
    id: str
    signed_by: UserRef
    signed_at: str
    items: List[Dict[str, Any]]
    checksum: str

class PackageCheckItem(BaseModel):
    code: str
    label: str
    ready: bool
    detail: str

class PackageStatusDTO(BaseModel):
    items: List[PackageCheckItem]
    can_sign: bool
    package: Optional[DossierPackageDTO] = None

# --- Dashboard & Admin ---
class DashboardStatsDTO(BaseModel):
    total: int
    in_progress: int
    waiting_me: int
    finalized: int

class DashboardDTO(BaseModel):
    pending: List[TaskSummaryDTO]
    stats: DashboardStatsDTO

class DepartmentDTO(BaseModel):
    id: str
    code: str
    name: str
    is_internal: bool

class AdminUserCreateRequest(BaseModel):
    username: str
    password: str
    full_name: str
    position_title: str = "Chuyên viên"
    system_role: str = "STAFF"
    department_id: str
    is_active: bool = True

class AdminUserPatchRequest(BaseModel):
    full_name: Optional[str] = None
    position_title: Optional[str] = None
    system_role: Optional[str] = None
    department_id: Optional[str] = None
    is_active: Optional[bool] = None
    password: Optional[str] = None

class ActiveLockDTO(BaseModel):
    section_id: str
    section_title: str
    task_code: str
    user_name: str
    expires_at: str

class TimelineItemDTO(BaseModel):
    at: str
    user_name: str
    action: str
    detail: Optional[Dict[str, Any]] = None
