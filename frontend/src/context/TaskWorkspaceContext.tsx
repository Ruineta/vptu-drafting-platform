'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { TaskDetailDTO, UserDTO } from '@/lib/types';
import { tasksApi, usersApi } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ReleaseV1Dialog } from '@/components/ui/ReleaseV1Dialog';

interface TaskWorkspaceContextType {
  task: TaskDetailDTO | null;
  isLoading: boolean;
  error: string | null;
  failedGuards: string[];
  reload: () => Promise<void>;
  requestAction: (actionCode: string) => void;
}

const TaskWorkspaceContext = createContext<TaskWorkspaceContextType | undefined>(undefined);

export function TaskWorkspaceProvider({ children }: { children: React.ReactNode }) {
  const params = useParams();
  const router = useRouter();
  const taskId = params.id as string;

  const [task, setTask] = useState<TaskDetailDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [failedGuards, setFailedGuards] = useState<string[]>([]);

  // Dialog states
  const [confirmAction, setConfirmAction] = useState<string | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isReleaseOpen, setIsReleaseOpen] = useState(false);
  const [isExtendOpen, setIsExtendOpen] = useState(false);
  const [extendDeadline, setExtendDeadline] = useState('');
  const [extendNote, setExtendNote] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [allUsers, setAllUsers] = useState<UserDTO[]>([]);

  const fetchTask = useCallback(async () => {
    if (!taskId) return;
    try {
      setIsLoading(true);
      setError(null);
      const data = await tasksApi.getDetail(taskId);
      setTask(data);
    } catch (err: any) {
      setError(err.message || 'Không thể tải hồ sơ dự thảo');
    } finally {
      setIsLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    fetchTask();
  }, [fetchTask]);

  const requestAction = async (actionCode: string) => {
    if (actionCode === 'RELEASE_V1') {
      try {
        const uList = await usersApi.list();
        setAllUsers(uList);
      } catch {
        // ignore
      }
      setIsReleaseOpen(true);
      return;
    }

    if (actionCode === 'EXTEND_FEEDBACK') {
      const nextWeek = new Date();
      nextWeek.setDate(nextWeek.getDate() + 3);
      setExtendDeadline(nextWeek.toISOString().split('T')[0]);
      setExtendNote('');
      setIsExtendOpen(true);
      return;
    }

    setConfirmAction(actionCode);
    setIsConfirmOpen(true);
  };

  const handleConfirmAction = async (note?: string) => {
    if (!task || !confirmAction) return;
    try {
      setActionLoading(true);
      setFailedGuards([]);
      await tasksApi.applyTransition(task.id, {
        action: confirmAction,
        note,
      });
      setIsConfirmOpen(false);
      setConfirmAction(null);
      await fetchTask();
      router.refresh();
    } catch (err: any) {
      if (err instanceof ApiError && err.failed_guards && err.failed_guards.length > 0) {
        setFailedGuards(err.failed_guards);
        alert(`Không thể thực hiện thao tác:\n- ${err.failed_guards.join('\n- ')}`);
      } else {
        alert(`Lỗi: ${err.message}`);
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleReleaseV1 = async (payload: { reviewer_ids: string[]; feedback_deadline: string; note?: string }) => {
    if (!task) return;
    try {
      setActionLoading(true);
      setFailedGuards([]);
      await tasksApi.applyTransition(task.id, {
        action: 'RELEASE_V1',
        note: payload.note,
        payload: {
          reviewer_ids: payload.reviewer_ids,
          feedback_deadline: payload.feedback_deadline,
        },
      });
      setIsReleaseOpen(false);
      await fetchTask();
      router.refresh();
    } catch (err: any) {
      if (err instanceof ApiError && err.failed_guards && err.failed_guards.length > 0) {
        setFailedGuards(err.failed_guards);
        alert(`Không thể phát hành lấy ý kiến dự thảo:\n- ${err.failed_guards.join('\n- ')}`);
      } else {
        alert(`Lỗi: ${err.message}`);
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleExtendFeedback = async () => {
    if (!task || !extendDeadline) return;
    try {
      setActionLoading(true);
      setFailedGuards([]);
      await tasksApi.applyTransition(task.id, {
        action: 'EXTEND_FEEDBACK',
        note: extendNote.trim() || undefined,
        payload: {
          feedback_deadline: extendDeadline,
        },
      });
      setIsExtendOpen(false);
      await fetchTask();
      router.refresh();
    } catch (err: any) {
      if (err instanceof ApiError && err.failed_guards && err.failed_guards.length > 0) {
        setFailedGuards(err.failed_guards);
        alert(`Không thể gia hạn lấy ý kiến:\n- ${err.failed_guards.join('\n- ')}`);
      } else {
        alert(`Lỗi: ${err.message}`);
      }
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <TaskWorkspaceContext.Provider
      value={{
        task,
        isLoading,
        error,
        failedGuards,
        reload: fetchTask,
        requestAction,
      }}
    >
      {children}

      <ConfirmDialog
        isOpen={isConfirmOpen}
        actionCode={confirmAction || ''}
        loading={actionLoading}
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={handleConfirmAction}
      />

      <ReleaseV1Dialog
        isOpen={isReleaseOpen}
        users={allUsers}
        loading={actionLoading}
        onClose={() => setIsReleaseOpen(false)}
        onConfirm={handleReleaseV1}
      />

      {isExtendOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">Gia hạn thời gian lấy ý kiến</h3>
              <button
                type="button"
                onClick={() => setIsExtendOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-lg leading-none px-1"
              >
                ×
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Thời hạn thu nhận ý kiến mới <span className="text-red-600">*</span>
                </label>
                <input
                  type="date"
                  value={extendDeadline}
                  min={new Date().toISOString().split('T')[0]}
                  onChange={(e) => setExtendDeadline(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Ghi chú lý do gia hạn (không bắt buộc)
                </label>
                <textarea
                  rows={2}
                  value={extendNote}
                  onChange={(e) => setExtendNote(e.target.value)}
                  placeholder="Nhập lý do gia hạn thời gian góp ý..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setIsExtendOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={actionLoading || !extendDeadline}
                  onClick={handleExtendFeedback}
                  className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-xs font-semibold text-white"
                >
                  {actionLoading ? 'Đang lưu...' : 'Xác nhận gia hạn'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </TaskWorkspaceContext.Provider>
  );
}

export function useTaskWorkspace() {
  const context = useContext(TaskWorkspaceContext);
  if (!context) {
    throw new Error('useTaskWorkspace must be used within TaskWorkspaceProvider');
  }
  return context;
}
