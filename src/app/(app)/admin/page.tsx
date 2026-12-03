'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { adminApi } from '@/lib/api';
import {
  UserDTO,
  DepartmentDTO,
  TimelineItemDTO,
} from '@/lib/types';
import {
  getSystemRoleLabel,
  getAuditActionLabel,
  formatAuditDetail,
} from '@/lib/constants';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  Settings,
  Users,
  Building,
  History,
  UserPlus,
  ShieldAlert,
} from 'lucide-react';
import clsx from 'clsx';

export default function AdminPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'users' | 'depts' | 'audit'>('users');

  const [users, setUsers] = useState<UserDTO[]>([]);
  const [departments, setDepartments] = useState<DepartmentDTO[]>([]);
  const [logs, setLogs] = useState<TimelineItemDTO[]>([]);
  const [loading, setLoading] = useState(false);

  // Form create user
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('Vptu@2026');
  const [newFullName, setNewFullName] = useState('');
  const [newPosition, setNewPosition] = useState('Chuyên viên');
  const [newRole, setNewRole] = useState<'STAFF' | 'LEADER' | 'CLERK' | 'ADMIN'>('STAFF');
  const [newDeptId, setNewDeptId] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      if (activeTab === 'users' || activeTab === 'depts') {
        const [u, d] = await Promise.all([adminApi.listUsers(), adminApi.listDepartments()]);
        setUsers(u);
        setDepartments(d);
        if (d.length > 0 && !newDeptId) setNewDeptId(d[0].id);
      } else if (activeTab === 'audit') {
        const a = await adminApi.listAuditLogs();
        setLogs(a);
      }
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeTab]);

  if (user?.system_role !== 'ADMIN') {
    return (
      <div className="max-w-md mx-auto py-16">
        <Card className="text-center p-8">
          <ShieldAlert className="w-12 h-12 text-red-600 mx-auto mb-3" />
          <h2 className="text-base font-bold text-slate-900">Không có quyền Quản trị</h2>
          <p className="text-xs text-slate-500 mt-1">
            Khu vực này chỉ dành riêng cho tài khoản Quản trị hệ thống.
          </p>
        </Card>
      </div>
    );
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.createUser({
        username: newUsername,
        password: newPassword,
        full_name: newFullName,
        position_title: newPosition,
        system_role: newRole,
        department_id: newDeptId,
      });
      setShowCreateUser(false);
      setNewUsername('');
      setNewFullName('');
      await loadData();
    } catch (err: any) {
      alert(err.message || 'Lỗi tạo người dùng');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Settings className="w-6 h-6 text-brand-700" />
          Quản trị hệ thống
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Quản lý danh mục tài khoản cán bộ, cơ cấu phòng ban và lịch sử xử lý toàn hệ thống.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex space-x-2 border-b border-slate-200">
        <button
          onClick={() => setActiveTab('users')}
          className={clsx(
            'flex items-center gap-2 py-2.5 px-4 text-xs font-semibold border-b-2 transition',
            activeTab === 'users'
              ? 'border-brand-700 text-brand-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          )}
        >
          <Users className="w-4 h-4" /> Người dùng hệ thống
        </button>
        <button
          onClick={() => setActiveTab('depts')}
          className={clsx(
            'flex items-center gap-2 py-2.5 px-4 text-xs font-semibold border-b-2 transition',
            activeTab === 'depts'
              ? 'border-brand-700 text-brand-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          )}
        >
          <Building className="w-4 h-4" /> Đơn vị / Phòng ban
        </button>

        <button
          onClick={() => setActiveTab('audit')}
          className={clsx(
            'flex items-center gap-2 py-2.5 px-4 text-xs font-semibold border-b-2 transition',
            activeTab === 'audit'
              ? 'border-brand-700 text-brand-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          )}
        >
          <History className="w-4 h-4" /> Lịch sử xử lý hệ thống
        </button>
      </div>

      {/* NỘI DUNG TỪNG TAB */}
      {activeTab === 'users' && (
        <Card className="space-y-4">
          <div className="flex justify-between items-center border-b pb-3">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Danh sách tài khoản cán bộ ({users.length})
            </h3>
            <Button size="sm" variant="primary" onClick={() => setShowCreateUser(true)} className="gap-1.5">
              <UserPlus className="w-3.5 h-3.5" /> Cấp tài khoản cán bộ mới
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3 text-left w-32">Tên đăng nhập</th>
                  <th className="py-3 px-3 text-left">Họ và tên</th>
                  <th className="py-3 px-3 text-left w-36">Chức danh</th>
                  <th className="py-3 px-3 text-left">Đơn vị / Phòng ban</th>
                  <th className="py-3 px-3 text-center w-44">Vai trò hệ thống</th>
                  <th className="py-3 px-3 text-center w-28">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-3 text-left font-mono font-bold text-brand-700">{u.username}</td>
                    <td className="py-3 px-3 text-left font-semibold text-slate-800">{u.full_name}</td>
                    <td className="py-3 px-3 text-left text-slate-600">{u.position_title}</td>
                    <td className="py-3 px-3 text-left text-slate-600">{u.department.name}</td>
                    <td className="py-3 px-3 text-center">
                      <span className="inline-block font-medium text-[11px] text-brand-700 bg-brand-50 px-2.5 py-0.5 rounded-full border border-brand-200/60">
                        {getSystemRoleLabel(u.system_role)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className={clsx('text-[10px] font-bold px-2 py-0.5 rounded-full inline-block', u.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800')}>
                        {u.is_active ? 'Hoạt động' : 'Khóa'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'depts' && (
        <Card className="space-y-6">
          <div className="border-b pb-3">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wide">
              Cơ cấu tổ chức & Cây phân quyền phòng ban ({departments.length} đơn vị)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Phân định thẩm quyền khởi tạo hồ sơ, phê duyệt, soạn thảo và phản biện theo Quy định số 66-QĐ/TW
            </p>
          </div>

          {/* Khối Đơn vị nội bộ */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Đơn vị nội bộ Văn phòng Thành ủy Hà Nội
              </h4>
              <span className="text-[11px] text-slate-500 font-normal">
                (Thực hiện chỉ đạo, chủ trì khởi tạo, biên soạn và phê duyệt hồ sơ)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {departments
                .filter((d) => d.is_internal)
                .map((d) => {
                  const deptUsers = users.filter((u) => u.department?.id === d.id);
                  let roleDesc = '';
                  if (d.code === 'LANH_DAO_VPTU') {
                    roleDesc = 'Lãnh đạo phê duyệt đề cương, duyệt phát hành lấy ý kiến, xử lý xung đột giải trình và ký số đóng gói hồ sơ.';
                  } else if (d.code === 'PHONG_TONG_HOP') {
                    roleDesc = 'Phòng chuyên môn chủ trì: Khởi tạo hồ sơ dự thảo (UC01), xây dựng khung đề cương (UC02), phân công đề mục và tổng hợp tiếp thu giải trình.';
                  } else if (d.code === 'PHONG_KINH_TE') {
                    roleDesc = 'Phòng chuyên môn: Chủ trì hoặc phối hợp soạn thảo các đề mục chuyên đề về kinh tế, ngân sách, đầu tư và góp ý phản biện.';
                  } else if (d.code === 'PHONG_VAN_XA') {
                    roleDesc = 'Phòng chuyên môn: Chủ trì hoặc phối hợp soạn thảo các đề mục chuyên đề về văn hóa, xã hội, giáo dục, y tế và góp ý phản biện.';
                  } else if (d.code === 'VAN_THU_LUU_TRU') {
                    roleDesc = 'Văn thư - cơ yếu: Thẩm tra thể thức văn bản Đảng (Hướng dẫn 05-HD/VPTW), cấp số văn bản và lưu trữ hồ sơ.';
                  } else if (d.code === 'TRUNG_TAM_CNTT') {
                    roleDesc = 'Quản trị hệ thống: Cấp phát tài khoản công vụ, quản lý cây phòng ban và giám sát nhật ký ATTT.';
                  }

                  return (
                    <div
                      key={d.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-slate-50 transition-all flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-sm font-bold text-slate-900">{d.name}</span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                            {d.code}
                          </span>
                        </div>
                        {roleDesc && (
                          <p className="text-xs text-slate-600 leading-relaxed bg-white/70 p-2 rounded-lg border border-slate-100">
                            {roleDesc}
                          </p>
                        )}
                      </div>

                      <div className="pt-2 border-t border-slate-200/60">
                        <p className="text-[11px] font-semibold text-slate-700 mb-1">
                          Cán bộ trực thuộc ({deptUsers.length}):
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {deptUsers.length > 0 ? (
                            deptUsers.map((u) => (
                              <span
                                key={u.id}
                                className="text-[11px] px-2 py-0.5 bg-white rounded border border-slate-200 text-slate-800 font-medium shadow-2xs"
                              >
                                {u.full_name} ({u.position_title})
                              </span>
                            ))
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">Chưa có cán bộ</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Khối Đơn vị phối hợp bên ngoài */}
          <div className="space-y-3 pt-3 border-t">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-600 shrink-0" />
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Đơn vị phối hợp liên ngành (Tổ Biên tập ngoài cơ quan)
              </h4>
              <span className="text-[11px] text-slate-500 font-normal">
                (Chỉ tham gia đọc và góp ý phản biện khi dự thảo đã phát hành; không có quyền khởi tạo hồ sơ)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {departments
                .filter((d) => !d.is_internal)
                .map((d) => {
                  const deptUsers = users.filter((u) => u.department?.id === d.id);
                  return (
                    <div
                      key={d.id}
                      className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 hover:bg-amber-50/60 transition-all flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-sm font-bold text-slate-900">{d.name}</span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                            {d.code}
                          </span>
                        </div>
                        <p className="text-xs text-amber-900 leading-relaxed bg-white/70 p-2 rounded-lg border border-amber-100">
                          Đơn vị phối hợp tham gia Tổ Biên tập đóng góp ý kiến phản biện neo ngữ cảnh (UC08). Tuyệt đối không có quyền khởi tạo hồ sơ dự thảo của Đảng bộ Thành phố.
                        </p>
                      </div>

                      <div className="pt-2 border-t border-amber-200/60">
                        <p className="text-[11px] font-semibold text-slate-700 mb-1">
                          Cán bộ đại diện tham gia ({deptUsers.length}):
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {deptUsers.map((u) => (
                            <span
                              key={u.id}
                              className="text-[11px] px-2 py-0.5 bg-white rounded border border-amber-200 text-slate-800 font-medium shadow-2xs"
                            >
                              {u.full_name} ({u.position_title})
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </Card>
      )}

      {activeTab === 'audit' && (
        <Card className="space-y-4">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider border-b pb-2">
            Lịch sử xử lý toàn hệ thống ({logs.length})
          </h3>
          <div className="space-y-2 max-h-[600px] overflow-y-auto text-xs">
            {logs.map((item, idx) => {
              const detailText = formatAuditDetail(item.detail);
              return (
                <div key={idx} className="p-3 bg-slate-50 rounded border border-slate-200 flex items-start justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="font-bold text-brand-900">{getAuditActionLabel(item.action)}</span>
                    <p className="text-[11px] text-slate-600">
                      Thực hiện bởi: <strong>{item.user_name}</strong>
                    </p>
                    {detailText && (
                      <p className="text-[11px] text-slate-500 mt-0.5">{detailText}</p>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">
                    {new Date(item.at).toLocaleString('vi-VN')}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Modal Thêm người dùng */}
      {showCreateUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-5 border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 border-b pb-2 mb-3">
              Cấp phát tài khoản cán bộ mới
            </h3>
            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tên đăng nhập</label>
                <input
                  type="text"
                  required
                  className="w-full px-2.5 py-1.5 border rounded border-slate-300"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Họ và tên</label>
                <input
                  type="text"
                  required
                  className="w-full px-2.5 py-1.5 border rounded border-slate-300"
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Chức vụ / Chức danh</label>
                <input
                  type="text"
                  className="w-full px-2.5 py-1.5 border rounded border-slate-300"
                  value={newPosition}
                  onChange={(e) => setNewPosition(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Vai trò hệ thống</label>
                  <select
                    className="w-full px-2 py-1.5 border rounded border-slate-300 bg-white"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as any)}
                  >
                    <option value="STAFF">Chuyên viên</option>
                    <option value="LEADER">Lãnh đạo Văn phòng</option>
                    <option value="CLERK">Cán bộ Văn thư - Thẩm tra</option>
                    <option value="ADMIN">Quản trị hệ thống</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Đơn vị / Phòng ban</label>
                  <select
                    className="w-full px-2 py-1.5 border rounded border-slate-300 bg-white"
                    value={newDeptId}
                    onChange={(e) => setNewDeptId(e.target.value)}
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowCreateUser(false)}>
                  Hủy
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  Lưu tài khoản
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
