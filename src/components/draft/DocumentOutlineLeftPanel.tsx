'use client';

import React from 'react';
import { SectionDTO, CommentDTO } from '@/lib/types';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Lock,
  MessageSquare,
  CheckCircle2,
  ListOrdered,
  Layers,
  TableProperties,
} from 'lucide-react';
import clsx from 'clsx';

interface DocumentOutlineLeftPanelProps {
  isOpen: boolean;
  onToggle: () => void;
  sections: SectionDTO[];
  editingSectionId: string | null;
  comments: CommentDTO[];
  kind: 'DU_THAO' | 'TO_TRINH' | 'BANG_GIAI_TRINH';
  setKind: (kind: 'DU_THAO' | 'TO_TRINH' | 'BANG_GIAI_TRINH') => void;
  taskTitle: string;
  documentTypeLabel: string;
  workflowState?: string;
  feedbackTotalCount?: number;
  feedbackResolvedCount?: number;
  canManageSections?: boolean;
  isManagingSections?: boolean;
  onToggleManageSections?: () => void;
  onScrollToSection: (secId: string) => void;
}

export const DocumentOutlineLeftPanel: React.FC<DocumentOutlineLeftPanelProps> = ({
  isOpen,
  onToggle,
  sections,
  editingSectionId,
  comments,
  kind,
  setKind,
  taskTitle,
  documentTypeLabel,
  workflowState,
  feedbackTotalCount = 0,
  feedbackResolvedCount = 0,
  canManageSections,
  isManagingSections,
  onToggleManageSections,
  onScrollToSection,
}) => {
  if (!isOpen) {
    return (
      <div className="relative shrink-0 z-20">
        <button
          type="button"
          onClick={onToggle}
          className="absolute top-4 left-3 bg-white hover:bg-slate-50 text-slate-600 hover:text-blue-700 p-2 rounded-lg border border-slate-200/90 shadow-md transition-all flex items-center gap-1.5 text-xs font-semibold select-none group"
          title="Mở mục lục văn bản (Document tabs & outline)"
        >
          <ListOrdered className="w-4 h-4 text-blue-600 group-hover:scale-110 transition-transform" />
          <span className="hidden sm:inline text-[11px] text-slate-700">Mục lục</span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>
    );
  }

  return (
    <aside className="w-64 sm:w-72 bg-white border-r border-slate-200/90 flex flex-col h-full shrink-0 z-20 select-none shadow-xs transition-all duration-200">
      {/* 1. Header Mục lục (chuẩn Google Docs Document tabs) */}
      <div className="h-11 px-3.5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/50">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-4 h-4 text-blue-600 shrink-0" />
          <span className="font-semibold text-xs text-slate-800 tracking-tight">
            Mục lục văn bản
          </span>
          <span className="text-[11px] font-mono text-slate-400 bg-slate-100 px-1.5 py-0.2 rounded">
            {sections.length}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggle}
          className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          title="Thu gọn mục lục"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* 2. Tabs chuyển đổi Dự thảo chính / Tờ trình kèm theo / Bảng tiếp thu - giải trình */}
      <div className="p-2 border-b border-slate-100 bg-slate-50/30 space-y-1.5">
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2">
          Bộ hồ sơ văn bản
        </p>
        <div className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded-lg text-xs font-medium">
          <button
            type="button"
            onClick={() => setKind('DU_THAO')}
            className={clsx(
              'flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md transition text-[11px] font-semibold cursor-pointer',
              kind === 'DU_THAO'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
            )}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Dự thảo</span>
          </button>

          <button
            type="button"
            onClick={() => setKind('TO_TRINH')}
            className={clsx(
              'flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md transition text-[11px] font-semibold cursor-pointer',
              kind === 'TO_TRINH'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
            )}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Tờ trình</span>
          </button>
        </div>

        {(workflowState === 'FEEDBACK_COLLECTED' ||
          workflowState === 'V2_REVISING' ||
          workflowState === 'V2_FINALIZED' ||
          feedbackTotalCount > 0 ||
          comments.length > 0) && (
          <button
            type="button"
            onClick={() => setKind('BANG_GIAI_TRINH')}
            className={clsx(
              'w-full flex items-center justify-between py-1.5 px-2.5 rounded-lg transition text-[11px] font-semibold border cursor-pointer',
              kind === 'BANG_GIAI_TRINH'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50/60 hover:border-blue-300'
            )}
          >
            <span className="flex items-center gap-1.5 truncate">
              <TableProperties className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Tiếp thu giải trình</span>
            </span>
            <span
              className={clsx(
                'px-1.5 py-0.2 rounded text-[10px] font-bold shrink-0',
                kind === 'BANG_GIAI_TRINH'
                  ? 'bg-white/20 text-white'
                  : feedbackTotalCount > 0 && feedbackResolvedCount === feedbackTotalCount
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
              )}
            >
              {feedbackResolvedCount}/{feedbackTotalCount || comments.length}
            </span>
          </button>
        )}
      </div>

      {/* 3. Danh sách các đề mục trong văn bản (Headings / Sections list) */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        <div className="flex items-center justify-between px-2 pt-1 pb-1">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            {kind === 'TO_TRINH' ? 'Các phần Tờ trình' : 'Các đề mục'}
          </p>
          {kind === 'DU_THAO' && canManageSections && workflowState === 'V1_DRAFTING' && onToggleManageSections && (
            <button
              type="button"
              onClick={onToggleManageSections}
              className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 hover:underline cursor-pointer"
            >
              {isManagingSections ? 'Quay lại soạn thảo' : 'Thiết lập đề mục'}
            </button>
          )}
        </div>

        {!sections || sections.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-500 leading-relaxed">
            {workflowState === 'INITIAL'
              ? 'Đang ở bước xây dựng và trình duyệt Đề cương dự thảo.'
              : kind === 'TO_TRINH'
                ? 'Chưa khởi tạo đề mục Tờ trình. Chuyên viên chủ trì có thể khởi tạo Tờ trình ở trang soạn thảo.'
                : workflowState === 'OUTLINE_LOCKED'
                  ? 'Hãy tạo danh sách đề mục và phân công cán bộ ở khung bên phải.'
                  : 'Chưa có đề mục nào trong văn bản.'}
          </div>
        ) : (
          sections.map((sec, idx) => {
            const isEditing = editingSectionId === sec.id;
            const secComments = (comments || []).filter((c) => c.section_id === sec.id);
            const hasContent = Boolean(sec.content_html && sec.content_html.trim() && sec.content_html !== '<p></p>');

            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => onScrollToSection(sec.id)}
                className={clsx(
                  'w-full text-left px-2.5 py-2 rounded-lg text-xs transition-all flex items-start gap-2 group relative',
                  isEditing
                    ? 'bg-blue-50/90 text-blue-900 font-semibold ring-1 ring-blue-400/50 shadow-2xs'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                )}
                title={sec.title}
              >
                {/* Số thứ tự đề mục */}
                <span
                  className={clsx(
                    'w-5 h-5 rounded flex items-center justify-center text-[10px] font-mono shrink-0 font-bold mt-0.5',
                    isEditing
                      ? 'bg-blue-600 text-white'
                      : hasContent
                        ? 'bg-slate-100 text-slate-700 group-hover:bg-blue-100 group-hover:text-blue-800'
                        : 'bg-slate-100 text-slate-400'
                  )}
                >
                  {idx + 1}
                </span>

                {/* Tiêu đề & trạng thái */}
                <div className="flex-1 min-w-0">
                  <p
                    className={clsx(
                      'leading-snug truncate text-[12px]',
                      isEditing ? 'text-blue-900 font-semibold' : 'text-slate-700 group-hover:text-slate-900'
                    )}
                  >
                    {sec.title}
                  </p>

                  <div className="flex items-center gap-1.5 mt-1 text-[10px] text-slate-400">
                    {/* Trạng thái quyền soạn */}
                    {!sec.can_edit && (
                      <span className="flex items-center gap-0.5 text-amber-700 bg-amber-50 px-1 rounded">
                        <Lock className="w-2.5 h-2.5" />
                        Chỉ xem
                      </span>
                    )}

                    {/* Số lượng góp ý */}
                    {secComments.length > 0 && (
                      <span className="flex items-center gap-0.5 text-blue-700 bg-blue-50 px-1 rounded">
                        <MessageSquare className="w-2.5 h-2.5" />
                        {secComments.length}
                      </span>
                    )}

                    {/* Đã có nội dung */}
                    {hasContent && (
                      <span className="flex items-center gap-0.5 text-emerald-600">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </div>
                </div>

                {/* Thanh vạch màu bên trái khi đang chọn */}
                {isEditing && (
                  <div className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-blue-600 rounded-r" />
                )}
              </button>
            );
          })
        )}
      </div>

      {/* 4. Footer thông tin vắn tắt */}
      <div className="p-2.5 border-t border-slate-100 bg-slate-50/50 text-[11px] text-slate-500 flex items-center justify-between">
        <span className="truncate max-w-[170px]" title={kind === 'TO_TRINH' ? 'Tờ trình kèm theo' : documentTypeLabel}>
          {kind === 'TO_TRINH' ? 'Tờ trình kèm theo' : documentTypeLabel}
        </span>
        <span className="font-mono text-[10px] text-slate-400">
          {kind === 'TO_TRINH' ? '36-HD/VPTW' : 'Nghị định 30'}
        </span>
      </div>
    </aside>
  );
};
