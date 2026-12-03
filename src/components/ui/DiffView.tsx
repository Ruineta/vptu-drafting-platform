import React from 'react';
import clsx from 'clsx';
import { DiffOp } from '@/lib/types';

interface DiffViewProps {
  ops: DiffOp[];
  className?: string;
}

export const DiffView: React.FC<DiffViewProps> = ({ ops, className }) => {
  return (
    <div
      className={clsx(
        'font-serif text-sm leading-relaxed p-3.5 bg-stone-50 border border-stone-200 rounded-md whitespace-pre-wrap',
        className
      )}
    >
      {ops.map((item, index) => {
        if (item.op === 'DELETE') {
          return (
            <span
              key={index}
              className="bg-red-100 text-red-800 line-through px-1 py-0.5 rounded mr-0.5"
            >
              {item.text}
            </span>
          );
        }
        if (item.op === 'INSERT') {
          return (
            <span
              key={index}
              className="bg-emerald-100 text-emerald-800 font-medium px-1 py-0.5 rounded mr-0.5"
            >
              {item.text}
            </span>
          );
        }
        return <span key={index}>{item.text}</span>;
      })}
    </div>
  );
};
