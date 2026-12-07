'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { UserDTO } from '@/lib/types';
import { authApi } from '@/lib/api';
import {
  AUTH_REFRESHED_EVENT,
  SINGLE_ACCOUNT_PER_DEVICE,
  clearStoredAuth,
  getStoredRefreshToken,
  getStoredToken,
  setStoredAuth,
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

    window.addEventListener(AUTH_REFRESHED_EVENT, handleTokenRefreshed);

    const handleStorageSync = (ev: StorageEvent) => {
      if (SINGLE_ACCOUNT_PER_DEVICE && ev.key === 'token' && !ev.newValue) {
        setToken(null);
        setUser(null);
        router.push('/login');
      }
    };
    if (SINGLE_ACCOUNT_PER_DEVICE) {
      window.addEventListener('storage', handleStorageSync);
    }

    const savedToken = getStoredToken();
    if (!savedToken) {
      setIsLoading(false);
      return () => {
        window.removeEventListener(AUTH_REFRESHED_EVENT, handleTokenRefreshed);
        if (SINGLE_ACCOUNT_PER_DEVICE) {
          window.removeEventListener('storage', handleStorageSync);
        }
      };
    }

    setToken(savedToken);
    authApi
      .getMe()
      .then((userData) => {
        setUser(userData);
        setStoredAuth(savedToken, userData);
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
      if (SINGLE_ACCOUNT_PER_DEVICE) {
        window.removeEventListener('storage', handleStorageSync);
      }
    };
  }, [router]);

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
