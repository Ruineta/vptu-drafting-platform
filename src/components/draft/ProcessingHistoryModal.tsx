'use client';

import React from 'react';
import { TaskDetailDTO, SectionDTO, SectionRevisionDTO, UserDTO } from '@/lib/types';
import { EditHistoryItem } from './types';
import { BookOpen, GitCompare, X } from 'lucide-react';
import clsx from 'clsx';

interface ProcessingHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  sections: SectionDTO[];
  task: TaskDetailDTO;
  user: UserDTO | null;
  editingSectionId: string | null;
  editorContent: string;
  selectedSectionId: string | null;
  onSelectSection: (secId: string) => void;
  sectionRevisions: Record<string, SectionRevisionDTO[]>;
  loadingRevisions: boolean;
  onOpenDiff: (item: EditHistoryItem) => void;
}

export const ProcessingHistoryModal: React.FC<ProcessingHistoryModalProps> = ({
  isOpen,
  onClose,
  sections,
  task,
  user,
  editingSectionId,
  editorContent,
  selectedSectionId,
  onSelectSection,
  sectionRevisions,
  loadingRevisions,
  onOpenDiff,
}) => {
  if (!isOpen) return null;

  const activeSec = sections.find((s) => s.id === selectedSectionId) || sections[0];
  const revList = activeSec ? sectionRevisions[activeSec.id] || [] : [];

  type VersionItem = {
    versionNo: number;
    editorName: string;
    editorRole: string;
    dateStr: string;
    timeStr: string;
    contentHtml: string;
    prevContent: string;
    isLatest: boolean;
  };

  const formatDateDot = (dateVal?: string | Date | null) => {
    const d = dateVal ? new Date(dateVal) : new Date();
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}.${month}.${year}`;
  };

  const formatTimeHM = (dateVal?: string | Date | null) => {
    const d = dateVal ? new Date(dateVal) : new Date();
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  const versionItems: VersionItem[] = [];

  if (activeSec) {
    const currentContent =
      activeSec.id === editingSectionId ? editorContent : activeSec.content_html || '';

    if (revList.length > 0) {
      // Bản mới nhất (Hiện tại)
      versionItems.push({
        versionNo: activeSec.version_no,
        editorName:
          activeSec.assignee?.full_name || user?.full_name || task.lead_author.full_name,
        editorRole: activeSec.assignee ? 'Cán bộ biên soạn' : 'Chuyên viên chủ trì',
        dateStr: formatDateDot(activeSec.updated_at),
        timeStr: formatTimeHM(activeSec.updated_at),
        contentHtml: currentContent,
        prevContent:
          revList[0]?.content_html ||
          `<p>Khung đề cương đã phê duyệt của ${activeSec.title}.</p>`,
        isLatest: true,
      });

      // Các bản revision trước trong database
      for (let i = 0; i < revList.length; i++) {
        const r = revList[i];
        const prev = revList[i + 1];

        versionItems.push({
          versionNo: r.version_no,
          editorName: r.edited_by?.full_name || 'Chu Đình Hà',
          editorRole: 'Cán bộ biên soạn',
          dateStr: formatDateDot(r.created_at),
          timeStr: formatTimeHM(r.created_at),
          contentHtml: r.content_html || '',
          prevContent: prev
            ? prev.content_html || ''
            : `<p>Khung đề cương ban đầu của ${activeSec.title}: Căn cứ thực tiễn và định hướng chỉ đạo.</p>`,
          isLatest: false,
        });
      }
    } else {
      // Nếu chưa có revision nào trong DB (mới khởi tạo)
      versionItems.push({
        versionNo: activeSec.version_no || 2,
        editorName:
          activeSec.assignee?.full_name || user?.full_name || task.lead_author.full_name,
        editorRole: activeSec.assignee ? 'Cán bộ biên soạn' : 'Chuyên viên chủ trì',
        dateStr: formatDateDot(activeSec.updated_at),
        timeStr: formatTimeHM(activeSec.updated_at),
        contentHtml: currentContent,
        prevContent: `<p><strong>Khung đề cương đã phê duyệt của ${activeSec.title}:</strong> Tiếp tục hoàn thiện căn cứ pháp lý, chỉ tiêu và giải pháp chi tiết.</p>`,
        isLatest: true,
      });

      versionItems.push({
        versionNo: 1,
        editorName: task.lead_author.full_name,
        editorRole: 'Chuyên viên chủ trì',
        dateStr: formatDateDot(task.created_at),
        timeStr: '08:00',
        contentHtml: `<p><strong>Khung đề cương đã phê duyệt của ${activeSec.title}:</strong> Tiếp tục hoàn thiện căn cứ pháp lý, chỉ tiêu và giải pháp chi tiết.</p>`,
        prevContent: '',
        isLatest: false,
      });
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full h-[620px] flex flex-col overflow-hidden">
        {/* Header Modal: Title là Tiến độ xử lý căn giữa tuyệt đối */}
        <div className="relative py-3.5 px-6 border-b border-slate-200 bg-white flex items-center justify-center shrink-0">
          <h3 className="font-bold text-base text-slate-900 tracking-tight text-center">
            Tiến độ xử lý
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

        {/* Body Modal: 2 cột (Menu Đề mục bên trái + Vùng Timeline chuẩn baocaothongke bên phải) */}
        <div className="flex flex-1 overflow-hidden">
          {/* Cột trái: Thanh Menu Đề mục trong Modal */}
          <div className="w-64 border-r border-slate-200 bg-slate-50/70 p-3.5 flex flex-col gap-1.5 shrink-0 overflow-y-auto">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-2 py-1 mb-1 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-blue-600" />
              <span>Đề mục văn bản</span>
            </span>

            {sections.map((sec) => {
              const isSelected = sec.id === (activeSec?.id || '');
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => onSelectSection(sec.id)}
                  className={clsx(
                    'w-full text-left p-3 rounded-xl transition flex flex-col gap-1.5 border shadow-2xs',
                    isSelected
                      ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
                      : 'bg-white text-slate-700 hover:bg-slate-100 border-slate-200/80'
                  )}
                >
                  <span className="font-bold text-xs line-clamp-2 leading-snug">
                    {sec.title}
                  </span>
                  <div className="flex items-center justify-between mt-0.5">
                    <span
                      className={clsx(
                        'text-[10px] px-2 py-0.5 rounded-full font-medium',
                        isSelected ? 'bg-blue-800 text-blue-100' : 'bg-slate-100 text-slate-500'
                      )}
                    >
                      {sec.version_no || 1} bản
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Cột phải: Vùng Timeline trên khung xám nhạt (Chuẩn ảnh mẫu baocaothongke.moj.gov.vn) */}
          <div className="flex-1 p-5 sm:p-6 overflow-y-auto bg-slate-100/40">
            <div className="bg-[#f4f6f8] rounded-2xl p-6 sm:p-7 border border-slate-200/70 shadow-2xs min-h-full w-full">
              {loadingRevisions ? (
                <div className="py-16 text-center text-xs text-slate-400">
                  Đang tải tiến độ các phiên bản...
                </div>
              ) : (
                <div className="space-y-4 relative w-full">
                  {versionItems.map((item, idx) => {
                    const isLatest = item.isLatest;
                    const isInitial = idx === versionItems.length - 1;

                    return (
                      <div
                        key={`${item.versionNo}-${idx}`}
                        className="relative flex items-center gap-3 sm:gap-4 w-full"
                      >
                        {/* Cột thời gian bên trái: Ngày trên, Giờ dưới */}
                        <div className="w-20 sm:w-22 text-right shrink-0 font-mono">
                          <span className="block text-xs font-bold text-slate-800 leading-tight">
                            {item.dateStr}
                          </span>
                          <span className="text-[11px] text-slate-500 block mt-0.5">
                            {item.timeStr}
                          </span>
                        </div>

                        {/* Cột Node & Trục Rail - TỰ ĐỘNG CĂN GIỮA HOÀN HẢO */}
                        <div className="w-5 shrink-0 flex flex-col items-center justify-center relative self-stretch">
                          {idx < versionItems.length - 1 && (
                            <div className="w-[2px] bg-slate-300/80 absolute top-1/2 -bottom-4 left-1/2 -translate-x-1/2 z-0" />
                          )}

                          <div
                            className={clsx(
                              'w-5 h-5 rounded-full flex items-center justify-center shrink-0 z-10 shadow-2xs relative bg-white',
                              isLatest
                                ? 'border-2 border-blue-500 ring-4 ring-blue-50'
                                : 'border-2 border-slate-300'
                            )}
                          >
                            {isLatest && (
                              <div className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                            )}
                          </div>
                        </div>

                        {/* Thẻ card sự kiện màu trắng trải dài toàn bộ chiều rộng */}
                        <div className="flex-1 w-full min-w-0 bg-white rounded-xl shadow-xs border border-slate-200/80 px-4 py-3 hover:shadow-sm transition">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                              <span className="font-bold text-xs sm:text-sm text-slate-900 shrink-0">
                                Bản #{item.versionNo}
                              </span>
                              <span className="text-slate-300">•</span>
                              <span className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                                {item.editorName}
                              </span>
                              <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium shrink-0">
                                {item.editorRole}
                              </span>
                            </div>

                            {!isInitial && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenDiff({
                                    id: `diff-${activeSec?.id}-${item.versionNo}`,
                                    sectionCode: activeSec?.code || '',
                                    sectionTitle: `${activeSec?.title || 'Đề mục'} (Bản #${item.versionNo})`,
                                    editorName: item.editorName,
                                    editorRole: item.editorRole,
                                    updatedAt: `${item.timeStr} ${item.dateStr}`,
                                    oldContent:
                                      item.prevContent ||
                                      `<p>Khung đề cương ban đầu của ${activeSec?.title || 'đề mục'}.</p>`,
                                    newContent: item.contentHtml,
                                    isLatest: item.isLatest,
                                  })
                                }
                                className="shrink-0 text-xs text-blue-700 hover:text-blue-900 font-semibold flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 transition shadow-2xs"
                                title="So sánh vi phân câu chữ"
                              >
                                <GitCompare className="w-3.5 h-3.5 text-blue-600" />
                                <span>So sánh</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
