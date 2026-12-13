'use client';

import React, { useState, useEffect } from 'react';
import { useTaskWorkspace } from '@/context/TaskWorkspaceContext';
import { packageApi } from '@/lib/api';
import { PackageStatusDTO } from '@/lib/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  PackageCheck,
  CheckCircle2,
  XCircle,
  FileDown,
  ShieldCheck,
  Hash,
  Download,
} from 'lucide-react';
import clsx from 'clsx';

export default function V2PackagingPage() {
  const { task, requestAction } = useTaskWorkspace();
  const [statusData, setStatusData] = useState<PackageStatusDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStatus = async () => {
    if (!task) return;
    try {
      setLoading(true);
      const res = await packageApi.getStatus(task.id);
      setStatusData(res);
    } catch (err: any) {
      alert(err.message || 'Lỗi kiểm tra đóng gói hồ sơ');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, [task?.id]);

  if (!task) return null;

  const canSign = task.allowed_actions.includes('SIGN_PACKAGE') || task.allowed_actions.includes('SIGN_AND_FINALIZE');

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <PackageCheck className="w-5 h-5 text-brand-700" />
            Đóng gói hoàn thiện Bộ hồ sơ trình Lãnh đạo & Ký số
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Kiểm tra tính hoàn chỉnh của 4 thành phần hồ sơ và phê duyệt ký số đóng gói sẵn sàng trình cấp có thẩm quyền.
          </p>
        </div>

        {canSign && (
          <Button
            size="sm"
            variant="primary"
            onClick={() => requestAction('SIGN_AND_FINALIZE')}
            className="gap-1.5 bg-emerald-700 hover:bg-emerald-800 shadow-xs"
          >
            <ShieldCheck className="w-3.5 h-3.5" /> Ký số & Phê duyệt hồ sơ trình
          </Button>
        )}
      </div>

      {loading ? (
        <div className="text-center py-12 text-xs text-slate-500">Đang kiểm tra điều kiện đóng gói...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Checklist 4 thành phần hồ sơ */}
          <Card className="space-y-4 border-slate-200">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider border-b border-slate-100 pb-2">
              Danh mục thành phần bộ hồ sơ hoàn chỉnh
            </h3>

            <div className="space-y-3">
              {statusData?.items.map((it) => (
                <div
                  key={it.code}
                  className={clsx(
                    'p-3.5 rounded-lg border text-xs flex items-start gap-3',
                    it.ready ? 'bg-emerald-50/60 border-emerald-200' : 'bg-red-50/60 border-red-200'
                  )}
                >
                  {it.ready ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1">
                    <p className="font-bold text-slate-900">{it.label.replace('(V2)', '(Bản hoàn thiện)')}</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">{it.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Trạng thái Ký số & Tải file */}
          <Card className="space-y-4 border-slate-200">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider border-b border-slate-100 pb-2">
              Chứng thực số & Xuất bản hồ sơ
            </h3>

            {statusData?.package ? (
              <div className="p-4 rounded-lg bg-emerald-50/80 border border-emerald-200 text-xs space-y-2">
                <div className="flex items-center gap-2 font-bold text-emerald-900 text-sm">
                  <ShieldCheck className="w-5 h-5 text-emerald-700" />
                  ĐÃ KÝ SỐ & ĐÓNG GÓI HOÀN TẤT
                </div>
                <p className="text-slate-700">
                  <strong>Người ký duyệt:</strong> {statusData.package.signed_by.full_name}
                </p>
                <p className="text-slate-700">
                  <strong>Thời gian ký:</strong>{' '}
                  {new Date(statusData.package.signed_at).toLocaleString('vi-VN')}
                </p>
                <div className="pt-2 border-t border-emerald-200/70">
                  <span className="font-mono text-[10px] text-slate-600 break-all flex items-center gap-1">
                    <Hash className="w-3 h-3 text-slate-400" /> Mã xác thực (Checksum):{' '}
                    {statusData.package.checksum}
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-stone-50 border border-stone-200 text-xs text-stone-500">
                Hồ sơ chưa được ký số đóng gói chính thức. Vui lòng hoàn thiện tất cả các mục đạt chuẩn.
              </div>
            )}

            {/* Danh mục tài liệu tải về */}
            <div className="space-y-2 pt-2">
              <p className="text-xs font-semibold text-stone-700">Tải các tài liệu cấu thành bộ hồ sơ:</p>

              <button
                type="button"
                onClick={() => void packageApi.downloadDoc(task.id, 'DU_THAO', `DuThao_${task.task_code}.docx`)}
                className="w-full flex items-center justify-between p-2.5 rounded border border-stone-200 bg-white hover:bg-stone-50 text-xs font-medium text-stone-800 transition cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <FileDown className="w-4 h-4 text-brand-700" /> 1. Bản thảo Dự thảo văn bản (Word)
                </span>
                <Download className="w-3.5 h-3.5 text-stone-400" />
              </button>

              <button
                type="button"
                onClick={() => void packageApi.downloadDoc(task.id, 'TO_TRINH', `ToTrinh_${task.task_code}.docx`)}
                className="w-full flex items-center justify-between p-2.5 rounded border border-stone-200 bg-white hover:bg-stone-50 text-xs font-medium text-stone-800 transition cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <FileDown className="w-4 h-4 text-brand-700" /> 2. Tờ trình Ban Thường vụ Thành ủy
                </span>
                <Download className="w-3.5 h-3.5 text-stone-400" />
              </button>

              <button
                type="button"
                onClick={() => void packageApi.downloadDoc(task.id, 'EXPLANATION', `BangTiepThu_${task.task_code}.docx`)}
                className="w-full flex items-center justify-between p-2.5 rounded border border-stone-200 bg-white hover:bg-stone-50 text-xs font-medium text-stone-800 transition cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <FileDown className="w-4 h-4 text-brand-700" /> 3. Bảng tổng hợp tiếp thu - giải trình
                </span>
                <Download className="w-3.5 h-3.5 text-stone-400" />
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
