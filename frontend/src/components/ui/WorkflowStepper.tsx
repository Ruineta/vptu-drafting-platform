import React from 'react';
import clsx from 'clsx';
import { Check } from 'lucide-react';
import { WorkflowState } from '@/lib/types';
import { WORKFLOW_STEPS } from '@/lib/constants';

interface WorkflowStepperProps {
  currentState: WorkflowState;
  className?: string;
}

export const WorkflowStepper: React.FC<WorkflowStepperProps> = ({ currentState, className }) => {
  const currentIndex = WORKFLOW_STEPS.findIndex((s) => s.state === currentState);

  return (
    <div className={clsx('w-full py-3', className)}>
      <div className="flex items-center justify-between relative">
        <div className="absolute top-1/2 left-4 right-4 -translate-y-1/2 h-0.5 bg-stone-200 -z-0" />
        {WORKFLOW_STEPS.map((step, idx) => {
          const isPassed = idx < currentIndex;
          const isCurrent = idx === currentIndex;

          return (
            <div key={step.state} className="relative z-10 flex flex-col items-center">
              <div
                className={clsx(
                  'w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all',
                  isPassed && 'bg-brand-700 border-brand-700 text-white',
                  isCurrent && 'bg-white border-brand-700 text-brand-700 ring-4 ring-brand-100',
                  !isPassed && !isCurrent && 'bg-white border-stone-300 text-stone-400'
                )}
              >
                {isPassed ? <Check className="w-3.5 h-3.5" /> : idx + 1}
              </div>
              <span
                className={clsx(
                  'text-[11px] font-medium mt-1.5 whitespace-nowrap hidden sm:block',
                  isCurrent && 'text-brand-800 font-bold',
                  isPassed && 'text-stone-700',
                  !isPassed && !isCurrent && 'text-stone-400'
                )}
              >
                {step.label.replace(/^\d+\.\s*/, '')}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
