'use client';

import React, { useState } from 'react';
import { FeedbackItemDTO, SectionDTO, TaskDetailDTO } from '@/lib/types';
import { getResolutionLabel } from '@/lib/constants';
import { Button } from '@/components/ui/Button';
import {
  CheckCircle2,
  Clock,
  Edit3,
  Check,
  X,
  MessageSquare,
  FileText,
  ArrowUpRight,
} from 'lucide-react';
import clsx from 'clsx';

interface FeedbackMatrixWorkspaceProps {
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

export const FeedbackMatrixWorkspace: React.FC<FeedbackMatrixWorkspaceProps> = ({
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

  const totalCount = feedbackItems.length;
  const acceptedCount = feedbackItems.filter((f) => f.resolution === 'ACCEPTED').length;
  const partialCount = feedbackItems.filter((f) => f.resolution === 'PARTIAL').length;
  const explainedCount = feedbackItems.filter((f) => f.resolution === 'EXPLAINED').length;
  const pendingCount = feedbackItems.filter((f) => f.resolution === 'PENDING').length;
  const resolvedCount = totalCount - pendingCount;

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
        editExplanation.trim() ||
          (editResolution === 'ACCEPTED'
            ? 'Tiếp thu ý kiến góp ý và đã chỉnh sửa, bổ sung trực tiếp vào nội dung đề mục dự thảo.'
            : editResolution === 'PARTIAL'
              ? 'Tiếp thu một phần ý kiến góp ý phù hợp với định hướng đề cương để điều chỉnh nội dung đề mục.'
              : 'Giải trình giữ nguyên nội dung dự thảo để bảo đảm thống nhất với định hướng chỉ đạo và quy định hiện hành.'),
        item.revised_text || undefined
      );
      setEditingId(null);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto bg-[#e8edf3] py-6 px-4 sm:px-8 flex flex-col items-center">
      {/* Trang giấy A4 ngang / rộng hiển thị Bảng tổng hợp tiếp thu - giải trình */}
      <div
        id="doc-canvas"
        className="w-full max-w-[1020px] bg-white shadow-xl border border-slate-300/90 rounded-xs px-8 sm:px-12 py-10 text-slate-900 select-text"
      >
        {/* 1. QUỐC HIỆU & TIÊU ĐỀ BIỂU MẪU HÀNH CHÍNH CÔNG VỤ */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-6 border-b border-slate-300 font-serif">
          <div className="text-center sm:max-w-xs">
            <p className="text-xs font-bold uppercase tracking-tight text-slate-900">
              ĐẢNG BỘ THÀNH PHỐ HÀ NỘI
            </p>
            <p className="text-xs font-bold uppercase tracking-tight text-slate-900 underline underline-offset-4">
              VĂN PHÒNG THÀNH ỦY
            </p>
            <p className="text-xs italic text-slate-700 mt-1.5">*</p>
          </div>
          <div className="text-center sm:text-right">
            <p className="text-xs font-bold uppercase tracking-tight text-slate-900">
              ĐẢNG CỘNG SẢN VIỆT NAM
            </p>
            <p className="text-xs italic text-slate-700 mt-1">
              Hà Nội, ngày {new Date().getDate()} tháng {new Date().getMonth() + 1} năm{' '}
              {new Date().getFullYear()}
            </p>
          </div>
        </div>

        <div className="text-center my-6 font-serif space-y-1.5">
          <h2 className="text-base sm:text-lg font-bold uppercase tracking-wide text-slate-900">
            BẢNG TỔNG HỢP TIẾP THU, GIẢI TRÌNH Ý KIẾN GÓP Ý
          </h2>
          <p className="text-sm font-bold text-slate-800 max-w-2xl mx-auto">
            Đối với dự thảo: {task.title}
          </p>
          <p className="text-xs italic text-slate-600 font-sans">
            (Tự động tổng hợp và đồng bộ thời gian thực từ luồng góp ý phản biện trên dự thảo)
          </p>
        </div>

        {/* 2. THANH CHỈ SỐ TỔNG HỢP TIẾN ĐỘ TIẾP THU - GIẢI TRÌNH */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mb-6 font-sans print-hide">
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-center">
            <p className="text-[11px] font-semibold text-slate-500">Tổng số ý kiến</p>
            <p className="text-lg font-bold text-slate-900 mt-0.5">{totalCount}</p>
          </div>
          <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/70 text-center">
            <p className="text-[11px] font-semibold text-emerald-800">Tiếp thu sửa đổi</p>
            <p className="text-lg font-bold text-emerald-900 mt-0.5">{acceptedCount}</p>
          </div>
          <div className="p-3 rounded-lg border border-sky-200 bg-sky-50/70 text-center">
            <p className="text-[11px] font-semibold text-sky-800">Tiếp thu một phần</p>
            <p className="text-lg font-bold text-sky-900 mt-0.5">{partialCount}</p>
          </div>
          <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-50/70 text-center">
            <p className="text-[11px] font-semibold text-indigo-800">Giải trình giữ nguyên</p>
            <p className="text-lg font-bold text-indigo-900 mt-0.5">{explainedCount}</p>
          </div>
          <div
            className={clsx(
              'p-3 rounded-lg border text-center',
              pendingCount === 0
                ? 'border-emerald-300 bg-emerald-100/60'
                : 'border-amber-300 bg-amber-50'
            )}
          >
            <p
              className={clsx(
                'text-[11px] font-semibold',
                pendingCount === 0 ? 'text-emerald-900' : 'text-amber-800'
              )}
            >
              {pendingCount === 0 ? 'Đã hoàn tất' : 'Chờ giải trình'}
            </p>
            <p
              className={clsx(
                'text-lg font-bold mt-0.5',
                pendingCount === 0 ? 'text-emerald-900' : 'text-amber-900'
              )}
            >
              {pendingCount === 0 ? `${resolvedCount}/${totalCount}` : pendingCount}
            </p>
          </div>
        </div>

        {/* 3. BẢNG TỔNG HỢP TIẾP THU - GIẢI TRÌNH */}
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500 font-sans">
            Đang tải bảng tổng hợp tiếp thu - giải trình...
          </div>
        ) : feedbackItems.length === 0 ? (
          <div className="py-12 px-6 text-center border border-dashed border-slate-300 rounded-xl bg-slate-50 font-sans space-y-2">
            <MessageSquare className="w-7 h-7 mx-auto text-slate-400" />
            <p className="text-sm font-semibold text-slate-700">
              Chưa có ý kiến góp ý phản biện nào phát sinh
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Ngay khi các đơn vị, thành viên gửi góp ý trên dự thảo và chuyên viên đánh dấu chốt xử lý trên luồng thảo luận, nội dung sẽ tự động cập nhật vào bảng này.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-slate-400 text-xs font-serif">
              <thead>
                <tr className="bg-slate-100 text-slate-900 font-bold text-center">
                  <th className="border border-slate-400 py-2.5 px-2 w-10">TT</th>
                  <th className="border border-slate-400 py-2.5 px-3 w-44">
                    Cán bộ / Đơn vị góp ý
                  </th>
                  <th className="border border-slate-400 py-2.5 px-3 w-72">
                    Đề mục & Nội dung ý kiến góp ý
                  </th>
                  <th className="border border-slate-400 py-2.5 px-2.5 w-36">
                    Phân loại tiếp thu
                  </th>
                  <th className="border border-slate-400 py-2.5 px-3">
                    Nội dung tiếp thu, giải trình của Tổ soạn thảo
                  </th>
                </tr>
              </thead>
              <tbody>
                {feedbackItems.map((item, idx) => {
                  const isEditingThis = editingId === item.id;
                  const editable = canEditRow(item);

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition">
                      {/* Cột 1: STT */}
                      <td className="border border-slate-400 py-3 px-2 text-center align-top font-bold">
                        {idx + 1}
                      </td>

                      {/* Cột 2: Đơn vị / Cán bộ góp ý */}
                      <td className="border border-slate-400 py-3 px-3 align-top space-y-1">
                        <p className="font-bold text-slate-900">{item.source_name}</p>
                        <p className="text-[11px] text-slate-600 italic">{item.source_unit}</p>
                      </td>

                      {/* Cột 3: Đề mục & Nội dung góp ý */}
                      <td className="border border-slate-400 py-3 px-3 align-top space-y-1.5">
                        <div className="flex items-center justify-between gap-1 font-sans">
                          <span className="text-[11px] font-bold text-blue-800 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                            {item.section_title || 'Đề mục dự thảo'}
                          </span>
                          {onJumpToSectionAndComment && (
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToSectionAndComment(item.section_id, item.comment_id)
                              }
                              className="text-[10px] font-semibold text-blue-700 hover:text-blue-900 flex items-center gap-0.5 hover:underline print-hide shrink-0 cursor-pointer"
                              title="Mở đoạn văn bản và luồng thảo luận này trên Dự thảo"
                            >
                              <span>Xem trên dự thảo</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        {item.anchor_text && (
                          <div className="p-1.5 rounded bg-amber-50/70 border-l-2 border-amber-500 text-[11px] italic text-slate-700">
                            “{item.anchor_text}”
                          </div>
                        )}

                        <p className="text-slate-900 leading-relaxed">{item.content}</p>
                      </td>

                      {/* Cột 4: Phân loại tiếp thu (3 loại) */}
                      <td className="border border-slate-400 py-3 px-2.5 align-top text-center font-sans">
                        {isEditingThis ? (
                          <select
                            value={editResolution}
                            onChange={(e) =>
                              setEditResolution(
                                e.target.value as 'ACCEPTED' | 'PARTIAL' | 'EXPLAINED'
                              )
                            }
                            className="w-full px-2 py-1.5 rounded border border-blue-400 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-600"
                          >
                            <option value="ACCEPTED">Tiếp thu sửa đổi</option>
                            <option value="PARTIAL">Tiếp thu một phần</option>
                            <option value="EXPLAINED">Giải trình giữ nguyên</option>
                          </select>
                        ) : (
                          <div className="space-y-1.5">
                            <span
                              className={clsx(
                                'inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold border',
                                item.resolution === 'ACCEPTED' &&
                                  'bg-emerald-50 text-emerald-800 border-emerald-300',
                                item.resolution === 'PARTIAL' &&
                                  'bg-sky-50 text-sky-800 border-sky-300',
                                item.resolution === 'EXPLAINED' &&
                                  'bg-indigo-50 text-indigo-800 border-indigo-300',
                                item.resolution === 'PENDING' &&
                                  'bg-amber-50 text-amber-800 border-amber-300'
                              )}
                            >
                              {item.resolution === 'PENDING' ? (
                                <Clock className="w-3 h-3 shrink-0" />
                              ) : (
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                              )}
                              <span>{getResolutionLabel(item.resolution)}</span>
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Cột 5: Nội dung tiếp thu, giải trình */}
                      <td className="border border-slate-400 py-3 px-3 align-top">
                        {isEditingThis ? (
                          <div className="space-y-2 font-sans">
                            <textarea
                              rows={3}
                              autoFocus
                              value={editExplanation}
                              onChange={(e) => setEditExplanation(e.target.value)}
                              placeholder="Nhập nội dung tiếp thu, giải trình..."
                              className="w-full p-2 rounded border border-blue-400 bg-white text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="px-2.5 py-1 rounded text-xs text-slate-600 hover:bg-slate-200 font-medium"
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
                                className="text-xs py-1 px-3 bg-blue-600 hover:bg-blue-700 text-white"
                              >
                                <Check className="w-3 h-3 mr-1" />
                                Lưu giải trình
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col justify-between h-full gap-2">
                            <div className="space-y-1.5">
                              {item.explanation ? (
                                <p className="text-slate-900 leading-relaxed">
                                  {item.explanation}
                                </p>
                              ) : (
                                <p className="text-amber-700 italic font-sans text-[11px]">
                                  Chưa có nội dung giải trình (Chuyên viên có thể chốt trực tiếp trên luồng góp ý hoặc bấm cập nhật tại đây).
                                </p>
                              )}

                              {item.revised_text && (
                                <div className="p-2 rounded bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-950">
                                  <strong>Nội dung chỉnh sửa:</strong> {item.revised_text}
                                </div>
                              )}
                            </div>

                            {editable && (
                              <div className="flex justify-end pt-1 print-hide font-sans">
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(item)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-blue-50 hover:border-blue-300 text-[11px] font-semibold text-blue-700 transition cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>
                                    {item.resolution === 'PENDING'
                                      ? 'Nhập giải trình'
                                      : 'Sửa giải trình'}
                                  </span>
                                </button>
                              </div>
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

        {/* 4. CHÂN TRANG BIỂU MẪU HÀNH CHÍNH */}
        <div className="grid grid-cols-2 gap-6 mt-10 pt-4 font-serif text-xs text-slate-900">
          <div>
            <p className="font-bold italic underline underline-offset-2">Nơi nhận:</p>
            <p className="mt-1">- Thường trực Thành ủy (để báo cáo),</p>
            <p>- Lãnh đạo Văn phòng Thành ủy,</p>
            <p>- Các đơn vị tham gia góp ý,</p>
            <p>- Lưu Hồ sơ dự thảo.</p>
          </div>
          <div className="text-center">
            <p className="font-bold uppercase">TỔ SOẠN THẢO / ĐƠN VỊ CHỦ TRÌ</p>
            <p className="italic text-slate-600 mt-1">(Tổng hợp và báo cáo giải trình)</p>
            <p className="font-bold mt-14">{task.lead_author.full_name}</p>
          </div>
        </div>
      </div>
    </main>
  );
};
