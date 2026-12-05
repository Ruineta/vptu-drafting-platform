'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTaskWorkspace } from '@/context/TaskWorkspaceContext';

export default function TaskReferencesPage() {
  const router = useRouter();
  const { task } = useTaskWorkspace();

  useEffect(() => {
    if (task) {
      router.replace(`/tasks/${task.id}`);
    }
  }, [task, router]);

  return null;
}
