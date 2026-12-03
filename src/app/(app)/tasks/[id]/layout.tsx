'use client';

import React from 'react';
import { TaskWorkspaceProvider } from '@/context/TaskWorkspaceContext';

export default function TaskDetailLayout({ children }: { children: React.ReactNode }) {
  return (
    <TaskWorkspaceProvider>
      <div className="min-h-screen w-full -m-4 sm:-m-6">
        {children}
      </div>
    </TaskWorkspaceProvider>
  );
}
