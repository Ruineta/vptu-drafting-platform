'use client';

import React, { useState, useEffect } from 'react';
import { TaskDetailDTO, UserDTO } from '@/lib/types';
import { usersApi, tasksApi } from '@/lib/api';
import { TiptapSectionEditor } from '@/components/editor/TiptapSectionEditor';
import { getDocumentTypeLabel } from '@/lib/constants';
import { AlertCircle, Compass, FileText, Wand2, Users } from 'lucide-react';
import type { Editor } from '@tiptap/react';

const SAMPLE_OUTLINE_TEMPLATE =
  '<p><strong>I. Sự cần thiết và căn cứ ban hành</strong></p>' +
  '<p>Nêu bối cảnh thực tiễn, chủ trương, nghị quyết và văn bản chỉ đạo giao việc làm căn cứ xây dựng văn bản.</p>' +
  '<p><strong>II. Mục tiêu, yêu cầu trọng tâm</strong></p>' +
  '<p>Xác định mục tiêu tổng quát, các chỉ tiêu cụ thể và nguyên tắc triển khai thực hiện.</p>' +
  '<p><strong>III. Nội dung, nhiệm vụ và giải pháp chủ yếu</strong></p>' +
  '<p>Phân định rõ nhóm nhiệm vụ trọng tâm, lộ trình và giải pháp tổ chức thực hiện.</p>' +
  '<p><strong>IV. Tổ chức thực hiện</strong></p>' +
  '<p>Phân công trách nhiệm của các cơ quan, đơn vị chủ trì và đơn vị phối hợp.</p>';

interface OutlineAuthoringStageProps {
  task: TaskDetailDTO;
  canEditOutline: boolean;
  outlineHtml: string;
  orientationText: string;
  onOutlineChange: (html: string) => void;
  onOrientationChange: (text: string) => void;
  onEditorReady: (editor: Editor | null) => void;
  onMembersUpdated?: () => void;
}

