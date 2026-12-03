'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTaskWorkspace } from '@/context/TaskWorkspaceContext';
import { useAuth } from '@/context/AuthContext';
import { sectionsApi, commentsApi, copilotApi, outlineApi, feedbackApi } from '@/lib/api';
import {
  SectionDTO,
  SectionRevisionDTO,
  CommentDTO,
  FeedbackItemDTO,
  DiffOp,
  SuggestionDTO,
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
  FeedbackMatrixWorkspace,
} from '@/components/draft';
import { getDocumentTypeLabel } from '@/lib/constants';

export default function CollaborativeDraftPage() {
  const router = useRouter();
  const { task, reload, requestAction } = useTaskWorkspace();
  const { user } = useAuth();

  const [kind, setKind] = useState<'DU_THAO' | 'TO_TRINH' | 'BANG_GIAI_TRINH'>('DU_THAO');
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
  const [aiLoadingCommentId, setAiLoadingCommentId] = useState<string | null>(null);
  const [aiSuggestions, setAiSuggestions] = useState<Record<string, SuggestionDTO>>({});

  // Active editing section
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editorContent, setEditorContent] = useState('');
  const [currentLockToken, setCurrentLockToken] = useState<string | null>(null);
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);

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
  const [fontSize, setFontSize] = useState('14pt');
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

  const autosaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const heartbeatTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isCheckingServerRef = useRef(false);
  const notifiedServerVersionRef = useRef<Record<string, number>>({});
  const highlightTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const docYjsClientRef = useRef<DocumentYjsClient | null>(null);
  const [activeYdoc, setActiveYdoc] = useState<Y.Doc | null>(null);
  const [shouldSeedYdoc, setShouldSeedYdoc] = useState(false);
  const [peerPresenceMap, setPeerPresenceMap] = useState<Record<string, { name: string; sectionId: string | null }>>({});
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
    if (task.workflow_state !== 'V1_DRAFTING') {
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
    async (newKind: 'DU_THAO' | 'TO_TRINH' | 'BANG_GIAI_TRINH') => {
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

  // Kiểm tra trạng thái có thay đổi chưa lưu
  const currentEditingSection = sections.find((s) => s.id === editingSectionId);
  const isDirty = Boolean(
    (isOutlineStage &&
      canEditOutline &&
      (outlineDraftHtml !== (task?.outline_content || '') ||
        orientationDraftText !== (task?.orientation_text || ''))) ||
      (editingSectionId &&
        currentEditingSection &&
        editorContent !== (currentEditingSection.content_html || ''))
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
      // Phím tắt lưu Ctrl+S
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (isOutlineStage && canEditOutline) {
          handleSaveOutlineDraft();
        } else if (isSectionSetupStage && canEditSectionSetup) {
          handleSaveSectionSetup();
        } else if (editingSectionId) {
          handleSaveContent(editingSectionId, false);
        }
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
  }, [activeRightTab, selectedDiffItem, isHistoryModalOpen, isUnsavedModalOpen, draftComment, selectionBubble, isDirty, editingSectionId, editorContent]);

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
    const docKind = kind === 'BANG_GIAI_TRINH' ? 'DU_THAO' : kind;
    try {
      setLoadingSections(true);
      const data = await sectionsApi.list(task.id, docKind, version);
      setSections(data);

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
      setActiveYdoc(null);
      setShouldSeedYdoc(false);
      setPeerPresenceMap({});
      return;
    }

    let cancelled = false;
    const client = new DocumentYjsClient({
      docId: activeDocId,
      onInitialized: (meta) => {
        if (cancelled) return;
        const currEditId = syncStateRef.current.editingSectionId;
        if (currEditId) {
          const secMeta = meta[currEditId];
          setActiveYdoc(client.getOrCreateSectionDoc(currEditId, secMeta?.draftVer ?? 1));
          setShouldSeedYdoc(!secMeta?.hasYjsState);
        }
        setSections((prev) =>
          prev.map((s) => (meta[s.id] ? { ...s, version_no: meta[s.id].draftVer } : s))
        );
      },
      onDraftVersionChange: (secId, newVer) => {
        if (cancelled) return;
        setSections((prev) => prev.map((s) => (s.id === secId ? { ...s, version_no: newVer } : s)));
      },
      onRemoteSectionUpdate: (evt) => {
        if (cancelled) return;
        // Cập nhật trực tiếp lên trang giấy cho cả người đang ở đề mục khác
        setSections((prev) =>
          prev.map((s) =>
            s.id === evt.sectionId
              ? {
                  ...s,
                  version_no: evt.draftVer,
                  content_html: evt.contentHtml || s.content_html,
                  updated_at: evt.updatedAt || s.updated_at,
                }
              : s
          )
        );
        if (syncStateRef.current.editingSectionId !== evt.sectionId) {
          setRecentlyUpdatedSectionIds((prev) => ({ ...prev, [evt.sectionId]: true }));
          if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
          highlightTimeoutRef.current = setTimeout(() => {
            setRecentlyUpdatedSectionIds({});
          }, 3500);
        }
      },
      onPeerPresence: (evt) => {
        if (cancelled) return;
        setPeerPresenceMap((prev) => {
          const next = { ...prev };
          if (!evt.sectionId) {
            delete next[evt.actorId];
          } else {
            next[evt.actorId] = { name: evt.actorName, sectionId: evt.sectionId };
          }
          return next;
        });
      },
    });
    docYjsClientRef.current = client;

    return () => {
      cancelled = true;
      client.destroy();
      if (docYjsClientRef.current === client) {
        docYjsClientRef.current = null;
      }
    };
  }, [activeDocId]);

  // Chuyển Y.Doc đang gắn vào Tiptap khi đổi đề mục đang biên tập + phát hiện diện cho đồng nghiệp
  useEffect(() => {
    const client = docYjsClientRef.current;
    if (!editingSectionId || !client) {
      setActiveYdoc(null);
      setShouldSeedYdoc(false);
      client?.announcePresence(null);
      return;
    }

    const targetSec = syncStateRef.current.sections.find((s) => s.id === editingSectionId);
    const ydoc = client.getOrCreateSectionDoc(editingSectionId, targetSec?.version_no ?? 1);
    setActiveYdoc(ydoc);
    setShouldSeedYdoc(client.isReady() && !client.hasRemoteYjsState(editingSectionId));
    client.setLatestSectionHtml(editingSectionId, targetSec?.content_html || '');
    client.announcePresence(editingSectionId);
  }, [editingSectionId, activeDocId]);

  // Bắt đầu sửa đề mục (Google Docs mode: bỏ khóa mềm chặn người thứ 2, ai có quyền EDIT đều gõ chung real-time)
  const handleStartEdit = async (sec: SectionDTO) => {
    if (!sec.can_edit) return;
    if (editingSectionId === sec.id) return;

    // Đẩy nốt delta CRDT còn chờ của đề mục trước khi chuyển sang đề mục mới
    if (editingSectionId && docYjsClientRef.current) {
      await docYjsClientRef.current.flushSection(editingSectionId, false, editorContent);
    }

    setPendingSectionUpdates((prev) => {
      if (!prev[sec.id]) return prev;
      const next = { ...prev };
      delete next[sec.id];
      return next;
    });
    setEditingSectionId(sec.id);
    setEditorContent(sec.content_html || '');
  };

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
    if (!task?.id || isOutlineStage || isSectionSetupStage || kind === 'BANG_GIAI_TRINH') {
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
            if (
              serverSec.version_no > localSec.version_no ||
              serverSec.content_html !== localSec.content_html
            ) {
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

  // Google Docs Text Selection Listener
  const handleMouseUp = () => {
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

  // Trợ lý AI phân tích và sinh gợi ý tiếp thu
  const handleGetAiSuggestion = async (commentId: string) => {
    try {
      setAiLoadingCommentId(commentId);
      const sug = await copilotApi.generateSuggestion(commentId);
      setAiSuggestions((prev) => ({ ...prev, [commentId]: sug }));
    } catch (err: any) {
      alert(err.message || 'Lỗi tạo gợi ý từ Trợ lý AI');
    } finally {
      setAiLoadingCommentId(null);
    }
  };

  // Xử lý click vào văn bản (thoát box soạn thảo nếu click ra ngoài box đề mục)
  const handleDocumentClick = (e: React.MouseEvent) => {
    // Nếu click ra ngoài bất kỳ box section nào
    const clickedSection = (e.target as HTMLElement).closest('[data-section-id]');
    if (!clickedSection && editingSectionId) {
      if (docYjsClientRef.current) {
        void docYjsClientRef.current.flushSection(editingSectionId, false, editorContent);
      }
      setEditingSectionId(null);
      setActiveEditor(null);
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

  // Xuất file Word
  const handleExportDocx = () => {
    alert(`Đang xuất tệp Word (.docx) chuẩn thể thức cho ${task?.task_code}.`);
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

    if (actionCode === 'SUBMIT_OUTLINE' && canEditOutline) {
      const ok = await handleSaveOutlineDraft();
      if (!ok) return;
    } else if (actionCode === 'START_DRAFTING' && isSectionSetupStage && canEditSectionSetup) {
      const ok = await handleSaveSectionSetup();
      if (!ok) return;
    } else if (editingSectionId && isDirty) {
      const ok = await handleSaveContent(editingSectionId, true);
      if (!ok) return;
    }

    if (actionCode === 'SUBMIT_V2') {
      const pendingFbCount = feedbackItems.filter((f) => f.resolution === 'PENDING').length;
      const openCmtCount = comments.filter((c) => c.status === 'OPEN').length;
      if (pendingFbCount > 0 || (feedbackItems.length === 0 && openCmtCount > 0)) {
        showToast(
          `Còn ${pendingFbCount || openCmtCount} ý kiến góp ý chưa được tiếp thu hoặc giải trình. Vui lòng hoàn tất trên Bảng tiếp thu - giải trình trước khi trình Lãnh đạo!`,
          'error'
        );
        setKind('BANG_GIAI_TRINH');
        return;
      }
    }

    requestAction(actionCode);
  };

  // Toggle Tab trên thanh Rail
  const toggleRightTab = (tab: RightRailTab) => {
    setActiveRightTab((prev) => (prev === tab ? null : tab));
  };

  if (!task) return null;

  const canComment =
    task.allowed_actions.includes('COMMENT') ||
    task.workflow_state === 'FEEDBACK_COLLECTED' ||
    task.my_task_role === 'REVIEWER';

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
      handleSaveContent(editingSectionId, false);
    }
  };

  const totalFeedbackCount = feedbackItems.length || comments.length;
  const resolvedFeedbackCount =
    feedbackItems.length > 0
      ? feedbackItems.filter((f) => f.resolution !== 'PENDING').length
      : comments.filter((c) => c.status === 'RESOLVED').length;
  const isFinalReviewStage =
    task.workflow_state === 'V2_REVISING' || task.workflow_state === 'V2_FINALIZED';

  return (
    <div className="font-sans fixed inset-0 z-50 bg-[#eef2f6] flex flex-col overflow-hidden select-none">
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
            : isSectionSetupStage
              ? 'Lưu cấu trúc đề mục & phân công (Ctrl+S)'
              : 'Lưu nội dung đề mục (Ctrl+S)'
        }
        isSaving={isSaving || savingOutlineOrSetup}
        onSaveContent={handleSaveContent}
        kind={kind}
        setKind={handleSwitchKind}
        onExportDocx={handleExportDocx}
      />

      {/* 2.5. THANH KIỂM TRA BỘ HỒ SƠ CUỐI TRƯỚC KHI TRÌNH LÃNH ĐẠO / PHÊ DUYỆT ĐÓNG GÓI (PHASE CUỐI V2_REVISING) */}
      {isFinalReviewStage && (
        <div className="bg-blue-50/90 border-b border-blue-200 px-4 py-1.5 flex items-center justify-between gap-3 shrink-0 z-20 print-hide">
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <span className="font-bold text-blue-950 whitespace-nowrap">
              {task.pending_gate === 'READY_TO_SIGN'
                ? 'Kiểm tra bộ hồ sơ trình Lãnh đạo phê duyệt:'
                : task.workflow_state === 'V2_FINALIZED'
                  ? 'Bộ hồ sơ hoàn thiện đã đóng gói:'
                  : 'Kiểm tra lần cuối bộ hồ sơ trước khi trình Lãnh đạo:'}
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <button
                type="button"
                onClick={() => handleSwitchKind('DU_THAO')}
                className={clsx(
                  'px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 border transition cursor-pointer whitespace-nowrap',
                  kind === 'DU_THAO'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50'
                )}
              >
                <FileText className="w-3 h-3" />
                <span>1. Dự thảo hoàn thiện</span>
                <CheckCircle2 className="w-3 h-3 text-emerald-500 ml-0.5" />
              </button>

              <button
                type="button"
                onClick={() => handleSwitchKind('TO_TRINH')}
                className={clsx(
                  'px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 border transition cursor-pointer whitespace-nowrap',
                  kind === 'TO_TRINH'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50'
                )}
              >
                <FileText className="w-3 h-3" />
                <span>2. Tờ trình kèm theo</span>
                <CheckCircle2 className="w-3 h-3 text-emerald-500 ml-0.5" />
              </button>

              <button
                type="button"
                onClick={() => handleSwitchKind('BANG_GIAI_TRINH')}
                className={clsx(
                  'px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 border transition cursor-pointer whitespace-nowrap',
                  kind === 'BANG_GIAI_TRINH'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50'
                )}
              >
                <TableProperties className="w-3 h-3" />
                <span>
                  3. Bảng tiếp thu - giải trình ({resolvedFeedbackCount}/{totalFeedbackCount})
                </span>
                {resolvedFeedbackCount >= totalFeedbackCount ? (
                  <CheckCircle2 className="w-3 h-3 text-emerald-500 ml-0.5" />
                ) : (
                  <AlertCircle className="w-3 h-3 text-amber-500 ml-0.5" />
                )}
              </button>
            </div>
          </div>

          <span className="hidden lg:inline text-[11px] text-blue-800 italic truncate">
            {resolvedFeedbackCount >= totalFeedbackCount
              ? 'Đã hoàn tất 100% tiếp thu, giải trình ý kiến góp ý'
              : `Còn ${totalFeedbackCount - resolvedFeedbackCount} ý kiến cần hoàn tất giải trình`}
          </span>
        </div>
      )}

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
          documentTypeLabel={getDocumentTypeLabel(task.document_type)}
          workflowState={task.workflow_state}
          feedbackTotalCount={totalFeedbackCount}
          feedbackResolvedCount={resolvedFeedbackCount}
          canManageSections={canEditSectionSetup}
          isManagingSections={isManagingSections}
          onToggleManageSections={() => setIsManagingSections((prev) => !prev)}
          onScrollToSection={(secId) => {
            if (kind === 'BANG_GIAI_TRINH') {
              handleSwitchKind('DU_THAO').then(() => {
                setTimeout(() => scrollToSection(secId), 100);
              });
            } else {
              scrollToSection(secId);
            }
          }}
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
            onOpenMembersDrawer={() => setActiveRightTab('members')}
            saving={savingOutlineOrSetup}
            canEditSetup={canEditSectionSetup}
          />
        ) : kind === 'BANG_GIAI_TRINH' ? (
          <FeedbackMatrixWorkspace
            task={task}
            feedbackItems={feedbackItems}
            sections={sections}
            loading={loadingFeedback}
            onUpdateItem={handleUpdateFeedbackItem}
            onJumpToSectionAndComment={(secId, commentId) => {
              handleSwitchKind('DU_THAO').then(() => {
                if (commentId) {
                  setActiveRightTab('comments');
                  setActiveCommentId(commentId);
                }
                setTimeout(() => scrollToSection(secId), 120);
              });
            }}
          />
        ) : (
          <DocumentCanvas
            task={task}
            kind={kind}
            sections={sections}
            loadingSections={loadingSections}
            editingSectionId={editingSectionId}
            editorContent={editorContent}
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
            onMouseUp={handleMouseUp}
            onDocumentClick={handleDocumentClick}
            onSectionClick={handleSectionClick}
            onContentChange={handleContentChange}
            onEditorReady={setActiveEditor}
            activeYdoc={activeYdoc}
            shouldSeedYdoc={shouldSeedYdoc}
            livePeersBySection={Object.values(peerPresenceMap).reduce<Record<string, string[]>>((acc, p) => {
              if (p.sectionId) {
                acc[p.sectionId] = acc[p.sectionId] ? [...acc[p.sectionId], p.name] : [p.name];
              }
              return acc;
            }, {})}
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
          aiLoadingCommentId={aiLoadingCommentId}
          aiSuggestions={aiSuggestions}
          onScrollToSection={scrollToSection}
          onDraftCommentChange={setDraftComment}
          onSaveDraftComment={handleSaveDraftComment}
          onCommentCardClick={handleCommentCardClick}
          onResolveComment={handleResolveComment}
          onReplyComment={handleReplyComment}
          onOpenFeedbackMatrix={() => handleSwitchKind('BANG_GIAI_TRINH')}
          onGetAiSuggestion={handleGetAiSuggestion}
          onPreviewAttachment={setPreviewAttachment}
          onReferenceAdded={reload}
        />

        <RightActionRail
          activeRightTab={activeRightTab}
          isHistoryModalOpen={isHistoryModalOpen}
          memberCount={task.members.length}
          commentCount={comments.length}
          onToggleTab={toggleRightTab}
          onOpenHistoryModal={() => setIsHistoryModalOpen(true)}
        />
      </div>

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
