'use client';

import React from 'react';
import { VersionConflictData } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { X, GitMerge, AlertTriangle, ArrowRight, Check, RefreshCw } from 'lucide-react';

interface ConflictMergeModalProps {
  conflictData: VersionConflictData | null;
  myContent: string;
  onAutoMerge: () => Promise<void>;
  onForceOverwrite: () => Promise<void>;
  onAcceptServer: () => void;
  onClose: () => void;
  isLoading?: boolean;
}

export const ConflictMergeModal: React.FC<ConflictMergeModalProps> = ({
  conflictData,
  myContent,
  onAutoMerge,
  onForceOverwrite,
  onAcceptServer,
  onClose,
  isLoading = false,
}) => {
  if (!conflictData) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header Modal */}
        <div className="relative py-4 px-6 border-b border-amber-200 bg-amber-50/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900 tracking-tight">
                Phát hiện xung đột phiên bản soạn thảo
              </h3>
              <p className="text-xs text-amber-900 mt-0.5 font-medium">
                Cán bộ <span className="font-bold text-blue-800">{conflictData.updated_by_name || 'khác'}</span> vừa lưu phiên bản mới (#{conflictData.server_version}) trên máy chủ.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/50 transition"
            title="Đóng (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nội dung đối chiếu 2 cột */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200 flex items-center justify-between">
            <span>
              Để tránh ghi đè làm mất công sức của đồng nghiệp, vui lòng lựa chọn phương án hợp nhất nội dung dưới đây:
            </span>
            <span className="font-mono text-[11px] font-bold text-slate-500">
              Bản máy chủ: #{conflictData.server_version}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Cột trái: Bản trên máy chủ */}
            <div className="border border-blue-200 rounded-xl overflow-hidden flex flex-col bg-blue-50/20">
              <div className="bg-blue-100/70 px-4 py-2 border-b border-blue-200 flex items-center justify-between">
                <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                  Bản máy chủ ({conflictData.updated_by_name})
                </span>
                <span className="text-[11px] font-medium text-blue-700">
                  Phiên bản #{conflictData.server_version}
                </span>
              </div>
              <div
                className="p-4 text-sm text-slate-800 font-serif leading-relaxed max-h-64 overflow-y-auto bg-white"
                dangerouslySetInnerHTML={{ __html: conflictData.server_content_html || '<i>(Nội dung trống)</i>' }}
              />
            </div>

            {/* Cột phải: Bản đang soạn của bạn */}
            <div className="border border-emerald-200 rounded-xl overflow-hidden flex flex-col bg-emerald-50/20">
              <div className="bg-emerald-100/70 px-4 py-2 border-b border-emerald-200 flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                  Bản đang soạn của bạn
                </span>
                <span className="text-[11px] font-medium text-emerald-700">
                  Chưa lưu lên máy chủ
                </span>
              </div>
              <div
                className="p-4 text-sm text-slate-800 font-serif leading-relaxed max-h-64 overflow-y-auto bg-white"
                dangerouslySetInnerHTML={{ __html: myContent || '<i>(Nội dung trống)</i>' }}
              />
            </div>
          </div>
        </div>

        {/* Thanh tác vụ: 3 Lựa chọn Hợp nhất chuẩn mực */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onAcceptServer}
            disabled={isLoading}
            className="w-full sm:w-auto text-slate-700 border-slate-300 hover:bg-slate-100 gap-1.5"
          >
            <RefreshCw className="w-4 h-4 text-slate-500" />
            Nạp lại bản máy chủ
          </Button>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onForceOverwrite}
              disabled={isLoading}
              className="text-amber-800 border-amber-300 hover:bg-amber-50 gap-1.5"
            >
              <ArrowRight className="w-4 h-4" />
              Ghi đè bản của tôi
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onAutoMerge}
              loading={isLoading}
              className="bg-blue-700 hover:bg-blue-800 gap-1.5 shadow-sm"
            >
              <GitMerge className="w-4 h-4" />
              Tự động hợp nhất (Auto-Merge)
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