export const OutlineAuthoringStage: React.FC<OutlineAuthoringStageProps> = ({
  task,
  canEditOutline,
  outlineHtml,
  orientationText,
  onOutlineChange,
  onOrientationChange,
  onEditorReady,
  onMembersUpdated,
}) => {
  const isWaitingReview = task.pending_gate === 'OUTLINE_REVIEW';
  const [staffUsers, setStaffUsers] = useState<UserDTO[]>([]);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  useEffect(() => {
    usersApi
      .list()
      .then((list) => {
        setStaffUsers(
          list.filter(
            (u) =>
              u.system_role === 'STAFF' &&
              u.department?.code !== 'SO_TAI_CHINH' &&
              u.id !== task.lead_author?.id &&
              u.id !== task.leader?.id
          )
        );
      })
      .catch(() => {});
  }, [task.lead_author?.id, task.leader?.id]);

  const currentMemberIds = new Set(
    task.members
      .filter((m) => m.task_role !== 'LEADER' && m.user.id !== task.lead_author?.id)
      .map((m) => m.user.id)
  );

  const handleToggleCoAuthor = async (userId: string, isCurrentlyMember: boolean) => {
    if (!canEditOutline || togglingUserId) return;
    try {
      setTogglingUserId(userId);
      if (isCurrentlyMember) {
        await tasksApi.removeMember(task.id, userId);
      } else {
        await tasksApi.addMember(task.id, { user_id: userId, task_role: 'SECTION_AUTHOR' });
      }
      if (onMembersUpdated) onMembersUpdated();
    } catch {
      // ignore
    } finally {
      setTogglingUserId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto flex flex-col items-center py-4 px-4 sm:px-8 bg-[#e8edf3] relative">
      <div
        id="doc-canvas"
        className="w-full max-w-[850px] bg-white shadow-xl min-h-[1060px] px-12 py-12 sm:px-16 sm:py-14 text-slate-900 font-serif border border-slate-200/90 mx-auto mb-12"
      >
        {/* Quốc hiệu & Tiêu ngữ */}
        <div className="grid grid-cols-2 text-xs font-serif mb-8 leading-tight">
          <div className="text-center space-y-0.5">
            <p className="font-bold uppercase tracking-wider text-[12px] text-slate-800">
              ĐẢNG BỘ THÀNH PHỐ HÀ NỘI
            </p>
            <div className="w-20 h-px bg-slate-400 mx-auto my-1" />
            <p className="text-[12px] text-slate-600">Đề cương dự thảo</p>
          </div>

          <div className="text-center space-y-0.5">
            <p className="font-bold uppercase tracking-wider text-[12px] text-slate-900">
              ĐẢNG CỘNG SẢN VIỆT NAM
            </p>
            <div className="w-28 h-px bg-slate-400 mx-auto my-1" />
            <p className="italic text-slate-600 mt-1 font-serif text-[12px]">
              Hà Nội, ngày {new Date().getDate()} tháng {new Date().getMonth() + 1} năm {new Date().getFullYear()}
            </p>
          </div>
        </div>

        {/* Tiêu đề văn bản */}
        <div className="text-center mb-8 pb-2">
          <p className="text-xs font-sans font-bold uppercase tracking-wider text-blue-700 mb-1">
            Đề cương {getDocumentTypeLabel(task.document_type)}
          </p>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 font-serif leading-relaxed max-w-2xl mx-auto">
            {task.title}
          </h1>
          <div className="w-24 h-0.5 bg-slate-800 mx-auto mt-3" />
        </div>

        {/* Cảnh báo nếu Lãnh đạo vừa trả lại đề cương yêu cầu sửa */}
        {task.gate_note && !isWaitingReview && (
          <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-3.5 font-sans text-sm text-amber-950 flex items-start gap-2.5 print-hide">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-xs uppercase tracking-wide text-amber-800">
                Ý kiến yêu cầu chỉnh sửa từ Lãnh đạo
              </p>
              <p className="mt-1 leading-relaxed">{task.gate_note}</p>
            </div>
          </div>
        )}

        {/* Khối 1: Định hướng chỉ đạo của Lãnh đạo */}
        <div className="mb-7 rounded-xl border border-slate-200 bg-slate-50/70 p-4 font-sans">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
            <Compass className="w-4 h-4 text-blue-700" />
            <span>Định hướng chỉ đạo của Lãnh đạo</span>
          </div>
          {canEditOutline ? (
            <textarea
              rows={3}
              value={orientationText}
              onChange={(e) => onOrientationChange(e.target.value)}
              placeholder="Ghi nhận yêu cầu định hướng, mục tiêu trọng tâm theo chỉ đạo của Lãnh đạo..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none leading-relaxed"
            />
          ) : (
            <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
              {orientationText?.trim() || 'Chưa có định hướng chỉ đạo ban đầu.'}
            </p>
          )}
        </div>

        {/* Khối 2: Dự kiến Tổ soạn thảo phối hợp (Trình Lãnh đạo phê duyệt cùng Đề cương) */}
        <div className="mb-7 rounded-xl border border-slate-200 bg-slate-50/70 p-4 font-sans">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-700">
              <Users className="w-4 h-4 text-blue-700" />
              <span>Nhân sự tham gia Tổ soạn thảo</span>
            </div>
            <span className="text-xs text-slate-500">
              Chủ trì: <strong className="text-slate-800">{task.lead_author?.full_name}</strong>
            </span>
          </div>

          {canEditOutline ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {staffUsers.map((u) => {
                const checked = currentMemberIds.has(u.id);
                return (
                  <label
                    key={u.id}
                    className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer transition text-sm ${
                      checked
                        ? 'border-blue-300 bg-blue-50/80 text-slate-900'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={togglingUserId === u.id}
                      onChange={() => handleToggleCoAuthor(u.id, checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{u.full_name}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {u.department?.name || u.position_title}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-900">
                {task.lead_author?.full_name} (Chuyên viên chủ trì)
              </span>
              {task.members
                .filter((m) => m.task_role !== 'LEADER' && m.user.id !== task.lead_author?.id)
                .map((m) => (
                  <span
                    key={m.user.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-white border border-slate-200 text-xs font-medium text-slate-800"
                  >
                    {m.user.full_name}
                    {m.user.department_name ? ` – ${m.user.department_name}` : ''}
                  </span>
                ))}
            </div>
          )}
        </div>

        {/* Khối 3: Nội dung Đề cương dự thảo chi tiết */}
        <div className="space-y-2">
          <div className="flex items-center justify-between font-sans pb-1.5 border-b border-slate-200">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-800">
              <FileText className="w-4 h-4 text-blue-700" />
              <span>Nội dung Đề cương chi tiết</span>
            </div>
            <div className="flex items-center gap-2">
              {canEditOutline && !outlineHtml.replace(/<[^>]+>/g, '').trim() && (
                <button
                  type="button"
                  onClick={() => onOutlineChange(SAMPLE_OUTLINE_TEMPLATE)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold cursor-pointer transition"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Chèn khung đề cương gợi ý</span>
                </button>
              )}
              {isWaitingReview && (
                <span className="text-xs font-semibold text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-md">
                  Chờ Lãnh đạo phê duyệt đề cương
                </span>
              )}
            </div>
          </div>

          {canEditOutline ? (
            <div className="border-2 border-blue-500 rounded-xl p-4 bg-white ring-4 ring-blue-50/90 shadow-sm mt-2">
              <TiptapSectionEditor
                content={outlineHtml}
                onChange={onOutlineChange}
                editable={true}
                onEditorReady={onEditorReady}
                placeholder="Soạn thảo bố cục các phần dự kiến (I, II, III...), mục tiêu và luận điểm chính của đề cương..."
              />
            </div>
          ) : (
            <div className="pt-3 prose prose-sm max-w-none font-serif text-slate-900 leading-[1.8] text-justify">
              {outlineHtml && outlineHtml.replace(/<[^>]+>/g, '').trim() ? (
                <div dangerouslySetInnerHTML={{ __html: outlineHtml }} />
              ) : (
                <p className="italic text-slate-400 font-sans text-sm">
                  Chưa có nội dung Đề cương chi tiết.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
