'use client';

import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';
import { UserDTO } from '@/lib/types';

interface ReleaseV1DialogProps {
  isOpen: boolean;
  users: UserDTO[];
  onClose: () => void;
  onConfirm: (payload: { reviewer_ids: string[]; feedback_deadline: string; note?: string }) => Promise<void>;
  loading?: boolean;
}

export const ReleaseV1Dialog: React.FC<ReleaseV1DialogProps> = ({
  isOpen,
  users,
  onClose,
  onConfirm,
  loading = false,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deadline, setDeadline] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (!isOpen) {
      setSelectedIds([]);
      setDeadline('');
      setNote('');
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const eligibleReviewers = users.filter(
    (u) => u.system_role !== 'ADMIN' && u.system_role !== 'LEADER'
  );

  const toggleUser = (userId: string) => {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleConfirm = async () => {
    if (selectedIds.length === 0) {
      setError('Vui lòng chọn ít nhất một cán bộ/đơn vị nhận xin ý kiến');
      return;
    }
    if (!deadline) {
      setError('Vui lòng ấn định thời hạn phản biện');
      return;
    }
    setError('');
    await onConfirm({
      reviewer_ids: selectedIds,
      feedback_deadline: deadline,
      note: note.trim() || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-xl shadow-xl max-w-lg w-full p-5 border border-slate-200">
        <div className="relative flex items-center justify-center border-b border-slate-200 pb-3 mb-3">
          <h3 className="text-base font-bold text-slate-900 text-center pr-6">
            Phê duyệt phát hành xin ý kiến dự thảo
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
        <p className="text-xs text-slate-600 mb-4">
          Hệ thống sẽ cấp quyền góp ý phản biện cho các cán bộ được lựa chọn và mở khóa dự thảo để Tổ soạn thảo vừa tiếp thu, chỉnh sửa vừa thu nhận góp ý.
        </p>

        <div className="space-y-4 mb-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Thời hạn tiếp nhận phản biện <span className="text-red-600">*</span>
            </label>
            <input
              type="date"
              min={new Date().toISOString().slice(0, 10)}
              className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 focus:outline-none"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Danh sách cán bộ góp ý phản biện <span className="text-red-600">*</span>
            </label>
            <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-md p-2 space-y-1.5 divide-y divide-slate-100">
              {eligibleReviewers.map((u) => (
                <label
                  key={u.id}
                  className="flex items-center gap-2 pt-1.5 first:pt-0 cursor-pointer text-xs hover:bg-slate-50 p-1 rounded"
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(u.id)}
                    onChange={() => toggleUser(u.id)}
                    className="rounded text-blue-700 focus:ring-blue-500"
                  />
                  <div className="flex-1">
                    <span className="font-semibold text-slate-800">{u.full_name}</span>
                    <span className="text-slate-500 ml-1">
                      ({u.position_title} - {u.department.name})
                    </span>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ghi chú chỉ đạo xin ý kiến
            </label>
            <textarea
              className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 focus:outline-none"
              rows={2}
              placeholder="Nhập nội dung lưu ý trọng tâm khi lấy ý kiến..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>

        <div className="flex justify-end gap-2.5">
          <Button variant="outline" size="sm" onClick={onClose} disabled={loading}>
            Hủy bỏ
          </Button>
          <Button variant="primary" size="sm" onClick={handleConfirm} loading={loading}>
            Phê duyệt, phát hành
          </Button>
        </div>
      </div>
    </div>
  );
};
