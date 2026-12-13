'use client';

import React, { useState } from 'react';
import { RightRailTab } from './types';
import { Users, Paperclip, MessageSquare, History, TableProperties } from 'lucide-react';
import clsx from 'clsx';

interface RightActionRailProps {
  activeRightTab: RightRailTab;
  isHistoryModalOpen: boolean;
  isFeedbackModalOpen: boolean;
  memberCount: number;
  commentCount: number;
  feedbackCount: number;
  onToggleTab: (tab: RightRailTab) => void;
  onOpenHistoryModal: () => void;
  onOpenFeedbackModal: () => void;
}

export const RightActionRail: React.FC<RightActionRailProps> = ({
  activeRightTab,
  isHistoryModalOpen,
  isFeedbackModalOpen,
  memberCount,
  commentCount,
  feedbackCount,
  onToggleTab,
  onOpenHistoryModal,
  onOpenFeedbackModal,
}) => {
  const [isRailHovered, setIsRailHovered] = useState(false);

  const railButtons = [
    {
      id: 'comments' as const,
      label: `Góp ý (${commentCount})`,
      title: 'Góp ý phản biện neo ngữ cảnh',
      icon: <MessageSquare className="w-4 h-4 shrink-0" />,
      badge: commentCount,
      onClick: () => onToggleTab('comments'),
      isActive: activeRightTab === 'comments',
    },
    {
      id: 'feedback' as const,
      label: `Tiếp thu giải trình`,
      title: 'Bảng tổng hợp tiếp thu, giải trình',
      icon: <TableProperties className="w-4 h-4 shrink-0" />,
      badge: feedbackCount,
      onClick: onOpenFeedbackModal,
      isActive: isFeedbackModalOpen,
    },
    {
      id: 'members' as const,
      label: `Nhân sự (${memberCount})`,
      title: 'Nhân sự tham gia',
      icon: <Users className="w-4 h-4 shrink-0" />,
      onClick: () => onToggleTab('members'),
      isActive: activeRightTab === 'members',
    },
    {
      id: 'attachments' as const,
      label: 'Tệp đính kèm',
      title: 'Tệp đính kèm',
      icon: <Paperclip className="w-4 h-4 shrink-0" />,
      onClick: () => onToggleTab('attachments'),
      isActive: activeRightTab === 'attachments',
    },
    {
      id: 'history' as const,
      label: 'Tiến độ xử lý',
      title: 'Tiến độ xử lý văn bản',
      icon: <History className="w-4 h-4 shrink-0" />,
      onClick: onOpenHistoryModal,
      isActive: isHistoryModalOpen,
    },
  ];

  return (
    <div
      onMouseEnter={() => setIsRailHovered(true)}
      onMouseLeave={() => setIsRailHovered(false)}
      className={clsx(
        'bg-white border-l border-slate-200/90 flex flex-col py-2 shrink-0 z-40 select-none shadow-xs transition-all duration-200 overflow-hidden',
        isRailHovered && !activeRightTab && !isHistoryModalOpen && !isFeedbackModalOpen ? 'w-44 shadow-xl' : 'w-11'
      )}
    >
      <div className="w-full flex flex-col gap-1 px-1">
        {railButtons.map((btn) => {
          const isExpanded = isRailHovered && !activeRightTab && !isHistoryModalOpen && !isFeedbackModalOpen;

          return (
            <button
              key={btn.id}
              type="button"
              onClick={() => {
                setIsRailHovered(false);
                btn.onClick();
              }}
              title={btn.title}
              className={clsx(
                'relative transition-all rounded-lg flex items-center group',
                isExpanded
                  ? 'h-8 px-2.5 gap-2.5 justify-start w-full'
                  : 'w-8 h-8 mx-auto justify-center',
                btn.isActive
                  ? 'bg-blue-600 text-white shadow-xs font-semibold'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              )}
            >
              <div className="relative shrink-0 flex items-center justify-center">
                {btn.icon}
                {!isExpanded && typeof btn.badge === 'number' && btn.badge > 0 && (
                  <span
                    className={clsx(
                      'absolute -top-1 -right-1 text-[9px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center border',
                      btn.isActive
                        ? 'bg-amber-400 text-amber-950 border-white'
                        : 'bg-red-500 text-white border-white'
                    )}
                  >
                    {btn.badge > 9 ? '9+' : btn.badge}
                  </span>
                )}
              </div>

              {isExpanded && (
                <span className="text-xs truncate tracking-tight text-left flex-1 whitespace-nowrap">
                  {btn.label}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
