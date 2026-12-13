'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { dashboardApi, tasksApi } from '@/lib/api';
import { DashboardDTO, TaskSummaryDTO } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { Pagination } from '@/components/common/Pagination';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { UnifiedStatusBadge } from '@/components/ui/Badge';
import { getDocumentTypeLabel } from '@/lib/constants';
import {
  FileText,
  Clock,
  CheckCircle2,
  AlertCircle,
  PlusCircle,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  SquareArrowOutUpRight,
} from 'lucide-react';

export default function DashboardPage() {
  const [data, setData] = useState<DashboardDTO | null>(null);
  const [tasks, setTasks] = useState<TaskSummaryDTO[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [loadError, setLoadError] = useState('');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const pageSize = 20;
  const { hasScope } = useAuth();

  useEffect(() => {
    dashboardApi
      .get()
      .then(setData)
      .catch((err) => console.error('Lỗi tải thống kê bàn làm việc:', err));
  }, []);

  const loadTasks = async (targetPage = page, queryOverride?: string) => {
    const qVal = queryOverride !== undefined ? queryOverride : appliedSearch;
    try {
      setLoadingTasks(true);
      setLoadError('');
      const res = await tasksApi.list('mine', qVal || undefined, targetPage, pageSize);
      setTasks(res);
      const tot = (res as any).total ?? res.length;
      const tPages = (res as any).totalPages ?? Math.max(1, Math.ceil(tot / pageSize));
      setTotalCount(tot);
      setTotalPages(tPages);
      setPage(targetPage);
    } catch (err: any) {
      setLoadError(err.message || 'Lỗi tải danh sách hồ sơ');
    } finally {
      setLoadingTasks(false);
    }
  };

  useEffect(() => {
    loadTasks(1, '');
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedSearch(searchTerm);
    loadTasks(1, searchTerm);
  };

  const stats = data?.stats || { total: 0, in_progress: 0, waiting_me: 0, finalized: 0 };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Tiêu đề & Nút khởi tạo nhanh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
          Bàn làm việc
        </h1>

        {hasScope('task:create') && (
          <Link href="/tasks/new">
            <Button variant="primary" size="md" className="gap-2 shadow-xs">
              <PlusCircle className="w-4 h-4" /> Khởi tạo hồ sơ mới
            </Button>
          </Link>
        )}
      </div>

      {loadError && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => loadTasks(page)}>
            Thử lại
          </Button>
        </div>
      )}

      {/* Thẻ KPI thống kê */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="flex items-center gap-3.5 p-4">
          <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-700 shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Tổng số hồ sơ</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums">{stats.total}</p>
          </div>
        </Card>

        <Card className="flex items-center gap-3.5 p-4">
          <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center text-amber-700 shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Đang triển khai</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums">{stats.in_progress}</p>
          </div>
        </Card>

        <Card className="flex items-center gap-3.5 p-4">
          <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-blue-700 shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Chờ tôi xử lý</p>
            <p className="text-2xl font-bold text-blue-700 tabular-nums">{stats.waiting_me}</p>
          </div>
        </Card>

        <Card className="flex items-center gap-3.5 p-4">
          <div className="w-10 h-10 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-700 shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Đã hoàn thành</p>
            <p className="text-2xl font-bold text-emerald-700 tabular-nums">{stats.finalized}</p>
          </div>
        </Card>
      </div>

      {/* Danh sách Hồ sơ dự thảo văn bản */}
      <Card>
        <div className="flex flex-col sm:flex-row gap-3 justify-between items-center mb-4">
          <form onSubmit={handleSearch} className="flex gap-2 w-full sm:w-96">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Tìm mã số hoặc tên văn bản..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-9 pl-9 pr-3 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <Button type="submit" size="sm" variant="secondary" className="h-9 px-4 text-sm">
              Tìm
            </Button>
          </form>
        </div>

        {loadingTasks ? (
          <div className="text-center py-12 text-sm text-slate-500">
            Đang tải dữ liệu hồ sơ...
          </div>
        ) : tasks.length === 0 ? (
          <div className="text-center py-12 text-sm text-slate-400">
            Không tìm thấy hồ sơ văn bản nào phù hợp với tiêu chí lọc.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-xs uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-3 text-left w-32">Mã hồ sơ</th>
                    <th className="py-3 px-3 text-left">Tên dự thảo văn bản</th>
                    <th className="py-3 px-3 text-left w-36">Loại văn bản</th>
                    <th className="py-3 px-3 text-left w-40">Lãnh đạo</th>
                    <th className="py-3 px-3 text-center w-40">Trạng thái</th>
                    <th className="py-3 px-3 text-center w-32">Hạn nộp</th>
                    <th className="py-3 px-3 text-center w-16">Mở</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tasks.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-3 text-left font-mono font-bold text-blue-700 whitespace-nowrap">
                        {t.task_code}
                      </td>
                      <td className="py-3.5 px-3 text-left">
                        <Link
                          href={`/tasks/${t.id}/draft`}
                          className="font-semibold text-slate-900 hover:text-blue-700 block line-clamp-2 leading-relaxed"
                        >
                          {t.title}
                        </Link>
                      </td>
                      <td className="py-3.5 px-3 text-left">
                        <span className="inline-block px-3 py-1 rounded-md bg-slate-100 text-slate-800 text-xs font-bold border border-slate-300 shadow-2xs whitespace-nowrap">
                          {getDocumentTypeLabel(t.document_type)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-left text-slate-800 font-medium whitespace-nowrap">
                        {t.leader?.full_name || 'Chưa phân công'}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <div className="flex justify-center">
                          <UnifiedStatusBadge state={t.workflow_state} gate={t.pending_gate} />
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-center text-slate-600 font-mono text-xs whitespace-nowrap">
                        {t.deadline ? new Date(t.deadline).toLocaleDateString('vi-VN') : '—'}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <Link
                          href={`/tasks/${t.id}/draft`}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 border border-slate-200/80 hover:border-blue-200 transition-colors shadow-2xs"
                          title="Mở hồ sơ"
                        >
                          <SquareArrowOutUpRight className="w-4 h-4" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* THANH ĐIỀU HƯỚNG PHÂN TRANG (PAGINATION CONTROLS) */}
            {totalCount > 0 && (
              <Pagination
                currentPage={page}
                totalItems={totalCount}
                pageSize={pageSize}
                onPageChange={(pNum) => loadTasks(pNum)}
              />
            )}
          </>
        )}
      </Card>
    </div>
  );
}
