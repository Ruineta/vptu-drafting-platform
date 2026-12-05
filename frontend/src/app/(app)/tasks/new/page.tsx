'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { tasksApi, usersApi } from '@/lib/api';
import { UserDTO } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ArrowLeft, PlusCircle, AlertCircle, Paperclip, FileText } from 'lucide-react';

interface AttachedFileItem {
  id: string;
  name: string;
  size: number;
}

const DOCUMENT_TYPES = [
  { code: 'KE_HOACH', label: 'Kế hoạch' },
  { code: 'NGHI_QUYET', label: 'Nghị quyết' },
  { code: 'CHI_THI', label: 'Chỉ thị' },
  { code: 'QUY_DINH', label: 'Quy định' },
  { code: 'QUY_CHE', label: 'Quy chế' },
  { code: 'DE_AN', label: 'Đề án' },
  { code: 'TO_TRINH', label: 'Tờ trình' },
  { code: 'QUYET_DINH', label: 'Quyết định' },
  { code: 'THONG_TRI', label: 'Thông tri' },
  { code: 'BAO_CAO', label: 'Báo cáo' },
  { code: 'THONG_BAO', label: 'Thông báo' },
  { code: 'KET_LUAN', label: 'Kết luận' },
];

export default function NewTaskPage() {
  const router = useRouter();
  const { user } = useAuth();

  const [title, setTitle] = useState('');
  const [documentType, setDocumentType] = useState(DOCUMENT_TYPES[0].code);
  const [assignmentRef, setAssignmentRef] = useState('');
  const [orientationText, setOrientationText] = useState('');
  const [deadline, setDeadline] = useState('');
  const [leaderId, setLeaderId] = useState('');
  const [leadAuthorId, setLeadAuthorId] = useState('');

  const [leaders, setLeaders] = useState<UserDTO[]>([]);
  const [staffUsers, setStaffUsers] = useState<UserDTO[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<AttachedFileItem[]>([]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const newItems: AttachedFileItem[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (!attachedFiles.some((item) => item.name === f.name)) {
        newItems.push({
          id: `file-${Date.now()}-${i}`,
          name: f.name,
          size: f.size,
        });
      }
    }
    setAttachedFiles((prev) => [...prev, ...newItems]);
    e.target.value = '';
  };

  const handleRemoveFile = (id: string) => {
    setAttachedFiles((prev) => prev.filter((item) => item.id !== id));
  };

  useEffect(() => {
    usersApi
      .list()
      .then((data) => {
        const leaderList = data.filter((u) => u.system_role === 'LEADER');
        const staffList = data.filter((u) => u.system_role === 'STAFF');
        setLeaders(leaderList);
        setStaffUsers(staffList);
        if (leaderList.length > 0) {
          setLeaderId(leaderList[0].id);
        }
        if (user?.system_role === 'STAFF') {
          setLeadAuthorId(user.id);
        } else if (staffList.length > 0) {
          setLeadAuthorId(staffList[0].id);
        }
      })
      .catch(() => {});
  }, [user]);

  const isExternalDept = user?.department?.code === 'SO_TAI_CHINH';
  const hasCreatePermission =
    (user?.system_role === 'STAFF' && !isExternalDept) ||
    user?.system_role === 'LEADER' ||
    user?.system_role === 'ADMIN';

  if (!hasCreatePermission) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <Card className="text-center p-8">
          <AlertCircle className="w-12 h-12 text-amber-600 mx-auto mb-3" />
          <h2 className="text-base font-bold text-slate-900">Không có quyền khởi tạo hồ sơ</h2>
          <p className="text-sm text-slate-600 mt-2 mb-4 leading-relaxed">
            {isExternalDept
              ? `Tài khoản của bạn thuộc ${user?.department?.name || 'đơn vị ngoài'}. Theo thiết kế phân quyền hệ thống Văn phòng Thành ủy Hà Nội, cán bộ đơn vị phối hợp bên ngoài chỉ tham gia Tổ Biên tập đóng góp ý kiến phản biện khi dự thảo được phát hành.`
              : 'Theo thiết kế quy trình, chức năng Khởi tạo hồ sơ dự thảo chỉ dành cho Chuyên viên các phòng ban chuyên môn chủ trì (Phòng Tổng hợp, Phòng Kinh tế, Phòng Văn hóa – Xã hội) hoặc Lãnh đạo Văn phòng.'}
          </p>
          <Link href="/">
            <Button variant="outline" size="sm">
              Quay lại Bàn làm việc
            </Button>
          </Link>
        </Card>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Vui lòng nhập tên dự thảo văn bản');
      return;
    }
    if (!leaderId) {
      setError('Vui lòng chọn Lãnh đạo phụ trách giao nhiệm vụ');
      return;
    }

    try {
      setLoading(true);
      setError('');
      const reference_files = attachedFiles.map((f) => ({
        title: f.name.replace(/\.[^/.]+$/, ''),
        doc_number: assignmentRef.trim() ? assignmentRef.trim().split(' ')[0] : 'Tài liệu liên quan',
        file_name: f.name,
        file_url: `/attachments/${f.name}`,
      }));

      const resolvedLeadAuthorId = user?.system_role === 'STAFF' ? user.id : leadAuthorId;
      const newTask = await tasksApi.create({
        title: title.trim(),
        document_type: documentType,
        assignment_ref: assignmentRef.trim() || undefined,
        orientation_text: orientationText.trim() || undefined,
        deadline: deadline || undefined,
        leader_id: leaderId,
        lead_author_id: resolvedLeadAuthorId,
        reference_files: reference_files.length > 0 ? reference_files : undefined,
      });
      router.push(`/tasks/${newTask.id}/draft`);
    } catch (err: any) {
      setError(err.message || 'Lỗi khởi tạo hồ sơ dự thảo');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/tasks" className="hover:text-brand-700 flex items-center gap-1 font-medium">
          <ArrowLeft className="w-3.5 h-3.5" /> Danh sách hồ sơ
        </Link>
        <span>/</span>
        <span className="font-semibold text-slate-700">Khởi tạo hồ sơ dự thảo mới</span>
      </div>

      <Card className="border-slate-200">
        <h1 className="text-lg font-bold text-slate-900 border-b border-slate-100 pb-3 mb-4 flex items-center gap-2">
          <PlusCircle className="w-5 h-5 text-brand-700" />
          Khởi tạo hồ sơ dự thảo văn bản
        </h1>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tên dự thảo văn bản <span className="text-red-600">*</span>
            </label>
            <textarea
              className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 focus:ring-1 focus:ring-blue-500 focus:outline-none font-medium"
              rows={2}
              placeholder="Ví dụ: Kế hoạch triển khai chuyển đổi số các cơ quan Đảng thành phố Hà Nội năm 2026..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Loại văn bản <span className="text-red-600">*</span>
              </label>
              <select
                className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 focus:ring-1 focus:ring-blue-500 bg-white"
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value)}
              >
                {DOCUMENT_TYPES.map((dt) => (
                  <option key={dt.code} value={dt.code}>
                    {dt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tài liệu liên quan
              </label>
              <input
                type="text"
                className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 focus:ring-1 focus:ring-blue-500"
                placeholder="Ví dụ: Văn bản giao việc, Thông báo số 124-TB/TU..."
                value={assignmentRef}
                onChange={(e) => setAssignmentRef(e.target.value)}
              />
              <div className="mt-2 space-y-2">
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 cursor-pointer transition shadow-2xs">
                    <Paperclip className="w-3.5 h-3.5 text-slate-500" />
                    <span>Chọn tệp đính kèm (có thể chọn nhiều)</span>
                    <input
                      type="file"
                      multiple
                      className="hidden"
                      accept=".pdf,.doc,.docx"
                      onChange={handleFileSelect}
                    />
                  </label>
                  {attachedFiles.length === 0 && (
                    <span className="text-xs text-slate-400 italic">
                      Chưa đính kèm tệp nào
                    </span>
                  )}
                </div>

                {attachedFiles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {attachedFiles.map((file) => (
                      <div
                        key={file.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-50/70 border border-blue-200 rounded-md text-xs text-slate-800 shadow-2xs"
                      >
                        <FileText className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                        <span className="font-medium truncate max-w-[200px]" title={file.name}>
                          {file.name}
                        </span>
                        <span className="text-[10px] text-slate-500 shrink-0">
                          ({(file.size / 1024).toFixed(0)} KB)
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(file.id)}
                          className="text-slate-400 hover:text-red-600 transition ml-0.5"
                          title="Xóa tệp này"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lãnh đạo phụ trách <span className="text-red-600">*</span>
              </label>
              <select
                className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 focus:ring-1 focus:ring-blue-500 bg-white"
                value={leaderId}
                onChange={(e) => setLeaderId(e.target.value)}
              >
                {leaders.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} – {u.position_title}
                  </option>
                ))}
              </select>
            </div>

            {user?.system_role !== 'STAFF' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chuyên viên chủ trì <span className="text-red-600">*</span>
                </label>
                <select
                  className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 focus:ring-1 focus:ring-blue-500 bg-white"
                  value={leadAuthorId}
                  onChange={(e) => setLeadAuthorId(e.target.value)}
                >
                  {staffUsers
                    .filter((u) => u.department?.code !== 'SO_TAI_CHINH')
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name} – {u.department?.name || u.position_title}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Hạn hoàn thành dự kiến
              </label>
              <input
                type="date"
                className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 focus:ring-1 focus:ring-blue-500 bg-white"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Định hướng chỉ đạo của Lãnh đạo
            </label>
            <textarea
              className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 focus:ring-1 focus:ring-blue-500"
              rows={3}
              placeholder="Nhập yêu cầu mục tiêu, phạm vi tác động, lộ trình và các trọng tâm theo chỉ đạo của Lãnh đạo..."
              value={orientationText}
              onChange={(e) => setOrientationText(e.target.value)}
            />
          </div>

          {error && (
            <div className="p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-3 border-t">
            <Link href="/">
              <Button type="button" variant="outline" size="md">
                Hủy bỏ
              </Button>
            </Link>
            <Button type="submit" variant="primary" size="md" loading={loading}>
              Khởi tạo hồ sơ dự thảo
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
