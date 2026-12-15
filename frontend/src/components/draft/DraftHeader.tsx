'use client';

import React from 'react';
import { TaskDetailDTO } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import {
  FileText,
  ArrowLeft,
  Download,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { ACTION_LABELS, FSM_TRANSITION_ACTIONS } from '@/lib/constants';

interface DraftHeaderProps {
  task: TaskDetailDTO;
  onExitRequest: () => void;
  onRequestAction: (action: string) => void;
  onExportDocx?: () => void;
}

export const DraftHeader: React.FC<DraftHeaderProps> = ({
  task,
  onExitRequest,
  onRequestAction,
  onExportDocx,
}) => {
  return (
    <header className="h-12 bg-white border-b border-slate-200/90 px-4 flex items-center justify-between shrink-0 z-30 select-none print-hide">
      {/* CỘT TRÁI: Nút quay lại + Biểu tượng văn bản Google Docs + Tiêu đề thuần túy */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onExitRequest}
          className="p-1.5 rounded-full text-slate-500 hover:text-blue-800 hover:bg-slate-100 transition shrink-0"
          title="Quay lại danh sách hồ sơ (Esc)"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div
          className="w-7 h-7 rounded bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-2xs cursor-pointer"
          onClick={onExitRequest}
          title="Quay lại danh sách"
        >
          <FileText className="w-4 h-4" />
        </div>

        <h1
          className="text-sm font-medium text-slate-900 truncate max-w-md lg:max-w-xl"
          title={task.title}
        >
          {task.title || 'Dự thảo văn bản'}
        </h1>
      </div>

      {/* CỘT PHẢI: Nút quy trình FSM + Xuất Word + Nút đóng [X] */}
      <div className="flex items-center gap-2 shrink-0">
        {onExportDocx && (
          <button
            type="button"
            onClick={onExportDocx}
            className="hidden md:flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-blue-800 hover:bg-slate-100 rounded-md transition border border-slate-200"
            title="Tải văn bản định dạng Word (.docx)"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            <span>Xuất Word</span>
          </button>
        )}

        {/* Nút hành động FSM */}
        {task.allowed_actions
          .filter((act) => FSM_TRANSITION_ACTIONS.includes(act) && Boolean(ACTION_LABELS[act]))
          .map((act) => {
            const isReturn = act.startsWith('RETURN') || act === 'REQUEST_REDRAFT';
            const isSecondary = act === 'EXTEND_FEEDBACK';
            return (
              <Button
                key={act}
                size="sm"
                variant={isReturn || isSecondary ? 'outline' : 'primary'}
                className={clsx(
                  'text-xs py-1 px-3 font-semibold whitespace-nowrap shadow-xs',
                  isReturn
                    ? 'border-red-300 text-red-700 hover:bg-red-50'
                    : isSecondary
                      ? 'border-blue-300 text-blue-700 hover:bg-blue-50'
                      : 'bg-blue-600 hover:bg-blue-700 text-white'
                )}
                onClick={() => onRequestAction(act)}
              >
                {ACTION_LABELS[act]}
              </Button>
            );
          })}

        <button
          type="button"
          onClick={onExitRequest}
          title="Đóng trình soạn thảo"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
