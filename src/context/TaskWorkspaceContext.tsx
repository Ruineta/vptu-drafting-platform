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
      setError(err.message || 'Không thể tải hồ sơ nhiệm vụ');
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
        alert(`Không thể thực hiện (${err.code}):\n- ${err.failed_guards.join('\n- ')}`);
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
