// TypeScript Definitions khớp 100% backend schemas (docs/design/System_Design_Spec.md mục 6)

export type SystemRole = 'ADMIN' | 'LEADER' | 'STAFF' | 'CLERK';
export type TaskRole = 'LEADER' | 'LEAD_AUTHOR' | 'SECTION_AUTHOR' | 'COLLABORATOR' | 'REVIEWER' | 'CLERK';
export type WorkflowState = 'INITIAL' | 'OUTLINE_LOCKED' | 'V1_DRAFTING' | 'FEEDBACK_COLLECTED' | 'V2_REVISING' | 'V2_FINALIZED';
export type PendingGate = 'NONE' | 'OUTLINE_REVIEW' | 'V1_RELEASE_REVIEW' | 'COMPLIANCE_REVIEW' | 'READY_TO_SIGN';
export type SectionPermissionType = 'NONE' | 'READ' | 'WRITE' | 'VIEW' | 'COMMENT' | 'EDIT';

export interface DepartmentRef {
  id: string;
  code: string;
  name: string;
}

export interface UserDTO {
  id: string;
  username: string;
  full_name: string;
  position_title: string;
  system_role: SystemRole;
  department: DepartmentRef;
  is_active: boolean;
  authz_version?: number;
  scopes?: string[];
}

export interface UserRef {
  id: string;
  full_name: string;
  department_name: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  expires_in?: number;
  scopes?: string[];
  user: UserDTO;
}

