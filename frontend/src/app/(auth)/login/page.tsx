'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { authApi } from '@/lib/api';
import { SINGLE_ACCOUNT_PER_DEVICE } from '@/lib/api/client';
import { DemoAccountDTO } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { Lock, UserCheck, ArrowRight, AlertTriangle } from 'lucide-react';

interface DemoAccountItem {
  username: string;
  full_name: string;
  position_title: string;
  department_name: string;
  role_description: string;
  system_role: string;
}

const DEFAULT_DEMO_ACCOUNTS: DemoAccountItem[] = [
  {
    username: 'chudinhha',
    full_name: 'Chu Đình Hà',
    position_title: 'Chuyên viên chính',
    department_name: 'Phòng Tổng hợp',
    role_description: 'Chủ trì: Khởi tạo hồ sơ, soạn đề cương & tiếp thu giải trình',
    system_role: 'STAFF',
  },
  {
    username: 'levannam',
    full_name: 'Lê Văn Nam',
    position_title: 'Chuyên viên chuyên trách',
    department_name: 'Phòng Kinh tế',
    role_description: 'Phối hợp: Biên soạn đề mục kinh tế & ngân sách',
    system_role: 'STAFF',
  },
  {
    username: 'phamthulan',
    full_name: 'Phạm Thu Lan',
    position_title: 'Chuyên viên',
    department_name: 'Phòng Văn hóa – Xã hội',
    role_description: 'Phối hợp: Biên soạn đề mục văn hóa & xã hội',
    system_role: 'STAFF',
  },
  {
    username: 'nguyenvanan',
    full_name: 'Nguyễn Văn An',
    position_title: 'Phó Chánh Văn phòng',
    department_name: 'Lãnh đạo Văn phòng Thành ủy',
    role_description: 'Lãnh đạo phụ trách: Giao việc, duyệt đề cương & ký duyệt',
    system_role: 'LEADER',
  },
  {
    username: 'hoangquocbao',
    full_name: 'Hoàng Quốc Bảo',
    position_title: 'Quản trị viên Hệ thống',
    department_name: 'Trung tâm CNTT & Dữ liệu Đảng bộ',
    role_description: 'Quản trị: Quản lý người dùng, cây phòng ban & ATTT',
    system_role: 'ADMIN',
  },
  {
    username: 'stc_reviewer',
    full_name: 'Đỗ Minh Tuấn',
    position_title: 'Đại diện Sở Tài chính',
    department_name: 'Sở Tài chính Hà Nội',
    role_description: 'Tổ Biên tập ngoài: Tham gia góp ý phản biện neo ngữ cảnh',
    system_role: 'STAFF',
  },
];

