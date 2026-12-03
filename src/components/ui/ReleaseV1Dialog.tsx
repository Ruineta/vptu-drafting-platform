'use client';

import React, { useState } from 'react';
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

  if (!isOpen) return null;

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-5 border border-stone-200">
        <h3 className="text-lg font-bold text-stone-900 border-b pb-2 mb-3">
          Phê duyệt phát hành xin ý kiến dự thảo
        </h3>
        <p className="text-xs text-stone-600 mb-4">
          Hệ thống sẽ cấp quyền đóng góp ý kiến phản biện cho các cán bộ được lựa chọn và cố định nội dung dự thảo lấy ý kiến.
        </p>

        <div className="space-y-4 mb-5">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Thời hạn tiếp nhận phản biện <span className="text-red-600">*</span>
            </label>
            <input
              type="date"
              className="w-full px-3 py-2 border rounded-md text-sm border-stone-300 focus:ring-1 focus:ring-brand-500"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Danh sách cán bộ góp ý phản biện <span className="text-red-600">*</span>
            </label>
            <div className="max-h-48 overflow-y-auto border border-stone-200 rounded-md p-2 space-y-1.5 divide-y divide-stone-100">
              {users.map((u) => (
                <label
                  key={u.id}
                  className="flex items-center gap-2 pt-1.5 first:pt-0 cursor-pointer text-xs hover:bg-stone-50 p-1 rounded"
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(u.id)}
                    onChange={() => toggleUser(u.id)}
                    className="rounded text-brand-700 focus:ring-brand-500"
                  />
                  <div className="flex-1">
                    <span className="font-semibold text-stone-800">{u.full_name}</span>
                    <span className="text-stone-500 ml-1">
                      ({u.position_title} - {u.department.name})
                    </span>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Ghi chú chỉ đạo xin ý kiến
            </label>
            <textarea
              className="w-full px-3 py-2 border rounded-md text-sm border-stone-300 focus:ring-1 focus:ring-brand-500"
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
            Phê duyệt & Phát hành
          </Button>
        </div>
      </div>
    </div>
  );
};
