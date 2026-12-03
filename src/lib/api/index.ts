// Hợp đồng gọi API RESTful phía Frontend khớp 100% backend FastAPI v1

import { apiClient } from './client';
import {
  LoginResponse,
  DemoAccountDTO,
  UserDTO,
  SessionDTO,
  TaskSummaryDTO,
  TaskDetailDTO,
  TaskCreateRequest,
  TaskPatchRequest,
  TransitionRequest,
  AddMemberRequest,
  ReferenceDTO,
  ReferenceCreateRequest,
  OutlineDTO,
  OutlineUpdateRequest,
  SectionDTO,
  SectionContentUpdateRequest,
  SectionRevisionDTO,
  SectionAutoMergeResponse,
  CollabTokenResponse,
  DocumentCollabTokenResponse,
  SectionYjsStateResponse,
  SectionYjsSyncRequest,
  SectionYjsSyncResponse,
  CommentDTO,
  CommentCreateRequest,
  CommentResolveRequest,
  SuggestionDTO,
  DiffDecisionRequest,
  FeedbackItemDTO,
  FeedbackUpdateRequest,
  FeedbackAdjudicateRequest,
  ComplianceReportDTO,
  ComplianceRunRequest,
  PackageStatusDTO,
  DashboardDTO,
  DepartmentDTO,
  AdminUserCreateRequest,
  AdminUserPatchRequest,
  ActiveLockDTO,
  TimelineItemDTO,
  LegalDocumentItem,
} from '../types';

export const authApi = {
  login: (data: { username: string; password: string; force_login?: boolean }) =>
    apiClient<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  refresh: () =>
    apiClient<LoginResponse>('/auth/refresh', {
      method: 'POST',
    }),
  logout: () =>
    apiClient<{ revoked: boolean; message: string }>('/auth/logout', {
      method: 'POST',
    }),
  logoutAll: () =>
    apiClient<{ revoked: boolean; message: string }>('/auth/logout-all', {
      method: 'POST',
    }),
  listSessions: () => apiClient<SessionDTO[]>('/auth/sessions'),
  getMe: () => apiClient<UserDTO>('/auth/me'),
  getDemoAccounts: () => apiClient<DemoAccountDTO[]>('/auth/demo-accounts'),
};

export const dashboardApi = {
  get: () => apiClient<DashboardDTO>('/dashboard'),
};

export const tasksApi = {
  list: async (scope: 'mine' | 'archive' = 'mine', q?: string, page: number = 1, size: number = 20) => {
    if (scope === 'archive') {
      return tasksApi.archive(q, page, size);
    }
    const params = new URLSearchParams({ scope, page: String(page), size: String(size) });
    if (q) params.set('q', q);
    const res = await apiClient<any>(`/tasks?${params.toString()}`);
    let items: any = [];
    if (res && Array.isArray(res.items)) {
      items = [...res.items];
      items.total = res.total || res.items.length;
      items.page = res.page || page;
      items.size = res.size || size;
      items.totalPages = Math.ceil((items.total || 1) / (items.size || 20));
      return items as TaskSummaryDTO[];
    }
    if (Array.isArray(res)) {
      items = [...res];
      items.total = res.length;
      items.page = 1;
      items.size = res.length;
      items.totalPages = 1;
      return items as TaskSummaryDTO[];
    }
    return [] as TaskSummaryDTO[];
  },
  archive: async (q?: string, page: number = 1, size: number = 20) => {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (q) params.set('q', q);
    let res: any;
    try {
      res = await apiClient<any>(`/tasks/archive?${params.toString()}`);
    } catch {
      const fallbackParams = new URLSearchParams({ scope: 'archive', page: String(page), size: String(size) });
      if (q) fallbackParams.set('q', q);
      res = await apiClient<any>(`/tasks?${fallbackParams.toString()}`);
    }
    let items: any = [];
    if (res && Array.isArray(res.items)) {
      items = [...res.items];
      items.total = res.total || res.items.length;
      items.page = res.page || page;
      items.size = res.size || size;
      items.totalPages = Math.ceil((items.total || 1) / (items.size || 20));
      return items as TaskSummaryDTO[];
    }
    if (Array.isArray(res)) {
      items = [...res];
      items.total = res.length;
      items.page = 1;
      items.size = res.length;
      items.totalPages = 1;
      return items as TaskSummaryDTO[];
    }
    return [] as TaskSummaryDTO[];
  },
  create: (data: TaskCreateRequest) =>
    apiClient<TaskDetailDTO>('/tasks', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getDetail: (id: string) => apiClient<TaskDetailDTO>(`/tasks/${id}`),
  patch: (id: string, data: TaskPatchRequest) =>
    apiClient<TaskDetailDTO>(`/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  applyTransition: (id: string, data: TransitionRequest) =>
    apiClient<TaskDetailDTO>(`/tasks/${id}/transitions`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  addMember: (id: string, data: AddMemberRequest) =>
    apiClient<TaskDetailDTO>(`/tasks/${id}/members`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  addReference: (taskId: string, data: { title: string; doc_number?: string; ref_type?: string; file_name?: string; file_url?: string }) =>
    apiClient<ReferenceDTO>(`/tasks/${taskId}/references`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteReference: (taskId: string, refId: string) =>
    apiClient<{ ok: boolean }>(`/tasks/${taskId}/references/${refId}`, {
      method: 'DELETE',
    }),
  removeMember: (id: string, userId: string) =>
    apiClient<void>(`/tasks/${id}/members/${userId}`, {
      method: 'DELETE',
    }),
};

export const referencesApi = {
  list: (taskId: string) => apiClient<ReferenceDTO[]>(`/tasks/${taskId}/references`),
  add: (taskId: string, data: ReferenceCreateRequest) =>
    apiClient<ReferenceDTO>(`/tasks/${taskId}/references`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  delete: (taskId: string, refId: string) =>
    apiClient<void>(`/tasks/${taskId}/references/${refId}`, {
      method: 'DELETE',
    }),
};

export const outlineApi = {
  get: (taskId: string) => apiClient<OutlineDTO>(`/tasks/${taskId}/outline`),
  update: (taskId: string, data: OutlineUpdateRequest) =>
    apiClient<OutlineDTO>(`/tasks/${taskId}/outline`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  setPermissions: (taskId: string, permissions: Array<{ section_id: string; user_id: string; permission: string }>) =>
    apiClient<OutlineDTO>(`/tasks/${taskId}/outline/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissions }),
    }),
};

