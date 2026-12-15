'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useTaskWorkspace } from '@/context/TaskWorkspaceContext';
import { useAuth } from '@/context/AuthContext';
import { sectionsApi, commentsApi, outlineApi, feedbackApi } from '@/lib/api';
import { getStoredToken } from '@/lib/api/client';
import {
  SectionDTO,
  SectionRevisionDTO,
  CommentDTO,
  FeedbackItemDTO,
  DiffOp,
  VersionConflictData,
  OutlineSectionDTO,
} from '@/lib/types';
import { computeWordDiff } from '@/lib/diffUtils';
import { DocumentYjsClient } from '@/lib/yjsCollab';
import * as Y from 'yjs';
import type { Editor } from '@tiptap/react';
import clsx from 'clsx';
import { FileText, TableProperties, CheckCircle2, AlertCircle } from 'lucide-react';

import {
  RightRailTab,
  EditHistoryItem,
  SelectionBubbleState,
  DraftCommentState,
  ToastState,
  DraftHeader,
  WordRibbonToolbar,
  DocumentCanvas,
  DraftSideDrawer,
  RightActionRail,
  ProcessingHistoryModal,
  DiffModal,
  UnsavedChangesModal,
  ConflictMergeModal,
  ToastNotification,
  DocumentOutlineLeftPanel,
  AttachmentPreviewModal,
  AttachmentPreviewData,
  OutlineAuthoringStage,
  SectionSetupWorkspace,
  FeedbackMatrixModal,
} from '@/components/draft';
import { getPeerColor, type RemotePeerCursor } from '@/components/editor/RemoteCursorExtension';
import { getDocumentTypeLabel } from '@/lib/constants';

