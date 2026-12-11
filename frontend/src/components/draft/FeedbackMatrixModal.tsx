'use client';

import React, { useState } from 'react';
import { FeedbackItemDTO, SectionDTO, TaskDetailDTO } from '@/lib/types';
import { getResolutionLabel, isPreambleSection } from '@/lib/constants';
import { Button } from '@/components/ui/Button';
import { Check, Edit3, X } from 'lucide-react';
import clsx from 'clsx';

interface FeedbackMatrixModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: TaskDetailDTO;
  feedbackItems: FeedbackItemDTO[];
  sections: SectionDTO[];
  loading: boolean;
  onUpdateItem: (
    itemId: string,
    resolution: 'ACCEPTED' | 'PARTIAL' | 'EXPLAINED',
    explanation: string,
    revisedText?: string
  ) => Promise<void>;
  onJumpToSectionAndComment?: (sectionId: string, commentId?: string | null) => void;
}

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

function getShortSectionLabel(item: FeedbackItemDTO, sections: SectionDTO[]): string {
  const sec = sections.find((s) => s.id === item.section_id);
  if (isPreambleSection(sec)) {
    return 'Mở đầu';
  }
  const rawTitle = (item.section_title || sec?.title || '').trim();
  const match = rawTitle.match(/^([IVXLCDM]+|\d+)\b/i);
  if (match) {
    return match[1].toUpperCase();
  }
  if (sec && sec.order_index >= 1) {
    return ROMAN_NUMERALS[sec.order_index - 1] || String(sec.order_index);
  }
  return '—';
}

