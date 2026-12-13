'use client';

import React from 'react';
import { useAuth } from '@/context/AuthContext';
import { getSystemRoleLabel } from '@/lib/constants';
import {
  LogOut,
  User as UserIcon,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

interface HeaderProps {
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isSidebarCollapsed = false,
  onToggleSidebar,
}) => {
  const { user, logout } = useAuth();

  return (
    <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30 w-full shrink-0">
      {/* Cụm góc trái: Nút toggle duy nhất + Tên sản phẩm duy nhất */}
      <div className="flex items-center gap-3">
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            title={isSidebarCollapsed ? 'Mở rộng menu bên' : 'Thu gọn menu bên'}
            className="p-2 -ml-1 text-slate-600 hover:text-blue-700 hover:bg-slate-100 rounded-lg transition-colors flex items-center justify-center"
          >
            {isSidebarCollapsed ? (
              <PanelLeftOpen className="w-5 h-5" />
            ) : (
              <PanelLeftClose className="w-5 h-5" />
            )}
          </button>
        )}
        <div className="w-8 h-8 rounded-lg bg-blue-700 flex items-center justify-center text-white font-bold text-sm shadow-xs shrink-0">
          <FileText className="w-4 h-4" />
        </div>
        <div>
          <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight tracking-wide uppercase">
            NỀN TẢNG CỘNG TÁC SOẠN THẢO SỐ
          </h1>
          <p className="text-[11px] text-slate-500 leading-tight hidden sm:block">
            Hệ thống hỗ trợ xây dựng dự thảo văn bản
          </p>
        </div>
      </div>

      {/* Cụm góc phải: Người dùng + Đăng xuất */}
      <div className="flex items-center gap-2">
        {user && (
          <div className="flex items-center gap-2.5 pr-2">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-semibold text-slate-900 leading-tight">
                {user.full_name}
              </div>
              <div className="text-[11px] text-slate-500">
                {[user.position_title || getSystemRoleLabel(user.system_role), user.department?.name]
                  .filter(Boolean)
                  .join(' • ')}
              </div>
            </div>
            <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 font-semibold text-xs border border-slate-200">
              <UserIcon className="w-4 h-4" />
            </div>
          </div>
        )}

        <button
          onClick={logout}
          className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
          title="Đăng xuất khỏi hệ thống"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
