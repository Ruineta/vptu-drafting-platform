'use client';

import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, memo } from 'react';
import { TaskDetailDTO, SectionDTO, CommentDTO, VersionConflictData } from '@/lib/types';
import { SelectionBubbleState } from './types';
import { TiptapSectionEditor } from '@/components/editor/TiptapSectionEditor';
import {
  getTiptapPageSpacers,
  updateTiptapPageSpacers,
  type PageBreakSpacer,
} from '@/components/editor/PageBreakExtension';
import type { RemotePeerCursor } from '@/components/editor/RemoteCursorExtension';
import { getDocumentTypeLabel, getDocumentShortCode, isPreambleSection } from '@/lib/constants';
import {
  MessageSquare,
  MessageSquarePlus,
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
  canManageSections?: boolean;
  onOpenSectionSetup?: () => void;
  canComment?: boolean;
  onQuickCommentSection?: (sec: SectionDTO) => void;
  onMouseUp: () => void;
  onDocumentClick: (e: React.MouseEvent) => void;
  onSectionFocus: (sec: SectionDTO, editor: Editor) => void;
  onSectionContentChange: (secId: string, html: string, isRemote?: boolean) => void;
  onEditorReady: (editor: Editor | null) => void;
  onOpenAddComment: (bubble: SelectionBubbleState) => void;
  yjsReady: boolean;
  getYdocForSection: (secId: string, versionNo: number) => Y.Doc | null;
  shouldSeedSection: (secId: string) => boolean;
  runWithoutBroadcast: (secId: string, fn: () => void) => void;
  livePeersBySection?: Record<string, RemotePeerCursor[]>;
  onCursorChange?: (secId: string, cursor: { anchor: number; head: number }) => void;
}

const EMPTY_COMMENTS: CommentDTO[] = [];

const A4_PAGE_HEIGHT = 1200;
const A4_PAGE_GAP = 24;
const A4_PAGE_STRIDE = A4_PAGE_HEIGHT + A4_PAGE_GAP;
const A4_MARGIN_TOP = 64;
const A4_MARGIN_BOTTOM = 68;
const A4_CONTENT_HEIGHT = A4_PAGE_HEIGHT - A4_MARGIN_TOP - A4_MARGIN_BOTTOM;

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
  isDocFrozen: boolean;
  isFocusedThis: boolean;
  yjsReady: boolean;
  secComments: CommentDTO[];
  activeCommentId: string | null;
  unmergedConflict?: { conflictData: VersionConflictData; myContent: string };
  pendingUpdate?: SectionDTO;
  isRecentlyUpdated: boolean;
  onSectionFocus: (sec: SectionDTO, editor: Editor) => void;
  onSectionContentChange: (secId: string, html: string, isRemote?: boolean) => void;
  onSectionEditorMount: (secId: string, editor: Editor | null) => void;
  onResolveConflict?: (secId: string) => void;
  onApplyPendingUpdate?: (secId: string) => void;
  ydoc: Y.Doc | null;
  shouldSeedYdoc: boolean;
  runWithoutBroadcast: (secId: string, fn: () => void) => void;
  livePeers?: RemotePeerCursor[];
  onCursorChange?: (secId: string, cursor: { anchor: number; head: number }) => void;
  canComment?: boolean;
  onQuickCommentSection?: (sec: SectionDTO) => void;
}

const EMPTY_PEERS: RemotePeerCursor[] = [];

