'use client';

import React from 'react';
import { Button } from '@/components/ui/Button';
import { AlertTriangle } from 'lucide-react';

interface UnsavedChangesModalProps {
  isOpen: boolean;
  onContinueEditing: () => void;
  onDiscardAndExit: () => void;
  onSaveAndExit: () => void;
}

export const UnsavedChangesModal: React.FC<UnsavedChangesModalProps> = ({
  isOpen,
  onContinueEditing,
  onDiscardAndExit,
  onSaveAndExit,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden p-6 space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-full bg-amber-100 text-amber-700 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900">Cảnh báo thay đổi chưa lưu</h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Đề mục đang soạn thảo có thay đổi chưa được lưu vào hệ thống. Bạn có muốn lưu lại
              trước khi thoát không?
            </p>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onContinueEditing}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 border border-slate-200 transition"
          >
            Tiếp tục soạn thảo
          </button>
          <button
            type="button"
            onClick={onDiscardAndExit}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-red-700 hover:bg-red-50 border border-red-200 transition"
          >
            Thoát không lưu
          </button>
          <Button
            variant="primary"
            size="sm"
            onClick={onSaveAndExit}
            className="text-xs py-1.5 px-3.5 bg-blue-700 hover:bg-blue-800 shadow-xs"
          >
            Lưu và thoát
          </Button>
        </div>
      </div>
    </div>
  );
};
