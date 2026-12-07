'use client';

import React, { useState, useEffect, useMemo, memo } from 'react';
import { TaskDetailDTO, SectionDTO, CommentDTO, VersionConflictData } from '@/lib/types';
import { SelectionBubbleState } from './types';
import { TiptapSectionEditor } from '@/components/editor/TiptapSectionEditor';
import type { RemotePeerCursor } from '@/components/editor/RemoteCursorExtension';
import { getDocumentTypeLabel } from '@/lib/constants';
import {
  MessageSquare,
  Lock,
  AlertTriangle,
  GitMerge,
  FilePlus2,
  ListChecks,
  Plus,
  Trash2,
  Save,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import clsx from 'clsx';
import type { Editor } from '@tiptap/react';
import type * as Y from 'yjs';

interface ToTrinhSectionDraft {
  id?: string;
  code: string;
  title: string;
  description?: string;
}

interface DocumentCanvasProps {
  task: TaskDetailDTO;
  kind: 'DU_THAO' | 'TO_TRINH';
  sections: SectionDTO[];
  loadingSections: boolean;
  editingSectionId: string | null;
  editorContent: string;
  activeCommentId: string | null;
  comments: CommentDTO[];
  selectionBubble: SelectionBubbleState | null;
  unmergedConflicts?: Record<string, { conflictData: VersionConflictData; myContent: string }>;
  onResolveConflict?: (secId: string) => void;
  pendingSectionUpdates?: Record<string, SectionDTO>;
  onApplyPendingUpdate?: (secId: string) => void;
  recentlyUpdatedSectionIds?: Record<string, boolean>;
  canEditToTrinh?: boolean;
  isInitializingToTrinh?: boolean;
  onInitToTrinh?: () => void;
  onSaveToTrinhSections?: (sections: ToTrinhSectionDraft[]) => Promise<void>;
  onMouseUp: () => void;
  onDocumentClick: (e: React.MouseEvent) => void;
  onSectionClick: (sec: SectionDTO) => void;
  onContentChange: (html: string) => void;
  onEditorReady: (editor: Editor | null) => void;
  onOpenAddComment: (bubble: SelectionBubbleState) => void;
  activeYdoc?: Y.Doc | null;
  shouldSeedYdoc?: boolean;
  livePeersBySection?: Record<string, RemotePeerCursor[]>;
  onCursorChange?: (cursor: { anchor: number; head: number }) => void;
}

const EMPTY_COMMENTS: CommentDTO[] = [];

function renderSectionHtmlWithComments(
  sec: SectionDTO,
  secComments: CommentDTO[],
  activeCommentId: string | null
): string {
  let html = sec.content_html || '<p class="italic text-slate-400">[Chưa có nội dung]</p>';

  if (secComments.length > 0) {
    const sorted = [...secComments].sort((a, b) => b.anchor_text.length - a.anchor_text.length);
    for (const c of sorted) {
      const clean = c.anchor_text.trim();
      if (!clean) continue;
      const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(${escaped})(?![^<]*>|[^<>]*<\\/mark>)`, 'gi');
      const isActive = activeCommentId === c.id;
      const isResolved = c.status === 'RESOLVED';
      const markClass = isResolved
        ? 'bg-emerald-100/80 text-emerald-950 border-b-2 border-emerald-500 cursor-pointer px-0.5 rounded-xs'
        : isActive
          ? 'bg-amber-300 ring-2 ring-amber-400 text-amber-950 font-medium border-b-2 border-amber-600 cursor-pointer px-0.5 rounded-xs shadow-xs'
          : 'bg-amber-100 hover:bg-amber-200 text-amber-950 border-b-2 border-amber-400 cursor-pointer px-0.5 rounded-xs transition-colors';

      html = html.replace(
        regex,
        `<mark class="${markClass} comment-anchor" data-comment-id="${c.id}" title="Góp ý của ${c.author.full_name}: &quot;${c.content.replace(/"/g, '&quot;')}&quot;">$1</mark>`
      );
    }
  }
  return html;
}

