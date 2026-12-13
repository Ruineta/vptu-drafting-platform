'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { UserDTO } from '@/lib/types';
import { authApi } from '@/lib/api';
import {
  AUTH_KICKED_EVENT,
  AUTH_REFRESHED_EVENT,
  SINGLE_ACCOUNT_PER_DEVICE,
  clearStoredAuth,
  getStoredRefreshToken,
  getStoredToken,
  setStoredAuth,
  tryRestoreSessionFromCookie,
} from '@/lib/api/client';

interface AuthContextType {
  user: UserDTO | null;
  token: string | null;
  isLoading: boolean;
  login: (username: string, password: string, forceLogin?: boolean) => Promise<UserDTO>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  hasScope: (scope: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const handleTokenRefreshed = (ev: Event) => {
      const customEv = ev as CustomEvent<{ token?: string; user?: UserDTO }>;
      if (customEv.detail?.token) {
        setToken(customEv.detail.token);
      }
      if (customEv.detail?.user) {
        setUser(customEv.detail.user);
      }
    };

    const handleKicked = () => {
      setToken(null);
      setUser(null);
      router.replace('/login?reason=replaced');
    };

    window.addEventListener(AUTH_REFRESHED_EVENT, handleTokenRefreshed);
    window.addEventListener(AUTH_KICKED_EVENT, handleKicked);

    const handleStorageSync = (ev: StorageEvent) => {
      if (!SINGLE_ACCOUNT_PER_DEVICE) return;
      if (ev.key === 'token' && !ev.newValue) {
        setToken(null);
        setUser(null);
        router.push('/login');
      } else if (ev.key === 'token' && ev.newValue) {
        setToken(ev.newValue);
        const rawUser = window.localStorage.getItem('user');
        if (rawUser) {
          try {
            setUser(JSON.parse(rawUser));
          } catch {
            // ignore
          }
        }
        authApi
          .getMe()
          .then((u) => {
            setUser(u);
            setStoredAuth(ev.newValue!, u);
          })
          .catch(() => {});
      }
    };
    if (SINGLE_ACCOUNT_PER_DEVICE) {
      window.addEventListener('storage', handleStorageSync);
    }

    const savedToken = getStoredToken();
    if (!savedToken) {
      if (SINGLE_ACCOUNT_PER_DEVICE) {
        tryRestoreSessionFromCookie()
          .then((restored) => {
            if (restored) {
              setToken(restored.token);
              setUser(restored.user);
            }
          })
          .finally(() => {
            setIsLoading(false);
          });
      } else {
        setIsLoading(false);
      }
      return () => {
        window.removeEventListener(AUTH_REFRESHED_EVENT, handleTokenRefreshed);
        window.removeEventListener(AUTH_KICKED_EVENT, handleKicked);
        if (SINGLE_ACCOUNT_PER_DEVICE) {
          window.removeEventListener('storage', handleStorageSync);
        }
      };
    }

    setToken(savedToken);
    authApi
      .getMe()
      .then((userData) => {
        const latestToken = getStoredToken() || savedToken;
        setToken(latestToken);
        setUser(userData);
        setStoredAuth(latestToken, userData);
      })
      .catch(() => {
        clearStoredAuth();
        setToken(null);
        setUser(null);
      })
      .finally(() => {
        setIsLoading(false);
      });

    return () => {
      window.removeEventListener(AUTH_REFRESHED_EVENT, handleTokenRefreshed);
      window.removeEventListener(AUTH_KICKED_EVENT, handleKicked);
      if (SINGLE_ACCOUNT_PER_DEVICE) {
        window.removeEventListener('storage', handleStorageSync);
      }
    };
  }, [router]);

  // Heartbeat định kỳ kiểm tra phiên để tự động đá ngay nếu tài khoản đăng nhập ở máy khác
  useEffect(() => {
    if (!user || !token) return;

    const verifyActiveSession = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      authApi.getMe().catch(() => {
        // apiClient tự xử lý 401 SESSION_REPLACED và chuyển về /login kèm cảnh báo
      });
    };

    const intervalId = window.setInterval(verifyActiveSession, 5000);
    window.addEventListener('focus', verifyActiveSession);
    document.addEventListener('visibilitychange', verifyActiveSession);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', verifyActiveSession);
      document.removeEventListener('visibilitychange', verifyActiveSession);
    };
  }, [user, token]);

  const login = async (username: string, password: string, forceLogin = false) => {
    setIsLoading(true);
    try {
      const res = await authApi.login({ username, password, force_login: forceLogin });
      setStoredAuth(res.access_token, res.user, res.refresh_token);
      setToken(res.access_token);
      setUser(res.user);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    try {
      await authApi.logout(SINGLE_ACCOUNT_PER_DEVICE ? undefined : getStoredRefreshToken());
    } catch {
      // Vẫn xóa trạng thái cục bộ ngay cả khi token đã hết hạn
    }
    clearStoredAuth();
    setToken(null);
    setUser(null);
    router.push('/login');
  };

  const refreshUser = async () => {
    try {
      const userData = await authApi.getMe();
      setUser(userData);
      const currentToken = getStoredToken();
      if (currentToken) {
        setStoredAuth(currentToken, userData);
      }
    } catch {
      // ignore
    }
  };

  const hasScope = (scope: string) => {
    return Boolean(user?.scopes?.includes(scope));
  };

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, logout, refreshUser, hasScope }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
