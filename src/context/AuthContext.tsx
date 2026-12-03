'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { UserDTO } from '@/lib/types';
import { authApi } from '@/lib/api';
import { AUTH_REFRESHED_EVENT } from '@/lib/api/client';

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

    const savedToken = localStorage.getItem('token');
    if (!savedToken) {
      setIsLoading(false);
      return () => {
        window.removeEventListener(AUTH_REFRESHED_EVENT, handleTokenRefreshed);
      };
    }

    setToken(savedToken);
    authApi
      .getMe()
      .then((userData) => {
        setUser(userData);
        localStorage.setItem('user', JSON.stringify(userData));
      })
      .catch(() => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setToken(null);
        setUser(null);
      })
      .finally(() => {
        setIsLoading(false);
      });

    return () => {
      window.removeEventListener(AUTH_REFRESHED_EVENT, handleTokenRefreshed);
    };
  }, []);

  const login = async (username: string, password: string, forceLogin = false) => {
    setIsLoading(true);
    try {
      const res = await authApi.login({ username, password, force_login: forceLogin });
      localStorage.setItem('token', res.access_token);
      localStorage.setItem('user', JSON.stringify(res.user));
      setToken(res.access_token);
      setUser(res.user);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Vẫn xóa trạng thái cục bộ ngay cả khi token đã hết hạn
    }
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
    router.push('/login');
  };

  const refreshUser = async () => {
    try {
      const userData = await authApi.getMe();
      setUser(userData);
      localStorage.setItem('user', JSON.stringify(userData));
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
