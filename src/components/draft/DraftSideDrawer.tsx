'use client';

import React, { useState, useEffect } from 'react';
import { TaskDetailDTO, SectionDTO, CommentDTO, SuggestionDTO, UserDTO, TaskRole } from '@/lib/types';
import { RightRailTab, DraftCommentState } from './types';
import { Button } from '@/components/ui/Button';
import { tasksApi, usersApi } from '@/lib/api';
import { getTaskRoleLabel, getResolutionLabel } from '@/lib/constants';
import {
  BookOpen,
  Users,
  Paperclip,
  MessageSquare,
  X,
  ChevronRight,
  Send,
  Sparkles,
  Check,
  Eye,
  Download,
  FileText,
  Plus,
  Trash2,
  CornerDownRight,
  TableProperties,
} from 'lucide-react';
import clsx from 'clsx';

interface DraftSideDrawerProps {
  activeRightTab: RightRailTab;
  onClose: () => void;
  task: TaskDetailDTO;
  sections: SectionDTO[];
  comments: CommentDTO[];
  editingSectionId: string | null;
  activeCommentId: string | null;
  draftComment: DraftCommentState | null;
  canComment: boolean;
  aiLoadingCommentId: string | null;
  aiSuggestions: Record<string, SuggestionDTO>;
  onScrollToSection: (secId: string) => void;
  onDraftCommentChange: (comment: DraftCommentState | null) => void;
  onSaveDraftComment: () => void;
  onCommentCardClick: (c: CommentDTO) => void;
  onResolveComment: (
    commentId: string,
    resolution?: 'ACCEPTED' | 'PARTIAL' | 'EXPLAINED',
    explanation?: string
  ) => Promise<void> | void;
  onReplyComment?: (parentComment: CommentDTO, content: string) => Promise<void> | void;
  onOpenFeedbackMatrix?: () => void;
  onGetAiSuggestion: (commentId: string) => void;
  onPreviewAttachment?: (att: any) => void;
  onReferenceAdded?: () => void;
}

