'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { authApi } from '@/lib/api';
import {
  SINGLE_ACCOUNT_PER_DEVICE,
  consumeSessionKickedNotice,
  tryRestoreSessionFromCookie,
} from '@/lib/api/client';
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
  const [kickedWarning, setKickedWarning] = useState<string | null>(null);
  const [deviceBlocked, setDeviceBlocked] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountDTO[]>([]);

  const { user, isLoading: authLoading, login, logout, refreshUser } = useAuth();
  const router = useRouter();
  const isDemo = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

  useEffect(() => {
    if (SINGLE_ACCOUNT_PER_DEVICE && !authLoading && user) {
      router.replace(user.system_role === 'ADMIN' ? '/admin' : '/');
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    const notice = consumeSessionKickedNotice();
    if (notice) {
      setKickedWarning(notice);
      return;
    }
    if (typeof window !== 'undefined' && window.location.search.includes('reason=replaced')) {
      setKickedWarning(
        'Tài khoản của bạn vừa được đăng nhập trên một thiết bị khác. Phiên làm việc trên máy này đã tự động kết thúc, vui lòng đăng nhập lại.'
      );
    }
  }, []);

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

  const performLogin = async () => {
    if (!username || !password) {
      setError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu');
      return;
    }

    try {
      setLoading(true);
      setError('');
      setKickedWarning(null);
      setDeviceBlocked(null);
      const loggedInUser = await login(username, password, true);
      if (loggedInUser.system_role === 'ADMIN') {
        router.push('/admin');
      } else {
        router.push('/');
      }
    } catch (err: any) {
      if (err?.code === 'DEVICE_ALREADY_LOGGED_IN') {
        const restored = await tryRestoreSessionFromCookie();
        if (restored?.user) {
          await refreshUser();
          router.replace(restored.user.system_role === 'ADMIN' ? '/admin' : '/');
          return;
        }
        setDeviceBlocked(
          err.message || 'Thiết bị này đang đăng nhập một tài khoản khác. Vui lòng đăng xuất trước.'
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
    await performLogin();
  };

  if (SINGLE_ACCOUNT_PER_DEVICE && (authLoading || user)) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-slate-100 font-sans">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-blue-700 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-medium text-slate-600">
            {user ? 'Đang chuyển vào tài khoản hiện tại trên thiết bị...' : 'Đang kiểm tra phiên đăng nhập...'}
          </p>
        </div>
      </div>
    );
  }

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

              <div className="flex items-center text-xs text-slate-600 pt-1">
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

              {kickedWarning && (
                <div className="p-3.5 rounded-lg bg-red-50 border border-red-300 text-xs text-red-900 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-red-800">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    <span>Phiên đăng nhập trước đã kết thúc</span>
                  </div>
                  <p className="leading-relaxed pl-6">{kickedWarning}</p>
                </div>
              )}

              {deviceBlocked && (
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

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {error}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white font-medium text-sm rounded-lg shadow-sm transition-all disabled:opacity-50"
                loading={loading}
              >
                Đăng nhập
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </form>
          </div>

          {/* Danh sách Tài khoản Demo gọn 2 cột */}
          <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 mb-2.5">
              <UserCheck className="w-4 h-4 text-blue-700" />
              <span>Tài khoản demo</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {DEFAULT_DEMO_ACCOUNTS.map((acc) => {
                const isSelected = username === acc.username;
                const shortRole =
                  acc.username === 'chudinhha'
                    ? 'Chủ trì'
                    : acc.username === 'nguyenvanan'
                      ? 'Lãnh đạo'
                      : acc.username === 'hoangquocbao'
                        ? 'Quản trị'
                        : acc.username === 'stc_reviewer'
                          ? 'Góp ý'
                          : 'Phối hợp';
                return (
                  <button
                    key={acc.username}
                    type="button"
                    onClick={() => handleQuickSelect(acc.username)}
                    className={`w-full text-left px-3 py-2 rounded-xl border transition-all ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/80 ring-1 ring-blue-500/20'
                        : 'border-slate-200 hover:border-blue-300 hover:bg-slate-50 bg-white'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900 truncate">{acc.full_name}</p>
                    <p className="text-[11px] text-blue-700 font-medium truncate mt-0.5">{shortRole}</p>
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
