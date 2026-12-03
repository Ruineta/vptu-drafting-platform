'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useTaskWorkspace } from '@/context/TaskWorkspaceContext';
import { outlineApi } from '@/lib/api';
import { OutlineDTO, OutlineSectionDTO, SectionPermSettingDTO } from '@/lib/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ListTree, Plus, Trash2, Save, Lock, ShieldCheck, UserCheck, ArrowRight, CheckCircle } from 'lucide-react';

export default function TaskOutlinePage() {
  const { task, reload } = useTaskWorkspace();
  const [outline, setOutline] = useState<OutlineDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [orientationText, setOrientationText] = useState('');
  const [sections, setSections] = useState<OutlineSectionDTO[]>([]);
  const [permissions, setPermissions] = useState<SectionPermSettingDTO[]>([]);

  const loadOutline = async () => {
    if (!task) return;
    try {
      setLoading(true);
      const res = await outlineApi.get(task.id);
      setOutline(res);
      setOrientationText(res.orientation_text || '');
      setSections(res.sections || []);
      setPermissions(res.permissions || []);
    } catch (err: any) {
      alert(err.message || 'Lỗi tải đề cương');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOutline();
  }, [task?.id]);

  if (!task) return null;

  const isLocked = task.is_baseline_locked;
  const canEdit = !isLocked && (task.my_task_role === 'LEAD_AUTHOR' || task.my_task_role === 'LEADER');

  const handleAddSection = () => {
    const nextOrder = sections.length + 1;
    const newSec: OutlineSectionDTO = {
      code: `MUC_${nextOrder}`,
      title: `Mục ${nextOrder}: `,
      description: '',
      order_index: nextOrder,
      assignee_user_id: task.lead_author.id,
    };
    setSections([...sections, newSec]);
  };

  const handleRemoveSection = (idx: number) => {
    setSections(sections.filter((_, i) => i !== idx));
  };

  const handleUpdateSectionField = (idx: number, field: keyof OutlineSectionDTO, val: any) => {
    const updated = [...sections];
    updated[idx] = { ...updated[idx], [field]: val };
    setSections(updated);
  };

  const handleSaveOutline = async () => {
    if (!task) return;
    try {
      setSaving(true);
      await outlineApi.update(task.id, {
        orientation_text: orientationText,
        sections,
      });
      alert('Đã lưu cấu trúc đề cương thành công');
      await reload();
      await loadOutline();
    } catch (err: any) {
      alert(err.message || 'Lỗi lưu đề cương');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ListTree className="w-5 h-5 text-brand-700" />
              Khung đề cương chi tiết
            </h2>
            {isLocked && (
              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 text-xs">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-600" /> Đã phê duyệt đề cương
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isLocked && (
            <Link href={`/tasks/${task.id}/draft`}>
              <Button size="sm" variant="primary" className="bg-emerald-700 hover:bg-emerald-800 gap-1 text-xs">
                Đến Soạn thảo văn bản <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          )}
          {canEdit && (
            <>
              <Button size="sm" variant="outline" onClick={handleAddSection}>
                <Plus className="w-3.5 h-3.5 mr-1" /> Thêm đề mục
              </Button>
              <Button size="sm" variant="primary" onClick={handleSaveOutline} loading={saving}>
                <Save className="w-3.5 h-3.5 mr-1" /> Lưu đề cương
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Cây đề cương */}
      <Card>
        <h3 className="text-xs font-bold text-stone-700 uppercase tracking-wider border-b pb-2 mb-4">
          Cấu trúc khung văn bản ({sections.length} đề mục)
        </h3>

        {loading ? (
          <div className="text-center py-8 text-xs text-stone-500">Đang tải đề cương...</div>
        ) : sections.length === 0 ? (
          <div className="text-center py-8 text-xs text-stone-400">
            Chưa có đề mục nào trong đề cương. Nhấn &ldquo;Thêm đề mục&rdquo; để khởi tạo.
          </div>
        ) : (
          <div className="space-y-3">
            {sections.map((sec, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-lg border border-stone-200 bg-stone-50/60 hover:bg-stone-50 transition-colors space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 w-full">
                    <span className="font-mono text-xs font-bold text-brand-800 bg-white px-2 py-1 rounded border border-stone-200">
                      #{idx + 1}
                    </span>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={sec.title}
                      onChange={(e) => handleUpdateSectionField(idx, 'title', e.target.value)}
                      placeholder="Nhập tiêu đề đề mục..."
                      className="flex-1 px-3 py-1.5 border border-stone-300 rounded text-xs font-bold text-stone-900 bg-white focus:outline-none focus:ring-1 focus:ring-brand-500 disabled:bg-stone-100"
                    />
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {/* Chọn người phụ trách đề mục */}
                    <select
                      disabled={!canEdit}
                      value={sec.assignee_user_id || sec.assignee?.id || ''}
                      onChange={(e) => handleUpdateSectionField(idx, 'assignee_user_id', e.target.value)}
                      className="px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-700 disabled:bg-slate-100"
                    >
                      <option value="">-- Chỉ định cán bộ biên soạn --</option>
                      {task.members.map((m) => {
                        const roleLabel = m.task_role === 'LEADER' ? 'Lãnh đạo' : m.task_role === 'LEAD_AUTHOR' ? 'Chủ trì' : m.task_role === 'COLLABORATOR' ? 'Phối hợp' : 'Phản biện';
                        return (
                          <option key={m.user.id} value={m.user.id}>
                            {m.user.full_name} ({roleLabel})
                          </option>
                        );
                      })}
                    </select>

                    {canEdit && (
                      <button
                        onClick={() => handleRemoveSection(idx)}
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
                        title="Xóa đề mục"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <textarea
                    disabled={!canEdit}
                    rows={2}
                    value={sec.description || ''}
                    onChange={(e) => handleUpdateSectionField(idx, 'description', e.target.value)}
                    placeholder="Mô tả tóm tắt nội dung yêu cầu triển khai của đề mục này..."
                    className="w-full px-3 py-1.5 border border-stone-300 rounded text-xs text-stone-600 bg-white focus:outline-none focus:ring-1 focus:ring-brand-500 disabled:bg-stone-100"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