export const FeedbackMatrixModal: React.FC<FeedbackMatrixModalProps> = ({
  isOpen,
  onClose,
  task,
  feedbackItems,
  sections,
  loading,
  onUpdateItem,
  onJumpToSectionAndComment,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editResolution, setEditResolution] = useState<'ACCEPTED' | 'PARTIAL' | 'EXPLAINED'>('ACCEPTED');
  const [editExplanation, setEditExplanation] = useState<string>('');
  const [savingId, setSavingId] = useState<string | null>(null);

  if (!isOpen) return null;

  const totalCount = feedbackItems.length;
  const acceptedCount = feedbackItems.filter((f) => f.resolution === 'ACCEPTED').length;
  const partialCount = feedbackItems.filter((f) => f.resolution === 'PARTIAL').length;
  const explainedCount = feedbackItems.filter((f) => f.resolution === 'EXPLAINED').length;
  const pendingCount = feedbackItems.filter((f) => f.resolution === 'PENDING').length;

  const isLeader = task.my_task_role === 'LEADER';
  const isLeadAuthor = task.my_task_role === 'LEAD_AUTHOR';
  const isFrozenStage =
    task.workflow_state === 'V2_FINALIZED' || task.pending_gate === 'READY_TO_SIGN';

  const canEditRow = (item: FeedbackItemDTO): boolean => {
    if (isFrozenStage) return false;
    if (isLeadAuthor || isLeader) return true;
    const sec = sections.find((s) => s.id === item.section_id);
    if (sec && (sec.can_edit || sec.my_permission === 'EDIT')) return true;
    return task.allowed_actions.includes('RESOLVE_FEEDBACK');
  };

  const handleStartEdit = (item: FeedbackItemDTO) => {
    setEditingId(item.id);
    setEditResolution(
      item.resolution === 'PARTIAL' || item.resolution === 'EXPLAINED'
        ? item.resolution
        : 'ACCEPTED'
    );
    setEditExplanation(item.explanation || '');
  };

  const handleSaveRow = async (item: FeedbackItemDTO) => {
    try {
      setSavingId(item.id);
      await onUpdateItem(
        item.id,
        editResolution,
        editExplanation.trim(),
        item.revised_text || undefined
      );
      setEditingId(null);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: Tiêu đề căn giữa + Duy nhất 1 nút đóng [X] */}
        <div className="relative flex items-center justify-center px-6 py-4 border-b border-slate-200 shrink-0">
          <h3 className="text-base font-bold text-slate-900">
            Bảng tổng hợp tiếp thu, giải trình
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="absolute right-4 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thanh thống kê số lượng tinh gọn */}
        <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700 shrink-0">
          <span>
            Tổng: <strong className="text-slate-900">{totalCount}</strong>
          </span>
          <span>
            Đã tiếp thu: <strong className="text-emerald-700">{acceptedCount}</strong>
          </span>
          <span>
            Tiếp thu một phần: <strong className="text-sky-700">{partialCount}</strong>
          </span>
          <span>
            Giải trình giữ nguyên: <strong className="text-indigo-700">{explainedCount}</strong>
          </span>
          <span>
            Chờ xử lý: <strong className="text-amber-700">{pendingCount}</strong>
          </span>
        </div>

        {/* Nội dung bảng thống kê */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Đang tải dữ liệu...
            </div>
          ) : feedbackItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
              Chưa có ý kiến góp ý nào.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full border-collapse text-xs text-left">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-bold border-b border-slate-200">
                    <th className="py-2.5 px-3 w-12 text-center">STT</th>
                    <th className="py-2.5 px-3 w-40">Cán bộ / Đơn vị</th>
                    <th className="py-2.5 px-3 w-20 text-center">Đề mục</th>
                    <th className="py-2.5 px-3 w-64">Ý kiến góp ý</th>
                    <th className="py-2.5 px-3 w-36 text-center">Trạng thái</th>
                    <th className="py-2.5 px-3">Nội dung tiếp thu, giải trình</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {feedbackItems.map((item, idx) => {
                    const isEditingThis = editingId === item.id;
                    const editable = canEditRow(item);
                    const shortSection = getShortSectionLabel(item, sections);
                    const fullSectionTitle =
                      item.section_title ||
                      sections.find((s) => s.id === item.section_id)?.title ||
                      'Đề mục dự thảo';

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-3 text-center align-top font-semibold text-slate-700">
                          {idx + 1}
                        </td>

                        <td className="py-3 px-3 align-top">
                          <p className="font-semibold text-slate-900">{item.source_name}</p>
                          {item.source_unit && (
                            <p className="text-[11px] text-slate-500 mt-0.5">{item.source_unit}</p>
                          )}
                        </td>

                        <td className="py-3 px-3 text-center align-top">
                          {onJumpToSectionAndComment ? (
                            <button
                              type="button"
                              title={fullSectionTitle}
                              onClick={() =>
                                onJumpToSectionAndComment(item.section_id, item.comment_id)
                              }
                              className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-bold hover:bg-blue-100 cursor-pointer"
                            >
                              {shortSection}
                            </button>
                          ) : (
                            <span
                              title={fullSectionTitle}
                              className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-bold"
                            >
                              {shortSection}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 align-top text-slate-800 leading-relaxed">
                          {item.content}
                        </td>

                        <td className="py-3 px-3 align-top text-center">
                          {isEditingThis ? (
                            <select
                              value={editResolution}
                              onChange={(e) =>
                                setEditResolution(
                                  e.target.value as 'ACCEPTED' | 'PARTIAL' | 'EXPLAINED'
                                )
                              }
                              className="w-full px-2 py-1 rounded border border-blue-400 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-600"
                            >
                              <option value="ACCEPTED">Đã tiếp thu</option>
                              <option value="PARTIAL">Tiếp thu một phần</option>
                              <option value="EXPLAINED">Giải trình giữ nguyên</option>
                            </select>
                          ) : (
                            <span
                              className={clsx(
                                'inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold border',
                                item.resolution === 'ACCEPTED' &&
                                  'bg-emerald-50 text-emerald-800 border-emerald-200',
                                item.resolution === 'PARTIAL' &&
                                  'bg-sky-50 text-sky-800 border-sky-200',
                                item.resolution === 'EXPLAINED' &&
                                  'bg-indigo-50 text-indigo-800 border-indigo-200',
                                item.resolution === 'PENDING' &&
                                  'bg-amber-50 text-amber-800 border-amber-200'
                              )}
                            >
                              {getResolutionLabel(item.resolution)}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 align-top">
                          {isEditingThis ? (
                            <div className="space-y-2">
                              <textarea
                                rows={2}
                                autoFocus
                                value={editExplanation}
                                onChange={(e) => setEditExplanation(e.target.value)}
                                placeholder="Nhập nội dung giải trình..."
                                className="w-full p-2 rounded border border-blue-400 bg-white text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600"
                              />
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="px-2.5 py-1 rounded text-xs text-slate-600 hover:bg-slate-200"
                                >
                                  Hủy
                                </button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="primary"
                                  loading={savingId === item.id}
                                  disabled={savingId === item.id}
                                  onClick={() => handleSaveRow(item)}
                                  className="text-xs py-1 px-2.5 bg-blue-600 hover:bg-blue-700 text-white"
                                >
                                  <Check className="w-3 h-3 mr-1" />
                                  Lưu
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-slate-800 leading-relaxed">
                                {item.explanation || '—'}
                              </span>
                              {editable && (
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(item)}
                                  title="Cập nhật tiếp thu / giải trình"
                                  className="p-1 rounded text-slate-400 hover:text-blue-700 hover:bg-blue-50 shrink-0 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
