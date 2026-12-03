'use client';

import React, { useState, useEffect } from 'react';
import { useTaskWorkspace } from '@/context/TaskWorkspaceContext';
import { complianceApi } from '@/lib/api';
import { ComplianceReportDTO } from '@/lib/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Play,
  ShieldCheck,
  FileCheck,
  Award,
} from 'lucide-react';
import clsx from 'clsx';

export default function ComplianceLinterPage() {
  const { task } = useTaskWorkspace();
  const [report, setReport] = useState<ComplianceReportDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [documentKind, setDocumentKind] = useState<string>('DU_THAO');
  const [signerTitle, setSignerTitle] = useState<string>('TM. BAN THƯỜNG VỤ - BÍ THƯ');

  const loadLatestReport = async () => {
    if (!task) return;
    try {
      setLoading(true);
      const res = await complianceApi.getLatest(task.id, documentKind);
      setReport(res);
    } catch {
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLatestReport();
  }, [task?.id, documentKind]);

  if (!task) return null;

  const handleRunCompliance = async () => {
    if (!task) return;
    try {
      setRunning(true);
      const res = await complianceApi.run(task.id, {
        document_kind: documentKind,
        signer_title: signerTitle,
      });
      setReport(res);
      alert('Đã hoàn tất quy trình thẩm tra thể thức!');
    } catch (err: any) {
      alert(err.message || 'Lỗi thẩm tra thể thức');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-brand-700" />
            Thẩm tra thể thức văn bản Đảng theo Hướng dẫn 05-HD/VPTW
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Trợ lý AI Linter tự động kiểm tra cấu trúc tiêu đề, quốc hiệu, thẩm quyền ký, căn cứ pháp lý và bố cục văn bản.
          </p>
        </div>

        <Button
          size="sm"
          variant="primary"
          onClick={handleRunCompliance}
          loading={running}
          className="gap-1.5"
        >
          <Play className="w-3.5 h-3.5" /> Chạy thẩm tra thể thức
        </Button>
      </div>

      {/* Cấu hình thẩm tra */}
      <Card className="p-4 bg-slate-50/80 border-slate-200">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Đối tượng thẩm tra</label>
            <select
              className="w-full px-3 py-2 border rounded-md border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-brand-500"
              value={documentKind}
              onChange={(e) => setDocumentKind(e.target.value)}
            >
              <option value="DU_THAO">Dự thảo văn bản chính</option>
              <option value="TO_TRINH">Tờ trình kèm theo</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Thẩm quyền ký ban hành (theo QĐ 399-QĐ/TW)
            </label>
            <input
              type="text"
              className="w-full px-3 py-2 border rounded-md border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-brand-500"
              value={signerTitle}
              onChange={(e) => setSignerTitle(e.target.value)}
            />
          </div>
        </div>
      </Card>

      {/* Kết quả thẩm tra */}
      {loading ? (
        <div className="text-center py-12 text-xs text-slate-500">Đang tải kết quả thẩm tra...</div>
      ) : !report ? (
        <Card className="text-center py-12 text-slate-400 text-xs border-slate-200">
          Chưa có báo cáo thẩm tra thể thức nào cho văn bản này. Vui lòng bấm &ldquo;Chạy thẩm tra thể thức&rdquo;.
        </Card>
      ) : (
        <div className="space-y-4">
          {/* Tóm tắt điểm số */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <Card className="flex items-center gap-3 border-slate-200">
              <Award className="w-8 h-8 text-amber-600" />
              <div>
                <p className="text-[11px] text-slate-500 font-medium">Điểm tuân thủ</p>
                <p className="text-xl font-bold text-slate-900">{report.score}/100</p>
              </div>
            </Card>

            <Card className="flex items-center gap-3 border-slate-200">
              {report.is_passed ? (
                <CheckCircle2 className="w-8 h-8 text-emerald-600" />
              ) : (
                <XCircle className="w-8 h-8 text-red-600" />
              )}
              <div>
                <p className="text-[11px] text-slate-500 font-medium">Kết luận thể thức</p>
                <p
                  className={clsx(
                    'text-sm font-bold',
                    report.is_passed ? 'text-emerald-700' : 'text-red-700'
                  )}
                >
                  {report.is_passed ? 'ĐẠT THỂ THỨC' : 'CHƯA ĐẠT'}
                </p>
              </div>
            </Card>

            <Card className="flex items-center gap-3 border-slate-200">
              <div className="w-8 h-8 rounded-full bg-red-100 flex items-center justify-center font-bold text-red-700 text-sm">
                {report.error_count}
              </div>
              <div>
                <p className="text-[11px] text-slate-500 font-medium">Số lỗi nghiêm trọng</p>
                <p className="text-sm font-bold text-slate-900">{report.error_count} lỗi</p>
              </div>
            </Card>

            <Card className="flex items-center gap-3 border-slate-200">
              <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center font-bold text-amber-700 text-sm">
                {report.warning_count}
              </div>
              <div>
                <p className="text-[11px] text-slate-500 font-medium">Cảnh báo nhắc nhở</p>
                <p className="text-sm font-bold text-slate-900">{report.warning_count} cảnh báo</p>
              </div>
            </Card>
          </div>

          {/* Bảng chi tiết các vi phạm và gợi ý sửa */}
          <Card className="border-slate-200">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider border-b border-slate-100 pb-2 mb-3">
              Chi tiết các quy tắc thẩm tra HD05 & Khuyến nghị điều chỉnh
            </h3>

            {report.violations.length === 0 ? (
              <div className="text-center py-6 text-emerald-700 text-xs font-semibold">
                ✓ Văn bản tuân thủ hoàn hảo tất cả các quy tắc thể thức của Hướng dẫn 05-HD/VPTW!
              </div>
            ) : (
              <div className="space-y-2.5">
                {report.violations.map((v, i) => (
                  <div
                    key={i}
                    className={clsx(
                      'p-3 rounded-lg border text-xs space-y-1',
                      v.severity === 'ERROR'
                        ? 'bg-red-50/60 border-red-200'
                        : 'bg-amber-50/60 border-amber-200'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[11px] text-slate-800">
                        [{v.rule_id}]
                      </span>
                      <span
                        className={clsx(
                          'text-[10px] font-bold px-2 py-0.5 rounded-full',
                          v.severity === 'ERROR'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-800'
                        )}
                      >
                        {v.severity === 'ERROR' ? 'LỖI THỂ THỨC' : 'CẢNH BÁO'}
                      </span>
                    </div>

                    <p className="text-slate-800 font-semibold">{v.message}</p>

                    <div className="text-slate-700 bg-white p-2.5 rounded-md border border-slate-200 text-[11px] leading-relaxed">
                      <strong className="text-brand-700">Khuyến nghị chuẩn hóa:</strong> {v.suggestion}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