interface SectionBoxItemProps {
  sec: SectionDTO;
  kind: 'DU_THAO' | 'TO_TRINH';
  leadAuthorName: string;
  isEditingThis: boolean;
  editorContent: string;
  secComments: CommentDTO[];
  activeCommentId: string | null;
  unmergedConflict?: { conflictData: VersionConflictData; myContent: string };
  pendingUpdate?: SectionDTO;
  isRecentlyUpdated: boolean;
  onSectionClick: (sec: SectionDTO) => void;
  onContentChange: (html: string) => void;
  onEditorReady: (editor: Editor | null) => void;
  onResolveConflict?: (secId: string) => void;
  onApplyPendingUpdate?: (secId: string) => void;
  ydoc?: Y.Doc | null;
  shouldSeedYdoc?: boolean;
  livePeers?: RemotePeerCursor[];
  onCursorChange?: (cursor: { anchor: number; head: number }) => void;
}

const EMPTY_PEERS: RemotePeerCursor[] = [];

const SectionBoxItem = memo(function SectionBoxItem({
  sec,
  kind,
  leadAuthorName,
  isEditingThis,
  editorContent,
  secComments,
  activeCommentId,
  unmergedConflict,
  pendingUpdate,
  isRecentlyUpdated,
  onSectionClick,
  onContentChange,
  onEditorReady,
  onResolveConflict,
  onApplyPendingUpdate,
  ydoc,
  shouldSeedYdoc,
  livePeers = EMPTY_PEERS,
  onCursorChange,
}: SectionBoxItemProps) {
  const canEditThis = sec.can_edit;
  const staticHtml = useMemo(
    () => (isEditingThis ? '' : renderSectionHtmlWithComments(sec, secComments, activeCommentId)),
    [isEditingThis, sec, secComments, activeCommentId]
  );

  return (
    <section
      id={`sec-${sec.id}`}
      data-section-id={sec.id}
      onClick={() => {
        if (canEditThis) onSectionClick(sec);
      }}
      className={clsx(
        'transition-all duration-150 rounded-xl relative',
        canEditThis ? 'cursor-text' : 'cursor-default',
        isEditingThis
          ? 'border-2 border-blue-500 bg-white ring-4 ring-blue-50/90 p-4 -mx-4 shadow-sm my-3'
          : isRecentlyUpdated
            ? 'ring-2 ring-blue-300/80 bg-blue-50/30 p-3 -mx-3 border border-blue-200'
            : canEditThis
              ? 'hover:bg-slate-50/80 p-3 -mx-3 border border-transparent hover:border-slate-200'
              : 'py-2'
      )}
    >
      {/* Tiêu đề Đề mục */}
      <h2 className="text-[16px] font-bold text-slate-900 mb-2 font-serif leading-relaxed">
        {sec.title}
      </h2>

      {/* Thông báo khi box đang mở soạn nhưng máy chủ vừa có phiên bản mới */}
      {isEditingThis && pendingUpdate && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2.5 mb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 font-sans print-hide animate-in fade-in duration-150"
        >
          <p className="text-xs text-blue-900 font-medium">
            Đề mục vừa có bản cập nhật mới (#{pendingUpdate.version_no}) trên máy chủ.
          </p>
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={(e) => {
              e.stopPropagation();
              onApplyPendingUpdate?.(sec.id);
            }}
            className="bg-blue-700 hover:bg-blue-800 text-white text-xs px-3 py-1.5 gap-1.5 shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Cập nhật bản mới
          </Button>
        </div>
      )}

      {/* THÔNG BÁO ĐỀ NGHỊ HỢP NHẤT (MERGE) KHI MỞ LẠI VĂN BẢN (DO LƯU ĐỒNG THỜI) */}
      {unmergedConflict && (
        <div className="bg-amber-50/95 border border-amber-300 rounded-xl p-3 mb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs font-sans print-hide animate-in fade-in duration-150">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                Đề nghị hợp nhất (Merge) nội dung
                <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded-sm bg-amber-200/80 text-amber-900">
                  Lưu đồng thời
                </span>
              </p>
              <p className="text-[12px] text-amber-900 mt-0.5">
                Đã có bản lưu từ đồng chí{' '}
                <strong className="text-blue-900">
                  {unmergedConflict.conflictData.updated_by_name || 'khác'}
                </strong>{' '}
                (Bản #{unmergedConflict.conflictData.server_version}). Hệ thống đề nghị đối chiếu và hợp nhất câu chữ.
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={(e) => {
              e.stopPropagation();
              onResolveConflict?.(sec.id);
            }}
            className="bg-blue-700 hover:bg-blue-800 text-white text-xs px-3.5 py-1.5 gap-1.5 shadow-xs shrink-0 cursor-pointer"
          >
            <GitMerge className="w-3.5 h-3.5" />
            Đối chiếu & Hợp nhất ngay
          </Button>
        </div>
      )}

      {/* Dòng chú thích khi không có quyền soạn thảo */}
      {!sec.can_edit && (
        <div className="flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50/90 border border-amber-200/80 rounded-md px-2.5 py-1 mb-2.5 w-fit font-sans select-none print-hide">
          <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>
            {kind === 'TO_TRINH'
              ? `Mục thuộc Tờ trình — Do Chuyên viên chủ trì (${leadAuthorName}) phụ trách biên soạn`
              : 'Bạn không có quyền soạn thảo mục này'}
          </span>
        </div>
      )}

      {/* VÙNG SOẠN THẢO TIPTAP HOẶC NỘI DUNG TĨNH */}
      {isEditingThis ? (
        <div
          className="bg-blue-50/20 rounded-lg p-2.5 border border-blue-100 focus-within:border-blue-400 focus-within:bg-white transition-all max-w-full overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <TiptapSectionEditor
            content={editorContent}
            onChange={onContentChange}
            editable={true}
            onEditorReady={onEditorReady}
            ydoc={ydoc}
            shouldSeedYdoc={shouldSeedYdoc}
            remotePeers={livePeers}
            onCursorChange={onCursorChange}
          />
        </div>
      ) : (
        <div className="relative">
          <div
            className="document-section-body font-serif text-[15px] leading-[1.8] text-justify text-slate-900 min-h-[40px] break-words whitespace-pre-wrap"
            dangerouslySetInnerHTML={{
              __html: staticHtml,
            }}
          />
          {livePeers.length > 0 && (
            <span className="inline-flex items-center gap-1.5 ml-1 align-baseline print-hide">
              {livePeers.map((peer) => (
                <span
                  key={peer.actorId}
                  className={clsx(
                    'remote-cursor-caret',
                    peer.active && 'remote-cursor-caret--active'
                  )}
                  style={{ ['--cursor-color' as string]: peer.color }}
                >
                  <span className="remote-cursor-tooltip">{peer.actorName}</span>
                </span>
              ))}
            </span>
          )}
        </div>
      )}
    </section>
  );
});

const STANDARD_TO_TRINH_SECTIONS: ToTrinhSectionDraft[] = [
  {
    code: 'SEC_TT_I',
    title: 'I. Sự cần thiết và căn cứ xây dựng văn bản',
    description: 'Căn cứ chính trị, pháp lý, văn bản chỉ đạo giao việc và sự cần thiết thực tiễn.',
  },
  {
    code: 'SEC_TT_II',
    title: 'II. Quá trình chuẩn bị và xây dựng dự thảo',
    description: 'Công tác xây dựng đề cương, phối hợp soạn thảo và lấy ý kiến đóng góp.',
  },
  {
    code: 'SEC_TT_III',
    title: 'III. Bố cục và nội dung cơ bản của dự thảo văn bản',
    description: 'Kết cấu các phần/mục chính và những nội dung trọng tâm của dự thảo.',
  },
  {
    code: 'SEC_TT_IV',
    title: 'IV. Những vấn đề xin ý kiến và kiến nghị, đề xuất',
    description: 'Các nội dung cần xin ý kiến chỉ đạo và kiến nghị xem xét, quyết định ban hành.',
  },
];

export const DocumentCanvas: React.FC<DocumentCanvasProps> = ({
  task,
  kind,
  sections,
  loadingSections,
  editingSectionId,
  editorContent,
  activeCommentId,
  comments,
  selectionBubble,
  unmergedConflicts,
  onResolveConflict,
  pendingSectionUpdates,
  onApplyPendingUpdate,
  recentlyUpdatedSectionIds,
  canEditToTrinh = false,
  isInitializingToTrinh = false,
  onInitToTrinh,
  onSaveToTrinhSections,
  onMouseUp,
  onDocumentClick,
  onSectionClick,
  onContentChange,
  onEditorReady,
  onOpenAddComment,
  activeYdoc = null,
  shouldSeedYdoc = false,
  livePeersBySection = {},
  onCursorChange,
}) => {
  const [isEditingToTrinhStructure, setIsEditingToTrinhStructure] = useState(false);
  const [ttDraftSections, setTtDraftSections] = useState<ToTrinhSectionDraft[]>([]);
  const [savingTtStructure, setSavingTtStructure] = useState(false);

  const commentsBySection = useMemo(() => {
    const map: Record<string, CommentDTO[]> = {};
    for (const c of comments) {
      if (c.anchor_text && c.anchor_text.trim()) {
        if (!map[c.section_id]) map[c.section_id] = [];
        map[c.section_id].push(c);
      }
    }
    return map;
  }, [comments]);

  useEffect(() => {
    if (kind !== 'TO_TRINH') {
      setIsEditingToTrinhStructure(false);
    }
  }, [kind]);

  useEffect(() => {
    if (kind === 'TO_TRINH') {
      if (sections.length > 0) {
        setTtDraftSections(
          sections.map((s, idx) => ({
            id: s.id,
            code: s.code || `SEC_TT_${idx + 1}`,
            title: s.title,
            description: s.description || '',
          }))
        );
      } else {
        setTtDraftSections(STANDARD_TO_TRINH_SECTIONS);
      }
    }
  }, [kind, sections]);

  const handleSaveTtStructure = async () => {
    if (!onSaveToTrinhSections) return;
    const valid = ttDraftSections.filter((s) => s.title.trim().length > 0);
    if (valid.length === 0) return;
    try {
      setSavingTtStructure(true);
      await onSaveToTrinhSections(valid);
      setIsEditingToTrinhStructure(false);
    } finally {
      setSavingTtStructure(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto flex flex-col items-center py-4 px-4 sm:px-8 bg-[#f0f4f9] relative">
      {/* Nút bong bóng nổi thêm góp ý khi bôi đen chữ (Chuẩn Google Docs) */}
      {selectionBubble && (
        <div
          style={{ top: selectionBubble.y, left: selectionBubble.x }}
          className="fixed z-50 -translate-x-1/2 flex items-center shadow-2xl rounded-full bg-blue-900 hover:bg-blue-800 text-white px-3.5 py-1.5 gap-2 text-xs font-semibold cursor-pointer transition transform active:scale-95 animate-in fade-in zoom-in-90 duration-150 border border-blue-400/40 select-none print-hide"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onOpenAddComment(selectionBubble);
          }}
        >
          <MessageSquare className="w-3.5 h-3.5 text-amber-300" />
          <span>Thêm góp ý</span>
        </div>
      )}

      {/* Thước kẻ Google Docs Ruler */}
      <div className="w-full max-w-[850px] h-4 mb-2 flex items-center justify-between px-14 text-[10px] font-mono text-slate-400 select-none border-b border-slate-200/60 print-hide">
        <span>1</span>
        <span>2</span>
        <span>3</span>
        <span>4</span>
        <span>5</span>
        <span>6</span>
        <span>7</span>
      </div>

      {/* TRANG GIẤY A4 CĂN GIỮA CHUẨN THỂ THỨC (850px) */}
      <div
        id="doc-canvas"
        onMouseUp={onMouseUp}
        onClick={onDocumentClick}
        className="w-full max-w-[850px] bg-white shadow-sm min-h-[1120px] px-6 py-8 md:px-12 md:py-12 lg:px-16 lg:py-16 text-slate-900 font-serif border border-slate-200/90 mx-auto transition-all select-text relative mb-12"
      >
        {/* Quốc hiệu & Tiêu ngữ Đảng căn đối xứng */}
        <div id="doc-header" className="grid grid-cols-2 gap-4 text-xs font-serif mb-8 leading-snug">
          <div className="text-center space-y-0.5">
            <p className="font-bold uppercase tracking-wider text-[12px] text-slate-800">
              ĐẢNG BỘ THÀNH PHỐ HÀ NỘI
            </p>
            <p className="font-bold uppercase tracking-wider text-[12px] text-slate-900">
              {kind === 'TO_TRINH' ? 'VĂN PHÒNG THÀNH ỦY' : 'THÀNH ỦY'}
            </p>
            <p className="text-[11px] font-bold text-slate-800 leading-none">*</p>
            <p className="text-[12px] text-slate-700 font-mono mt-0.5">
              {kind === 'DU_THAO'
                ? `Số: ...-${task.document_type?.substring(0, 2) || 'KH'}/TU`
                : 'Số: ...-TTr/VPTU'}
            </p>
          </div>

          <div className="text-center space-y-0.5">
            <p className="font-bold uppercase tracking-wider text-[12px] text-slate-900">
              ĐẢNG CỘNG SẢN VIỆT NAM
            </p>
            <div className="w-28 h-px bg-slate-400 mx-auto my-1"></div>
            <p className="italic text-slate-600 mt-1 font-serif text-[12px]">
              Hà Nội, ngày {new Date().getDate()} tháng {new Date().getMonth() + 1} năm {new Date().getFullYear()}
            </p>
          </div>
        </div>

        {/* Tiêu đề văn bản & Kính gửi (đối với Tờ trình) */}
        <div className="text-center mb-8 pb-2">
          <h1 className="text-xl sm:text-2xl font-bold uppercase tracking-wide text-slate-900 font-serif">
            {kind === 'DU_THAO'
              ? (getDocumentTypeLabel(task.document_type) || 'KẾ HOẠCH').toUpperCase()
              : 'TỜ TRÌNH'}
          </h1>
          <p className="font-bold italic text-slate-800 mt-2 max-w-xl mx-auto leading-relaxed text-[15px]">
            {kind === 'TO_TRINH' ? `Về việc ban hành ${task.title}` : task.title}
          </p>
          <div className="w-24 h-0.5 bg-slate-800 mx-auto mt-3"></div>
          {kind === 'TO_TRINH' && (
            <p className="font-serif text-[15px] text-slate-900 mt-5">
              <span className="font-bold italic">Kính gửi:</span>{' '}
              <span className="font-bold">Ban Thường vụ Thành ủy, Thường trực Thành ủy Hà Nội</span>
            </p>
          )}
        </div>

        {/* Khung chỉnh sửa cấu trúc đề mục của Tờ trình (dành cho Chuyên viên chủ trì) */}
        {kind === 'TO_TRINH' && isEditingToTrinhStructure && canEditToTrinh && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mb-8 bg-blue-50/40 border border-blue-200 rounded-xl p-4 font-sans space-y-3 print-hide"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">
                Thiết lập cấu trúc các phần của Tờ trình
              </h3>
              <button
                type="button"
                onClick={() =>
                  setTtDraftSections((prev) => [
                    ...prev,
                    {
                      code: `SEC_TT_${prev.length + 1}`,
                      title: `${prev.length + 1}. Mục bổ sung trong Tờ trình`,
                      description: '',
                    },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 bg-white border border-blue-200 rounded-md px-2.5 py-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm mục Tờ trình</span>
              </button>
            </div>
            <div className="space-y-2">
              {ttDraftSections.map((item, idx) => (
                <div key={item.id || idx} className="flex items-center gap-2 bg-white p-2 rounded-lg border border-slate-200">
                  <span className="text-xs font-mono font-bold text-slate-500 w-6 text-center">
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    value={item.title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTtDraftSections((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, title: val } : p))
                      );
                    }}
                    placeholder="Nhập tiêu đề phần/mục Tờ trình..."
                    className="flex-1 text-sm text-slate-800 px-2.5 py-1 border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
                  />
                  {ttDraftSections.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setTtDraftSections((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition cursor-pointer"
                      title="Xóa mục này"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIsEditingToTrinhStructure(false)}
              >
                Hủy
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={handleSaveTtStructure}
                disabled={savingTtStructure}
                className="gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingTtStructure ? 'Đang lưu...' : 'Lưu cấu trúc Tờ trình'}</span>
              </Button>
            </div>
          </div>
        )}

        {/* DANH SÁCH CÁC ĐỀ MỤC SOẠN THẢO TRỰC TIẾP LIỀN MẠCH */}
        {loadingSections ? (
          <div className="text-center py-20 text-xs text-slate-400 space-y-2 font-sans">
            <div className="w-6 h-6 border-2 border-blue-700 border-t-transparent rounded-full animate-spin mx-auto" />
            <p>Đang chuẩn bị trang văn bản...</p>
          </div>
        ) : sections.length === 0 ? (
          kind === 'TO_TRINH' ? (
            <div
              onClick={(e) => e.stopPropagation()}
              className="my-8 bg-slate-50/90 border border-slate-200 rounded-2xl p-6 sm:p-8 font-sans text-left space-y-5 print-hide"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <FilePlus2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Chưa khởi tạo nội dung Tờ trình kèm theo
                  </h3>
                  <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                    Tờ trình là văn bản tham mưu do <strong>Chuyên viên chủ trì ({task.lead_author.full_name})</strong> phụ trách biên soạn để trình Thường trực, Ban Thường vụ Thành ủy xem xét, quyết định ban hành văn bản dự thảo.
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200/90 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Bố cục 04 phần chuẩn của Tờ trình (Hướng dẫn 36-HD/VPTW)
                </p>
                <ul className="space-y-2 text-sm text-slate-800">
                  {STANDARD_TO_TRINH_SECTIONS.map((s, i) => (
                    <li key={s.code} className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded bg-blue-50 text-blue-700 font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {i + 1}
                      </span>
                      <div>
                        <p className="font-semibold text-slate-900">{s.title}</p>
                        <p className="text-xs text-slate-500">{s.description}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {canEditToTrinh ? (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button
                    type="button"
                    variant="primary"
                    onClick={onInitToTrinh}
                    disabled={isInitializingToTrinh}
                    className="gap-2 bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-sm cursor-pointer"
                  >
                    <FilePlus2 className="w-4 h-4" />
                    <span>
                      {isInitializingToTrinh
                        ? 'Đang khởi tạo Tờ trình...'
                        : 'Khởi tạo Tờ trình theo cấu trúc chuẩn (4 phần)'}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsEditingToTrinhStructure(true)}
                    className="gap-1.5 text-sm cursor-pointer"
                  >
                    <ListChecks className="w-4 h-4" />
                    <span>Tự thiết lập mục Tờ trình</span>
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                  <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Chỉ Chuyên viên chủ trì (<strong>{task.lead_author.full_name}</strong>) mới có quyền khởi tạo và chỉnh sửa Tờ trình kèm theo.
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-20 text-xs text-slate-400 font-sans">
              Chưa có nội dung đề mục nào trong văn bản.
            </div>
          )
        ) : (
          <div className="space-y-6">
            {sections.map((sec) => {
              const isEditingThis = editingSectionId === sec.id;
              const secComments = commentsBySection[sec.id] || EMPTY_COMMENTS;
              const activeIdForSec =
                activeCommentId && secComments.some((c) => c.id === activeCommentId)
                  ? activeCommentId
                  : null;

              return (
                <SectionBoxItem
                  key={sec.id}
                  sec={sec}
                  kind={kind}
                  leadAuthorName={task.lead_author.full_name}
                  isEditingThis={isEditingThis}
                  editorContent={isEditingThis ? editorContent : ''}
                  secComments={secComments}
                  activeCommentId={activeIdForSec}
                  unmergedConflict={unmergedConflicts?.[sec.id]}
                  pendingUpdate={pendingSectionUpdates?.[sec.id]}
                  isRecentlyUpdated={Boolean(recentlyUpdatedSectionIds?.[sec.id])}
                  onSectionClick={onSectionClick}
                  onContentChange={onContentChange}
                  onEditorReady={onEditorReady}
                  onResolveConflict={onResolveConflict}
                  onApplyPendingUpdate={onApplyPendingUpdate}
                  ydoc={isEditingThis ? activeYdoc : null}
                  shouldSeedYdoc={isEditingThis ? shouldSeedYdoc : false}
                  livePeers={livePeersBySection[sec.id] || EMPTY_PEERS}
                  onCursorChange={isEditingThis ? onCursorChange : undefined}
                />
              );
            })}

            {/* Chân trang chuẩn thể thức văn bản Đảng (Nơi nhận & Chữ ký) */}
            {kind === 'TO_TRINH' && (
              <div className="grid grid-cols-2 pt-10 mt-10 border-t border-slate-200/80 font-serif text-xs text-slate-800">
                <div className="space-y-1">
                  <p className="font-bold italic underline text-[13px]">Nơi nhận:</p>
                  <p>- Như kính gửi (để báo cáo);</p>
                  <p>- Thường trực Thành ủy;</p>
                  <p>- Các cơ quan, đơn vị phối hợp;</p>
                  <p>- Lưu Văn thư, Phòng Tổng hợp.</p>
                </div>
                <div className="text-center space-y-12">
                  <div>
                    <p className="font-bold uppercase text-[13px] tracking-wide">
                      LÃNH ĐẠO VĂN PHÒNG
                    </p>
                    <p className="italic text-slate-500 text-[11px] mt-0.5">
                      (Ký, ghi rõ họ tên)
                    </p>
                  </div>
                  <p className="font-bold text-[14px] text-slate-900">
                    {task.leader?.full_name || ''}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
