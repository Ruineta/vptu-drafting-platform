'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { useTaskWorkspace } from '@/context/TaskWorkspaceContext';
import { Lock } from 'lucide-react';

export const WorkspaceTabs: React.FC = () => {
  const pathname = usePathname();
  const { task } = useTaskWorkspace();

  if (!task) return null;

  const base = `/tasks/${task.id}`;
  const state = task.workflow_state;

  const tabs = [
    {
      id: 'overview',
      label: 'Tổng quan',
      href: base,
      active: pathname === base,
      enabled: true,
      reason: '',
    },
    {
      id: 'outline',
      label: 'Đề cương',
      href: `${base}/outline`,
      active: pathname === `${base}/outline`,
      enabled: true,
      reason: '',
    },
    {
      id: 'draft',
      label: 'Soạn thảo văn bản',
      href: `${base}/draft`,
      active: pathname === `${base}/draft`,
      enabled: state !== 'INITIAL',
      reason: 'Cần phê duyệt đề cương trước khi bắt đầu soạn thảo văn bản',
    },
    {
      id: 'feedback',
      label: 'Tiếp thu giải trình',
      href: `${base}/feedback`,
      active: pathname === `${base}/feedback`,
      enabled: ['FEEDBACK_COLLECTED', 'V2_REVISING', 'V2_FINALIZED'].includes(state),
      reason: 'Chỉ mở sau khi thu nhận ý kiến phản biện đối với dự thảo xin ý kiến',
    },
    {
      id: 'compliance',
      label: 'Kiểm tra thể thức',
      href: `${base}/compliance`,
      active: pathname === `${base}/compliance`,
      enabled: ['V2_REVISING', 'V2_FINALIZED'].includes(state),
      reason: 'Chỉ thẩm tra thể thức trên bản dự thảo hoàn thiện',
    },
    {
      id: 'package',
      label: 'Đóng gói hồ sơ',
      href: `${base}/package`,
      active: pathname === `${base}/package`,
      enabled: ['V2_REVISING', 'V2_FINALIZED'].includes(state),
      reason: 'Chỉ đóng gói hồ sơ khi đã tiếp thu, hoàn thiện dự thảo',
    },
    {
      id: 'history',
      label: 'Lịch sử xử lý',
      href: `${base}/history`,
      active: pathname === `${base}/history`,
      enabled: true,
      reason: '',
    },
  ];

  return (
    <div className="bg-white border-b border-slate-200 px-6">
      <nav className="flex space-x-6 overflow-x-auto" aria-label="Tabs">
        {tabs.map((tab) => {
          if (!tab.enabled) {
            return (
              <span
                key={tab.id}
                title={tab.reason}
                className="flex items-center gap-1.5 py-3 text-xs font-medium text-slate-300 border-b-2 border-transparent cursor-not-allowed whitespace-nowrap"
              >
                <Lock className="w-3 h-3 text-slate-300" />
                {tab.label}
              </span>
            );
          }

          return (
            <Link
              key={tab.id}
              href={tab.href}
              className={clsx(
                'flex items-center gap-1.5 py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors',
                tab.active
                  ? 'border-brand-700 text-brand-800'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
};
