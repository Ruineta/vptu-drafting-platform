'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { tasksApi } from '@/lib/api';
import { TaskSummaryDTO } from '@/lib/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { UnifiedStatusBadge } from '@/components/ui/Badge';
import { getDocumentTypeLabel } from '@/lib/constants';
import { Archive, Search, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, SquareArrowOutUpRight } from 'lucide-react';

export default function CompletedArchivePage() {
  const [tasks, setTasks] = useState<TaskSummaryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const pageSize = 20;

  const loadArchive = async (targetPage = page) => {
    try {
      setLoading(true);
      console.log(`[Kho lưu trữ] Tải danh sách hồ sơ: trang ${targetPage}, từ khóa "${searchTerm || ''}"...`);
      const res = await tasksApi.archive(searchTerm || undefined, targetPage, pageSize);
      const items = Array.isArray(res) ? res : (res as any)?.items || [];
      console.log(`[Kho lưu trữ] Nhận được ${items.length} hồ sơ.`);
      setTasks(items);
      const tot = (res as any)?.total ?? items.length;
      const tPages = (res as any)?.totalPages ?? Math.max(1, Math.ceil(tot / pageSize));
      setTotalCount(tot);
      setTotalPages(tPages);
      setPage(targetPage);
    } catch (err: any) {
      console.error('[Kho lưu trữ] Lỗi khi tải:', err);
      alert(err.message || 'Lỗi tải kho lưu trữ');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadArchive(1);
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadArchive(1);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-stone-900 flex items-center gap-2">
          <Archive className="w-6 h-6 text-brand-700" />
          Kho lưu trữ
        </h1>
        <p className="text-xs text-stone-500 mt-1">
          Lưu trữ các bộ hồ sơ văn bản đã được đóng gói và ban hành
        </p>
      </div>

      <Card>
        <form onSubmit={handleSearch} className="flex gap-2 w-full sm:w-96 mb-4">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              placeholder="Tìm kiếm hồ sơ đã hoàn thành..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 border border-stone-300 rounded-md text-xs focus:ring-1 focus:ring-brand-500 focus:outline-none"
            />
          </div>
          <Button type="submit" size="sm" variant="secondary">
            Tìm kiếm
          </Button>
        </form>

        {loading ? (
          <div className="text-center py-12 text-xs text-stone-500">Đang tải kho lưu trữ...</div>
        ) : tasks.length === 0 ? (
          <div className="text-center py-12 text-stone-400 text-xs">
            Chưa có hồ sơ văn bản nào hoàn thành đóng gói trong kho lưu trữ.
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
                    <th className="py-3 px-3 text-center w-36">Trạng thái</th>
                    <th className="py-3 px-3 text-center w-16">Mở</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tasks.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-3 text-left font-mono font-bold text-blue-700 whitespace-nowrap">
                        {t.task_code}
                      </td>
                      <td className="py-3.5 px-3 text-left max-w-sm">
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
                      <td className="py-3.5 px-3 text-center">
                        <Link
                          href={`/tasks/${t.id}/draft`}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 border border-slate-200/80 hover:border-blue-200 transition-colors shadow-2xs"
                          title="Mở hồ sơ lưu trữ"
                        >
                          <SquareArrowOutUpRight className="w-4 h-4" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* THANH ĐIỀU HƯỚNG PHÂN TRANG KHO LƯU TRỮ */}
            {totalCount > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-100 text-sm text-slate-600 mt-2">
                <div className="font-medium text-slate-500">
                  Hiển thị <span className="font-semibold text-slate-800">{(page - 1) * pageSize + 1}</span> -{' '}
                  <span className="font-semibold text-slate-800">{Math.min(page * pageSize, totalCount)}</span> trên tổng số{' '}
                  <span className="font-semibold text-blue-700">{totalCount}</span> hồ sơ lưu trữ
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={page <= 1 || loading}
                    onClick={() => loadArchive(1)}
                    className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition shadow-2xs"
                    title="Trang đầu"
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    disabled={page <= 1 || loading}
                    onClick={() => loadArchive(page - 1)}
                    className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition shadow-2xs"
                    title="Trang trước"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="flex items-center gap-1 mx-0.5">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((pNum) => (
                      <button
                        key={pNum}
                        disabled={loading}
                        onClick={() => loadArchive(pNum)}
                        className={`w-8 h-8 rounded-md text-sm font-semibold transition ${pNum === page
                          ? 'bg-blue-700 text-white shadow-xs font-bold'
                          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                          }`}
                      >
                        {pNum}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={page >= totalPages || loading}
                    onClick={() => loadArchive(page + 1)}
                    className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition shadow-2xs"
                    title="Trang sau"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    disabled={page >= totalPages || loading}
                    onClick={() => loadArchive(totalPages)}
                    className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition shadow-2xs"
                    title="Trang cuối"
                  >
                    <ChevronsRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