export interface SessionDTO {
  id: string;
  family_id: string;
  created_at: string;
  last_used_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface DemoAccountDTO {
  username: string;
  full_name: string;
  system_role: string;
  position_title: string;
  department_name: string;
}

export interface MemberDTO {
  user: UserRef;
  task_role: TaskRole;
}

export interface DocumentDTO {
  id: string;
  kind: 'DU_THAO' | 'TO_TRINH';
  version: 'V1' | 'V2';
  title: string;
  is_frozen: boolean;
}

export interface TaskSummaryDTO {
  id: string;
  task_code: string;
  title: string;
  document_type: string;
  workflow_state: WorkflowState;
  pending_gate: PendingGate;
  deadline?: string | null;
  leader: UserRef;
  lead_author: UserRef;
  my_task_role?: TaskRole | null;
  needs_my_action: boolean;
  updated_at: string;
}

export interface TaskDetailDTO extends TaskSummaryDTO {
  assignment_ref?: string | null;
  orientation_text?: string | null;
  outline_content?: string | null;
  gate_note?: string | null;
  is_baseline_locked: boolean;
  members: MemberDTO[];
  allowed_actions: string[];
  documents: DocumentDTO[];
  references?: ReferenceDTO[];
  created_at: string;
}

export interface TaskCreateRequest {
  title: string;
  document_type: string;
  assignment_ref?: string;
  orientation_text?: string;
  outline_content?: string;
  deadline?: string;
  leader_id?: string;
  lead_author_id?: string;
  member_ids?: string[];
  initial_sections?: Array<{
    code: string;
    title: string;
    description?: string;
  }>;
  reference_files?: Array<{
    title: string;
    doc_number?: string;
    ref_type?: string;
    file_name?: string;
    file_url?: string;
  }>;
}

export interface TaskPatchRequest {
  title?: string;
  deadline?: string;
  orientation_text?: string;
  outline_content?: string;
  assignment_ref?: string;
}

export interface TransitionRequest {
  action: string;
  note?: string;
  payload?: Record<string, any>;
}

export interface AddMemberRequest {
  user_id: string;
  task_role: TaskRole;
}

export interface ReferenceDTO {
  id: string;
  task_id: string;
  ref_type: string;
  doc_number: string;
  title: string;
  issued_date?: string | null;
  effective_status: string;
  file_url?: string | null;
  created_at: string;
}

export interface ReferenceCreateRequest {
  ref_type: string;
  doc_number: string;
  title: string;
  issued_date?: string | null;
  effective_status?: string;
  file_url?: string | null;
}

export interface OutlineSectionDTO {
  id?: string | null;
  code: string;
  title: string;
  description?: string;
  order_index?: number;
  assignee?: UserRef | null;
  assignee_user_id?: string | null;
}

export interface SectionPermSettingDTO {
  section_id: string;
  user_id: string;
  permission: SectionPermissionType;
}

export interface OutlineDTO {
  orientation_text?: string | null;
  outline_content?: string | null;
  sections: OutlineSectionDTO[];
  permissions: SectionPermSettingDTO[];
}

export interface OutlineUpdateRequest {
  orientation_text?: string;
  outline_content?: string;
  sections?: OutlineSectionDTO[];
}

export interface SectionLockInfo {
  user_id: string;
  user_name: string;
  expires_at: string;
  is_mine: boolean;
}

export interface SectionDTO {
  id: string;
  document_id: string;
  code: string;
  title: string;
  description: string;
  order_index: number;
  assignee?: UserRef | null;
  content_html: string;
  version_no: number;
  updated_at: string;
  my_permission: SectionPermissionType;
  can_edit: boolean;
  lock?: SectionLockInfo | null;
  open_comment_count: number;
}

export interface SectionContentUpdateRequest {
  content_html: string;
  lock_token: string;
  base_version: number;
  force_overwrite?: boolean;
}

export interface VersionConflictData {
  server_version: number;
  server_content_html: string;
  updated_by_name: string;
  updated_at?: string;
  message: string;
}

export interface SectionAutoMergeResponse {
  has_conflict: boolean;
  merged_content_html: string;
  server_version: number;
  updated_by_name: string;
  conflict_markers?: string[] | null;
}

export interface CollabTokenResponse {
  collab_token: string;
  token_type: string;
  expires_in: number;
  task_id: string;
  doc_id: string;
  section_id: string;
  permission: string;
  can_edit: boolean;
  draft_ver: number;
}

export interface DocumentCollabTokenResponse {
  collab_token: string;
  token_type: string;
  expires_in: number;
  task_id: string;
  doc_id: string;
  editable_section_ids: string[];
}

export interface SectionYjsStateResponse {
  section_id: string;
  draft_ver: number;
  yjs_update_b64: string;
  state_vector_b64: string;
  content_html: string;
  has_yjs_state: boolean;
}

export interface SectionYjsSyncRequest {
  draft_ver?: number;
  update_b64?: string;
  state_vector_b64?: string;
  content_html?: string;
  create_revision?: boolean;
  force_resolve?: boolean;
}

export interface SectionYjsSyncResponse {
  section_id: string;
  draft_ver: number;
  previous_draft_ver: number;
  merged_from_stale_ver: boolean;
  overlap_checked?: boolean;
  server_diff_b64: string;
  state_vector_b64: string;
  content_html: string;
  updated_at: string;
}

export interface SemanticOverlapRegion {
  base_excerpt: string;
  server_excerpt: string;
  client_excerpt: string;
}

export interface SectionRevisionDTO {
  id: string;
  version_no: number;
  content_html: string;
  edited_by?: UserRef | null;
  created_at: string;
}

export interface DiffOp {
  op: 'EQUAL' | 'DELETE' | 'INSERT';
  text: string;
}

export interface CitationItem {
  doc_number: string;
  excerpt: string;
  score: number;
}

export interface SuggestionDTO {
  id: string;
  comment_id: string;
  original_excerpt: string;
  suggested_text: string;
  diff_ops: DiffOp[];
  justification: string;
  legal_citations: CitationItem[];
  confidence: number;
  nli_passed: boolean;
  decision: 'PENDING' | 'ACCEPTED' | 'MODIFIED' | 'REJECTED';
  final_text?: string | null;
}

export interface CommentCreateRequest {
  section_id: string;
  anchor_text: string;
  start_offset?: number;
  end_offset?: number;
  content: string;
  parent_id?: string | null;
}

export interface CommentResolveRequest {
  resolution?: 'ACCEPTED' | 'PARTIAL' | 'EXPLAINED';
  explanation?: string | null;
  revised_text?: string | null;
}

export interface CommentDTO {
  id: string;
  section_id: string;
  section_title: string;
  parent_id?: string | null;
  author: UserRef;
  anchor_text: string;
  start_offset: number;
  end_offset: number;
  content: string;
  status: 'OPEN' | 'RESOLVED' | 'WONTFIX';
  created_at: string;
  resolution?: 'PENDING' | 'ACCEPTED' | 'PARTIAL' | 'EXPLAINED' | null;
  explanation?: string | null;
  revised_text?: string | null;
  can_resolve?: boolean;
  replies: CommentDTO[];
  latest_suggestion?: SuggestionDTO | null;
  copilot_suggestion?: SuggestionDTO | any | null;
}

export interface DiffDecisionRequest {
  decision: 'ACCEPTED' | 'MODIFIED' | 'REJECTED';
  final_text?: string | null;
}

export interface FeedbackItemDTO {
  id: string;
  comment_id?: string | null;
  section_id: string;
  section_title: string;
  source_name: string;
  source_unit: string;
  content: string;
  anchor_text: string;
  resolution: 'PENDING' | 'ACCEPTED' | 'PARTIAL' | 'EXPLAINED' | 'REJECTED';
  explanation?: string | null;
  revised_text?: string | null;
  conflict_group?: string | null;
  leader_decision?: string | null;
  leader_note?: string | null;
  applied_to_v2: boolean;
}

export interface FeedbackUpdateRequest {
  resolution: string;
  explanation?: string | null;
  revised_text?: string | null;
  conflict_group?: string | null;
}

export interface FeedbackAdjudicateRequest {
  decision: 'APPROVED_THIS' | 'REJECTED_THIS';
  note?: string | null;
}

export interface ViolationItem {
  rule_id: string;
  severity: 'ERROR' | 'WARNING' | 'INFO';
  message: string;
  suggestion: string;
}

export interface ComplianceReportDTO {
  id: string;
  document_kind: string;
  run_by: UserRef;
  score: number;
  error_count: number;
  warning_count: number;
  is_passed: boolean;
  violations: ViolationItem[];
  created_at: string;
}

export interface ComplianceRunRequest {
  document_kind: string;
  signer_title?: string;
}

export interface DossierPackageDTO {
  id: string;
  signed_by: UserRef;
  signed_at: string;
  items: Array<{
    kind: string;
    filename: string;
    sha256: string;
    size_bytes: number;
  }>;
  checksum: string;
}

export interface PackageCheckItem {
  code: string;
  label: string;
  ready: boolean;
  detail: string;
}

export interface PackageStatusDTO {
  items: PackageCheckItem[];
  can_sign: boolean;
  package?: DossierPackageDTO | null;
}

export interface DashboardStatsDTO {
  total: number;
  in_progress: number;
  waiting_me: number;
  finalized: number;
}

export interface DashboardDTO {
  pending: TaskSummaryDTO[];
  stats: DashboardStatsDTO;
}

export interface DepartmentDTO {
  id: string;
  code: string;
  name: string;
  is_internal: boolean;
}

export interface AdminUserCreateRequest {
  username: string;
  password: string;
  full_name: string;
  position_title?: string;
  system_role: SystemRole;
  department_id: string;
  is_active?: boolean;
}

export interface AdminUserPatchRequest {
  full_name?: string;
  position_title?: string;
  system_role?: SystemRole;
  department_id?: string;
  is_active?: boolean;
  password?: string;
}

export interface ActiveLockDTO {
  section_id: string;
  section_title: string;
  task_code: string;
  user_name: string;
  expires_at: string;
}

export interface TimelineItemDTO {
  at: string;
  user_name: string;
  action: string;
  detail?: Record<string, any> | null;
}

export interface LegalDocumentItem {
  id: string;
  doc_number: string;
  title: string;
  ref_type: string;
  issued_date: string;
}

export interface ApiErrorResponse {
  code: string;
  message: string;
  failed_guards?: string[];
}