export const DraftSideDrawer: React.FC<DraftSideDrawerProps> = ({
  activeRightTab,
  onClose,
  task,
  sections,
  comments,
  editingSectionId,
  activeCommentId,
  draftComment,
  canComment,
  aiLoadingCommentId,
  aiSuggestions,
  onScrollToSection,
  onDraftCommentChange,
  onSaveDraftComment,
  onCommentCardClick,
  onResolveComment,
  onReplyComment,
  onOpenFeedbackMatrix,
  onGetAiSuggestion,
  onPreviewAttachment,
  onReferenceAdded,
}) => {
  const [uploadingRef, setUploadingRef] = useState(false);
  const [allUsers, setAllUsers] = useState<UserDTO[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedRole, setSelectedRole] = useState<TaskRole>('SECTION_AUTHOR');
  const [memberSaving, setMemberSaving] = useState(false);

  // Thread reply & resolve states
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [replySubmittingId, setReplySubmittingId] = useState<string | null>(null);
  const [resolvingCommentId, setResolvingCommentId] = useState<string | null>(null);
  const [resolveType, setResolveType] = useState<'ACCEPTED' | 'PARTIAL' | 'EXPLAINED'>('ACCEPTED');
  const [resolveExplanation, setResolveExplanation] = useState<string>('');
  const [resolveSavingId, setResolveSavingId] = useState<string | null>(null);

  const canManageMembers = task.allowed_actions.includes('MANAGE_MEMBERS');

  useEffect(() => {
    if (activeRightTab === 'members' && canManageMembers && allUsers.length === 0) {
      usersApi
        .list()
        .then((list) => setAllUsers(list))
        .catch(() => {});
    }
  }, [activeRightTab, canManageMembers, allUsers.length]);

  const availableUsersToAdd = allUsers.filter(
    (u) =>
      u.system_role !== 'ADMIN' &&
      u.id !== task.leader.id &&
      !task.members.some((m) => m.user.id === u.id)
  );

  const handleAddMember = async () => {
    if (!selectedUserId) return;
    try {
      setMemberSaving(true);
      await tasksApi.addMember(task.id, {
        user_id: selectedUserId,
        task_role: selectedRole,
      });
      setSelectedUserId('');
      if (onReferenceAdded) onReferenceAdded();
    } catch (err: any) {
      alert(err.message || 'Lỗi thêm thành viên vào Tổ soạn thảo');
    } finally {
      setMemberSaving(false);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!confirm('Xác nhận loại bỏ thành viên này khỏi Tổ soạn thảo?')) return;
    try {
      setMemberSaving(true);
      await tasksApi.removeMember(task.id, userId);
      if (onReferenceAdded) onReferenceAdded();
    } catch (err: any) {
      alert(err.message || 'Lỗi xóa thành viên khỏi Tổ soạn thảo');
    } finally {
      setMemberSaving(false);
    }
  };

  const handleAddAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    try {
      setUploadingRef(true);
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        await tasksApi.addReference(task.id, {
          title: file.name.replace(/\.[^/.]+$/, ''),
          doc_number: 'Tài liệu liên quan',
          ref_type: 'DIRECTIVE',
          file_name: file.name,
          file_url: `/attachments/${file.name}`,
        });
      }
      if (onReferenceAdded) onReferenceAdded();
    } catch (err: any) {
      alert(err.message || 'Lỗi đính kèm tệp');
    } finally {
      setUploadingRef(false);
      e.target.value = '';
    }
  };

  const handleDeleteAttachment = async (refId: string) => {
    if (!confirm('Bạn có chắc chắn muốn xóa tài liệu liên quan này?')) return;
    try {
      await tasksApi.deleteReference(task.id, refId);
      if (onReferenceAdded) onReferenceAdded();
    } catch (err: any) {
      alert(err.message || 'Lỗi xóa tệp');
    }
  };

  if (!activeRightTab) return null;

  return (
    <aside className="w-96 bg-white border-l border-slate-200 shadow-xl flex flex-col z-30 shrink-0 h-full animate-in slide-in-from-right duration-150">
      {/* Header Drawer */}
      <div className="p-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
        <span className="font-bold text-xs text-slate-800 flex items-center gap-2">
          {activeRightTab === 'outline' && <BookOpen className="w-4 h-4 text-blue-700" />}
          {activeRightTab === 'members' && <Users className="w-4 h-4 text-blue-700" />}
          {activeRightTab === 'attachments' && <Paperclip className="w-4 h-4 text-blue-700" />}
          {activeRightTab === 'comments' && <MessageSquare className="w-4 h-4 text-blue-700" />}

          <span>
            {activeRightTab === 'outline' && 'Mục lục văn bản'}
            {activeRightTab === 'members' && `Nhân sự tham gia (${task.members.length})`}
            {activeRightTab === 'attachments' && 'Tài liệu liên quan & Chỉ đạo'}
            {activeRightTab === 'comments' && `Góp ý phản biện neo ngữ cảnh (${comments.length})`}
          </span>
        </span>

        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200"
          title="Đóng ngăn"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Nội dung Drawer */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {/* TAB 1: MỤC LỤC */}
        {activeRightTab === 'outline' && (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-500 mb-2">
              Nhấn vào đề mục để cuộn nhanh đến vị trí:
            </p>
            {sections.map((sec, idx) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => onScrollToSection(sec.id)}
                className={clsx(
                  'w-full text-left p-2.5 rounded-lg border transition flex items-start justify-between gap-2',
                  editingSectionId === sec.id
                    ? 'border-blue-500 bg-blue-50 text-blue-900 font-semibold'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                )}
              >
                <div className="truncate">
                  <span className="font-mono text-slate-500 mr-1.5">#{idx + 1}</span>
                  <span>{sec.title}</span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              </button>
            ))}
          </div>
        )}

        {/* TAB 2: NHÂN SỰ */}
        {activeRightTab === 'members' && (
          <div className="space-y-4">
            {canManageMembers && (
              <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/50 space-y-2.5">
                <p className="text-xs font-bold text-slate-800">
                  Phân công thêm thành viên phối hợp
                </p>
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="">-- Chọn cán bộ tham gia --</option>
                  {availableUsersToAdd.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({u.department?.name || u.position_title})
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedRole}
                    onChange={(e) => setSelectedRole(e.target.value as TaskRole)}
                    className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="SECTION_AUTHOR">Chuyên viên biên soạn</option>
                    <option value="COLLABORATOR">Chuyên viên phối hợp</option>
                    <option value="REVIEWER">Cán bộ góp ý phản biện</option>
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    disabled={!selectedUserId || memberSaving}
                    loading={memberSaving}
                    onClick={handleAddMember}
                    className="text-xs px-3 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Thêm
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              {/* Lãnh đạo phụ trách */}
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900">{task.leader.full_name}</p>
                  <p className="text-[11px] text-slate-500">{task.leader.department_name}</p>
                </div>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-100 text-amber-900 shrink-0">
                  {getTaskRoleLabel('LEADER')}
                </span>
              </div>

              {task.members.map((m) => {
                const isProtected = m.task_role === 'LEAD_AUTHOR' || m.task_role === 'LEADER';
                return (
                  <div
                    key={m.user.id}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{m.user.full_name}</p>
                      <p className="text-[11px] text-slate-500 truncate">{m.user.department_name}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-100 text-blue-800">
                        {getTaskRoleLabel(m.task_role)}
                      </span>
                      {canManageMembers && !isProtected && (
                        <button
                          type="button"
                          disabled={memberSaving}
                          onClick={() => handleRemoveMember(m.user.id)}
                          className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition"
                          title="Xóa thành viên khỏi Tổ soạn thảo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: TÀI LIỆU LIÊN QUAN */}
        {activeRightTab === 'attachments' && (
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                  Tài liệu liên quan đính kèm ({task.references && task.references.length > 0 ? task.references.length : task.assignment_ref ? 1 : 0})
                </p>
                <label className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100/80 rounded-md border border-blue-200 cursor-pointer transition shadow-2xs">
                  <Plus className="w-3.5 h-3.5" />
                  <span>{uploadingRef ? 'Đang thêm...' : 'Đính kèm thêm'}</span>
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    accept=".pdf,.doc,.docx"
                    disabled={uploadingRef}
                    onChange={handleAddAttachment}
                  />
                </label>
              </div>

              {/* Danh sách tệp đính kèm */}
              <div className="space-y-2.5">
                {task.references && task.references.length > 0 ? (
                  task.references.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl border border-blue-200/80 bg-blue-50/40 hover:bg-blue-50 transition flex items-start justify-between gap-3 shadow-2xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 mt-0.5">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 leading-snug line-clamp-2" title={r.title}>
                            {r.title}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Số: {r.doc_number || 'Tài liệu liên quan'} • {r.created_at || 'Mới cập nhật'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewAttachment &&
                            onPreviewAttachment({
                              title: r.title,
                              doc_number: r.doc_number,
                              file_url: r.file_url || undefined,
                              orientation_text: task.orientation_text || undefined,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 bg-white hover:bg-blue-100/80 rounded-md border border-blue-300 transition shadow-2xs cursor-pointer"
                          title="Mở xem toàn văn tài liệu liên quan"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Mở xem</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAttachment(r.id)}
                          className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition"
                          title="Xóa tài liệu này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                ) : task.assignment_ref ? (
                  <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/50 hover:bg-blue-50 transition flex items-start justify-between gap-3 shadow-2xs">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-red-100 text-red-700 flex items-center justify-center shrink-0 mt-0.5">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                          {task.assignment_ref}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          PDF • Văn bản giao việc / tài liệu liên quan
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onPreviewAttachment &&
                          onPreviewAttachment({
                            title: `Văn bản giao việc: ${task.assignment_ref || 'Chỉ đạo'}`,
                            doc_number: task.assignment_ref ? task.assignment_ref.split(' ')[0] : 'Tài liệu liên quan',
                            orientation_text: task.orientation_text || undefined,
                            file_url: `/attachments/${task.id}_van_ban_giao_viec.pdf`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-white hover:bg-blue-100/80 rounded-md border border-blue-300 transition shadow-2xs cursor-pointer"
                        title="Mở xem toàn văn tài liệu liên quan"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Mở xem</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 text-center border border-dashed border-slate-300 rounded-xl bg-slate-50 text-slate-500">
                    <Paperclip className="w-5 h-5 mx-auto mb-1 text-slate-400" />
                    <p className="text-xs">Chưa có tài liệu liên quan đính kèm</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Nhấn &quot;Đính kèm thêm&quot; ở trên để tải tệp</p>
                  </div>
                )}
              </div>
            </div>

            {/* Định hướng chỉ đạo của Lãnh đạo */}
            <div className="pt-3 border-t border-slate-200">
              <p className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-1.5">
                Định hướng chỉ đạo của Lãnh đạo
              </p>
              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-950 whitespace-pre-wrap leading-relaxed shadow-2xs">
                {task.orientation_text || 'Chưa có ghi chú định hướng.'}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: GÓP Ý PHẢN BIỆN NEO NGỮ CẢNH */}
        {activeRightTab === 'comments' && (
          <div className="space-y-4">
            {/* Hộp tạo góp ý mới khi bôi đen văn bản */}
            {draftComment ? (
              <div className="p-3.5 rounded-xl border-2 border-blue-500 bg-white shadow-lg space-y-3 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-blue-900 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-blue-700" />
                    Thêm góp ý neo câu chữ
                  </span>
                  <button
                    type="button"
                    onClick={() => onDraftCommentChange(null)}
                    className="text-slate-400 hover:text-slate-600 p-0.5 rounded transition"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="border-l-2 border-amber-500 bg-amber-50/70 p-2.5 rounded text-xs italic text-slate-800 font-serif leading-relaxed">
                  <span className="font-semibold text-amber-800 not-italic mr-1 text-[11px] block font-sans">
                    Đoạn văn trích dẫn neo:
                  </span>
                  “{draftComment.anchorText}”
                </div>

                <textarea
                  rows={3}
                  autoFocus
                  value={draftComment.content}
                  onChange={(e) =>
                    onDraftCommentChange({ ...draftComment, content: e.target.value })
                  }
                  placeholder="Nhập ý kiến phản biện, đề xuất sửa đổi hoặc căn cứ thay thế..."
                  className="w-full p-2.5 border border-slate-300 rounded-lg text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 transition"
                />

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onDraftCommentChange(null)}
                    className="px-3 py-1 rounded text-xs text-slate-600 hover:bg-slate-100 font-medium"
                  >
                    Hủy
                  </button>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    disabled={!draftComment.content.trim()}
                    onClick={onSaveDraftComment}
                    className="text-xs py-1 px-3.5 bg-blue-700 hover:bg-blue-800 shadow-xs"
                  >
                    <Send className="w-3 h-3 mr-1" /> Gửi góp ý
                  </Button>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg border border-dashed border-amber-300 bg-amber-50/50 text-slate-700 space-y-2">
                <p className="text-[11px] leading-relaxed">
                  💡 <strong>Cách góp ý:</strong> Dùng chuột bôi đen trực tiếp bất kỳ đoạn câu chữ nào trong văn bản rồi bấm nút <strong>&quot;Thêm góp ý&quot;</strong> nổi lên.
                </p>
                {canComment && (
                  <button
                    type="button"
                    onClick={() => {
                      const firstSec = sections[0];
                      if (firstSec) {
                        onDraftCommentChange({
                          sectionId: firstSec.id,
                          anchorText: firstSec.title,
                          content: '',
                        });
                      }
                    }}
                    className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 flex items-center gap-1"
                  >
                    <span>+ Hoặc thêm góp ý chung cho đề mục</span>
                  </button>
                )}
              </div>
            )}

            {/* Lối mở nhanh Bảng tổng hợp tiếp thu - giải trình */}
            {onOpenFeedbackMatrix && comments.length > 0 && (
              <div className="p-2.5 rounded-xl bg-blue-50/80 border border-blue-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-blue-950">
                    Bảng tiếp thu - giải trình tự động
                  </p>
                  <p className="text-[10px] text-blue-700">
                    Đã chốt {comments.filter((c) => c.status === 'RESOLVED').length}/{comments.length} ý kiến góp ý
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenFeedbackMatrix}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 shadow-2xs transition cursor-pointer"
                >
                  <TableProperties className="w-3.5 h-3.5" />
                  <span>Mở bảng</span>
                </button>
              </div>
            )}

            {/* Danh sách thẻ góp ý phản biện neo ngữ cảnh (Thread Comment) */}
            <div className="space-y-3">
              {comments.length === 0 ? (
                <div className="text-center py-10 text-slate-400 space-y-1">
                  <MessageSquare className="w-6 h-6 mx-auto text-slate-300" />
                  <p>Chưa có ý kiến phản biện nào.</p>
                </div>
              ) : (
                comments.map((c) => {
                  const isResolved = c.status === 'RESOLVED';
                  const isSelected = activeCommentId === c.id;
                  const canUserResolve =
                    Boolean(c.can_resolve) ||
                    task.my_task_role === 'LEAD_AUTHOR' ||
                    task.my_task_role === 'LEADER';
                  const isResolvingThis = resolvingCommentId === c.id;
                  const currentReplyDraft = replyTexts[c.id] || '';

                  // Tự động gợi ý nội dung giải trình từ reply cuối cùng trong thread hoặc gợi ý AI
                  const getAutoExplanation = (comment: CommentDTO): string => {
                    if (replyTexts[comment.id]?.trim()) {
                      return replyTexts[comment.id].trim();
                    }
                    if (comment.explanation?.trim()) {
                      return comment.explanation.trim();
                    }
                    if (comment.replies && comment.replies.length > 0) {
                      const nonAuthorReplies = comment.replies.filter(
                        (r) => r.author.id !== comment.author.id && r.content?.trim()
                      );
                      if (nonAuthorReplies.length > 0) {
                        return nonAuthorReplies[nonAuthorReplies.length - 1].content.trim();
                      }
                      return comment.replies[comment.replies.length - 1].content.trim();
                    }
                    if (aiSuggestions[comment.id]?.justification) {
                      return aiSuggestions[comment.id].justification;
                    }
                    return '';
                  };

                  return (
                    <div
                      key={c.id}
                      id={`comment-card-${c.id}`}
                      onClick={() => onCommentCardClick(c)}
                      className={clsx(
                        'p-3.5 rounded-xl border bg-white space-y-2.5 transition shadow-2xs cursor-pointer',
                        isSelected
                          ? 'border-blue-500 ring-2 ring-blue-100 shadow-xs'
                          : 'border-slate-200 hover:border-slate-300'
                      )}
                    >
                      {/* Header tác giả & Trạng thái */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-800 font-bold text-[10px] flex items-center justify-center shrink-0">
                            {c.author.full_name?.substring(0, 1) || 'C'}
                          </div>
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900 block text-xs truncate">
                              {c.author.full_name}
                            </span>
                            <span className="text-[10px] text-slate-400 block truncate">
                              {c.author.department_name ? `${c.author.department_name} • ` : ''}
                              {new Date(c.created_at).toLocaleTimeString('vi-VN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>

                        <span
                          className={clsx(
                            'px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 border',
                            isResolved
                              ? c.resolution === 'EXPLAINED'
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : c.resolution === 'PARTIAL'
                                  ? 'bg-sky-50 text-sky-800 border-sky-200'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          )}
                        >
                          {isResolved
                            ? getResolutionLabel(c.resolution || 'ACCEPTED')
                            : 'Chờ xử lý'}
                        </span>
                      </div>

                      {/* Tên đề mục */}
                      {c.section_title && (
                        <div className="text-[10px] font-semibold text-blue-700 bg-blue-50/70 px-2 py-0.5 rounded inline-block max-w-full truncate">
                          {c.section_title}
                        </div>
                      )}

                      {/* Đoạn văn bản trích dẫn neo */}
                      {c.anchor_text && (
                        <div
                          className="border-l-2 border-amber-500 bg-amber-50/70 p-2 rounded text-xs italic text-slate-800 font-serif leading-relaxed"
                          title="Nhấp để cuộn tới đoạn này trong văn bản"
                        >
                          <span className="font-semibold text-amber-800 not-italic mr-1 text-[10px] block font-sans">
                            Đoạn trích neo:
                          </span>
                          “{c.anchor_text}”
                        </div>
                      )}

                      {/* Nội dung góp ý gốc */}
                      <p className="text-slate-800 text-xs leading-relaxed font-sans">
                        {c.content}
                      </p>

                      {/* Khối gợi ý AI Copilot nếu đã phân tích */}
                      {aiSuggestions[c.id] && (
                        <div className="p-2.5 rounded-lg bg-blue-50/80 border border-blue-200 space-y-1.5 text-xs animate-in fade-in duration-150">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-blue-900 flex items-center gap-1 text-[11px]">
                              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                              Gợi ý tiếp thu của AI
                            </span>
                            <span className="text-[10px] font-mono text-blue-700">
                              Độ tin cậy: {Math.round((aiSuggestions[c.id].confidence || 0.9) * 100)}%
                            </span>
                          </div>
                          <p className="text-slate-700 text-[11px] leading-relaxed">
                            <strong>Đề xuất câu chữ:</strong> {aiSuggestions[c.id].suggested_text}
                          </p>
                          <p className="text-slate-500 text-[10px] italic">
                            Lý do: {aiSuggestions[c.id].justification}
                          </p>
                        </div>
                      )}

                      {/* Luồng trao đổi (Thread Replies) chuẩn Google Docs */}
                      {c.replies && c.replies.length > 0 && (
                        <div className="pl-2.5 border-l-2 border-slate-200 space-y-2 pt-1">
                          {c.replies.map((rep) => (
                            <div
                              key={rep.id}
                              className="p-2 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-[11px] text-slate-800 flex items-center gap-1">
                                  <CornerDownRight className="w-3 h-3 text-slate-400" />
                                  {rep.author.full_name}
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {new Date(rep.created_at).toLocaleTimeString('vi-VN', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-700 leading-relaxed pl-4">
                                {rep.content}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Hiển thị kết quả giải trình đã đồng bộ vào bảng tiếp thu */}
                      {isResolved && c.explanation && !isResolvingThis && (
                        <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-1">
                          <span className="text-[10px] font-bold text-emerald-900 block">
                            ✓ Nội dung đã tự động ghi vào Bảng tiếp thu - giải trình:
                          </span>
                          <p className="text-[11px] text-emerald-950 leading-relaxed">
                            {c.explanation}
                          </p>
                        </div>
                      )}

                      {/* Ô nhập trả lời trong Thread (khi chưa mở form chốt Resolve) */}
                      {(canComment || canUserResolve) && !isResolvingThis && (
                        <div
                          className="flex items-center gap-1.5 pt-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            value={currentReplyDraft}
                            onChange={(e) =>
                              setReplyTexts((prev) => ({ ...prev, [c.id]: e.target.value }))
                            }
                            onKeyDown={async (e) => {
                              if (
                                e.key === 'Enter' &&
                                currentReplyDraft.trim() &&
                                onReplyComment &&
                                replySubmittingId !== c.id
                              ) {
                                e.preventDefault();
                                try {
                                  setReplySubmittingId(c.id);
                                  await onReplyComment(c, currentReplyDraft.trim());
                                  setReplyTexts((prev) => ({ ...prev, [c.id]: '' }));
                                } finally {
                                  setReplySubmittingId(null);
                                }
                              }
                            }}
                            placeholder="Trả lời hoặc nhập ý kiến giải trình tại đây..."
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[11px] text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                          {currentReplyDraft.trim() && onReplyComment && (
                            <button
                              type="button"
                              disabled={replySubmittingId === c.id}
                              onClick={async () => {
                                try {
                                  setReplySubmittingId(c.id);
                                  await onReplyComment(c, currentReplyDraft.trim());
                                  setReplyTexts((prev) => ({ ...prev, [c.id]: '' }));
                                } finally {
                                  setReplySubmittingId(null);
                                }
                              }}
                              className="p-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white shrink-0 transition"
                              title="Gửi trả lời trong luồng"
                            >
                              <Send className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}

                      {/* Khung chốt Tiếp thu / Giải trình tự động đồng bộ vào Bảng giải trình */}
                      {isResolvingThis && canUserResolve && (
                        <div
                          className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2.5 animate-in fade-in duration-150"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-blue-950">
                              Chốt phương án & Ghi vào Bảng giải trình
                            </span>
                            <button
                              type="button"
                              onClick={() => setResolvingCommentId(null)}
                              className="text-slate-400 hover:text-slate-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                { code: 'ACCEPTED', label: 'Tiếp thu sửa đổi' },
                                { code: 'PARTIAL', label: 'Tiếp thu một phần' },
                                { code: 'EXPLAINED', label: 'Giải trình giữ nguyên' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.code}
                                type="button"
                                onClick={() => setResolveType(opt.code)}
                                className={clsx(
                                  'py-1.5 px-1.5 rounded-md text-[10px] font-bold border text-center transition cursor-pointer',
                                  resolveType === opt.code
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                              Nội dung giải trình (tự động lấy từ phản hồi trên thread):
                            </label>
                            <textarea
                              rows={2}
                              value={resolveExplanation}
                              onChange={(e) => setResolveExplanation(e.target.value)}
                              placeholder="Nhập nội dung giải trình (hoặc để trống hệ thống sẽ tự lấy comment trả lời trên thread)..."
                              className="w-full p-2 rounded-lg border border-slate-300 bg-white text-[11px] text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-600"
                            />
                          </div>

                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setResolvingCommentId(null)}
                              className="px-2.5 py-1 rounded text-[11px] text-slate-600 hover:bg-slate-200/60 font-medium"
                            >
                              Hủy
                            </button>
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              loading={resolveSavingId === c.id}
                              disabled={resolveSavingId === c.id}
                              onClick={async () => {
                                try {
                                  setResolveSavingId(c.id);
                                  await onResolveComment(
                                    c.id,
                                    resolveType,
                                    resolveExplanation.trim() || undefined
                                  );
                                  setReplyTexts((prev) => ({ ...prev, [c.id]: '' }));
                                  setResolvingCommentId(null);
                                } finally {
                                  setResolveSavingId(null);
                                }
                              }}
                              className="text-[11px] py-1 px-3 bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                              <Check className="w-3 h-3 mr-1" />
                              Chốt & Ghi bảng
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* Các nút hành động: Gợi ý AI & Chốt tiếp thu/giải trình */}
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          disabled={aiLoadingCommentId === c.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            onGetAiSuggestion(c.id);
                          }}
                          className="text-[11px] text-blue-700 hover:text-blue-900 font-semibold flex items-center gap-1 hover:underline disabled:opacity-50"
                        >
                          <Sparkles className="w-3 h-3 text-blue-600" />
                          <span>
                            {aiLoadingCommentId === c.id ? 'AI đang phân tích...' : 'AI gợi ý tiếp thu'}
                          </span>
                        </button>

                        {canUserResolve && !isResolvingThis && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={(e) => {
                              e.stopPropagation();
                              setResolvingCommentId(c.id);
                              setResolveType(
                                (c.resolution as 'ACCEPTED' | 'PARTIAL' | 'EXPLAINED') &&
                                  c.resolution !== 'PENDING'
                                  ? (c.resolution as 'ACCEPTED' | 'PARTIAL' | 'EXPLAINED')
                                  : 'ACCEPTED'
                              );
                              setResolveExplanation(getAutoExplanation(c));
                            }}
                            className={clsx(
                              'text-[11px] py-0.5 px-2.5',
                              isResolved
                                ? 'text-slate-700 border-slate-300 hover:bg-slate-50'
                                : 'text-emerald-700 border-emerald-300 hover:bg-emerald-50'
                            )}
                          >
                            <Check className="w-3 h-3 mr-1 text-emerald-600" />
                            {isResolved ? 'Sửa giải trình' : 'Tiếp thu / Giải trình'}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
