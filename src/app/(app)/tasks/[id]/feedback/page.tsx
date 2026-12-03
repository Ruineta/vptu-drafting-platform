'use client';

import React, { useState, useEffect } from 'react';
import { useTaskWorkspace } from '@/context/TaskWorkspaceContext';
import { feedbackApi } from '@/lib/api';
import { FeedbackItemDTO } from '@/lib/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  FileSpreadsheet,
  Edit,
} from 'lucide-react';
import clsx from 'clsx';

export default function FeedbackMatrixPage() {
  const { task } = useTaskWorkspace();
  const [items, setItems] = useState<FeedbackItemDTO[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit item state
  const [editingItem, setEditingItem] = useState<FeedbackItemDTO | null>(null);
  const [resolution, setResolution] = useState<string>('ACCEPTED');
  const [explanation, setExplanation] = useState<string>('');
  const [revisedText, setRevisedText] = useState<string>('');
  const [updating, setUpdating] = useState(false);

  const loadFeedbackItems = async () => {
    if (!task) return;
    try {
      setLoading(true);
      const res = await feedbackApi.list(task.id);
      setItems(res);
    } catch (err: any) {
      alert(err.message || 'Lỗi tải danh mục phản biện');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeedbackItems();
  }, [task?.id]);

  if (!task) return null;

  const canEdit = task.workflow_state === 'FEEDBACK_COLLECTED' || task.workflow_state === 'V2_REVISING';

  const handleOpenEdit = (item: FeedbackItemDTO) => {
    setEditingItem(item);
    setResolution(item.resolution);
    setExplanation(item.explanation || '');
    setRevisedText(item.revised_text || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !editingItem) return;
    try {
      setUpdating(true);
      await feedbackApi.update(task.id, editingItem.id, {
        resolution,
        explanation: explanation.trim() || undefined,
        revised_text: revisedText.trim() || undefined,
      });
      setEditingItem(null);
      await loadFeedbackItems();
    } catch (err: any) {
      alert(err.message || 'Lỗi lưu giải trình');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-brand-700" />
            Bảng tổng hợp tiếp thu - giải trình ý kiến phản biện
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Tổng hợp các ý kiến góp ý từ luồng trao đổi trên dự thảo và ghi nhận trạng thái tiếp thu / giải trình của Tổ soạn thảo.
          </p>
        </div>
      </div>

      <Card>
        {loading ? (
          <div className="text-center py-10 text-xs text-stone-500">Đang tải bảng phản biện...</div>
        ) : items.length === 0 ? (
          <div className="text-center py-10 text-xs text-stone-400">
            Chưa có phản biện nào được ghi nhận cho dự thảo này.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3 text-left w-48">Người góp ý / Đơn vị</th>
                  <th className="py-3 px-3 text-left">Nội dung phản biện & Vị trí</th>
                  <th className="py-3 px-3 text-center w-36">Phương án xử lý</th>
                  <th className="py-3 px-3 text-left">Nội dung tiếp thu / Giải trình</th>
                  <th className="py-3 px-3 text-center w-24">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-3 text-slate-800 align-top">
                      <p className="font-bold text-slate-900">{item.source_name}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{item.source_unit}</p>
                    </td>

                    <td className="py-3 px-3 max-w-xs align-top">
                      <p className="text-slate-800 font-medium leading-relaxed">{item.content}</p>
                      {item.anchor_text && (
                        <p className="text-[11px] text-amber-900 italic mt-1 bg-amber-50/70 px-2 py-1 rounded border border-amber-200/60">
                          &ldquo;{item.anchor_text}&rdquo;
                        </p>
                      )}
                      <p className="text-[10px] text-slate-400 mt-1">Tại đề mục: {item.section_title}</p>
                    </td>

                    <td className="py-3 px-3 align-top text-center whitespace-nowrap">
                      <span
                        className={clsx(
                          'text-[10px] font-bold px-2 py-0.5 rounded-full border inline-block',
                          item.resolution === 'ACCEPTED' && 'bg-emerald-50 text-emerald-800 border-emerald-300',
                          item.resolution === 'PARTIAL' && 'bg-sky-50 text-sky-800 border-sky-300',
                          item.resolution === 'EXPLAINED' && 'bg-blue-50 text-blue-800 border-blue-300',
                          item.resolution === 'REJECTED' && 'bg-red-50 text-red-800 border-red-300',
                          item.resolution === 'PENDING' && 'bg-amber-50 text-amber-800 border-amber-300'
                        )}
                      >
                        {item.resolution === 'ACCEPTED'
                          ? 'Tiếp thu sửa đổi'
                          : item.resolution === 'PARTIAL'
                          ? 'Tiếp thu một phần'
                          : item.resolution === 'EXPLAINED'
                          ? 'Giải trình giữ nguyên'
                          : item.resolution === 'REJECTED'
                          ? 'Không tiếp thu'
                          : 'Chờ xử lý'}
                      </span>
                      {item.applied_to_v2 && (
                        <span className="block text-[10px] text-emerald-700 font-semibold mt-1">
                          ✓ Đã cập nhật vào dự thảo hoàn thiện
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 max-w-xs align-top">
                      {item.revised_text && (
                        <p className="text-[11px] text-emerald-900 bg-emerald-50/70 p-2 rounded border border-emerald-200 mb-1 leading-relaxed">
                          <strong>Câu chữ sửa đổi:</strong> {item.revised_text}
                        </p>
                      )}
                      {item.explanation && (
                        <p className="text-[11px] text-slate-600 italic">
                          <strong>Lý do giải trình:</strong> {item.explanation}
                        </p>
                      )}
                      {!item.revised_text && !item.explanation && (
                        <span className="text-slate-400 text-[11px]">Chưa nhập nội dung giải trình</span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-center align-top">
                      {canEdit && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenEdit(item)}
                          className="text-xs text-brand-700 border-brand-200 hover:bg-brand-50"
                        >
                          <Edit className="w-3 h-3 mr-1" /> Sửa
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modal chỉnh sửa tiếp thu / giải trình */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-5 border border-stone-200">
            <h3 className="text-base font-bold text-stone-900 border-b pb-2 mb-3">
              Cập nhật phương án giải trình / tiếp thu ý kiến
            </h3>

            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">Phương án xử lý</label>
                <select
                  className="w-full px-2.5 py-1.5 border rounded border-stone-300 bg-white"
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                >
                  <option value="ACCEPTED">Tiếp thu sửa đổi</option>
                  <option value="PARTIAL">Tiếp thu một phần</option>
                  <option value="EXPLAINED">Giải trình giữ nguyên</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Nội dung tiếp thu áp dụng vào dự thảo hoàn thiện
                </label>
                <textarea
                  className="w-full px-2.5 py-1.5 border rounded border-stone-300 font-serif"
                  rows={3}
                  placeholder="Nhập nội dung câu từ sau khi đã tiếp thu chỉnh sửa..."
                  value={revisedText}
                  onChange={(e) => setRevisedText(e.target.value)}
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">Lý do giải trình</label>
                <textarea
                  className="w-full px-2.5 py-1.5 border rounded border-stone-300"
                  rows={2}
                  placeholder="Lý giải căn cứ tiếp thu hoặc lý do không tiếp thu..."
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditingItem(null)}>
                  Hủy
                </Button>
                <Button type="submit" variant="primary" size="sm" loading={updating}>
                  Lưu phương án
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
