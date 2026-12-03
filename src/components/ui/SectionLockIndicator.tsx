'use client';

import React, { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Lock, LockOpen, Key } from 'lucide-react';
import { SectionLockInfo } from '@/lib/types';

interface SectionLockIndicatorProps {
  lock?: SectionLockInfo | null;
  className?: string;
}

export const SectionLockIndicator: React.FC<SectionLockIndicatorProps> = ({
  lock,
  className,
}) => {
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    if (!lock?.expires_at) {
      setSecondsLeft(0);
      return;
    }

    const updateTimer = () => {
      const exp = new Date(lock.expires_at).getTime();
      const now = new Date().getTime();
      const diff = Math.max(0, Math.floor((exp - now) / 1000));
      setSecondsLeft(diff);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [lock?.expires_at]);

  if (!lock || secondsLeft <= 0) {
    return (
      <span
        className={clsx(
          'inline-flex items-center text-xs text-stone-500 font-medium gap-1',
          className
        )}
      >
        <LockOpen className="w-3.5 h-3.5 text-stone-400" />
        Sẵn sàng sửa
      </span>
    );
  }

  if (lock.is_mine) {
    return (
      <span
        className={clsx(
          'inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300 gap-1 animate-pulse',
          className
        )}
      >
        <Key className="w-3.5 h-3.5 text-emerald-600" />
        Bạn đang giữ khóa ({secondsLeft}s)
      </span>
    );
  }

  return (
    <span
      className={clsx(
        'inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-red-50 text-red-800 border border-red-300 gap-1',
        className
      )}
    >
      <Lock className="w-3.5 h-3.5 text-red-600" />
      {lock.user_name} đang sửa ({secondsLeft}s)
    </span>
  );
};
