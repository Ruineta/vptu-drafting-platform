'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/Button';
import { Lock, ArrowRight, AlertTriangle } from 'lucide-react';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [sessionConflict, setSessionConflict] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const router = useRouter();

  const performLogin = async (forceLogin = false) => {
    if (!username.trim() || !password) {
      setError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu');
      return;
    }

    try {
      setLoading(true);
      setError('');
      setSessionConflict(null);
      const user = await login(username.trim(), password, forceLogin);
      if (user.system_role === 'ADMIN') {
        router.push('/admin');
      } else {
        router.push('/');
      }
    } catch (err: any) {
      if (err?.code === 'SESSION_ALREADY_ACTIVE' || err?.status === 409) {
        setSessionConflict(
          err.message || 'Tài khoản này đang được sử dụng trên một thiết bị khác.'
        );
      } else {
        setError(err.message || 'Tên đăng nhập hoặc mật khẩu không chính xác');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(false);
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-slate-100 font-sans">
      <div
        className="relative hidden lg:flex lg:w-1/2 xl:w-7/12 flex-col justify-end p-12 text-white overflow-hidden bg-slate-900"
        style={{
          backgroundImage: `url('/images/khue-van-cac.jpg')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/40 to-slate-950/20" />
        <div className="relative z-10 max-w-xl">
          <h1 className="text-3xl xl:text-4xl font-bold tracking-tight text-white drop-shadow-md">
            Nền tảng cộng tác soạn thảo số
          </h1>
        </div>
      </div>

      <div className="w-full lg:w-1/2 xl:w-5/12 flex flex-col justify-center items-center p-6 sm:p-10 overflow-y-auto">
        <div className="max-w-md w-full my-auto space-y-6">
          <div className="lg:hidden text-center mb-2">
            <h1 className="text-xl font-bold text-slate-900">
              Nền tảng cộng tác soạn thảo số
            </h1>
          </div>

          <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6 sm:p-8">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Lock className="w-5 h-5 text-blue-700" />
                Đăng nhập
              </h2>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tên đăng nhập
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  className="w-full px-3.5 py-2.5 border rounded-lg text-sm border-slate-300 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 focus:outline-none transition-all text-slate-900"
                  placeholder="Nhập tên đăng nhập..."
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mật khẩu
                </label>
                <input
                  type="password"
                  autoComplete="current-password"
                  className="w-full px-3.5 py-2.5 border rounded-lg text-sm border-slate-300 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 focus:outline-none transition-all text-slate-900"
                  placeholder="Nhập mật khẩu..."
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Ghi nhớ đăng nhập</span>
                </label>
              </div>

              {sessionConflict && (
                <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-2.5">
                  <div className="flex items-start gap-2 font-medium">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{sessionConflict}</span>
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => performLogin(true)}
                    className="w-full py-2 px-3 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs transition-colors disabled:opacity-60"
                  >
                    Đăng xuất thiết bị kia và tiếp tục đăng nhập
                  </button>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {error}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white font-medium text-sm rounded-lg shadow-sm transition-all"
                loading={loading}
              >
                Đăng nhập
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
