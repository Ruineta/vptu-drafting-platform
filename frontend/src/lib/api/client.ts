// REST API Client chuẩn hóa lỗi, Refresh Token Rotation và Concurrency Mutex

import { ApiErrorResponse, LoginResponse, UserDTO } from '../types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

// true = khóa 1 tài khoản/1 thiết bị (dùng localStorage chung); false = mỗi tab 1 tài khoản (sessionStorage) để test
export const SINGLE_ACCOUNT_PER_DEVICE =
  process.env.NEXT_PUBLIC_SINGLE_ACCOUNT_PER_DEVICE !== 'false';

export const AUTH_REFRESHED_EVENT = 'vptu:auth-refreshed';
export const AUTH_KICKED_EVENT = 'vptu:auth-kicked';
export const SESSION_KICKED_STORAGE_KEY = 'vptu_session_kicked_notice';

export function setSessionKickedNotice(message: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SESSION_KICKED_STORAGE_KEY, message);
  } catch {
    // ignore
  }
}

export function consumeSessionKickedNotice(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const msg = window.sessionStorage.getItem(SESSION_KICKED_STORAGE_KEY);
    if (msg) {
      window.sessionStorage.removeItem(SESSION_KICKED_STORAGE_KEY);
    }
    return msg;
  } catch {
    return null;
  }
}

const TOKEN_KEY = 'token';
const USER_KEY = 'user';
const REFRESH_TOKEN_KEY = 'refresh_token';

function getAuthStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  return SINGLE_ACCOUNT_PER_DEVICE ? window.localStorage : window.sessionStorage;
}

export function getStoredToken(): string | null {
  return getAuthStorage()?.getItem(TOKEN_KEY) ?? null;
}

export function getStoredRefreshToken(): string | null {
  return getAuthStorage()?.getItem(REFRESH_TOKEN_KEY) ?? null;
}

export function setStoredAuth(
  token: string,
  user?: unknown,
  refreshToken?: string | null
): void {
  const storage = getAuthStorage();
  if (!storage) return;
  storage.setItem(TOKEN_KEY, token);
  if (user !== undefined) {
    storage.setItem(USER_KEY, JSON.stringify(user));
  }
  if (!SINGLE_ACCOUNT_PER_DEVICE && refreshToken) {
    storage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }
}

export function clearStoredAuth(): void {
  const storage = getAuthStorage();
  if (!storage) return;
  storage.removeItem(TOKEN_KEY);
  storage.removeItem(USER_KEY);
  storage.removeItem(REFRESH_TOKEN_KEY);
}

export class ApiError extends Error {
  code: string;
  failed_guards?: string[];
  status: number;
  data?: any;

  constructor(status: number, data: ApiErrorResponse & Record<string, any>) {
    super(data.message || 'Lỗi hệ thống');
    this.name = 'ApiError';
    this.status = status;
    this.code = data.code || 'UNKNOWN_ERROR';
    this.failed_guards = data.failed_guards;
    this.data = data;
  }
}

interface RefreshAttemptResult {
  token: string | null;
  user?: UserDTO | null;
  kickedMessage?: string;
}

let refreshPromise: Promise<RefreshAttemptResult> | null = null;

