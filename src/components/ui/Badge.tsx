import React from 'react';
import clsx from 'clsx';
import { WorkflowState, PendingGate } from '@/lib/types';
import {
  getWorkflowStateLabel,
  WORKFLOW_STATE_BADGE,
  getPendingGateLabel,
  PENDING_GATE_BADGE,
} from '@/lib/constants';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'stone' | 'brand' | 'blue' | 'green' | 'amber' | 'purple';
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  className,
  variant = 'stone',
  ...props
}) => {
  const variantStyles = {
    stone: 'bg-stone-100 text-stone-700 border-stone-200',
    brand: 'bg-brand-50 text-brand-700 border-brand-200',
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    purple: 'bg-purple-50 text-purple-700 border-purple-200',
  };

  return (
    <span
      className={clsx(
        'inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border',
        variantStyles[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
};

export const StateBadge: React.FC<{ state: WorkflowState; className?: string }> = ({
  state,
  className,
}) => {
  const style = WORKFLOW_STATE_BADGE[state] || WORKFLOW_STATE_BADGE.INITIAL;
  const label = getWorkflowStateLabel(state);

  return (
    <span
      className={clsx(
        'inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold border shadow-2xs whitespace-nowrap',
        style.bg,
        style.text,
        style.border,
        className
      )}
    >
      <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-current opacity-80" />
      {label}
    </span>
  );
};

export const GateBadge: React.FC<{ gate: PendingGate; className?: string }> = ({
  gate,
  className,
}) => {
  if (!gate || gate === 'NONE') return null;

  const style = PENDING_GATE_BADGE[gate] || PENDING_GATE_BADGE.NONE;
  const label = getPendingGateLabel(gate);
  if (!label) return null;

  return (
    <span
      className={clsx(
        'inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold border shadow-2xs whitespace-nowrap',
        style.bg,
        style.text,
        style.border,
        className
      )}
    >
      <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-amber-600" />{label}
    </span>
  );
};

export const UnifiedStatusBadge: React.FC<{
  state: WorkflowState;
  gate?: PendingGate | null;
  className?: string;
}> = ({ state, gate, className }) => {
  // 1. Nếu đang ở khâu chờ duyệt -> ưu tiên hiển thị tên khâu duyệt ngắn gọn với tông màu cảnh báo/chờ duyệt rõ nét
  if (gate && gate !== 'NONE') {
    const gateConfig: Record<string, { label: string; bg: string; text: string; border: string; dot: string }> = {
      OUTLINE_REVIEW: {
        label: 'Chờ duyệt đề cương',
        bg: 'bg-amber-100',
        text: 'text-amber-900',
        border: 'border-amber-300',
        dot: 'bg-amber-600',
      },
      V1_RELEASE_REVIEW: {
        label: 'Chờ duyệt phát hành',
        bg: 'bg-orange-100',
        text: 'text-orange-950',
        border: 'border-orange-300',
        dot: 'bg-orange-600',
      },
      COMPLIANCE_REVIEW: {
        label: 'Chờ thẩm tra',
        bg: 'bg-yellow-100',
        text: 'text-yellow-950',
        border: 'border-yellow-300',
        dot: 'bg-yellow-600',
      },
      READY_TO_SIGN: {
        label: 'Chờ ký duyệt',
        bg: 'bg-rose-100',
        text: 'text-rose-950',
        border: 'border-rose-300',
        dot: 'bg-rose-600',
      },
    };

    const conf = gateConfig[gate] || {
      label: 'Chờ duyệt',
      bg: 'bg-amber-100',
      text: 'text-amber-900',
      border: 'border-amber-300',
      dot: 'bg-amber-600',
    };

    return (
      <span
        className={clsx(
          'inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold border shadow-2xs whitespace-nowrap',
          conf.bg,
          conf.text,
          conf.border,
          className
        )}
      >
        <span className={clsx('w-1.5 h-1.5 mr-1.5 rounded-full animate-pulse', conf.dot)} />
        {conf.label}
      </span>
    );
  }

  // 2. Trạng thái tiến trình thông thường ngắn gọn, tông màu phân biệt rõ rệt
  const stateConfig: Record<string, { label: string; bg: string; text: string; border: string; dot: string }> = {
    INITIAL: {
      label: 'Soạn đề cương',
      bg: 'bg-slate-100',
      text: 'text-slate-800',
      border: 'border-slate-300',
      dot: 'bg-slate-500',
    },
    OUTLINE_LOCKED: {
      label: 'Đã duyệt đề cương',
      bg: 'bg-sky-100',
      text: 'text-sky-950',
      border: 'border-sky-300',
      dot: 'bg-sky-600',
    },
    V1_DRAFTING: {
      label: 'Đang soạn thảo',
      bg: 'bg-blue-100',
      text: 'text-blue-950',
      border: 'border-blue-300',
      dot: 'bg-blue-600',
    },
    FEEDBACK_COLLECTED: {
      label: 'Đang lấy ý kiến',
      bg: 'bg-purple-100',
      text: 'text-purple-950',
      border: 'border-purple-300',
      dot: 'bg-purple-600',
    },
    V2_REVISING: {
      label: 'Tiếp thu, sửa đổi',
      bg: 'bg-indigo-100',
      text: 'text-indigo-950',
      border: 'border-indigo-300',
      dot: 'bg-indigo-600',
    },
    V2_FINALIZED: {
      label: 'Đã ban hành',
      bg: 'bg-emerald-100',
      text: 'text-emerald-950',
      border: 'border-emerald-300',
      dot: 'bg-emerald-600',
    },
  };

  const conf = stateConfig[state] || {
    label: 'Đang xử lý',
    bg: 'bg-slate-100',
    text: 'text-slate-800',
    border: 'border-slate-300',
    dot: 'bg-slate-500',
  };

  return (
    <span
      className={clsx(
        'inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold border shadow-2xs whitespace-nowrap',
        conf.bg,
        conf.text,
        conf.border,
        className
      )}
    >
      <span className={clsx('w-1.5 h-1.5 mr-1.5 rounded-full', conf.dot)} />
      {conf.label}
    </span>
  );
};
