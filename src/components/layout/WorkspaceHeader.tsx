'use client';

import React from 'react';
import Link from 'next/link';
import { useTaskWorkspace } from '@/context/TaskWorkspaceContext';
import { UnifiedStatusBadge } from '../ui/Badge';
import { WorkflowStepper } from '../ui/WorkflowStepper';
import { Button } from '../ui/Button';
import { ACTION_LABELS, FSM_TRANSITION_ACTIONS, getDocumentTypeLabel } from '@/lib/constants';
import { ArrowLeft, Clock, AlertTriangle } from 'lucide-react';

export const WorkspaceHeader: React.FC = () => {
  const { task, requestAction } = useTaskWorkspace();

  if (!task) return null;

  return (
    <div className="bg-white border-b border-slate-200 px-6 py-4 shadow-xs">
      <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
        <Link href="/tasks" className="hover:text-brand-700 flex items-center gap-1 font-medium">
          <ArrowLeft className="w-3.5 h-3.5" /> Danh sách hồ sơ
        </Link>
        <span>/</span>
        <span className="font-mono font-semibold text-brand-800">{task.task_code}</span>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">{task.title}</h1>
            <UnifiedStatusBadge state={task.workflow_state} gate={task.pending_gate} />
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span>
              Loại văn bản: <strong className="text-slate-800 font-semibold">{getDocumentTypeLabel(task.document_type)}</strong>
            </span>
            <span>
              Chủ trì: <strong className="text-slate-800 font-semibold">{task.lead_author.full_name}</strong>
            </span>
            <span>
              Lãnh đạo phụ trách: <strong className="text-slate-800 font-semibold">{task.leader.full_name}</strong>
            </span>
            {task.deadline && (
              <span className="flex items-center gap-1 text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 font-medium font-mono text-[11px]">
                <Clock className="w-3 h-3 text-amber-600" /> Hạn nộp: {new Date(task.deadline).toLocaleDateString('vi-VN')}
              </span>
            )}
          </div>
        </div>

        {/* Nút hành động FSM Server-driven (Chỉ hiển thị các hành động chuyển trạng thái hợp lệ đã được Việt hóa) */}
        <div className="flex flex-wrap items-center gap-2">
          {task.allowed_actions
            .filter((act) => FSM_TRANSITION_ACTIONS.includes(act) && Boolean(ACTION_LABELS[act]))
            .map((act) => {
              const isReturn = act.startsWith('RETURN') || act === 'REQUEST_REDRAFT';
              return (
                <Button
                  key={act}
                  size="sm"
                  variant={isReturn ? 'outline' : 'primary'}
                  className={isReturn ? 'border-red-300 text-red-700 hover:bg-red-50' : 'bg-brand-700 hover:bg-brand-800 shadow-xs'}
                  onClick={() => requestAction(act)}
                >
                  {ACTION_LABELS[act]}
                </Button>
              );
            })}
        </div>
      </div>

      {/* Ý kiến chỉ đạo từ Lãnh đạo (nếu có) */}
      {task.gate_note && (
        <div className="mt-3 p-3 rounded-lg bg-amber-50/80 border border-amber-200/80 flex items-start gap-2 text-xs text-amber-900">
          <span className="font-semibold text-amber-950 shrink-0">Ý kiến chỉ đạo của Lãnh đạo:</span>
          <span className="italic leading-relaxed">&ldquo;{task.gate_note}&rdquo;</span>
        </div>
      )}

      {/* FSM Stepper */}
      <div className="mt-3 pt-2 border-t border-stone-100">
        <WorkflowStepper currentState={task.workflow_state} />
      </div>
    </div>
  );
};
