'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import {
  LayoutDashboard,
  PlusCircle,
  Archive,
  Settings,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

interface SidebarProps {
  isCollapsed?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({ isCollapsed = false }) => {
  const pathname = usePathname();
  const { user } = useAuth();

  const isInternalStaff = user?.system_role === 'STAFF' && user?.department?.code !== 'SO_TAI_CHINH';
  const canCreateTask = isInternalStaff || user?.system_role === 'LEADER' || user?.system_role === 'ADMIN';
  const isAdmin = user?.system_role === 'ADMIN';

  const menuItems = [
    {
      label: 'Bàn làm việc',
      href: '/',
      icon: LayoutDashboard,
      active: pathname === '/',
    },
    ...(canCreateTask
      ? [
          {
            label: 'Khởi tạo hồ sơ mới',
            href: '/tasks/new',
            icon: PlusCircle,
            active: pathname === '/tasks/new',
          },
        ]
      : []),
    {
      label: 'Kho lưu trữ',
      href: '/archive',
      icon: Archive,
      active: pathname === '/archive',
    },
    ...(isAdmin
      ? [
          {
            label: 'Quản trị hệ thống',
            href: '/admin',
            icon: Settings,
            active: pathname.startsWith('/admin'),
          },
        ]
      : []),
  ];

  return (
    <aside
      className={clsx(
        'bg-white text-slate-700 flex flex-col flex-shrink-0 border-r border-slate-200 transition-all duration-200 ease-in-out',
        isCollapsed ? 'w-16' : 'w-60'
      )}
    >
      {/* Navigation Links */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {menuItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={isCollapsed ? item.label : undefined}
              className={clsx(
                'flex items-center rounded-lg text-sm font-medium transition-colors',
                isCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5',
                item.active
                  ? 'bg-blue-50 text-blue-700 font-semibold border border-blue-200/80 shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              )}
            >
              <Icon
                className={clsx(
                  'w-4 h-4 shrink-0',
                  item.active ? 'text-blue-700' : 'text-slate-400'
                )}
              />
              {!isCollapsed && <span className="whitespace-nowrap">{item.label}</span>}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
};
