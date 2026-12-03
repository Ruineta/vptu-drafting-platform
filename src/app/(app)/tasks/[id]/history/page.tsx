'use client';

import React, { useState, useEffect } from 'react';
import { useTaskWorkspace } from '@/context/TaskWorkspaceContext';
import { adminApi } from '@/lib/api';
import { TimelineItemDTO } from '@/lib/types';
import { Card } from '@/components/ui/Card';
import { History, Clock, User, Shield } from 'lucide-react';

export default function TaskHistoryPage() {
  const { task } = useTaskWorkspace();
  const [logs, setLogs] = useState<TimelineItemDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!task) return;
    adminApi
      .listAuditLogs(task.id)
      .then(setLogs)
      .catch(() => setLogs([]))
      .finally(() => setLoading(false));
  }, [task?.id]);

  if (!task) return null;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <History className="w-5 h-5 text-brand-700" />
          Tiến trình lịch sử xử lý hồ sơ
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Truy vết toàn bộ các tác động, phê duyệt trạng thái và thao tác biên tập văn bản.
        </p>
      </div>

      <Card className="border-slate-200">
        {loading ? (
          <div className="text-center py-12 text-xs text-slate-500">Đang tải lịch sử xử lý...</div>
        ) : logs.length === 0 ? (
          <div className="text-center py-12 text-slate-400 text-xs">
            Chưa có sự kiện nào được ghi nhận cho hồ sơ này.
          </div>
        ) : (
          <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
            {logs.map((item, idx) => (
              <div key={idx} className="relative text-xs">
                <div className="absolute -left-6 top-0.5 w-3 h-3 rounded-full bg-brand-700 ring-4 ring-white" />
                <div className="flex items-center justify-between text-slate-500 text-[11px] mb-1">
                  <span className="flex items-center gap-1 font-mono">
                    <Clock className="w-3 h-3 text-slate-400" />
                    {new Date(item.at).toLocaleString('vi-VN')}
                  </span>
                  <span className="flex items-center gap-1 font-semibold text-slate-700">
                    <User className="w-3 h-3 text-slate-400" />
                    {item.user_name}
                  </span>
                </div>

                <div className="p-3 bg-slate-50/70 rounded-md border border-slate-200">
                  <p className="font-bold text-brand-900 mb-0.5">{item.action}</p>
                  {item.detail && (
                    <pre className="text-[10px] text-slate-600 font-mono mt-1 whitespace-pre-wrap break-all">
                      {JSON.stringify(item.detail, null, 2)}
                    </pre>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