export const sectionsApi = {
  list: (taskId: string, kind = 'DU_THAO', version = 'V1') =>
    apiClient<SectionDTO[]>(`/tasks/${taskId}/sections?kind=${kind}&version=${version}`),
  initToTrinh: (taskId: string) =>
    apiClient<SectionDTO[]>(`/tasks/${taskId}/to-trinh/init`, {
      method: 'POST',
    }),
  updateToTrinhSections: (
    taskId: string,
    sections: Array<{ id?: string; code?: string; title: string; description?: string; order_index?: number }>
  ) =>
    apiClient<SectionDTO[]>(`/tasks/${taskId}/to-trinh/sections`, {
      method: 'PUT',
      body: JSON.stringify({ sections }),
    }),
  getDetail: (sectionId: string) => apiClient<SectionDTO>(`/sections/${sectionId}`),
  getCollabToken: (sectionId: string) =>
    apiClient<CollabTokenResponse>(`/sections/${sectionId}/collab-token`, {
      method: 'POST',
    }),
  getDocumentCollabToken: (docId: string) =>
    apiClient<DocumentCollabTokenResponse>(`/documents/${docId}/collab-token`, {
      method: 'POST',
    }),
  getYjsState: (sectionId: string, collabToken?: string) =>
    apiClient<SectionYjsStateResponse>(`/sections/${sectionId}/yjs-state`, {
      headers: collabToken ? { 'X-Collab-Token': collabToken } : undefined,
    }),
  syncYjs: (
    sectionId: string,
    data: SectionYjsSyncRequest,
    options?: { collabToken?: string; ifMatch?: number }
  ) => {
    const headers: Record<string, string> = {};
    if (options?.collabToken) headers['X-Collab-Token'] = options.collabToken;
    if (options?.ifMatch !== undefined) headers['If-Match'] = `"${options.ifMatch}"`;
    return apiClient<SectionYjsSyncResponse>(`/sections/${sectionId}/yjs-sync`, {
      method: 'POST',
      headers,
      body: JSON.stringify(data),
    });
  },
  acquireLock: (sectionId: string) =>
    apiClient<{ section_id: string; lock_token: string; expires_at: string; ttl_seconds: number }>(
      `/sections/${sectionId}/lock`,
      { method: 'POST' }
    ),
  heartbeatLock: (sectionId: string, lockToken: string) =>
    apiClient<{ renewed: boolean; expires_at: string }>(
      `/sections/${sectionId}/lock/heartbeat?lock_token=${encodeURIComponent(lockToken)}`,
      {
        method: 'POST',
        body: JSON.stringify({ lock_token: lockToken }),
      }
    ),
  releaseLock: (sectionId: string, lockToken: string) =>
    apiClient<void>(`/sections/${sectionId}/lock?lock_token=${encodeURIComponent(lockToken)}`, {
      method: 'DELETE',
    }),
  updateContent: (
    sectionId: string,
    data: SectionContentUpdateRequest,
    options?: { collabToken?: string }
  ) => {
    const headers: Record<string, string> = {
      'If-Match': `"${data.base_version}"`,
    };
    if (options?.collabToken) {
      headers['X-Collab-Token'] = options.collabToken;
    }
    return apiClient<SectionDTO>(`/sections/${sectionId}/content`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(data),
    });
  },
  autoMerge: (sectionId: string, data: { my_content_html: string; base_version: number }) =>
    apiClient<SectionAutoMergeResponse>(`/sections/${sectionId}/auto-merge`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getRevisions: (sectionId: string) => apiClient<SectionRevisionDTO[]>(`/sections/${sectionId}/revisions`),
};

