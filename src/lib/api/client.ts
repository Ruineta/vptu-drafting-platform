// REST API Client chuẩn hóa lỗi, Refresh Token Rotation và Concurrency Mutex

import { ApiErrorResponse, LoginResponse } from '../types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

export const AUTH_REFRESHED_EVENT = 'vptu:auth-refreshed';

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

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as LoginResponse;
      if (typeof window !== 'undefined' && data?.access_token) {
        localStorage.setItem('token', data.access_token);
        if (data.user) {
          localStorage.setItem('user', JSON.stringify(data.user));
        }
        window.dispatchEvent(
          new CustomEvent(AUTH_REFRESHED_EVENT, {
            detail: { token: data.access_token, user: data.user },
          })
        );
      }
      return data?.access_token || null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

function clearAuthAndRedirectToLogin() {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    if (!window.location.pathname.includes('/login')) {
      window.location.href = '/login';
    }
  }
}

export async function apiClient<T>(
  endpoint: string,
  options: RequestInit = {},
  hasRetried = false
): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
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
    if (!hasRetried && !isAuthBypassEndpoint && typeof window !== 'undefined') {
      const newToken = await refreshAccessTokenSingleFlight();
      if (newToken) {
        return apiClient<T>(endpoint, options, true);
      }
    }
    if (!normalizedEndpoint.startsWith('/auth/login')) {
      clearAuthAndRedirectToLogin();
    }
    throw new ApiError(401, { code: 'UNAUTHORIZED', message: 'Phiên làm việc đã hết hạn' });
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
