'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { getSystemRoleLabel } from '@/lib/constants';
import { tasksApi } from '@/lib/api';
import {
  LogOut,
  User as UserIcon,
  Bell,
  CheckCheck,
  Clock,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

interface NotificationItem {
  id: string;
  title: string;
  desc: string;
  time: string;
  unread: boolean;
  href: string;
}

interface HeaderProps {
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isSidebarCollapsed = false,
  onToggleSidebar,
}) => {
  const { user, logout } = useAuth();
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([
    {
      id: 'notif-1',
      title: 'Đã phê duyệt đề cương văn bản',
      desc: 'Lãnh đạo Văn phòng đã phê duyệt đề cương Kế hoạch chuyển đổi số năm 2026.',
      time: '5 phút trước',
      unread: true,
      href: '/tasks/task-2026-kh-088/draft',
    },
    {
      id: 'notif-2',
      title: 'Ý kiến góp ý phản biện mới',
      desc: 'Đồng chí Đỗ Minh Tuấn đã gửi 3 ý kiến phản biện vào Dự thảo Nghị quyết.',
      time: '25 phút trước',
      unread: true,
      href: '/tasks/task-nv-2026-ct-027/draft',
    },
    {
      id: 'notif-3',
      title: 'Hoàn tất đóng gói hồ sơ',
      desc: 'Hồ sơ Chỉ thị số 11 đã hoàn tất tiếp thu - giải trình và sẵn sàng trình ký.',
      time: '1 giờ trước',
      unread: false,
      href: '/tasks/task-nv-2026-nq-010/draft',
    },
  ]);

  const notifRef = useRef<HTMLDivElement>(null);

  // Tự động gán ID hồ sơ dự thảo thực tế từ hệ thống nếu có
  useEffect(() => {
    tasksApi
      .list('mine', undefined, 1, 10)
      .then((tasks) => {
        if (tasks && tasks.length > 0) {
          setNotifications((prev) =>
            prev.map((item, idx) => ({
              ...item,
              href: `/tasks/${tasks[idx % tasks.length].id}/draft`,
            }))
          );
        }
      })
      .catch(() => {
        // Giữ default task IDs
      });
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const unreadCount = notifications.filter((n) => n.unread).length;

  const handleMarkAllRead = () => {
    setNotifications(notifications.map((n) => ({ ...n, unread: false })));
  };

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30 w-full shrink-0">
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
          <p className="text-[11px] text-slate-500 font-medium">
            Hệ thống hỗ trợ xây dựng dự thảo văn bản
          </p>
        </div>
      </div>

      {/* Cụm góc phải: Chuông thông báo + Người dùng + Đăng xuất */}
      <div className="flex items-center gap-3">
        {/* Chuông thông báo (Notification Bell) */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="p-2 text-slate-500 hover:text-blue-700 hover:bg-slate-100 rounded-full transition-colors relative"
            title="Thông báo"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white">
                {unreadCount}
              </span>
            )}
          </button>

          {/* Menu popover thông báo */}
          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-lg border border-slate-200 shadow-xl py-2 z-50 animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="px-3.5 py-2 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-xs text-slate-900">Thông báo</span>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-600 border border-red-200">
                      {unreadCount} mới
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    onClick={handleMarkAllRead}
                    className="text-[11px] text-blue-700 hover:text-blue-900 font-medium flex items-center gap-1"
                  >
                    <CheckCheck className="w-3.5 h-3.5" /> Đã đọc tất cả
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {notifications.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => {
                      setNotifications((prev) =>
                        prev.map((n) => (n.id === item.id ? { ...n, unread: false } : n))
                      );
                      setShowNotifications(false);
                    }}
                    className={`block p-3 hover:bg-slate-50 transition-colors ${
                      item.unread ? 'bg-blue-50/40' : ''
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                          item.unread ? 'bg-blue-600' : 'bg-transparent'
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-800 leading-snug line-clamp-1">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2 leading-relaxed">
                          {item.desc}
                        </p>
                        <div className="flex items-center gap-1 text-[10px] text-slate-400 mt-1.5">
                          <Clock className="w-3 h-3" />
                          <span>{item.time}</span>
                        </div>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* User profile card */}
        {user && (
          <div className="flex items-center gap-2 pl-3 border-l border-slate-200">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-semibold text-slate-900 leading-tight">
                {user.full_name}
              </div>
              <div className="text-[11px] text-slate-500">
                {user.position_title} • {user.department?.name || getSystemRoleLabel(user.system_role)}
              </div>
            </div>
            <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 font-semibold text-xs border border-slate-200">
              <UserIcon className="w-4 h-4" />
            </div>
          </div>
        )}

        {/* Logout */}
        <button
          onClick={logout}
          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors ml-1"
          title="Đăng xuất khỏi hệ thống"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