export default function CollaborativeDraftPage() {
  const router = useRouter();
  const { task, isLoading: workspaceLoading, error: workspaceError, reload, requestAction } = useTaskWorkspace();
  const { user } = useAuth();

  const [kind, setKind] = useState<'DU_THAO' | 'TO_TRINH'>('DU_THAO');
  const [version, setVersion] = useState<'V1' | 'V2'>(
    task?.workflow_state === 'V2_REVISING' || task?.workflow_state === 'V2_FINALIZED' ? 'V2' : 'V1'
  );

  const [sections, setSections] = useState<SectionDTO[]>([]);
  const [loadingSections, setLoadingSections] = useState(true);

  // UC02 / UC03 / UC04 states (Soạn đề cương & Thiết lập đề mục phân công)
  const [outlineDraftHtml, setOutlineDraftHtml] = useState('');
  const [orientationDraftText, setOrientationDraftText] = useState('');
  const [setupSections, setSetupSections] = useState<OutlineSectionDTO[]>([]);
  const [isManagingSections, setIsManagingSections] = useState(false);
  const [savingOutlineOrSetup, setSavingOutlineOrSetup] = useState(false);

  // Layout & Navigation states
  const [isOutlineOpen, setIsOutlineOpen] = useState(true);
  const [activeRightTab, setActiveRightTab] = useState<RightRailTab>(null);

  // Modal Timeline & Tiến độ xử lý (chuẩn baocaothongke.moj.gov.vn)
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [selectedSectionForHistory, setSelectedSectionForHistory] = useState<string | null>(null);
  const [sectionRevisions, setSectionRevisions] = useState<Record<string, SectionRevisionDTO[]>>({});
  const [loadingRevisions, setLoadingRevisions] = useState(false);

  // Cảnh báo chưa lưu khi thoát & Toast thông báo phụ
  const [isUnsavedModalOpen, setIsUnsavedModalOpen] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<AttachmentPreviewData | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Google Docs Contextual Comment states
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [selectionBubble, setSelectionBubble] = useState<SelectionBubbleState | null>(null);
  const [draftComment, setDraftComment] = useState<DraftCommentState | null>(null);

  // Active editing section
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editorContent, setEditorContent] = useState('');
  const [currentLockToken, setCurrentLockToken] = useState<string | null>(null);
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const activeEditorRef = useRef<Editor | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleEditorReady = useCallback((ed: Editor | null) => {
    activeEditorRef.current = ed;
    setActiveEditor(ed);
  }, []);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Xung đột phiên bản khi lưu đồng thời & Đề nghị Merge khi mở lại văn bản
  const [conflictData, setConflictData] = useState<VersionConflictData | null>(null);
  const [isConflictModalOpen, setIsConflictModalOpen] = useState(false);
  const [isMerging, setIsMerging] = useState(false);
  const [unmergedConflicts, setUnmergedConflicts] = useState<
    Record<string, { conflictData: VersionConflictData; myContent: string }>
  >({});
  const [pendingSectionUpdates, setPendingSectionUpdates] = useState<Record<string, SectionDTO>>({});
  const [recentlyUpdatedSectionIds, setRecentlyUpdatedSectionIds] = useState<Record<string, boolean>>({});

  // Word Ribbon Toolbar States (Home Tab)
  const [fontColor, setFontColor] = useState('#0f172a');
  const [fontSize, setFontSize] = useState('13pt');
  const [fontFamily, setFontFamily] = useState('Times New Roman');

  // Comments & Feedback Matrix state
  const [comments, setComments] = useState<CommentDTO[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [feedbackItems, setFeedbackItems] = useState<FeedbackItemDTO[]>([]);
  const [loadingFeedback, setLoadingFeedback] = useState(false);

  // Timeline & Diff state
  const [historyItems, setHistoryItems] = useState<EditHistoryItem[]>([]);
  const [selectedDiffItem, setSelectedDiffItem] = useState<EditHistoryItem | null>(null);
  const [diffOps, setDiffOps] = useState<DiffOp[]>([]);

  const heartbeatTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastSavedHtmlBySectionRef = useRef<Record<string, string>>({});
  const saveHandlerRef = useRef<() => void>(() => {});
  const isCheckingServerRef = useRef(false);
  const notifiedServerVersionRef = useRef<Record<string, number>>({});
  const highlightTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const remoteHtmlBufferRef = useRef<
    Record<string, { contentHtml: string; draftVer: number; updatedAt?: string }>
  >({});
  const remoteHtmlTimerRef = useRef<NodeJS.Timeout | null>(null);
  const localHtmlSyncTimersRef = useRef<Record<string, NodeJS.Timeout>>({});
  const isDocFrozenRef = useRef(false);
  const docYjsClientRef = useRef<DocumentYjsClient | null>(null);
  const [yjsReady, setYjsReady] = useState(false);
  const [peerPresenceMap, setPeerPresenceMap] = useState<
    Record<
      string,
      {
        name: string;
        sectionId: string | null;
        anchor: number | null;
        head: number | null;
        color: string;
        lastActiveAt: number;
      }
    >
  >({});
  const [presenceTick, setPresenceTick] = useState(0);
  const cursorThrottleRef = useRef<NodeJS.Timeout | null>(null);
  const activeDocId = sections.length > 0 ? sections[0].document_id : null;
  const syncStateRef = useRef({
    sections,
    editingSectionId,
    isDirty: false,
    editorContent,
    isConflictModalOpen,
    unmergedConflicts,
    pendingSectionUpdates,
  });

  // Đồng bộ dữ liệu Đề cương & Danh sách thiết lập đề mục khi task thay đổi
  useEffect(() => {
    if (!task) return;
    setOutlineDraftHtml(task.outline_content || '');
    setOrientationDraftText(task.orientation_text || '');
    if (task.workflow_state === 'V2_REVISING' || task.workflow_state === 'V2_FINALIZED') {
      setVersion('V2');
    } else {
      setVersion('V1');
    }
    if (!['V1_DRAFTING', 'FEEDBACK_COLLECTED'].includes(task.workflow_state)) {
      setIsManagingSections(false);
    }
  }, [task?.id, task?.workflow_state, task?.outline_content, task?.orientation_text]);

  useEffect(() => {
    setSetupSections(
      sections.map((s, idx) => ({
        id: s.id,
        code: s.code,
        title: s.title,
        description: s.description || '',
        order_index: s.order_index || idx + 1,
        assignee_user_id: s.assignee?.id || '',
      }))
    );
  }, [sections]);

  const isOutlineStage = task?.workflow_state === 'INITIAL';
  const isSectionSetupStage = Boolean(
    kind === 'DU_THAO' &&
      task &&
      (task.workflow_state === 'OUTLINE_LOCKED' || isManagingSections)
  );
  const canEditOutline = Boolean(
    isOutlineStage &&
      task?.allowed_actions.includes('EDIT_OUTLINE') &&
      task?.pending_gate === 'NONE'
  );
  const canEditSectionSetup = Boolean(task?.allowed_actions.includes('EDIT_OUTLINE'));
  const canEditToTrinh = Boolean(
    task &&
      task.my_task_role === 'LEAD_AUTHOR' &&
      ['OUTLINE_LOCKED', 'V1_DRAFTING', 'FEEDBACK_COLLECTED', 'V2_REVISING'].includes(task.workflow_state) &&
      task.pending_gate === 'NONE'
  );
  const [isInitializingToTrinh, setIsInitializingToTrinh] = useState(false);

  const handleSwitchKind = useCallback(
    async (newKind: 'DU_THAO' | 'TO_TRINH') => {
      if (newKind === kind) return;
      const conflictIds = Object.keys(unmergedConflicts);
      if (conflictIds.length > 0) {
        showToast('Vui lòng hợp nhất (Merge) các đề mục đang có xung đột trước khi chuyển tài liệu!', 'error');
        handleResolveStoredConflict(conflictIds[0]);
        return;
      }
      if (editingSectionId && isDirty) {
        const saved = await handleSaveContent(editingSectionId, true);
        if (!saved) return;
      } else if (editingSectionId && currentLockToken) {
        try {
          await sectionsApi.releaseLock(editingSectionId, currentLockToken);
        } catch {}
      }
      setEditingSectionId(null);
      setCurrentLockToken(null);
      setActiveEditor(null);
      setIsManagingSections(false);
      setKind(newKind);
    },
    [kind, editingSectionId, currentLockToken, unmergedConflicts]
  );

  const handleInitToTrinh = async () => {
    if (!task) return;
    try {
      setIsInitializingToTrinh(true);
      const data = await sectionsApi.initToTrinh(task.id);
      setSections(data);
      showToast('Đã khởi tạo Tờ trình theo cấu trúc 4 phần chuẩn văn bản Đảng', 'success');
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi khởi tạo Tờ trình', 'error');
    } finally {
      setIsInitializingToTrinh(false);
    }
  };

  const handleSaveToTrinhSections = async (
    ttSections: Array<{ id?: string; code: string; title: string; description?: string }>
  ) => {
    if (!task) return;
    try {
      setIsInitializingToTrinh(true);
      const data = await sectionsApi.updateToTrinhSections(
        task.id,
        ttSections.map((s, idx) => ({
          id: s.id,
          code: s.code || `SEC_TT_${idx + 1}`,
          title: s.title,
          description: s.description || '',
          order_index: idx + 1,
        }))
      );
      setSections(data);
      showToast('Đã cập nhật cấu trúc các phần của Tờ trình', 'success');
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi cập nhật cấu trúc Tờ trình', 'error');
    } finally {
      setIsInitializingToTrinh(false);
    }
  };

  // Kiểm tra trạng thái có thay đổi chưa lưu (so sánh với mốc đã lưu cuối cùng, không so với live sections)
  const currentEditingSection = sections.find((s) => s.id === editingSectionId);
  const lastSavedEditingHtml = editingSectionId
    ? lastSavedHtmlBySectionRef.current[editingSectionId] ?? currentEditingSection?.content_html ?? ''
    : '';
  const isDirty = Boolean(
    (isOutlineStage &&
      canEditOutline &&
      (outlineDraftHtml !== (task?.outline_content || '') ||
        orientationDraftText !== (task?.orientation_text || ''))) ||
      (editingSectionId &&
        currentEditingSection &&
        editorContent !== lastSavedEditingHtml)
  );

  syncStateRef.current = {
    sections,
    editingSectionId,
    isDirty,
    editorContent,
    isConflictModalOpen,
    unmergedConflicts,
    pendingSectionUpdates,
  };

  // Phím tắt Esc & Phím tắt lưu Ctrl+S
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Phím tắt lưu Ctrl+S (đi qua handler thống nhất tránh stale closure & bỏ qua 409/toast)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveHandlerRef.current();
        return;
      }

      // Phím tắt in Ctrl+P (chuẩn trình duyệt)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        window.print();
        return;
      }

      if (e.key === 'Escape') {
        if (selectedDiffItem) {
          setSelectedDiffItem(null);
        } else if (isUnsavedModalOpen) {
          setIsUnsavedModalOpen(false);
        } else if (isFeedbackModalOpen) {
          setIsFeedbackModalOpen(false);
        } else if (isHistoryModalOpen) {
          setIsHistoryModalOpen(false);
        } else if (draftComment) {
          setDraftComment(null);
        } else if (selectionBubble) {
          setSelectionBubble(null);
        } else if (activeRightTab) {
          setActiveRightTab(null);
        } else if (isDirty) {
          setIsUnsavedModalOpen(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeRightTab, selectedDiffItem, isFeedbackModalOpen, isHistoryModalOpen, isUnsavedModalOpen, draftComment, selectionBubble, isDirty, editingSectionId, editorContent]);

  // Toast thông báo phụ
  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  // Cảnh báo trình duyệt khi reload/đóng tab nếu có nội dung chưa lưu
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Xử lý khi người dùng yêu cầu thoát
  const handleExitRequest = () => {
    if (isDirty) {
      setIsUnsavedModalOpen(true);
    } else {
      router.push('/tasks');
    }
  };

  const handleSaveAndExit = async () => {
    if (isOutlineStage && canEditOutline) {
      const ok = await handleSaveOutlineDraft();
      if (!ok) return;
    } else if (editingSectionId) {
      const ok = await handleSaveContent(editingSectionId, true);
      if (!ok) {
        setIsUnsavedModalOpen(false);
        return;
      }
    }
    setIsUnsavedModalOpen(false);
    showToast('Đã lưu nội dung và thoát', 'success');
    router.push('/tasks');
  };

  const handleDiscardAndExit = async () => {
    if (editingSectionId && currentLockToken) {
      try {
        await sectionsApi.releaseLock(editingSectionId, currentLockToken);
      } catch (err) {
        console.warn('Lỗi release lock:', err);
      }
    }
    setIsUnsavedModalOpen(false);
    router.push('/tasks');
  };

  // Tải revisions cho đề mục được chọn trong Modal Lịch sử
  const loadRevisionsForSection = useCallback(async (secId: string) => {
    try {
      setLoadingRevisions(true);
      const revs = await sectionsApi.getRevisions(secId);
      setSectionRevisions((prev) => ({ ...prev, [secId]: revs }));
    } catch (err) {
      console.warn('Lỗi tải lịch sử phiên bản đề mục:', err);
    } finally {
      setLoadingRevisions(false);
    }
  }, []);

  useEffect(() => {
    if (isHistoryModalOpen) {
      const targetSecId = selectedSectionForHistory || editingSectionId || sections[0]?.id;
      if (targetSecId && (!selectedSectionForHistory || selectedSectionForHistory !== targetSecId)) {
        setSelectedSectionForHistory(targetSecId);
      }
      if (targetSecId) {
        loadRevisionsForSection(targetSecId);
      }
    }
  }, [isHistoryModalOpen, selectedSectionForHistory, editingSectionId, sections, loadRevisionsForSection]);

  const handleApplyColor = (color: string) => {
    setFontColor(color);
    if (activeEditor) {
      activeEditor.chain().focus().setColor(color).run();
    }
  };

  const handleApplyHighlight = (color: string | null) => {
    if (color) {
      activeEditor?.chain().focus().toggleHighlight({ color }).run();
    } else {
      activeEditor?.chain().focus().unsetHighlight().run();
    }
  };

  // 1. Tải danh sách đề mục & Khởi tạo Timeline
  const loadSections = useCallback(async () => {
    if (!task) return;
    try {
      setLoadingSections(true);
      const data = await sectionsApi.list(task.id, kind, version);
      const savedMap: Record<string, string> = {};
      data.forEach((s) => {
        savedMap[s.id] = s.content_html || '';
      });
      lastSavedHtmlBySectionRef.current = savedMap;
      setSections(data);

      // Cập nhật mốc "Lần sửa cuối" từ đề mục mới nhất
      const latestMs = data.reduce((max, s) => {
        const ms = s.updated_at ? new Date(s.updated_at).getTime() : 0;
        return ms > max ? ms : max;
      }, 0);
      if (latestMs > 0) {
        setLastSavedTime(
          new Date(latestMs).toLocaleTimeString('vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
          })
        );
      }

      // Xây dựng Timeline từ các đề mục
      const items: EditHistoryItem[] = data.map((sec, idx) => {
        const d = sec.updated_at ? new Date(sec.updated_at) : new Date();
        const timeStr = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const dateStr = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
        return {
          id: `hist-${sec.id}`,
          sectionCode: sec.code,
          sectionTitle: sec.title,
          editorName: sec.assignee?.full_name || task.lead_author.full_name,
          editorRole: sec.assignee ? 'Cán bộ biên soạn' : 'Chuyên viên chủ trì',
          updatedAt: `${timeStr} ${dateStr}`,
          oldContent: `<p>Bản thảo khung ban đầu của ${sec.title}: Nêu rõ mục tiêu, chỉ tiêu và giải pháp.</p>`,
          newContent: sec.content_html || '',
          isLatest: idx === 0,
        };
      });
      setHistoryItems(items);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoadingSections(false);
    }
  }, [task?.id, task?.workflow_state, task?.pending_gate, kind, version]);

  useEffect(() => {
    loadSections();
  }, [loadSections]);

  // 2. Tải phản biện & Bảng tiếp thu - giải trình tự động
  const loadFeedbackItems = useCallback(async () => {
    if (!task) return;
    try {
      setLoadingFeedback(true);
      const fbData = await feedbackApi.list(task.id);
      setFeedbackItems(fbData);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingFeedback(false);
    }
  }, [task?.id, task?.workflow_state, task?.pending_gate]);

  const loadComments = useCallback(async () => {
    if (!task) return;
    try {
      setLoadingComments(true);
      const data = await commentsApi.list(task.id);
      setComments(data);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoadingComments(false);
    }
  }, [task?.id, task?.workflow_state, task?.pending_gate]);

  useEffect(() => {
    loadComments();
    loadFeedbackItems();
  }, [loadComments, loadFeedbackItems]);

  // Kênh cộng tác real-time cấp tài liệu (Google Docs mode):
  // - Xin 1 Document Collaboration Token duy nhất lúc mở văn bản (handshake WS 1 lần).
  // - Người sửa cùng đề mục nhận delta CRDT trực tiếp; người ở đề mục khác thấy cập nhật live ngay lập tức.
  useEffect(() => {
    if (!activeDocId) {
      if (docYjsClientRef.current) {
        docYjsClientRef.current.destroy();
        docYjsClientRef.current = null;
      }
      setYjsReady(false);
      setPeerPresenceMap({});
      return;
    }

    let cancelled = false;
    setYjsReady(false);
    const fallbackTimer = setTimeout(() => {
      if (!cancelled) setYjsReady(true);
    }, 1800);

    const client = new DocumentYjsClient({
      docId: activeDocId,
      onInitialized: (meta) => {
        if (cancelled) return;
        clearTimeout(fallbackTimer);
        setYjsReady(true);
        setSections((prev) =>
          prev.map((s) => (meta[s.id] ? { ...s, version_no: meta[s.id].draftVer } : s))
        );
      },
      onDraftVersionChange: (secId, newVer) => {
        if (cancelled) return;
        setSections((prev) => prev.map((s) => (s.id === secId ? { ...s, version_no: newVer } : s)));
      },
      onSyncStateChange: (state, _secId, updatedAt) => {
        if (cancelled) return;
        setAutoSaveStatus(state);
        if (state === 'saved') {
          const d = updatedAt ? new Date(updatedAt) : new Date();
          setLastSavedTime(
            d.toLocaleTimeString('vi-VN', {
              hour: '2-digit',
              minute: '2-digit',
            })
          );
        }
      },
      onRemoteSectionUpdate: (evt) => {
        if (cancelled) return;
        const targetSec = syncStateRef.current.sections.find((s) => s.id === evt.sectionId);
        const hasLiveEditor = Boolean(targetSec?.can_edit && !isDocFrozenRef.current);

        if (hasLiveEditor) {
          // Yjs CRDT đã đồng bộ trực tiếp vào ProseMirror, chỉ cập nhật metadata khi chốt version bền vững
          if (!evt.liveOnly) {
            setSections((prev) =>
              prev.map((s) =>
                s.id === evt.sectionId && (s.version_no !== evt.draftVer || s.updated_at !== evt.updatedAt)
                  ? {
                      ...s,
                      version_no: evt.draftVer,
                      updated_at: evt.updatedAt || s.updated_at,
                    }
                  : s
              )
            );
          }
        } else {
          // Đề mục chỉ đọc: gom và làm mượt cập nhật HTML theo nhịp 120ms để tránh chớp màn hình
          remoteHtmlBufferRef.current[evt.sectionId] = {
            contentHtml: evt.contentHtml || '',
            draftVer: evt.draftVer,
            updatedAt: evt.updatedAt,
          };
          if (!remoteHtmlTimerRef.current) {
            remoteHtmlTimerRef.current = setTimeout(() => {
              remoteHtmlTimerRef.current = null;
              if (cancelled) return;
              const buffered = remoteHtmlBufferRef.current;
              remoteHtmlBufferRef.current = {};
              const ids = Object.keys(buffered);
              if (ids.length === 0) return;
              setSections((prev) => {
                let changed = false;
                const next = prev.map((s) => {
                  const upd = buffered[s.id];
                  if (!upd) return s;
                  const nextHtml = upd.contentHtml || s.content_html;
                  const nextVer = upd.draftVer;
                  const nextAt = upd.updatedAt || s.updated_at;
                  if (s.content_html === nextHtml && s.version_no === nextVer && s.updated_at === nextAt) {
                    return s;
                  }
                  changed = true;
                  return {
                    ...s,
                    version_no: nextVer,
                    content_html: nextHtml,
                    updated_at: nextAt,
                  };
                });
                return changed ? next : prev;
              });
            }, 120);
          }
        }

        if (syncStateRef.current.editingSectionId !== evt.sectionId) {
          setRecentlyUpdatedSectionIds((prev) => (prev[evt.sectionId] ? prev : { ...prev, [evt.sectionId]: true }));
          if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
          highlightTimeoutRef.current = setTimeout(() => {
            setRecentlyUpdatedSectionIds({});
          }, 3500);
        }
      },
      onPeerPresence: (evt) => {
        if (cancelled) return;
        const now = Date.now();
        setPeerPresenceMap((prev) => {
          const next = { ...prev };
          if (!evt.sectionId) {
            delete next[evt.actorId];
          } else {
            next[evt.actorId] = {
              name: evt.actorName,
              sectionId: evt.sectionId,
              anchor: evt.anchor ?? null,
              head: evt.head ?? null,
              color: getPeerColor(evt.actorId),
              lastActiveAt: now,
            };
          }
          return next;
        });
      },
    });
    docYjsClientRef.current = client;

    const handleVisibilityOrUnload = () => {
      if (document.visibilityState === 'hidden') {
        void client.flushAllPending(true, true);
      }
    };
    const handleBeforeUnloadFlush = () => {
      void client.flushAllPending(true, true);
    };
    document.addEventListener('visibilitychange', handleVisibilityOrUnload);
    window.addEventListener('beforeunload', handleBeforeUnloadFlush);

    return () => {
      cancelled = true;
      clearTimeout(fallbackTimer);
      if (remoteHtmlTimerRef.current) {
        clearTimeout(remoteHtmlTimerRef.current);
        remoteHtmlTimerRef.current = null;
      }
      remoteHtmlBufferRef.current = {};
      Object.values(localHtmlSyncTimersRef.current).forEach(clearTimeout);
      localHtmlSyncTimersRef.current = {};
      document.removeEventListener('visibilitychange', handleVisibilityOrUnload);
      window.removeEventListener('beforeunload', handleBeforeUnloadFlush);
      client.destroy();
      if (docYjsClientRef.current === client) {
        docYjsClientRef.current = null;
      }
    };
  }, [activeDocId]);

  // Phát hiện diện cho đồng nghiệp khi chuyển con trỏ giữa các đề mục
  useEffect(() => {
    const client = docYjsClientRef.current;
    if (!client) return;
    client.announcePresence(editingSectionId || null);
  }, [editingSectionId, activeDocId]);

  // Tự động thu gọn tooltip tên con trỏ sau 3s (chỉ chạy interval khi còn tooltip đang active)
  useEffect(() => {
    const now = Date.now();
    const hasActiveTooltip = Object.values(peerPresenceMap).some((p) => now - p.lastActiveAt < 3500);
    if (!hasActiveTooltip) return;
    const timer = setInterval(() => {
      setPresenceTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [peerPresenceMap, presenceTick]);

  const handleCursorChangeForSection = useCallback(
    (secId: string, cursor: { anchor: number; head: number }) => {
      if (cursorThrottleRef.current) clearTimeout(cursorThrottleRef.current);
      cursorThrottleRef.current = setTimeout(() => {
        docYjsClientRef.current?.announcePresence(secId, cursor);
      }, 60);
    },
    []
  );

  const getYdocForSection = useCallback((secId: string, versionNo: number) => {
    const client = docYjsClientRef.current;
    return client ? client.getOrCreateSectionDoc(secId, versionNo) : null;
  }, []);

  const shouldSeedSection = useCallback((secId: string) => {
    const client = docYjsClientRef.current;
    return client ? client.isReady() && !client.hasRemoteYjsState(secId) : false;
  }, []);

  const runWithoutBroadcast = useCallback((secId: string, fn: () => void) => {
    const client = docYjsClientRef.current;
    if (client) {
      client.runWithoutBroadcast(secId, fn);
    } else {
      fn();
    }
  }, []);

  const handleSectionFocus = useCallback(
    (sec: SectionDTO, ed: Editor) => {
      handleEditorReady(ed);
      const liveHtml = !ed.isDestroyed ? ed.getHTML() : sec.content_html || '';
      syncStateRef.current.editorContent = liveHtml;
      setEditorContent(liveHtml);
      setEditingSectionId(sec.id);
      docYjsClientRef.current?.setLatestSectionHtml(sec.id, liveHtml);
      docYjsClientRef.current?.announcePresence(sec.id);
    },
    [handleEditorReady]
  );

  const handleSectionContentChange = useCallback((secId: string, html: string, isRemote = false) => {
    docYjsClientRef.current?.setLatestSectionHtml(secId, html);
    if (syncStateRef.current.editingSectionId === secId) {
      syncStateRef.current.editorContent = html;
    }
    // Cập nhật từ đồng nghiệp qua Yjs không kích hoạt re-render React trên mỗi phím gõ
    if (isRemote) return;

    const prevTimer = localHtmlSyncTimersRef.current[secId];
    if (prevTimer) clearTimeout(prevTimer);
    localHtmlSyncTimersRef.current[secId] = setTimeout(() => {
      delete localHtmlSyncTimersRef.current[secId];
      if (syncStateRef.current.editingSectionId === secId) {
        setEditorContent(html);
      }
      setSections((prev) =>
        prev.map((s) => (s.id === secId && s.content_html !== html ? { ...s, content_html: html } : s))
      );
    }, 250);
  }, []);

  const commitEditingSection = useCallback(async (secId: string) => {
    const liveHtml =
      activeEditorRef.current && !activeEditorRef.current.isDestroyed
        ? activeEditorRef.current.getHTML()
        : syncStateRef.current.editorContent;

    const currentSec = syncStateRef.current.sections.find((s) => s.id === secId);
    if (!currentSec) return;

    const baselineHtml = lastSavedHtmlBySectionRef.current[secId] ?? currentSec.content_html ?? '';
    const hasChanged = liveHtml !== baselineHtml;
    if (!hasChanged && !syncStateRef.current.isDirty) return;

    syncStateRef.current.editorContent = liveHtml;
    setEditorContent(liveHtml);
    setSections((prev) =>
      prev.map((s) => (s.id === secId ? { ...s, content_html: liveHtml } : s))
    );

    try {
      if (docYjsClientRef.current) {
        docYjsClientRef.current.setLatestSectionHtml(secId, liveHtml);
        const synced = await docYjsClientRef.current.flushSection(secId, false, liveHtml, true);
        if (synced) {
          const finalHtml = synced.contentHtml || liveHtml;
          lastSavedHtmlBySectionRef.current[secId] = finalHtml;
          setSections((prev) =>
            prev.map((s) =>
              s.id === secId
                ? {
                    ...s,
                    content_html: finalHtml,
                    version_no: synced.draftVer,
                    updated_at: synced.updatedAt,
                  }
                : s
            )
          );
        }
      } else {
        const synced = await sectionsApi.syncYjs(secId, {
          draft_ver: currentSec.version_no,
          content_html: liveHtml,
          create_revision: false,
          force_resolve: true,
        });
        const finalHtml = synced.content_html || liveHtml;
        lastSavedHtmlBySectionRef.current[secId] = finalHtml;
        setSections((prev) =>
          prev.map((s) =>
            s.id === secId
              ? {
                  ...s,
                  content_html: finalHtml,
                  version_no: synced.draft_ver,
                  updated_at: synced.updated_at,
                }
              : s
          )
        );
      }
    } catch {
      // Giữ nguyên nội dung vừa cập nhật trên UI để người dùng tiếp tục lưu hoặc chỉnh sửa
    }
  }, []);

  // Bắt đầu sửa đề mục (Google Docs mode: bỏ khóa mềm chặn người thứ 2, ai có quyền EDIT đều gõ chung real-time)
  const handleStartEdit = async (sec: SectionDTO) => {
    if (!sec.can_edit) return;
    if (editingSectionId === sec.id) return;

    // Đồng bộ nội dung đề mục đang mở trước khi chuyển sang đề mục mới
    if (editingSectionId) {
      await commitEditingSection(editingSectionId);
    }

    setPendingSectionUpdates((prev) => {
      if (!prev[sec.id]) return prev;
      const next = { ...prev };
      delete next[sec.id];
      return next;
    });
    setEditorContent(sec.content_html || '');
    setEditingSectionId(sec.id);
  };

  const handleStopEdit = useCallback(async () => {
    const currSecId = syncStateRef.current.editingSectionId;
    if (!currSecId) return;
    await commitEditingSection(currSecId);
    setEditingSectionId(null);
    handleEditorReady(null);
  }, [commitEditingSection, handleEditorReady]);

  // Tải danh sách xung đột chưa merge từ LocalStorage khi mở lại văn bản
  const loadStoredConflicts = useCallback(() => {
    try {
      const stored: Record<string, { conflictData: VersionConflictData; myContent: string }> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('unmerged_conflict_')) {
          const secId = key.replace('unmerged_conflict_', '');
          const val = localStorage.getItem(key);
          if (val) {
            try {
              stored[secId] = JSON.parse(val);
            } catch {}
          }
        }
      }
      setUnmergedConflicts(stored);
    } catch {}
  }, []);

  useEffect(() => {
    loadStoredConflicts();
  }, [loadStoredConflicts]);

  // Kiểm tra định kỳ từ lúc mở văn bản để đồng bộ cục bộ từng box có thay đổi
  useEffect(() => {
    if (!task?.id || isOutlineStage || isSectionSetupStage) {
      return;
    }

    const checkServerChanges = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      if (isCheckingServerRef.current) return;
      isCheckingServerRef.current = true;

      try {
        const latestSections = await sectionsApi.list(task.id, kind, version);
        const {
          sections: curSections,
          editingSectionId: curEditingId,
          isDirty: curIsDirty,
          editorContent: curEditorContent,
          pendingSectionUpdates: curPendingUpdates,
        } = syncStateRef.current;

        // Nếu số lượng/danh sách đề mục thay đổi (thêm/xóa), cập nhật toàn bộ danh sách
        if (
          curSections.length !== latestSections.length ||
          latestSections.some((ls) => !curSections.some((cs) => cs.id === ls.id))
        ) {
          setSections(latestSections);
          return;
        }

        const localMap = new Map(curSections.map((s) => [s.id, s]));
        const changedIdleMap: Record<string, SectionDTO> = {};
        const changedTitles: string[] = [];

        for (const serverSec of latestSections) {
          const localSec = localMap.get(serverSec.id);
          if (!localSec) continue;

          if (serverSec.id !== curEditingId) {
            const wsConnected = Boolean(docYjsClientRef.current?.isConnected());
            const hasChanged = wsConnected
              ? serverSec.version_no > localSec.version_no
              : serverSec.version_no > localSec.version_no ||
                serverSec.content_html !== localSec.content_html;
            if (hasChanged) {
              changedIdleMap[serverSec.id] = serverSec;
              changedTitles.push(serverSec.title);
            }
            continue;
          }

          // Box đang ở trạng thái mở soạn (từ event click): tuyệt đối không ghi đè editorContent
          if (serverSec.version_no > localSec.version_no) {
            const notifiedVer = notifiedServerVersionRef.current[serverSec.id];
            if (!curIsDirty) {
              if (curPendingUpdates[serverSec.id]?.version_no !== serverSec.version_no) {
                setPendingSectionUpdates((prev) => ({
                  ...prev,
                  [serverSec.id]: serverSec,
                }));
              }
              if (notifiedVer !== serverSec.version_no) {
                notifiedServerVersionRef.current[serverSec.id] = serverSec.version_no;
                showToast(
                  `Đề mục đang mở vừa có bản mới (#${serverSec.version_no}) trên máy chủ`,
                  'info'
                );
              }
            } else if (notifiedVer !== serverSec.version_no) {
              notifiedServerVersionRef.current[serverSec.id] = serverSec.version_no;
              const cData: VersionConflictData = {
                message: `Dự thảo vừa được cập nhật lên phiên bản #${serverSec.version_no} trên máy chủ. Vui lòng hợp nhất (Merge) để tránh mất nội dung đang soạn.`,
                server_version: serverSec.version_no,
                server_content_html: serverSec.content_html || '',
                updated_by_name: 'Đồng nghiệp',
                updated_at: serverSec.updated_at,
              };
              try {
                localStorage.setItem(
                  `unmerged_conflict_${serverSec.id}`,
                  JSON.stringify({ conflictData: cData, myContent: curEditorContent })
                );
              } catch {}
              setUnmergedConflicts((prev) => ({
                ...prev,
                [serverSec.id]: { conflictData: cData, myContent: curEditorContent },
              }));
              setConflictData(cData);
              setIsConflictModalOpen(true);
              showToast(
                'Dự thảo vừa có cập nhật mới trên máy chủ. Vui lòng hợp nhất (Merge) trước khi tiếp tục!',
                'error'
              );
            }
          }
        }

        const changedIds = Object.keys(changedIdleMap);
        if (changedIds.length > 0) {
          // Chỉ thay đổi reference của đúng các box có dữ liệu mới
          setSections((prev) => prev.map((s) => changedIdleMap[s.id] ?? s));
          setRecentlyUpdatedSectionIds((prev) => {
            const next = { ...prev };
            for (const id of changedIds) next[id] = true;
            return next;
          });
          if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
          highlightTimeoutRef.current = setTimeout(() => {
            setRecentlyUpdatedSectionIds({});
          }, 4000);
          showToast(
            changedTitles.length === 1
              ? `Đề mục "${changedTitles[0]}" vừa được cập nhật`
              : `${changedTitles.length} đề mục vừa có nội dung mới từ đồng nghiệp`,
            'info'
          );
        }
      } catch {
      } finally {
        isCheckingServerRef.current = false;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkServerChanges();
      }
    };

    const timer = setInterval(checkServerChanges, 10000);
    window.addEventListener('focus', checkServerChanges);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', checkServerChanges);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
    };
  }, [task?.id, kind, version, isOutlineStage, isSectionSetupStage, showToast]);

  // Nạp bản cập nhật mới vào box đang mở khi người dùng bấm xác nhận
  const handleApplyPendingUpdate = useCallback(
    (secId: string) => {
      const serverSec = syncStateRef.current.pendingSectionUpdates[secId];
      if (!serverSec) return;
      const nextHtml = serverSec.content_html || '';

      setSections((prev) => prev.map((s) => (s.id === secId ? serverSec : s)));
      if (syncStateRef.current.editingSectionId === secId) {
        setEditorContent(nextHtml);
        activeEditor?.commands.setContent(nextHtml, false);
      }
      setPendingSectionUpdates((prev) => {
        const next = { ...prev };
        delete next[secId];
        return next;
      });
      showToast(`Đã cập nhật đề mục lên bản mới #${serverSec.version_no}`, 'success');
    },
    [activeEditor, showToast]
  );

  // Chốt mốc phiên bản lịch sử (Revision Checkpoint) trong chế độ Yjs CRDT real-time (không báo 409)
  const handleSaveContent = async (
    secId: string,
    releaseAfterSave = false,
    forceOverwrite = false,
    overrideContentHtml?: string
  ): Promise<boolean> => {
    const contentToSave = overrideContentHtml !== undefined ? overrideContentHtml : editorContent;
    try {
      setIsSaving(true);
      const sec = sections.find((s) => s.id === secId);

      let savedVersion = sec ? sec.version_no + 1 : 1;
      let savedHtml = contentToSave;
      let savedUpdatedAt = new Date().toISOString();

      if (docYjsClientRef.current) {
        const checkpoint = await docYjsClientRef.current.flushSection(secId, true, contentToSave);
        if (checkpoint) {
          savedVersion = checkpoint.draftVer;
          savedHtml = checkpoint.contentHtml || contentToSave;
          savedUpdatedAt = checkpoint.updatedAt;
        }
      } else {
        const fallback = await sectionsApi.syncYjs(secId, {
          draft_ver: sec ? sec.version_no : 1,
          content_html: contentToSave,
          create_revision: true,
          force_resolve: true,
        });
        savedVersion = fallback.draft_ver;
        savedHtml = fallback.content_html || contentToSave;
        savedUpdatedAt = fallback.updated_at;
      }

      const savedSection: SectionDTO = {
        ...(sec as SectionDTO),
        content_html: savedHtml,
        version_no: savedVersion,
        updated_at: savedUpdatedAt,
      };
      lastSavedHtmlBySectionRef.current[secId] = savedHtml;
      void forceOverwrite;

      // Xóa unmerged conflict & pending update nếu có
      try {
        localStorage.removeItem(`unmerged_conflict_${secId}`);
      } catch {}
      setUnmergedConflicts((prev) => {
        if (!prev[secId]) return prev;
        const next = { ...prev };
        delete next[secId];
        return next;
      });
      setPendingSectionUpdates((prev) => {
        if (!prev[secId]) return prev;
        const next = { ...prev };
        delete next[secId];
        return next;
      });

      const now = new Date();
      const nowTime = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const nowDate = now.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
      setLastSavedTime(nowTime);

      // Cập nhật timeline
      setHistoryItems((prev) =>
        prev.map((item) =>
          item.sectionCode === sec?.code
            ? {
              ...item,
              editorName: user?.full_name || 'Chuyên viên chủ trì',
              updatedAt: `${nowTime} ${nowDate}`,
              newContent: savedSection.content_html || contentToSave,
              isLatest: true,
            }
            : { ...item, isLatest: false }
        )
      );

      if (releaseAfterSave) {
        setCurrentLockToken(null);
        setEditingSectionId(null);
      } else if (editingSectionId === secId) {
        setEditorContent(savedSection.content_html || contentToSave);
      }

      setSections((prev) =>
        prev.map((s) =>
          s.id === secId
            ? {
                ...savedSection,
                assignee: savedSection.assignee ?? s.assignee,
                open_comment_count: savedSection.open_comment_count || s.open_comment_count,
              }
            : s
        )
      );
      showToast('Đã lưu nội dung đề mục thành công', 'success');
      loadRevisionsForSection(secId);
      return true;
    } catch (err: any) {
      console.error('Lỗi lưu văn bản:', err);

      // XỬ LÝ PHÁT HIỆN XUNG ĐỘT PHIÊN BẢN (409 Conflict)
      if (
        err.code === 'VERSION_CONFLICT' ||
        err.status === 409 ||
        err.message?.includes('xung đột') ||
        err.message?.includes('VERSION_CONFLICT')
      ) {
        const sec = sections.find((s) => s.id === secId);
        const cData: VersionConflictData = err.data || {
          server_version: (sec?.version_no || 1) + 1,
          server_content_html: sec?.content_html || '',
          updated_by_name: 'Cán bộ khác',
          updated_at: new Date().toISOString(),
        };

        // Lưu vào localStorage để khi mở lại văn bản vẫn hiển thị thông báo đề nghị merge
        try {
          localStorage.setItem(`unmerged_conflict_${secId}`, JSON.stringify({
            conflictData: cData,
            myContent: contentToSave,
          }));
          setUnmergedConflicts((prev) => ({
            ...prev,
            [secId]: { conflictData: cData, myContent: contentToSave },
          }));
        } catch {}

        setConflictData(cData);
        setIsConflictModalOpen(true);
        showToast('Đã có bản lưu từ đồng nghiệp trước đó. Hệ thống đề nghị đối chiếu và hợp nhất!', 'error');
        return false;
      }

      showToast(err.message || 'Lỗi khi lưu nội dung văn bản', 'error');
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  // 1. Tự động hợp nhất 3 chiều (3-Way Merge)
  const handleAutoMerge = async () => {
    if (!editingSectionId) return;
    try {
      setIsMerging(true);
      const sec = sections.find((s) => s.id === editingSectionId);
      const baseVer = sec ? sec.version_no : 1;

      const mergeRes = await sectionsApi.autoMerge(editingSectionId, {
        my_content_html: editorContent,
        base_version: baseVer,
      });

      const mergedHtml = mergeRes.merged_content_html;
      setEditorContent(mergedHtml);
      activeEditor?.commands.setContent(mergedHtml, false);

      // Truyền trực tiếp mergedHtml để tránh stale closure của editorContent
      const saved = await handleSaveContent(editingSectionId, false, true, mergedHtml);
      if (!saved) return;

      setIsConflictModalOpen(false);
      setConflictData(null);
      showToast(
        mergeRes.has_conflict
          ? 'Đã hợp nhất kèm nội dung xung đột và lưu thành công. Vui lòng rà soát lại câu chữ!'
          : 'Đã tự động hợp nhất (3-Way Merge) và lưu thành công!',
        mergeRes.has_conflict ? 'info' : 'success'
      );
    } catch (err: any) {
      console.error('Lỗi khi tự động hợp nhất:', err);
      showToast(err.message || 'Không thể tự động hợp nhất nội dung', 'error');
    } finally {
      setIsMerging(false);
    }
  };

  // 2. Ghi đè bản của tôi
  const handleForceOverwrite = async () => {
    if (!editingSectionId) return;
    try {
      setIsMerging(true);
      const saved = await handleSaveContent(editingSectionId, false, true);
      if (!saved) return;
      setIsConflictModalOpen(false);
      setConflictData(null);
      showToast('Đã ghi đè bản của bạn lên máy chủ thành công', 'success');
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi ghi đè bản của bạn', 'error');
    } finally {
      setIsMerging(false);
    }
  };

  // 3. Nạp lại bản máy chủ
  const handleAcceptServer = () => {
    if (!conflictData || !editingSectionId) return;
    const serverHtml = conflictData.server_content_html || '';
    setEditorContent(serverHtml);
    activeEditor?.commands.setContent(serverHtml, false);

    try {
      localStorage.removeItem(`unmerged_conflict_${editingSectionId}`);
      setUnmergedConflicts((prev) => {
        const next = { ...prev };
        delete next[editingSectionId];
        return next;
      });
    } catch {}
    setPendingSectionUpdates((prev) => {
      if (!prev[editingSectionId]) return prev;
      const next = { ...prev };
      delete next[editingSectionId];
      return next;
    });

    setSections((prev) =>
      prev.map((s) => (s.id === editingSectionId ? { ...s, content_html: serverHtml, version_no: conflictData.server_version } : s))
    );

    setIsConflictModalOpen(false);
    setConflictData(null);
    showToast('Đã nạp lại bản mới nhất từ máy chủ', 'info');
  };

  // Mở Hộp thoại Hợp nhất từ Banner khi mở lại văn bản
  const handleResolveStoredConflict = useCallback((secId: string) => {
    const item = syncStateRef.current.unmergedConflicts[secId];
    if (!item) return;
    const sec = syncStateRef.current.sections.find((s) => s.id === secId);
    if (sec) {
      setEditingSectionId(secId);
      setEditorContent(item.myContent);
      setConflictData(item.conflictData);
      setIsConflictModalOpen(true);
    }
  }, []);

  // Xử lý khi nội dung gõ thay đổi (đẩy kèm HTML mới nhất vào DocumentYjsClient để người ở section khác thấy live)
  const handleContentChange = useCallback((html: string) => {
    syncStateRef.current.editorContent = html;
    setEditorContent(html);
    const currSecId = syncStateRef.current.editingSectionId;
    if (currSecId && docYjsClientRef.current) {
      docYjsClientRef.current.setLatestSectionHtml(currSecId, html);
    }
  }, []);

  // Nhấp chuột vào đề mục (Chỉ cho phép khi có quyền sửa can_edit)
  const handleSectionClick = useCallback((sec: SectionDTO) => {
    if (sec.can_edit) {
      handleStartEdit(sec);
    }
  }, [editingSectionId, currentLockToken, pendingSectionUpdates, unmergedConflicts]);

  // Cuộn tới đề mục
  const scrollToSection = (secId: string) => {
    const el = document.getElementById(`sec-${secId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Xem so sánh Diff
  const handleOpenDiff = (item: EditHistoryItem) => {
    setSelectedDiffItem(item);
    const ops = computeWordDiff(item.oldContent, item.newContent);
    setDiffOps(ops);
  };

  // Google Docs Text Selection Listener (chỉ bật khi có quyền góp ý ở đúng giai đoạn)
  const handleMouseUp = () => {
    if (!task?.allowed_actions.includes('COMMENT')) {
      setSelectionBubble(null);
      return;
    }
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        setSelectionBubble(null);
        return;
      }
      const text = sel.toString().trim();
      if (text.length < 2) {
        setSelectionBubble(null);
        return;
      }

      const anchorNode = sel.anchorNode;
      const element = anchorNode instanceof Element ? anchorNode : anchorNode?.parentElement;
      const secContainer = element?.closest('[data-section-id]');
      const secId = secContainer?.getAttribute('data-section-id');
      const targetSec = secId ? sections.find((s) => s.id === secId) : null;

      // Không mở bong bóng góp ý phản biện trên chính đề mục người dùng đang có quyền sửa trực tiếp
      if (targetSec && targetSec.can_edit) {
        setSelectionBubble(null);
        return;
      }

      if (secId && text) {
        try {
          const range = sel.getRangeAt(0);
          const rect = range.getBoundingClientRect();
          setSelectionBubble({
            text,
            sectionId: secId,
            x: Math.max(20, rect.left + rect.width / 2),
            y: Math.max(20, rect.top - 42),
          });
        } catch {
          setSelectionBubble(null);
        }
      } else {
        setSelectionBubble(null);
      }
    }, 60);
  };

  // Lưu góp ý neo ngữ cảnh (Google Docs style)
  const handleSaveDraftComment = async () => {
    if (!task || !draftComment || !draftComment.content.trim()) return;
    try {
      await commentsApi.create(task.id, {
        section_id: draftComment.sectionId,
        anchor_text: draftComment.anchorText,
        start_offset: 0,
        end_offset: 0,
        content: draftComment.content.trim(),
      });
      setDraftComment(null);
      await loadComments();
      await loadFeedbackItems();
    } catch (err: any) {
      showToast(err.message || 'Lỗi gửi góp ý phản biện', 'error');
    }
  };

  // Trả lời trao đổi trong Thread Comment (tự động cập nhật vào gợi ý giải trình)
  const handleReplyComment = async (parentComment: CommentDTO, content: string) => {
    if (!task || !content.trim()) return;
    try {
      await commentsApi.create(task.id, {
        section_id: parentComment.section_id,
        parent_id: parentComment.id,
        anchor_text: parentComment.anchor_text || '',
        start_offset: 0,
        end_offset: 0,
        content: content.trim(),
      });
      await loadComments();
      await loadFeedbackItems();
    } catch (err: any) {
      showToast(err.message || 'Lỗi gửi phản hồi trong luồng góp ý', 'error');
    }
  };

  // Tiếp thu / giải quyết góp ý trên Thread Comment và tự động đồng bộ vào Bảng tiếp thu - giải trình
  const handleResolveComment = async (
    commentId: string,
    resolution?: 'ACCEPTED' | 'PARTIAL' | 'EXPLAINED',
    explanation?: string
  ) => {
    try {
      await commentsApi.resolve(commentId, {
        resolution: resolution || 'ACCEPTED',
        explanation: explanation || undefined,
      });
      await loadComments();
      await loadFeedbackItems();
      showToast('Đã chốt xử lý và tự động cập nhật vào Bảng tiếp thu - giải trình', 'success');
    } catch (err: any) {
      showToast(err.message || 'Lỗi chốt xử lý góp ý', 'error');
    }
  };

  // Cập nhật trực tiếp dòng giải trình từ Bảng tổng hợp tiếp thu - giải trình (đồng bộ 2 chiều)
  const handleUpdateFeedbackItem = async (
    itemId: string,
    resolution: 'ACCEPTED' | 'PARTIAL' | 'EXPLAINED',
    explanation: string,
    revisedText?: string
  ) => {
    if (!task) return;
    try {
      await feedbackApi.update(task.id, itemId, {
        resolution,
        explanation,
        revised_text: revisedText || null,
      });
      await loadFeedbackItems();
      await loadComments();
      showToast('Đã cập nhật phương án vào Bảng tổng hợp tiếp thu - giải trình', 'success');
    } catch (err: any) {
      showToast(err.message || 'Lỗi cập nhật bảng tiếp thu - giải trình', 'error');
    }
  };

  // Xử lý click vào văn bản (thoát box soạn thảo nếu click ra ngoài box đề mục)
  const handleDocumentClick = (e: React.MouseEvent) => {
    // Nếu click ra ngoài bất kỳ box section nào
    const clickedSection = (e.target as HTMLElement).closest('[data-section-id]');
    if (!clickedSection && editingSectionId) {
      void commitEditingSection(editingSectionId);
      setEditingSectionId(null);
      handleEditorReady(null);
      docYjsClientRef.current?.announcePresence(null);
    }

    const target = (e.target as HTMLElement).closest('.comment-anchor');
    if (target) {
      e.stopPropagation();
      const commentId = target.getAttribute('data-comment-id');
      if (commentId) {
        setActiveRightTab('comments');
        setActiveCommentId(commentId);
        setTimeout(() => {
          const card = document.getElementById(`comment-card-${commentId}`);
          if (card) {
            card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        }, 120);
      }
    }
  };

  // Xử lý click thẻ comment để cuộn đến đoạn highlight trên trang
  const handleCommentCardClick = (c: CommentDTO) => {
    setActiveCommentId(c.id);
    if (c.anchor_text) {
      const mark = document.querySelector(`mark[data-comment-id="${c.id}"]`);
      if (mark) {
        mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
        mark.classList.add('animate-pulse');
        setTimeout(() => mark.classList.remove('animate-pulse'), 1500);
        return;
      }
    }
    scrollToSection(c.section_id);
  };

  // Xuất file Word (.docx) từ Backend
  const handleExportDocx = async () => {
    if (!task) return;
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';
      const token = getStoredToken();
      const res = await fetch(`${apiBase}/tasks/${task.id}/package/export?kind=${kind}`, {
        method: 'GET',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error('Không thể xuất tệp Word');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${kind.toLowerCase()}_${task.task_code || task.id}.docx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast('Đã xuất tệp Word (.docx) thành công', 'success');
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi xuất tệp Word', 'error');
    }
  };

  // Lưu Đề cương dự thảo (UC02)
  const handleSaveOutlineDraft = async (): Promise<boolean> => {
    if (!task) return false;
    try {
      setSavingOutlineOrSetup(true);
      await outlineApi.update(task.id, {
        outline_content: outlineDraftHtml,
        orientation_text: orientationDraftText,
      });
      await reload();
      showToast('Đã lưu nội dung Đề cương dự thảo', 'success');
      return true;
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi lưu Đề cương dự thảo', 'error');
      return false;
    } finally {
      setSavingOutlineOrSetup(false);
    }
  };

  // Lưu cấu trúc Đề mục & Phân công biên soạn (UC04)
  const handleSaveSectionSetup = async (): Promise<boolean> => {
    if (!task) return false;
    if (setupSections.some((s) => !s.title || !s.title.trim())) {
      showToast('Tiêu đề đề mục không được để trống', 'error');
      return false;
    }
    try {
      setSavingOutlineOrSetup(true);
      await outlineApi.update(task.id, {
        sections: setupSections.map((s, idx) => ({
          id: s.id || undefined,
          code: s.code || `SEC_${idx + 1}`,
          title: s.title.trim(),
          description: s.description || '',
          order_index: idx + 1,
          assignee_user_id: s.assignee_user_id || null,
        })),
      });
      await loadSections();
      await reload();
      if (isManagingSections) {
        setIsManagingSections(false);
      }
      showToast('Đã lưu cấu trúc đề mục và phân công biên soạn', 'success');
      return true;
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi lưu cấu trúc đề mục', 'error');
      return false;
    } finally {
      setSavingOutlineOrSetup(false);
    }
  };

  // Kiểm tra xung đột & bắt buộc lưu/merge trước khi chạy bất kỳ thao tác chuyển trạng thái FSM nào
  const handleToolbarOrHeaderAction = async (actionCode: string) => {
    const conflictIds = Object.keys(unmergedConflicts);
    if (conflictIds.length > 0) {
      showToast('Vui lòng hợp nhất (Merge) các đề mục đang có xung đột trước khi chuyển duyệt!', 'error');
      handleResolveStoredConflict(conflictIds[0]);
      return;
    }

    const pendingIds = Object.keys(pendingSectionUpdates);
    if (pendingIds.length > 0) {
      showToast('Có đề mục vừa được đồng nghiệp cập nhật trên máy chủ. Vui lòng hợp nhất hoặc nạp bản mới trước khi chuyển bước!', 'error');
      return;
    }

    if (actionCode === 'SUBMIT_OUTLINE' && canEditOutline) {
      const ok = await handleSaveOutlineDraft();
      if (!ok) return;
    } else if (actionCode === 'START_DRAFTING' && isSectionSetupStage && canEditSectionSetup) {
      const ok = await handleSaveSectionSetup();
      if (!ok) return;
    } else if (editingSectionId && isDirty) {
      const ok = await handleSaveContent(editingSectionId, true);
      if (!ok) return;
    } else if (docYjsClientRef.current) {
      await docYjsClientRef.current.flushAllPending(true, true);
    }

    if (actionCode === 'SUBMIT_V2') {
      const pendingFbCount = feedbackItems.filter((f) => f.resolution === 'PENDING').length;
      const openCmtCount = comments.filter((c) => c.status === 'OPEN').length;
      if (pendingFbCount > 0 || (feedbackItems.length === 0 && openCmtCount > 0)) {
        showToast(
          `Còn ${pendingFbCount || openCmtCount} ý kiến góp ý chưa được tiếp thu hoặc giải trình. Vui lòng hoàn tất trên Bảng tiếp thu - giải trình trước khi trình Lãnh đạo!`,
          'error'
        );
        setIsFeedbackModalOpen(true);
        return;
      }
    }

    requestAction(actionCode);
  };

  // Toggle Tab trên thanh Rail
  const toggleRightTab = (tab: RightRailTab) => {
    setActiveRightTab((prev) => (prev === tab ? null : tab));
  };

  const livePeersBySection = useMemo(() => {
    const nowMs = Date.now();
    return Object.entries(peerPresenceMap).reduce<Record<string, RemotePeerCursor[]>>(
      (acc, [actorId, p]) => {
        if (p.sectionId) {
          const cursor: RemotePeerCursor = {
            actorId,
            actorName: p.name,
            color: p.color,
            anchor: p.anchor,
            head: p.head,
            active: nowMs - p.lastActiveAt < 3000,
          };
          acc[p.sectionId] = acc[p.sectionId] ? [...acc[p.sectionId], cursor] : [cursor];
        }
        return acc;
      },
      {}
    );
  }, [peerPresenceMap, presenceTick]);

  isDocFrozenRef.current = Boolean(
    task &&
      (task.workflow_state === 'V2_FINALIZED' ||
        task.pending_gate !== 'NONE' ||
        task.documents?.some((d) => d.is_frozen))
  );

  if (workspaceLoading) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-blue-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600">Đang tải hồ sơ dự thảo...</p>
        </div>
      </div>
    );
  }

  if (workspaceError || !task) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 max-w-md w-full text-center space-y-4">
          <p className="text-sm font-medium text-slate-800">
            {workspaceError || 'Không tìm thấy hồ sơ dự thảo hoặc bạn không có quyền truy cập.'}
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void reload()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition cursor-pointer"
            >
              Thử lại
            </button>
            <button
              type="button"
              onClick={() => router.push('/')}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              Về bàn làm việc
            </button>
          </div>
        </div>
      </div>
    );
  }

  const canComment = task.allowed_actions.includes('COMMENT');

  const toolbarCanSave = Boolean(
    (isOutlineStage && canEditOutline) ||
      (isSectionSetupStage && canEditSectionSetup) ||
      editingSectionId
  );

  const handleToolbarSaveActive = () => {
    if (isOutlineStage && canEditOutline) {
      handleSaveOutlineDraft();
    } else if (isSectionSetupStage && canEditSectionSetup) {
      handleSaveSectionSetup();
    } else if (editingSectionId) {
      const liveHtml =
        activeEditorRef.current && !activeEditorRef.current.isDestroyed
          ? activeEditorRef.current.getHTML()
          : editorContent;
      void handleSaveContent(editingSectionId, false, false, liveHtml);
    }
  };
  saveHandlerRef.current = handleToolbarSaveActive;

  const totalFeedbackCount = feedbackItems.length || comments.length;

  return (
    <div className="font-sans fixed inset-0 z-50 bg-[#eef2f6] flex flex-col overflow-hidden">
      {/* 1. THANH TIÊU ĐỀ TRÊN CÙNG (TOP HEADER BAR) */}
      <DraftHeader
        task={task}
        onExitRequest={handleExitRequest}
        onRequestAction={handleToolbarOrHeaderAction}
        onExportDocx={handleExportDocx}
      />

      {/* 2. THANH TOOLBAR TỔNG DUY NHẤT CHUẨN GOOGLE DOCS (CHỨA NÚT LƯU DUY NHẤT) */}
      <WordRibbonToolbar
        activeEditor={activeEditor}
        fontFamily={fontFamily}
        setFontFamily={setFontFamily}
        fontSize={fontSize}
        setFontSize={setFontSize}
        fontColor={fontColor}
        onApplyColor={handleApplyColor}
        onApplyHighlight={handleApplyHighlight}
        editingSectionId={editingSectionId}
        canSave={toolbarCanSave}
        onSaveActive={handleToolbarSaveActive}
        saveTooltip={
          isOutlineStage
            ? 'Lưu Đề cương dự thảo (Ctrl+S)'
            : 'Lưu cấu trúc đề mục & phân công (Ctrl+S)'
        }
        isSaving={isSaving || savingOutlineOrSetup}
        isAutoSaveMode={!isOutlineStage && !isSectionSetupStage}
        autoSaveStatus={autoSaveStatus}
        lastSavedTime={lastSavedTime}
        onOpenHistory={() => setIsHistoryModalOpen(true)}
        onSaveContent={handleSaveContent}
        kind={kind}
        setKind={handleSwitchKind}
        onExportDocx={handleExportDocx}
      />

      {/* 3. KHÔNG GIAN LÀM VIỆC CHÍNH (MỤC LỤC BÊN TRÁI + CANVAS A4 + DRAWER PHẢI + RAIL TÍNH NĂNG BÊN PHẢI) */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Mục lục bên trái (chuẩn Google Docs Document tabs & outline) */}
        <DocumentOutlineLeftPanel
          isOpen={isOutlineOpen}
          onToggle={() => setIsOutlineOpen((prev) => !prev)}
          sections={sections}
          editingSectionId={editingSectionId}
          comments={comments}
          kind={kind}
          setKind={handleSwitchKind}
          taskTitle={task.title}
          documentType={task.document_type}
          documentTypeLabel={getDocumentTypeLabel(task.document_type)}
          workflowState={task.workflow_state}
          canManageSections={canEditSectionSetup}
          isManagingSections={isManagingSections}
          onToggleManageSections={() => setIsManagingSections((prev) => !prev)}
          onScrollToSection={scrollToSection}
        />

        {isOutlineStage ? (
          <OutlineAuthoringStage
            task={task}
            canEditOutline={canEditOutline}
            outlineHtml={outlineDraftHtml}
            orientationText={orientationDraftText}
            onOutlineChange={setOutlineDraftHtml}
            onOrientationChange={setOrientationDraftText}
            onEditorReady={(ed) => setActiveEditor(ed)}
            onMembersUpdated={reload}
          />
        ) : isSectionSetupStage ? (
          <SectionSetupWorkspace
            task={task}
            sections={setupSections}
            onChangeSections={setSetupSections}
            onSaveSections={handleSaveSectionSetup}
            onStartDrafting={
              task.workflow_state === 'OUTLINE_LOCKED'
                ? () => handleToolbarOrHeaderAction('START_DRAFTING')
                : undefined
            }
            onBackToDrafting={isManagingSections ? () => setIsManagingSections(false) : undefined}
            onOpenMembersDrawer={() => setActiveRightTab('members')}
            saving={savingOutlineOrSetup}
            canEditSetup={canEditSectionSetup}
          />
        ) : (
          <DocumentCanvas
            task={task}
            kind={kind}
            sections={sections}
            loadingSections={loadingSections}
            editingSectionId={editingSectionId}
            activeCommentId={activeCommentId}
            comments={comments}
            selectionBubble={selectionBubble}
            unmergedConflicts={unmergedConflicts}
            onResolveConflict={handleResolveStoredConflict}
            pendingSectionUpdates={pendingSectionUpdates}
            onApplyPendingUpdate={handleApplyPendingUpdate}
            recentlyUpdatedSectionIds={recentlyUpdatedSectionIds}
            canEditToTrinh={canEditToTrinh}
            isInitializingToTrinh={isInitializingToTrinh}
            onInitToTrinh={handleInitToTrinh}
            onSaveToTrinhSections={handleSaveToTrinhSections}
            canManageSections={
              canEditSectionSetup &&
              ['V1_DRAFTING', 'FEEDBACK_COLLECTED'].includes(task.workflow_state)
            }
            onOpenSectionSetup={() => setIsManagingSections(true)}
            canComment={canComment}
            onQuickCommentSection={(sec) => {
              setDraftComment({
                sectionId: sec.id,
                anchorText: sec.title,
                content: '',
              });
              setActiveRightTab('comments');
              setSelectionBubble(null);
            }}
            onMouseUp={handleMouseUp}
            onDocumentClick={handleDocumentClick}
            onSectionFocus={handleSectionFocus}
            onSectionContentChange={handleSectionContentChange}
            onEditorReady={handleEditorReady}
            yjsReady={yjsReady}
            getYdocForSection={getYdocForSection}
            shouldSeedSection={shouldSeedSection}
            runWithoutBroadcast={runWithoutBroadcast}
            livePeersBySection={livePeersBySection}
            onCursorChange={handleCursorChangeForSection}
            onOpenAddComment={(bubble) => {
              setDraftComment({
                sectionId: bubble.sectionId,
                anchorText: bubble.text,
                content: '',
              });
              setActiveRightTab('comments');
              setSelectionBubble(null);
            }}
          />
        )}

        <DraftSideDrawer
          activeRightTab={activeRightTab}
          onClose={() => setActiveRightTab(null)}
          task={task}
          sections={sections}
          comments={comments}
          editingSectionId={editingSectionId}
          activeCommentId={activeCommentId}
          draftComment={draftComment}
          canComment={canComment}
          onScrollToSection={scrollToSection}
          onDraftCommentChange={setDraftComment}
          onSaveDraftComment={handleSaveDraftComment}
          onCommentCardClick={handleCommentCardClick}
          onResolveComment={handleResolveComment}
          onReplyComment={handleReplyComment}
          onPreviewAttachment={setPreviewAttachment}
          onReferenceAdded={reload}
        />

        <RightActionRail
          activeRightTab={activeRightTab}
          isHistoryModalOpen={isHistoryModalOpen}
          isFeedbackModalOpen={isFeedbackModalOpen}
          memberCount={task.members.length}
          commentCount={comments.length}
          feedbackCount={totalFeedbackCount}
          onToggleTab={toggleRightTab}
          onOpenHistoryModal={() => setIsHistoryModalOpen(true)}
          onOpenFeedbackModal={() => {
            setActiveRightTab(null);
            setIsFeedbackModalOpen(true);
          }}
        />
      </div>

      {/* 3.5. MODAL BẢNG TỔNG HỢP TIẾP THU, GIẢI TRÌNH */}
      <FeedbackMatrixModal
        isOpen={isFeedbackModalOpen}
        onClose={() => setIsFeedbackModalOpen(false)}
        task={task}
        feedbackItems={feedbackItems}
        sections={sections}
        loading={loadingFeedback}
        onUpdateItem={handleUpdateFeedbackItem}
        onJumpToSectionAndComment={(secId, commentId) => {
          setIsFeedbackModalOpen(false);
          if (commentId) {
            setActiveRightTab('comments');
            setActiveCommentId(commentId);
          }
          setTimeout(() => scrollToSection(secId), 100);
        }}
      />

      {/* 4. MODAL TIẾN ĐỘ XỬ LÝ (PHÂN THEO ĐỀ MỤC & ROUTE SO DIFF) */}
      <ProcessingHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        sections={sections}
        task={task}
        user={user}
        editingSectionId={editingSectionId}
        editorContent={editorContent}
        selectedSectionId={selectedSectionForHistory}
        onSelectSection={(secId) => {
          setSelectedSectionForHistory(secId);
          loadRevisionsForSection(secId);
        }}
        sectionRevisions={sectionRevisions}
        loadingRevisions={loadingRevisions}
        onOpenDiff={handleOpenDiff}
      />

      {/* 5. MODAL SO SÁNH VI PHÂN THAY ĐỔI CÂU CHỮ (DIFF VIEW MODAL) */}
      <DiffModal
        item={selectedDiffItem}
        diffOps={diffOps}
        onClose={() => setSelectedDiffItem(null)}
      />

      {/* 6. MODAL CẢNH BÁO THAY ĐỔI CHƯA LƯU KHI THOÁT */}
      <UnsavedChangesModal
        isOpen={isUnsavedModalOpen}
        onContinueEditing={() => setIsUnsavedModalOpen(false)}
        onDiscardAndExit={handleDiscardAndExit}
        onSaveAndExit={handleSaveAndExit}
      />

      {/* 6.5. MODAL CẢNH BÁO XUNG ĐỘT SOẠN THẢO ĐỒNG THỜI & ĐỀ NGHỊ HỢP NHẤT (MERGE) */}
      {isConflictModalOpen && (
        <ConflictMergeModal
          conflictData={conflictData}
          myContent={editorContent}
          onAutoMerge={handleAutoMerge}
          onForceOverwrite={handleForceOverwrite}
          onAcceptServer={handleAcceptServer}
          onClose={() => setIsConflictModalOpen(false)}
          isLoading={isMerging}
        />
      )}

      {/* 7. TOAST THÔNG BÁO PHỤ CÔNG VỤ */}
      <ToastNotification toast={toast} />

      {/* 8. MODAL XEM VĂN BẢN CĂN CỨ GIAO VIỆC */}
      <AttachmentPreviewModal
        isOpen={Boolean(previewAttachment)}
        attachment={previewAttachment}
        taskTitle={task.title}
        onClose={() => setPreviewAttachment(null)}
      />
    </div>
  );
}
