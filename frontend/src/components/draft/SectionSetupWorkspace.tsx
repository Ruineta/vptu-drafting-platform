'use client';

import React, { useState, useEffect } from 'react';
import { TaskDetailDTO, OutlineSectionDTO, UserDTO } from '@/lib/types';
import { usersApi } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { getTaskRoleLabel, getDocumentTemplateByType, PREAMBLE_SECTION_CODE, isPreambleSection } from '@/lib/constants';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Save,
  Users,
  Wand2,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Play,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import clsx from 'clsx';

interface SectionSetupWorkspaceProps {
  task: TaskDetailDTO;
  sections: OutlineSectionDTO[];
  onChangeSections: (next: OutlineSectionDTO[]) => void;
  onSaveSections: () => Promise<boolean>;
  onStartDrafting?: () => Promise<void>;
  onBackToDrafting?: () => void;
  onOpenMembersDrawer: () => void;
  saving: boolean;
  canEditSetup: boolean;
}

// Tách các tiêu đề phần/mục từ nội dung đề cương HTML đã được Lãnh đạo phê duyệt
function parseOutlineToSuggestedSections(outlineHtml?: string | null): OutlineSectionDTO[] {
  if (!outlineHtml) return [];
  const withNewlines = outlineHtml
    .replace(/<\/(p|h1|h2|h3|h4|li|div)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  const lines = withNewlines
    .split('\n')
    .map((l) => l.replace(/&nbsp;/g, ' ').trim())
    .filter(Boolean);

  const headingPattern = /^((?:Phần|Chương|Mục|Điều)\s+[IVXLC0-9]+|[IVXLC]+\.|[0-9]+\.)\s*(.+)$/i;
  const extracted: OutlineSectionDTO[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(headingPattern);
    if (match) {
      const nextLine = lines[i + 1] && !lines[i + 1].match(headingPattern) ? lines[i + 1] : '';
      extracted.push({
        code: `SEC_${extracted.length + 1}`,
        title: line,
        description: nextLine,
        order_index: extracted.length + 1,
        assignee_user_id: '',
      });
    }
  }
  return extracted;
}

export const SectionSetupWorkspace: React.FC<SectionSetupWorkspaceProps> = ({
  task,
  sections,
  onChangeSections,
  onSaveSections,
  onStartDrafting,
  onBackToDrafting,
  onOpenMembersDrawer,
  saving,
  canEditSetup,
}) => {
  const [showApprovedOutline, setShowApprovedOutline] = useState(false);
  const [allStaffUsers, setAllStaffUsers] = useState<UserDTO[]>([]);

  useEffect(() => {
    usersApi
      .list()
      .then((list) => {
        setAllStaffUsers(
          list.filter((u) => u.system_role === 'STAFF' && u.department?.code !== 'SO_TAI_CHINH')
        );
      })
      .catch(() => {});
  }, []);

  // Nhóm 1: Nhân sự đã có trong Tổ soạn thảo dự kiến (Chuyên viên chủ trì + các thành viên đã chọn)
  const eligibleAuthors = React.useMemo(() => {
    const list: Array<{ id: string; name: string; roleLabel: string }> = [];
    const seen = new Set<string>();

    if (task.lead_author?.id) {
      seen.add(task.lead_author.id);
      list.push({
        id: task.lead_author.id,
        name: task.lead_author.full_name,
        roleLabel: getTaskRoleLabel('LEAD_AUTHOR'),
      });
    }
    for (const m of task.members) {
      if (!seen.has(m.user.id) && m.task_role !== 'LEADER') {
        seen.add(m.user.id);
        list.push({
          id: m.user.id,
          name: m.user.full_name,
          roleLabel: getTaskRoleLabel(m.task_role),
        });
      }
    }
    return list;
  }, [task.lead_author, task.members]);

  // Nhóm 2: Các chuyên viên phòng ban khác (nếu chọn sẽ tự động bổ sung vào Tổ soạn thảo khi Lưu)
  const additionalStaffAuthors = React.useMemo(() => {
    const memberIds = new Set(eligibleAuthors.map((a) => a.id));
    return allStaffUsers
      .filter((u) => !memberIds.has(u.id) && u.id !== task.leader?.id)
      .map((u) => ({
        id: u.id,
        name: u.full_name,
        deptLabel: u.department?.name || u.position_title || 'Chuyên viên phối hợp',
      }));
  }, [allStaffUsers, eligibleAuthors, task.leader?.id]);

  const unassignedCount = sections.filter((s) => !s.assignee_user_id).length;

  const handleAddSection = () => {
    const idx = sections.length + 1;
    onChangeSections([
      ...sections,
      {
        code: `SEC_${idx}`,
        title: `Mục ${idx}. `,
        description: '',
        order_index: idx,
        assignee_user_id: '',
      },
    ]);
  };

  const handleExtractFromOutline = () => {
    const parsed = parseOutlineToSuggestedSections(task.outline_content);
    const templateSections = getDocumentTemplateByType(task.document_type, task.title).defaultSections;

    if (parsed.length === 0) {
      onChangeSections(
        templateSections.map((s, idx) => ({
          code: s.code,
          title: s.title,
          description: s.description,
          order_index: idx + 1,
          assignee_user_id: task.lead_author?.id || '',
        }))
      );
      return;
    }

    const hasPreamble = parsed.some((s) => /lời mở đầu|căn cứ ban hành/i.test(s.title));
    if (!hasPreamble) {
      const preambleTpl = templateSections.find((s) => s.code === PREAMBLE_SECTION_CODE);
      if (preambleTpl) {
        parsed.unshift({
          code: preambleTpl.code,
          title: preambleTpl.title,
          description: preambleTpl.description,
          order_index: 1,
          assignee_user_id: task.lead_author?.id || '',
        });
      }
    }

    onChangeSections(
      parsed.map((s, idx) => ({
        ...s,
        code: isPreambleSection(s) || /lời mở đầu|căn cứ ban hành/i.test(s.title) ? PREAMBLE_SECTION_CODE : `SEC_${idx + 1}`,
        order_index: idx + 1,
      }))
    );
  };

  const handleUpdateField = (idx: number, field: keyof OutlineSectionDTO, value: string) => {
    const next = [...sections];
    next[idx] = { ...next[idx], [field]: value };
    onChangeSections(next);
  };

  const handleRemoveSection = (idx: number) => {
    const next = sections
      .filter((_, i) => i !== idx)
      .map((s, i) => ({ ...s, order_index: i + 1 }));
    onChangeSections(next);
  };

  const handleMove = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    onChangeSections(next.map((s, i) => ({ ...s, order_index: i + 1 })));
  };

  return (
    <div className="flex-1 overflow-y-auto py-6 px-4 sm:px-8 bg-[#e8edf3]">
      <div className="max-w-[920px] mx-auto space-y-5 pb-12">
        {/* Khối 1: Tham chiếu Đề cương đã duyệt & Chỉ đạo của Lãnh đạo */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 bg-blue-50/70 border-b border-blue-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Thiết lập đề mục
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onBackToDrafting && (
                <button
                  type="button"
                  onClick={onBackToDrafting}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Quay lại soạn thảo
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowApprovedOutline((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-white text-xs font-semibold text-blue-800 hover:bg-blue-50 shrink-0 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{showApprovedOutline ? 'Ẩn đề cương đã duyệt' : 'Xem đề cương đã duyệt'}</span>
                {showApprovedOutline ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {showApprovedOutline && (
            <div className="p-5 bg-slate-50/60 border-b border-slate-200 space-y-3 text-sm">
              {task.orientation_text && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">
                  <p className="text-xs font-bold uppercase tracking-wide text-amber-800 mb-1">
                    Định hướng chỉ đạo của Lãnh đạo
                  </p>
                  <p className="whitespace-pre-wrap leading-relaxed">{task.orientation_text}</p>
                </div>
              )}
              {task.gate_note && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-950">
                  <p className="text-xs font-bold uppercase tracking-wide text-blue-800 mb-1">
                    Chỉ đạo bổ sung khi duyệt đề cương
                  </p>
                  <p className="whitespace-pre-wrap leading-relaxed">{task.gate_note}</p>
                </div>
              )}
              <div className="p-4 rounded-xl bg-white border border-slate-200 font-serif leading-relaxed">
                <p className="font-sans text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                  Nội dung Đề cương chi tiết đã duyệt
                </p>
                {task.outline_content && task.outline_content.replace(/<[^>]+>/g, '').trim() ? (
                  <div
                    className="prose prose-sm max-w-none"
                    dangerouslySetInnerHTML={{ __html: task.outline_content }}
                  />
                ) : (
                  <p className="italic text-slate-400 font-sans">Chưa có nội dung văn bản đề cương.</p>
                )}
              </div>
            </div>
          )}

          {/* Thanh thành viên tổ soạn thảo & công cụ tạo đề mục */}
          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-white">
            <div className="flex items-center flex-wrap gap-2">
              <span className="text-xs font-semibold text-slate-600 mr-1">Tổ soạn thảo:</span>
              {eligibleAuthors.map((u) => (
                <span
                  key={u.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-800 text-xs font-medium border border-slate-200"
                >
                  <span>{u.name}</span>
                  <span className="text-[11px] text-slate-500">({u.roleLabel})</span>
                </span>
              ))}
              {canEditSetup && (
                <button
                  type="button"
                  onClick={onOpenMembersDrawer}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold cursor-pointer transition"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Phân công thành viên phối hợp</span>
                </button>
              )}
            </div>

            {canEditSetup && (
              <div className="flex items-center flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleExtractFromOutline}
                  className="gap-1.5 text-xs"
                >
                  <Wand2 className="w-3.5 h-3.5 text-blue-700" />
                  Tạo đề mục gợi ý từ Đề cương
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddSection}
                  className="gap-1.5 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm đề mục
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Khối 2: Danh sách đề mục & Phân công */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-800">
              Cấu trúc đề mục dự thảo ({sections.length} đề mục)
            </h3>
            {sections.length > 0 && unassignedCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                Còn {unassignedCount} đề mục chưa chọn cán bộ biên soạn
              </span>
            )}
          </div>

          {sections.length === 0 ? (
            <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50 space-y-3">
              <p className="text-sm text-slate-600 font-medium">
                Chưa có đề mục nào được thiết lập.
              </p>
              {canEditSetup && (
                <div className="flex items-center justify-center gap-2.5">
                  <Button type="button" size="sm" variant="outline" onClick={handleExtractFromOutline} className="gap-1.5">
                    <Wand2 className="w-3.5 h-3.5 text-blue-700" />
                    Tạo gợi ý từ Đề cương đã duyệt
                  </Button>
                  <Button type="button" size="sm" variant="primary" onClick={handleAddSection} className="gap-1.5">
                    <Plus className="w-3.5 h-3.5" />
                    Thêm đề mục đầu tiên
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {sections.map((sec, idx) => {
                const isUnassigned = !sec.assignee_user_id;
                return (
                  <div
                    key={sec.id || `new-sec-${idx}`}
                    className={clsx(
                      'p-4 rounded-xl border transition-colors space-y-3',
                      isUnassigned
                        ? 'border-amber-300 bg-amber-50/30'
                        : 'border-slate-200 bg-slate-50/50'
                    )}
                  >
                    <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                      <div className="flex items-center gap-2 flex-1">
                        <span className="w-7 h-7 rounded-md bg-blue-50 border border-blue-200 text-blue-800 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <input
                          type="text"
                          disabled={!canEditSetup}
                          value={sec.title}
                          onChange={(e) => handleUpdateField(idx, 'title', e.target.value)}
                          placeholder="Nhập tiêu đề đề mục (ví dụ: I. Sự cần thiết ban hành)..."
                          className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-slate-900 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100"
                        />
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          disabled={!canEditSetup}
                          value={sec.assignee_user_id || ''}
                          onChange={(e) => handleUpdateField(idx, 'assignee_user_id', e.target.value)}
                          className={clsx(
                            'px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100 min-w-[260px]',
                            isUnassigned
                              ? 'border-amber-400 text-amber-900 font-medium'
                              : 'border-slate-300 text-slate-800'
                          )}
                        >
                          <option value="">-- Chọn cán bộ phụ trách --</option>
                          <optgroup label="Thành viên Tổ soạn thảo">
                            {eligibleAuthors.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.roleLabel})
                              </option>
                            ))}
                          </optgroup>
                          {additionalStaffAuthors.length > 0 && (
                            <optgroup label="Chuyên viên phòng ban khác (Tự động thêm vào Tổ)">
                              {additionalStaffAuthors.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name} ({u.deptLabel})
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>

                        {canEditSetup && (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMove(idx, -1)}
                              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-800 hover:bg-slate-50 disabled:opacity-30"
                              title="Di chuyển lên"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === sections.length - 1}
                              onClick={() => handleMove(idx, 1)}
                              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-800 hover:bg-slate-50 disabled:opacity-30"
                              title="Di chuyển xuống"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveSection(idx)}
                              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-red-600 hover:bg-red-50"
                              title="Xóa đề mục"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      disabled={!canEditSetup}
                      value={sec.description || ''}
                      onChange={(e) => handleUpdateField(idx, 'description', e.target.value)}
                      placeholder="Ghi chú phạm vi nội dung cần biên soạn cho đề mục này (tùy chọn)..."
                      className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm text-slate-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Thanh lưu & Bắt đầu soạn thảo */}
          {canEditSetup && (
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5">
              {onBackToDrafting && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onBackToDrafting}
                >
                  Quay lại soạn thảo
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={saving}
                onClick={onSaveSections}
                className="gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                Lưu cấu trúc
              </Button>
              {onStartDrafting && task.allowed_actions.includes('START_DRAFTING') && (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  loading={saving}
                  onClick={onStartDrafting}
                  className="gap-1.5 bg-blue-700 hover:bg-blue-800"
                >
                  <Play className="w-3.5 h-3.5" />
                  Bắt đầu soạn thảo
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
