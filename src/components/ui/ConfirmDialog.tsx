'use client';

import React, { useState } from 'react';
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
  'RETURN_COMPLIANCE',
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-5 border border-stone-200">
        <h3 className="text-lg font-bold text-stone-900 border-b pb-2 mb-3">
          Xác nhận chuyển trạng thái: {label}
        </h3>
        <p className="text-sm text-stone-600 mb-4">
          Bạn có chắc chắn muốn thực hiện hành động{' '}
          <strong className="text-brand-800">{label}</strong>? Hành vi này sẽ thay đổi trạng thái quy trình và phân quyền liên quan.
        </p>

        <div className="mb-4">
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            Ý kiến xử lý{' '}
            {isRequired && <span className="text-red-600">*</span>}
          </label>
          <textarea
            className="w-full px-3 py-2 border rounded-md text-sm border-stone-300 focus:ring-1 focus:ring-brand-500 focus:outline-none"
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
