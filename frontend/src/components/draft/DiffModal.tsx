'use client';

import React from 'react';
import { DiffOp } from '@/lib/types';
import { EditHistoryItem } from './types';
import { DiffView } from '@/components/ui/DiffView';
import { X } from 'lucide-react';

interface DiffModalProps {
  item: EditHistoryItem | null;
  diffOps: DiffOp[];
  onClose: () => void;
}

export const DiffModal: React.FC<DiffModalProps> = ({ item, diffOps, onClose }) => {
  if (!item) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden">
        {/* Header Modal: Title căn giữa chuẩn mực */}
        <div className="relative py-3.5 px-6 border-b border-slate-200 bg-white flex items-center justify-center shrink-0">
          <h3 className="font-bold text-base text-slate-900 tracking-tight text-center">
            So sánh thay đổi câu chữ
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="absolute right-5 top-3 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
            title="Đóng (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Chú giải & Thông tin người chỉnh sửa trong phần nội dung */}
        <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <span className="text-slate-500 font-semibold">Chú giải:</span>
            <span className="inline-flex items-center gap-1 bg-red-100 text-red-800 px-2 py-0.5 rounded text-[11px] font-medium line-through">
              Lược bỏ
            </span>
            <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded text-[11px] font-bold">
              Thêm mới
            </span>
          </div>
          {item.editorName && (
            <div className="text-slate-600">
              Cập nhật bởi: <span className="font-semibold text-slate-900">{item.editorName}</span>
              {item.updatedAt ? <span className="text-slate-400 ml-1.5">• {item.updatedAt}</span> : null}
            </div>
          )}
        </div>

        {/* Vùng hiển thị Diff */}
        <div className="p-6 overflow-y-auto flex-1">
          {diffOps.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs">
              Không phát hiện thay đổi câu chữ nào giữa hai bản thảo.
            </div>
          ) : (
            <DiffView
              ops={diffOps}
              className="bg-white border-slate-200 text-[15px] leading-loose"
            />
          )}
        </div>
      </div>
    </div>
  );
};