const SectionBoxItem = memo(function SectionBoxItem({
  sec,
  kind,
  leadAuthorName,
  isDocFrozen,
  isFocusedThis,
  yjsReady,
  secComments,
  activeCommentId,
  unmergedConflict,
  pendingUpdate,
  isRecentlyUpdated,
  onSectionFocus,
  onSectionContentChange,
  onSectionEditorMount,
  onResolveConflict,
  onApplyPendingUpdate,
  ydoc,
  shouldSeedYdoc,
  runWithoutBroadcast,
  livePeers = EMPTY_PEERS,
  onCursorChange,
  canComment = false,
  onQuickCommentSection,
}: SectionBoxItemProps) {
  const canEditThis = sec.can_edit && !isDocFrozen;
  const isPreamble = isPreambleSection(sec);
  const useLiveEditor = canEditThis && yjsReady;
  const staticHtml = useMemo(
    () => (useLiveEditor ? '' : renderSectionHtmlWithComments(sec, secComments, activeCommentId)),
    [useLiveEditor, sec, secComments, activeCommentId]
  );

  const handleEditorReady = useCallback(
    (ed: Editor | null) => {
      onSectionEditorMount(sec.id, ed);
    },
    [onSectionEditorMount, sec.id]
  );

  const handleFocus = useCallback(
    (ed: Editor) => {
      onSectionFocus(sec, ed);
    },
    [onSectionFocus, sec]
  );

  const handleChange = useCallback(
    (html: string, isRemote?: boolean) => {
      onSectionContentChange(sec.id, html, isRemote);
    },
    [onSectionContentChange, sec.id]
  );

  const handleSeedRun = useCallback(
    (fn: () => void) => {
      runWithoutBroadcast(sec.id, fn);
    },
    [runWithoutBroadcast, sec.id]
  );

  const handleCursor = useCallback(
    (cursor: { anchor: number; head: number }) => {
      onCursorChange?.(sec.id, cursor);
    },
    [onCursorChange, sec.id]
  );

  return (
    <section
      id={`sec-${sec.id}`}
      data-section-id={sec.id}
      className={clsx(
        'transition-colors duration-150 rounded-xl relative group',
        canEditThis
          ? isFocusedThis
            ? 'border-2 border-blue-500 bg-white ring-4 ring-blue-50/90 p-3 -mx-3 shadow-sm'
            : isRecentlyUpdated
              ? 'border-2 border-blue-300 ring-2 ring-blue-200/70 bg-blue-50/20 p-3 -mx-3'
              : 'border-2 border-transparent hover:border-slate-200/80 hover:bg-slate-50/40 p-3 -mx-3'
          : !sec.can_edit
            ? 'border-2 border-rose-100/70 bg-slate-50/30 p-3 pb-9 -mx-3'
            : 'border-2 border-rose-100/70 bg-slate-50/30 p-3 -mx-3'
      )}
    >
      {/* Nút thêm góp ý nhanh nằm ở khoảng không ngoài mép phải trang giấy A4 khi hover đề mục (chỉ hiện với đề mục người dùng không sửa trực tiếp) */}
      {canComment && !canEditThis && onQuickCommentSection && (
        <div className="print-hide hidden xl:flex items-start absolute top-1 left-full pl-[86px] z-20 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickCommentSection(sec);
            }}
            title="Thêm góp ý cho đề mục này"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white hover:bg-blue-50 text-blue-700 border border-slate-200/90 hover:border-blue-300 shadow-md cursor-pointer transition"
          >
            <MessageSquarePlus className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Icon ổ khóa đỏ nhạt góc dưới bên phải cho đề mục không có quyền sửa */}
      {!sec.can_edit && (
        <span
          title={
            kind === 'TO_TRINH'
              ? `Mục thuộc Tờ trình — Do Chuyên viên chủ trì (${leadAuthorName}) phụ trách biên soạn`
              : 'Bạn không có quyền soạn thảo mục này'
          }
          aria-label="Không có quyền soạn thảo mục này"
          className="print-hide absolute bottom-2.5 right-2.5 inline-flex items-center justify-center p-1.5 rounded-lg bg-rose-50/90 text-rose-400 border border-rose-200/70 select-none"
        >
          <Lock className="w-4 h-4" />
        </span>
      )}

      {/* Tiêu đề Đề mục (ẩn đối với phần Lời mở đầu / Căn cứ ban hành) */}
      {!isPreamble && (
        <h2 className="text-[13pt] font-bold text-slate-900 mb-1.5 font-serif leading-[1.5]">
          {sec.title}
        </h2>
      )}

      {/* Thông báo khi đề mục đang mở nhưng máy chủ vừa có phiên bản mới */}
      {isFocusedThis && pendingUpdate && (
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

      {/* VÙNG SOẠN THẢO TRỰC TIẾP GOOGLE DOCS HOẶC NỘI DUNG TĨNH (KHÔNG QUYỀN SỬA) */}
      {useLiveEditor ? (
        <div className="max-w-full">
          <TiptapSectionEditor
            key={`${sec.id}-${ydoc ? 'yjs' : 'plain'}`}
            content={sec.content_html || ''}
            onChange={handleChange}
            onFocus={handleFocus}
            editable={true}
            onEditorReady={handleEditorReady}
            ydoc={ydoc}
            shouldSeedYdoc={shouldSeedYdoc}
            onSeedRun={handleSeedRun}
            comments={secComments}
            activeCommentId={activeCommentId}
            remotePeers={livePeers}
            onCursorChange={handleCursor}
          />
        </div>
      ) : (
        <div className="relative">
          <div
            className="document-section-body font-serif text-[13pt] leading-[1.5] text-justify text-slate-900 min-h-[40px] break-words whitespace-pre-wrap"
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
  canManageSections = false,
  onOpenSectionSetup,
  canComment = false,
  onQuickCommentSection,
  onMouseUp,
  onDocumentClick,
  onSectionFocus,
  onSectionContentChange,
  onEditorReady,
  onOpenAddComment,
  yjsReady,
  getYdocForSection,
  shouldSeedSection,
  runWithoutBroadcast,
  livePeersBySection = {},
  onCursorChange,
}) => {
  const [isEditingToTrinhStructure, setIsEditingToTrinhStructure] = useState(false);
  const [ttDraftSections, setTtDraftSections] = useState<ToTrinhSectionDraft[]>([]);
  const [savingTtStructure, setSavingTtStructure] = useState(false);
  const [pageCount, setPageCount] = useState(1);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const sectionEditorsRef = useRef<Map<string, Editor>>(new Map());
  const isPaginatingRef = useRef(false);
  const lastPaginatedSizeRef = useRef({ width: -1, height: -1 });
  const recalculatePaginationRef = useRef<() => void>(() => {});

  const handleSectionEditorMount = useCallback((secId: string, ed: Editor | null) => {
    if (ed) {
      sectionEditorsRef.current.set(secId, ed);
      requestAnimationFrame(() => recalculatePaginationRef.current());
    } else {
      sectionEditorsRef.current.delete(secId);
    }
  }, []);

  const handleSectionFocusWithEditor = useCallback(
    (sec: SectionDTO, ed: Editor) => {
      sectionEditorsRef.current.set(sec.id, ed);
      onEditorReady(ed);
      onSectionFocus(sec, ed);
    },
    [onEditorReady, onSectionFocus]
  );

  const recalculatePagination = useCallback(() => {
    const contentEl = contentRef.current;
    const canvasEl = canvasRef.current;
    if (!contentEl || !canvasEl || isPaginatingRef.current) return;

    isPaginatingRef.current = true;
    try {
      const editingEl = editingSectionId
        ? contentEl.querySelector<HTMLElement>(`section[data-section-id="${editingSectionId}"]`)
        : null;
      const editingElBeforeTop = editingEl ? editingEl.getBoundingClientRect().top : null;

      // Ghi nhớ spacer cũ để chỉ cập nhật DOM khi giá trị thực sự đổi (tránh giật/nhấp nháy)
      const prevSpacers = Array.from(
        contentEl.querySelectorAll<HTMLElement>('[data-page-break-spacer="true"]')
      );
      const prevMarginMap = new Map<HTMLElement, number>();
      const oldSpacerShiftMap = new Map<HTMLElement, number>();
      for (const el of prevSpacers) {
        const applied = parseFloat(el.dataset.pageBreakMargin || '0') || 0;
        const base = parseFloat(el.dataset.pageBreakBaseMargin || '0') || 0;
        prevMarginMap.set(el, applied);
        oldSpacerShiftMap.set(el, Math.max(0, applied - base));
      }

      const nextSpacers = new Map<HTMLElement, { nextMargin: number; baseMargin: number }>();
      const canvasTop = canvasEl.getBoundingClientRect().top;

      let domShiftY = 0;
      const pushElementIfNeeded = (el: HTMLElement, minRemainingSpace?: number) => {
        const oldOwnShift = oldSpacerShiftMap.get(el) || 0;
        const rect = el.getBoundingClientRect();
        const naturalTop = rect.top - canvasTop - domShiftY;
        const top = naturalTop + domShiftY;
        const height = rect.height;
        const bottom = top + height;

        const pageIdx = Math.max(0, Math.floor(top / A4_PAGE_STRIDE));
        const pageContentStart = pageIdx * A4_PAGE_STRIDE + A4_MARGIN_TOP;
        const pageContentEnd = pageIdx * A4_PAGE_STRIDE + (A4_PAGE_HEIGHT - A4_MARGIN_BOTTOM);
        const nextPageContentStart = (pageIdx + 1) * A4_PAGE_STRIDE + A4_MARGIN_TOP;

        let targetTop: number | null = null;
        if (top < pageContentStart - 2) {
          targetTop = pageContentStart;
        } else if (top >= pageContentEnd - 2) {
          targetTop = nextPageContentStart;
        } else if (minRemainingSpace !== undefined) {
          if (top > pageContentEnd - minRemainingSpace) {
            targetTop = nextPageContentStart;
          }
        } else if (bottom > pageContentEnd + 2 && height <= A4_CONTENT_HEIGHT) {
          targetTop = nextPageContentStart;
        }

        if (targetTop !== null && targetTop > top + 1) {
          const baseMarginTop =
            el.dataset.pageBreakBaseMargin !== undefined
              ? parseFloat(el.dataset.pageBreakBaseMargin) || 0
              : parseFloat(window.getComputedStyle(el).marginTop) || 0;
          const nextMargin = Math.ceil(baseMarginTop + (targetTop - naturalTop) - oldOwnShift + (targetTop - top > 0 ? 0 : 0));
          const computedNext = Math.ceil(
            (prevMarginMap.has(el) ? prevMarginMap.get(el)! : baseMarginTop) + (targetTop - top)
          );
          const finalMargin = Math.max(baseMarginTop, computedNext, nextMargin);
          nextSpacers.set(el, { nextMargin: finalMargin, baseMargin: baseMarginTop });
          if (prevMarginMap.get(el) !== finalMargin) {
            el.dataset.pageBreakBaseMargin = String(baseMarginTop);
            el.dataset.pageBreakMargin = String(finalMargin);
            el.dataset.pageBreakSpacer = 'true';
            el.style.marginTop = `${finalMargin}px`;
            const afterTop = el.getBoundingClientRect().top - canvasTop;
            if (afterTop < targetTop - 1) {
              const adjusted = Math.ceil(finalMargin + (targetTop - afterTop));
              el.dataset.pageBreakMargin = String(adjusted);
              el.style.marginTop = `${adjusted}px`;
              nextSpacers.set(el, { nextMargin: adjusted, baseMargin: baseMarginTop });
              domShiftY += adjusted - (prevMarginMap.get(el) ?? baseMarginTop);
            } else {
              domShiftY += finalMargin - (prevMarginMap.get(el) ?? baseMarginTop);
            }
          }
        } else if (prevMarginMap.has(el)) {
          const oldVal = prevMarginMap.get(el)!;
          const base = parseFloat(el.dataset.pageBreakBaseMargin || '0') || 0;
          el.style.marginTop = '';
          delete el.dataset.pageBreakSpacer;
          delete el.dataset.pageBreakMargin;
          delete el.dataset.pageBreakBaseMargin;
          domShiftY -= oldVal - base;
        }
      };

      const blocks = Array.from(
        contentEl.querySelectorAll<HTMLElement>('section[data-section-id], [data-doc-footer="true"]')
      );

      for (const block of blocks) {
        if (block.dataset.docFooter === 'true') {
          pushElementIfNeeded(block);
          continue;
        }

        // Luôn giữ phần đầu đề mục bám trang hiện tại và cho phép khung đề mục kéo dài sang trang sau;
        // chỉ đẩy cả đề mục sang trang mới nếu phần còn lại ở cuối trang < 72px (không đủ cho tiêu đề + 1 dòng)
        pushElementIfNeeded(block, 72);

        const secId = block.dataset.sectionId;
        const headingEl = block.querySelector<HTMLElement>(':scope > h2');
        if (headingEl) {
          // Không để tiêu đề đề mục đứng trơ trọi ở cuối trang
          pushElementIfNeeded(headingEl, 48);
        }

        const mountedEditor = secId ? sectionEditorsRef.current.get(secId) : undefined;
        if (mountedEditor && !mountedEditor.isDestroyed) {
          const existingSpacers = new Map<number, number>();
          for (const s of getTiptapPageSpacers(mountedEditor)) {
            existingSpacers.set(s.pos, s.marginTop);
          }

          const nextSpacers: PageBreakSpacer[] = [];
          let oldCumulativeShift = 0;
          let newCumulativeShift = 0;
          let prevMarginBottom = 0;

          mountedEditor.state.doc.forEach((node, offset) => {
            if (!node.isBlock) return;
            const dom = mountedEditor.view.nodeDOM(offset);
            if (!(dom instanceof HTMLElement)) return;

            const style = window.getComputedStyle(dom);
            const currentApplied = existingSpacers.get(offset) || 0;
            const ownOldExtra =
              currentApplied > 0 ? Math.max(0, currentApplied - prevMarginBottom) : 0;
            oldCumulativeShift += ownOldExtra;

            const rect = dom.getBoundingClientRect();
            const naturalTop = rect.top - canvasTop - oldCumulativeShift;
            const predictedTop = naturalTop + newCumulativeShift;
            const height = rect.height;
            const predictedBottom = predictedTop + height;

            const pageIdx = Math.max(0, Math.floor(predictedTop / A4_PAGE_STRIDE));
            const pageContentStart = pageIdx * A4_PAGE_STRIDE + A4_MARGIN_TOP;
            const pageContentEnd = pageIdx * A4_PAGE_STRIDE + (A4_PAGE_HEIGHT - A4_MARGIN_BOTTOM);
            const nextPageContentStart = (pageIdx + 1) * A4_PAGE_STRIDE + A4_MARGIN_TOP;

            let targetTop: number | null = null;
            if (predictedTop < pageContentStart - 2) {
              targetTop = pageContentStart;
            } else if (predictedTop >= pageContentEnd - 2) {
              targetTop = nextPageContentStart;
            } else if (predictedBottom > pageContentEnd + 2 && height <= A4_CONTENT_HEIGHT) {
              targetTop = nextPageContentStart;
            }

            if (targetTop !== null && targetTop > predictedTop + 1) {
              const neededShift = Math.ceil(targetTop - predictedTop);
              const desiredMarginTop = Math.ceil(prevMarginBottom + neededShift);
              nextSpacers.push({ pos: offset, marginTop: desiredMarginTop });
              newCumulativeShift += neededShift;
            }

            prevMarginBottom = parseFloat(style.marginBottom) || 0;
          });

          updateTiptapPageSpacers(mountedEditor, nextSpacers);
        } else if (secId) {
          const children = Array.from(
            block.querySelectorAll<HTMLElement>(
              '.document-section-body > p, .document-section-body > ul, .document-section-body > ol, .document-section-body > blockquote, .document-section-body > h3'
            )
          );
          for (const child of children) {
            pushElementIfNeeded(child);
          }
        }
      }

      const finalRect = contentEl.getBoundingClientRect();
      lastPaginatedSizeRef.current = {
        width: Math.round(finalRect.width),
        height: Math.round(finalRect.height),
      };

      const contentBottom = finalRect.bottom - canvasTop;
      const nextPageCount = Math.max(1, Math.ceil(contentBottom / A4_PAGE_STRIDE));
      setPageCount((prev) => (prev === nextPageCount ? prev : nextPageCount));

      // Giữ ổn định vị trí cuộn nếu đề mục đang soạn thảo bị đẩy sang trang mới
      if (editingEl && editingElBeforeTop !== null && scrollContainerRef.current) {
        const editingElAfterTop = editingEl.getBoundingClientRect().top;
        const delta = editingElAfterTop - editingElBeforeTop;
        if (Math.abs(delta) > 40) {
          scrollContainerRef.current.scrollTop += delta;
        }
      }
    } finally {
      isPaginatingRef.current = false;
    }
  }, [editingSectionId]);

  recalculatePaginationRef.current = recalculatePagination;

  const sectionsStructureKey = useMemo(
    () => sections.map((s) => `${s.id}:${s.can_edit ? 1 : 0}`).join('|'),
    [sections]
  );

  const readOnlyContentKey = useMemo(
    () =>
      sections
        .map((s) => {
          const secFrozen = Boolean(
            task.workflow_state === 'V2_FINALIZED' ||
              task.pending_gate !== 'NONE' ||
              task.documents?.find((d) => d.id === s.document_id)?.is_frozen
          );
          if (s.can_edit && !secFrozen && yjsReady) return '';
          return `${s.id}:${(s.content_html || '').length}:${s.version_no}`;
        })
        .join('|'),
    [sections, task.workflow_state, task.pending_gate, task.documents, yjsReady]
  );

  useLayoutEffect(() => {
    recalculatePagination();
  }, [
    sectionsStructureKey,
    readOnlyContentKey,
    kind,
    editingSectionId,
    yjsReady,
    loadingSections,
    isEditingToTrinhStructure,
    recalculatePagination,
  ]);

  useEffect(() => {
    const contentEl = contentRef.current;
    if (!contentEl || typeof ResizeObserver === 'undefined') return;
    let rafId = 0;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const observer = new ResizeObserver(() => {
      if (isPaginatingRef.current) return;
      const rect = contentEl.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (
        Math.abs(height - lastPaginatedSizeRef.current.height) <= 4 &&
        Math.abs(width - lastPaginatedSizeRef.current.width) <= 4
      ) {
        return;
      }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          recalculatePagination();
        });
      }, 100);
    });
    observer.observe(contentEl);
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [recalculatePagination]);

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
    <div
      ref={scrollContainerRef}
      className="flex-1 overflow-y-auto flex flex-col items-center py-6 px-4 sm:px-8 bg-[#e8edf3] relative"
    >
      {/* Nút bong bóng nổi thêm góp ý khi bôi đen chữ */}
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

      {/* TRANG GIẤY A4 PHÂN TRANG CHUẨN WORD (850px x 1200px) */}
      <div
        id="doc-canvas"
        ref={canvasRef}
        onMouseUp={onMouseUp}
        onClick={onDocumentClick}
        style={{
          minHeight: `${pageCount * A4_PAGE_HEIGHT + (pageCount - 1) * A4_PAGE_GAP}px`,
        }}
        className="w-full max-w-[850px] shrink-0 text-slate-900 font-serif mx-auto select-text relative mb-12"
      >
        {/* Lớp nền các tờ giấy A4 tách biệt giống Microsoft Word */}
        <div
          aria-hidden="true"
          className="absolute inset-0 z-0 pointer-events-none flex flex-col gap-[24px] print-hide"
        >
          {Array.from({ length: pageCount }).map((_, idx) => (
            <div
              key={idx}
              style={{ height: `${A4_PAGE_HEIGHT}px` }}
              className="w-full shrink-0 bg-white shadow-lg border border-slate-300/80 relative"
            />
          ))}
        </div>

        {/* Lớp che lề chân trang & khoảng tách giữa các trang A4 khi khung đề mục kéo dài qua trang */}
        <div
          aria-hidden="true"
          className="absolute inset-0 z-20 pointer-events-none print-hide"
        >
          {Array.from({ length: pageCount }).map((_, idx) => {
            const pageTop = idx * A4_PAGE_STRIDE;
            return (
              <React.Fragment key={`mask-${idx}`}>
                <div
                  style={{
                    top: `${pageTop + A4_PAGE_HEIGHT - 44}px`,
                    height: '43px',
                  }}
                  className="absolute left-[1px] right-[1px] bg-white flex items-center justify-center"
                >
                  <span className="text-[11px] font-sans text-slate-400 select-none">
                    Trang {idx + 1} / {pageCount}
                  </span>
                </div>
                {idx < pageCount - 1 && (
                  <div
                    style={{
                      top: `${pageTop + A4_PAGE_HEIGHT}px`,
                      height: `${A4_PAGE_GAP}px`,
                    }}
                    className="absolute -left-6 -right-6 bg-[#e8edf3] border-t border-b border-slate-300/80"
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Lớp nội dung liên tục (giữ nguyên cây DOM cho Tiptap/Yjs) */}
        <div
          id="doc-canvas-content"
          ref={contentRef}
          className="relative z-10 px-6 md:px-12 lg:px-16 pt-[64px] pb-[68px]"
        >
        {/* Quốc hiệu & Cơ quan ban hành chuẩn văn bản Đảng (Times New Roman 13pt) */}
        <div id="doc-header" className="grid grid-cols-2 gap-4 text-[13pt] font-serif mb-7 leading-snug">
          <div className="text-center space-y-0.5">
            {kind === 'TO_TRINH' || task.document_type === 'TO_TRINH' ? (
              <>
                <p className="font-bold uppercase tracking-wide text-slate-900">
                  THÀNH ỦY HÀ NỘI
                </p>
                <p className="font-bold uppercase tracking-wide text-slate-900">
                  VĂN PHÒNG
                </p>
              </>
            ) : (
              <p className="font-bold uppercase tracking-wide text-slate-900">
                THÀNH ỦY HÀ NỘI
              </p>
            )}
            <p className="font-bold text-slate-900 leading-none">*</p>
            <p className="text-slate-900 mt-1">
              Số ...-{getDocumentShortCode(task.document_type, kind)}
            </p>
          </div>

          <div className="text-center space-y-0.5">
            <p className="font-bold uppercase tracking-wide text-slate-900 inline-block border-b border-slate-900 pb-0.5">
              ĐẢNG CỘNG SẢN VIỆT NAM
            </p>
            <p className="italic text-slate-900 mt-2 font-serif">
              Hà Nội, ngày {new Date().getDate()} tháng {new Date().getMonth() + 1} năm {new Date().getFullYear()}
            </p>
          </div>
        </div>

        {/* Tên loại văn bản & Trích yếu (Chuẩn Đề án / Văn bản Đảng) */}
        <div className="text-center mb-6 pb-1 font-serif">
          <h1 className="text-[15pt] font-bold uppercase tracking-wide text-slate-900">
            {kind === 'DU_THAO'
              ? (getDocumentTypeLabel(task.document_type) || 'KẾ HOẠCH').toUpperCase()
              : 'TỜ TRÌNH'}
          </h1>
          <p className="font-bold text-slate-900 mt-1.5 max-w-2xl mx-auto leading-snug text-[13pt]">
            {kind === 'TO_TRINH' ? `Về việc ban hành ${task.title}` : task.title}
          </p>
          <p className="text-[13pt] font-bold tracking-widest text-slate-900 mt-1">-----</p>
          {kind === 'TO_TRINH' && (
            <p className="font-serif text-[13pt] text-slate-900 mt-4">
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
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <FilePlus2 className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Chưa khởi tạo Tờ trình kèm theo
                </h3>
              </div>

              <div className="bg-white border border-slate-200/90 rounded-xl p-4 space-y-2">
                <ul className="space-y-1.5 text-sm text-slate-800">
                  {STANDARD_TO_TRINH_SECTIONS.map((s) => (
                    <li key={s.code} className="font-semibold text-slate-800">
                      {s.title}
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
            <div
              onClick={(e) => e.stopPropagation()}
              className="my-8 bg-slate-50/90 border border-slate-200 rounded-2xl p-6 text-center font-sans space-y-3 print-hide"
            >
              <p className="text-sm text-slate-600 font-medium">
                Chưa có nội dung đề mục nào trong văn bản.
              </p>
              {canManageSections && onOpenSectionSetup && (
                <div>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={onOpenSectionSetup}
                    className="gap-1.5 bg-blue-700 hover:bg-blue-800 text-white"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Thiết lập đề mục</span>
                  </Button>
                </div>
              )}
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

              const isDocFrozen = Boolean(
                task.workflow_state === 'V2_FINALIZED' ||
                  task.pending_gate !== 'NONE' ||
                  task.documents?.find((d) => d.id === sec.document_id)?.is_frozen
              );
              const canEditSec = sec.can_edit && !isDocFrozen;

              return (
                <SectionBoxItem
                  key={sec.id}
                  sec={sec}
                  kind={kind}
                  leadAuthorName={task.lead_author.full_name}
                  isDocFrozen={isDocFrozen}
                  isFocusedThis={isEditingThis}
                  yjsReady={yjsReady}
                  secComments={secComments}
                  activeCommentId={activeIdForSec}
                  unmergedConflict={unmergedConflicts?.[sec.id]}
                  pendingUpdate={pendingSectionUpdates?.[sec.id]}
                  isRecentlyUpdated={Boolean(recentlyUpdatedSectionIds?.[sec.id])}
                  onSectionFocus={handleSectionFocusWithEditor}
                  onSectionContentChange={onSectionContentChange}
                  onSectionEditorMount={handleSectionEditorMount}
                  onResolveConflict={onResolveConflict}
                  onApplyPendingUpdate={onApplyPendingUpdate}
                  ydoc={canEditSec && yjsReady ? getYdocForSection(sec.id, sec.version_no ?? 1) : null}
                  shouldSeedYdoc={canEditSec && yjsReady ? shouldSeedSection(sec.id) : false}
                  runWithoutBroadcast={runWithoutBroadcast}
                  livePeers={livePeersBySection[sec.id] || EMPTY_PEERS}
                  onCursorChange={onCursorChange}
                  canComment={canComment}
                  onQuickCommentSection={onQuickCommentSection}
                />
              );
            })}

            {/* Chân trang chuẩn thể thức văn bản Đảng (Nơi nhận & Chữ ký) */}
            {kind === 'TO_TRINH' && (
              <div
                data-doc-footer="true"
                className="grid grid-cols-2 pt-10 mt-10 border-t border-slate-200/80 font-serif text-xs text-slate-800"
              >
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
    </div>
  );
};