export default function LoginPage() {
  const [username, setUsername] = useState('chudinhha');
  const [password, setPassword] = useState('Vptu@2026');
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [sessionConflict, setSessionConflict] = useState<string | null>(null);
  const [deviceBlocked, setDeviceBlocked] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountDTO[]>([]);

  const { user, login, logout } = useAuth();
  const router = useRouter();
  const isDemo = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  const isLocalDeviceBlocked = SINGLE_ACCOUNT_PER_DEVICE && Boolean(user);

  useEffect(() => {
    if (isDemo) {
      authApi.getDemoAccounts()
        .then((accounts) => {
          if (accounts && accounts.length > 0) {
            setDemoAccounts(accounts);
          }
        })
        .catch(() => {});
    }
  }, [isDemo]);

  const performLogin = async (forceLogin = false) => {
    if (isLocalDeviceBlocked) {
      return;
    }
    if (!username || !password) {
      setError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu');
      return;
    }

    try {
      setLoading(true);
      setError('');
      setSessionConflict(null);
      setDeviceBlocked(null);
      const loggedInUser = await login(username, password, forceLogin);
      if (loggedInUser.system_role === 'ADMIN') {
        router.push('/admin');
      } else {
        router.push('/');
      }
    } catch (err: any) {
      if (err?.code === 'DEVICE_ALREADY_LOGGED_IN') {
        setDeviceBlocked(
          err.message || 'Thiết bị này đang đăng nhập một tài khoản khác. Vui lòng đăng xuất trước.'
        );
      } else if (err?.code === 'SESSION_ALREADY_ACTIVE' || err?.status === 409) {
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

  const handleLogoutActiveDevice = async () => {
    try {
      setLoading(true);
      if (user) {
        await logout();
      } else {
        await authApi.logout();
      }
      setDeviceBlocked(null);
      setError('');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(false);
  };

  const handleQuickSelect = (uname: string) => {
    setUsername(uname);
    setPassword('Vptu@2026');
    setError('');
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-slate-100 font-sans">
      
      {/* =========================================================================
          CỘT TRÁI: HÌNH NỀN BACKGROUND KÈM TÊN SẢN PHẨM TINH GỌN
          ========================================================================= */}
      <div 
        className="relative hidden lg:flex lg:w-1/2 xl:w-7/12 flex-col justify-end p-12 text-white overflow-hidden bg-slate-900"
        style={{
          backgroundImage: `url('/images/khue-van-cac.jpg')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }}
      >
        {/* Lớp phủ làm tối ảnh nền trang nhã */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/40 to-slate-950/20" />

        {/* Chỉ để duy nhất Tên sản phẩm, không vẽ thêm thông tin thừa */}
        <div className="relative z-10 max-w-xl">
          <h1 className="text-3xl xl:text-4xl font-bold tracking-tight text-white drop-shadow-md">
            Nền tảng cộng tác soạn thảo số
          </h1>
        </div>
      </div>

      {/* =========================================================================
          CỘT PHẢI: KHUNG ĐĂNG NHẬP & TÀI KHOẢN DEMO
          ========================================================================= */}
      <div className="w-full lg:w-1/2 xl:w-5/12 flex flex-col justify-center items-center p-6 sm:p-10 overflow-y-auto">
        <div className="max-w-md w-full my-auto space-y-6">
          
          {/* Header hiển thị trên mobile */}
          <div className="lg:hidden text-center mb-2">
            <h1 className="text-xl font-bold text-slate-900">
              Nền tảng cộng tác soạn thảo số
            </h1>
          </div>

          {/* Form Đăng nhập */}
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
                <span className="text-[11px] text-slate-400">Mật khẩu: Vptu@2026</span>
              </div>

              {isLocalDeviceBlocked && user && (
                <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-2.5">
                  <div className="flex items-start gap-2 font-medium">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Thiết bị này đang đăng nhập tài khoản <strong>{user.full_name}</strong> ({user.username}). Vui lòng đăng xuất trước khi đăng nhập tài khoản khác.
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => router.push(user.system_role === 'ADMIN' ? '/admin' : '/')}
                      className="flex-1 py-2 px-3 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs transition-colors"
                    >
                      Quay về Bàn làm việc
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleLogoutActiveDevice}
                      className="flex-1 py-2 px-3 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs transition-colors disabled:opacity-60"
                    >
                      Đăng xuất tài khoản hiện tại
                    </button>
                  </div>
                </div>
              )}

              {deviceBlocked && !isLocalDeviceBlocked && (
                <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-2.5">
                  <div className="flex items-start gap-2 font-medium">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{deviceBlocked}</span>
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleLogoutActiveDevice}
                    className="w-full py-2 px-3 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs transition-colors disabled:opacity-60"
                  >
                    Đăng xuất tài khoản đang đăng nhập trên thiết bị này
                  </button>
                </div>
              )}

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
                disabled={isLocalDeviceBlocked}
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white font-medium text-sm rounded-lg shadow-sm transition-all disabled:opacity-50"
                loading={loading}
              >
                Đăng nhập
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </form>
          </div>

          {/* Danh sách Tài khoản Demo */}
          <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 mb-3">
              <UserCheck className="w-4 h-4 text-blue-700" />
              <span>Tài khoản demo</span>
            </div>

            <div className="space-y-2">
              {DEFAULT_DEMO_ACCOUNTS.map((acc) => {
                const isSelected = username === acc.username;
                return (
                  <button
                    key={acc.username}
                    type="button"
                    onClick={() => handleQuickSelect(acc.username)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-start justify-between gap-2 ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/70'
                        : 'border-slate-200 hover:border-blue-300 hover:bg-slate-50 bg-white'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900">
                          {acc.full_name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded font-medium bg-slate-100 text-slate-700 border border-slate-200">
                          {acc.department_name}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {acc.position_title}
                      </p>
                      <p className="text-[10px] text-blue-700 font-medium mt-0.5">
                        {acc.role_description}
                      </p>
                    </div>

                    <div className="text-right shrink-0 mt-0.5">
                      <span className="text-[11px] font-mono text-blue-700 font-semibold bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                        {acc.username}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

        </div>
      </div>

    </div>
  );
}
