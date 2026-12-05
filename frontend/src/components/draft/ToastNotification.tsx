'use client';

import React from 'react';
import { ToastState } from './types';
import { Check, X, Clock } from 'lucide-react';
import clsx from 'clsx';

interface ToastNotificationProps {
  toast: ToastState | null;
}

export const ToastNotification: React.FC<ToastNotificationProps> = ({ toast }) => {
  if (!toast) return null;

  return (
    <div className="fixed bottom-6 right-6 z-50 animate-in slide-in-from-bottom-3 duration-200 pointer-events-none">
      <div
        className={clsx(
          'flex items-center gap-2.5 px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold border pointer-events-auto',
          toast.type === 'success' && 'bg-slate-900 text-white border-slate-800',
          toast.type === 'error' && 'bg-red-900 text-white border-red-800',
          toast.type === 'info' && 'bg-blue-900 text-white border-blue-800'
        )}
      >
        {toast.type === 'success' && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
        {toast.type === 'error' && <X className="w-4 h-4 text-red-400 shrink-0" />}
        {toast.type === 'info' && <Clock className="w-4 h-4 text-blue-400 shrink-0" />}
        <span>{toast.message}</span>
      </div>
    </div>
  );
};
