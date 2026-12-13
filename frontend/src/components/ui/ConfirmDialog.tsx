'use client';

import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';
import { ACTION_LABELS } from '@/lib/constants';

interface ConfirmDialogProps {
  isOpen: boolean;
  actionCode: string;
  onClose: () => void;
  onConfirm: (note?: string) => Promise<void>;
  loading?: boolean;
}

const REQUIRE_NOTE_ACTIONS = [
  'RETURN_OUTLINE',
  'REOPEN_OUTLINE',
  'RETURN_V1',
  'RETURN_V2',
  'REQUEST_REDRAFT',
];

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  actionCode,
  onClose,
  onConfirm,
  loading = false,
}) => {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setNote('');
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const label = ACTION_LABELS[actionCode] || 'Xác nhận thao tác';
  const isRequired = REQUIRE_NOTE_ACTIONS.includes(actionCode);

  const handleConfirm = async () => {
    if (isRequired && !note.trim()) {
      setError('Hành động này bắt buộc phải nhập ý kiến xử lý');
      return;
    }
    setError('');
    await onConfirm(note.trim() || undefined);
    setNote('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-5 border border-slate-200">
        <div className="relative flex items-center justify-center border-b border-slate-200 pb-3 mb-3">
          <h3 className="text-base font-bold text-slate-900 text-center pr-6">
            Xác nhận: {label}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="absolute right-0 top-0 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            title="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-slate-600 mb-4">
          Bạn có chắc chắn muốn thực hiện hành động{' '}
          <strong className="text-blue-800">{label}</strong>? Thao tác này sẽ cập nhật trạng thái quy trình và phân quyền liên quan.
        </p>

        <div className="mb-4">
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Ý kiến xử lý{' '}
            {isRequired && <span className="text-red-600">*</span>}
          </label>
          <textarea
            className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 focus:outline-none"
            rows={3}
            placeholder={
              isRequired
                ? 'Bắt buộc nhập ý kiến xử lý...'
                : 'Nhập ý kiến xử lý (nếu có)...'
            }
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (error) setError('');
            }}
          />
          {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
        </div>

        <div className="flex justify-end gap-2.5">
          <Button variant="outline" size="sm" onClick={onClose} disabled={loading}>
            Hủy bỏ
          </Button>
          <Button
            variant={actionCode.startsWith('RETURN') ? 'danger' : 'primary'}
            size="sm"
            onClick={handleConfirm}
            loading={loading}
          >
            Đồng ý thực hiện
          </Button>
        </div>
      </div>
    </div>
  );
};