function resolveWsBaseUrl(): string {
  const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';
  if (/^https?:\/\//i.test(apiBase)) {
    return apiBase.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
  }
  if (typeof window !== 'undefined') {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const normalized = apiBase.startsWith('/') ? apiBase : `/${apiBase}`;
    return `${wsProto}//${window.location.host}${normalized}`;
  }
  return `ws://localhost:8000${apiBase.startsWith('/') ? apiBase : `/${apiBase}`}`;
}

export function buildSectionWsUrl(sectionId: string, collabToken: string): string {
  return `${resolveWsBaseUrl()}/ws/sections/${encodeURIComponent(sectionId)}?token=${encodeURIComponent(collabToken)}`;
}

export function buildDocumentWsUrl(docId: string, collabToken: string): string {
  return `${resolveWsBaseUrl()}/ws/documents/${encodeURIComponent(docId)}?token=${encodeURIComponent(collabToken)}`;
}

export const commentsApi = {
  list: (taskId: string) => apiClient<CommentDTO[]>(`/tasks/${taskId}/comments`),
  create: (taskId: string, data: CommentCreateRequest) =>
    apiClient<CommentDTO>(`/tasks/${taskId}/comments`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  resolve: (commentId: string, data?: CommentResolveRequest) =>
    apiClient<CommentDTO>(`/comments/${commentId}/resolve`, {
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
    }),
  patchStatus: (commentId: string, status: 'OPEN' | 'RESOLVED' | 'WONTFIX') =>
    apiClient<CommentDTO>(`/comments/${commentId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
};

export const copilotApi = {
  generateSuggestion: (commentId: string) =>
    apiClient<SuggestionDTO>(`/comments/${commentId}/copilot-suggestions`, {
      method: 'POST',
    }),
  submitDecision: (suggestionId: string, data: DiffDecisionRequest) =>
    apiClient<SuggestionDTO>(`/copilot-suggestions/${suggestionId}/decision`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export const feedbackApi = {
  list: (taskId: string) => apiClient<FeedbackItemDTO[]>(`/tasks/${taskId}/feedback-items`),
  update: (taskId: string, itemId: string, data: FeedbackUpdateRequest) =>
    apiClient<FeedbackItemDTO>(`/tasks/${taskId}/feedback-items/${itemId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  adjudicate: (taskId: string, itemId: string, data: FeedbackAdjudicateRequest) =>
    apiClient<FeedbackItemDTO>(`/tasks/${taskId}/feedback-items/${itemId}/adjudicate`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  syncToV2: (taskId: string) =>
    apiClient<{ synced_count: number; message: string }>(`/tasks/${taskId}/feedback-items/sync-to-v2`, {
      method: 'POST',
    }),
};

export const complianceApi = {
  run: (taskId: string, data: ComplianceRunRequest) =>
    apiClient<ComplianceReportDTO>(`/tasks/${taskId}/compliance-reports`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getLatest: (taskId: string, kind = 'DU_THAO') =>
    apiClient<ComplianceReportDTO>(`/tasks/${taskId}/compliance-reports/latest?kind=${kind}`),
};

export const packageApi = {
  getStatus: (taskId: string) => apiClient<PackageStatusDTO>(`/tasks/${taskId}/package`),
  exportDoc: (taskId: string, kind = 'DU_THAO') =>
    `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1'}/tasks/${taskId}/package/export?kind=${kind}`,
};

export const legalApi = {
  list: (q?: string) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    return apiClient<LegalDocumentItem[]>(`/legal-documents?${params.toString()}`);
  },
};

export const usersApi = {
  list: (deptId?: string) => {
    const params = new URLSearchParams();
    if (deptId) params.set('dept_id', deptId);
    return apiClient<UserDTO[]>(`/users?${params.toString()}`);
  },
};

export const adminApi = {
  listDepartments: () => apiClient<DepartmentDTO[]>('/admin/departments'),
  listUsers: () => apiClient<UserDTO[]>('/admin/users'),
  createUser: (data: AdminUserCreateRequest) =>
    apiClient<UserDTO>('/admin/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  patchUser: (userId: string, data: AdminUserPatchRequest) =>
    apiClient<UserDTO>(`/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  listActiveLocks: () => apiClient<ActiveLockDTO[]>('/admin/active-locks'),
  forceReleaseLock: (sectionId: string) =>
    apiClient<{ unlocked: boolean }>(`/admin/active-locks/${sectionId}`, {
      method: 'DELETE',
    }),
  listAuditLogs: async (taskId?: string) => {
    const params = new URLSearchParams();
    if (taskId) params.set('task_id', taskId);
    const res = await apiClient<any>(`/admin/audit-logs?${params.toString()}`);
    if (res && Array.isArray(res.items)) {
      return res.items as TimelineItemDTO[];
    }
    if (Array.isArray(res)) {
      return res as TimelineItemDTO[];
    }
    return [] as TimelineItemDTO[];
  },
};