async function refreshAccessTokenSingleFlight(): Promise<RefreshAttemptResult> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async (): Promise<RefreshAttemptResult> => {
    try {
      const storedRefresh = !SINGLE_ACCOUNT_PER_DEVICE ? getStoredRefreshToken() : null;
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        ...(storedRefresh ? { body: JSON.stringify({ refresh_token: storedRefresh }) } : {}),
      });
      if (!res.ok) {
        let kickedMessage: string | undefined;
        try {
          const errJson = await res.json();
          const detail = errJson?.detail && typeof errJson.detail === 'object' ? errJson.detail : errJson;
          if (detail?.code === 'SESSION_REPLACED') {
            kickedMessage =
              detail.message ||
              'Tài khoản của bạn đã được đăng nhập trên một thiết bị khác. Phiên làm việc hiện tại đã bị đăng xuất, vui lòng đăng nhập lại.';
          }
        } catch {
          // ignore
        }
        return { token: null, kickedMessage };
      }
      const data = (await res.json()) as LoginResponse;
      if (typeof window !== 'undefined' && data?.access_token) {
        setStoredAuth(data.access_token, data.user, data.refresh_token);
        window.dispatchEvent(
          new CustomEvent(AUTH_REFRESHED_EVENT, {
            detail: { token: data.access_token, user: data.user },
          })
        );
      }
      return { token: data?.access_token || null, user: data?.user || null };
    } catch {
      return { token: null };
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function tryRestoreSessionFromCookie(): Promise<{ token: string; user: UserDTO } | null> {
  if (typeof window === 'undefined') return null;
  const res = await refreshAccessTokenSingleFlight();
  if (res.token && res.user) {
    return { token: res.token, user: res.user };
  }
  return null;
}

function clearAuthAndRedirectToLogin(kickedMessage?: string) {
  if (typeof window !== 'undefined') {
    clearStoredAuth();
    if (kickedMessage) {
      setSessionKickedNotice(kickedMessage);
      window.dispatchEvent(new CustomEvent(AUTH_KICKED_EVENT, { detail: { message: kickedMessage } }));
    }
    if (!window.location.pathname.includes('/login')) {
      window.location.href = kickedMessage ? '/login?reason=replaced' : '/login';
    }
  }
}

export async function apiClient<T>(
  endpoint: string,
  options: RequestInit = {},
  hasRetried = false
): Promise<T> {
  const token = getStoredToken();

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(!isFormData && options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE}${normalizedEndpoint}`;

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  const isAuthBypassEndpoint =
    normalizedEndpoint.startsWith('/auth/login') ||
    normalizedEndpoint.startsWith('/auth/refresh') ||
    normalizedEndpoint.startsWith('/auth/logout');

  if (res.status === 401) {
    let errCode = 'UNAUTHORIZED';
    let errMsg = 'Phiên làm việc đã hết hạn';
    try {
      const parsed = await res.json();
      const d = parsed?.detail && typeof parsed.detail === 'object' ? parsed.detail : parsed;
      if (d?.code) errCode = d.code;
      if (d?.message) errMsg = d.message;
    } catch {
      // ignore
    }

    if (errCode === 'SESSION_REPLACED') {
      if (!normalizedEndpoint.startsWith('/auth/login')) {
        clearAuthAndRedirectToLogin(errMsg);
      }
      throw new ApiError(401, { code: 'SESSION_REPLACED', message: errMsg });
    }

    if (!hasRetried && !isAuthBypassEndpoint && typeof window !== 'undefined') {
      const refreshRes = await refreshAccessTokenSingleFlight();
      if (refreshRes.token) {
        return apiClient<T>(endpoint, options, true);
      }
      if (refreshRes.kickedMessage) {
        clearAuthAndRedirectToLogin(refreshRes.kickedMessage);
        throw new ApiError(401, { code: 'SESSION_REPLACED', message: refreshRes.kickedMessage });
      }
    }
    if (!normalizedEndpoint.startsWith('/auth/login')) {
      clearAuthAndRedirectToLogin();
    }
    throw new ApiError(401, { code: errCode, message: errMsg });
  }

  if (!res.ok) {
    let errorData: ApiErrorResponse = {
      code: 'HTTP_ERROR',
      message: `Yêu cầu thất bại (${res.status})`,
    };
    try {
      const parsed = await res.json();
      if (parsed && typeof parsed === 'object') {
        const d = parsed.detail && typeof parsed.detail === 'object' ? parsed.detail : parsed;
        errorData = {
          code: d.code || parsed.code || 'HTTP_ERROR',
          message: d.message || (typeof parsed.detail === 'string' ? parsed.detail : res.statusText),
          failed_guards: d.failed_guards || parsed.failed_guards,
          ...d,
        };
      }
    } catch {
      // Ignored
    }
    throw new ApiError(res.status, errorData);
  }

  if (res.status === 204) {
    return {} as T;
  }

  return res.json();
}
