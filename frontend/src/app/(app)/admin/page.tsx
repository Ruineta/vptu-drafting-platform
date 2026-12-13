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
  X,
} from 'lucide-react';
import clsx from 'clsx';

export default function AdminPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'users' | 'depts' | 'audit'>('users');

  const [users, setUsers] = useState<UserDTO[]>([]);
  const [departments, setDepartments] = useState<DepartmentDTO[]>([]);
  const [logs, setLogs] = useState<TimelineItemDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);

  // Form create user
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPosition, setNewPosition] = useState('Chuyên viên');
  const [newRole, setNewRole] = useState<'STAFF' | 'LEADER' | 'ADMIN'>('STAFF');
  const [newDeptId, setNewDeptId] = useState('');

  const loadData = async () => {
    setLoading(true);
    setAdminError('');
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
      setAdminError(err.message || 'Không thể tải dữ liệu quản trị');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.system_role !== 'ADMIN') return;
    loadData();
  }, [activeTab, user?.system_role]);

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
    if (!newPassword || newPassword.length < 6) {
      setAdminError('Mật khẩu khởi tạo phải có ít nhất 6 ký tự');
      return;
    }
    try {
      setCreatingUser(true);
      setAdminError('');
      await adminApi.createUser({
        username: newUsername.trim(),
        password: newPassword,
        full_name: newFullName.trim(),
        position_title: newPosition.trim(),
        system_role: newRole,
        department_id: newDeptId,
      });
      setShowCreateUser(false);
      setNewUsername('');
      setNewPassword('');
      setNewFullName('');
      await loadData();
    } catch (err: any) {
      setAdminError(err.message || 'Lỗi tạo người dùng');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleUserActive = async (targetUser: UserDTO) => {
    try {
      setAdminError('');
      await adminApi.patchUser(targetUser.id, { is_active: !targetUser.is_active });
      await loadData();
    } catch (err: any) {
      setAdminError(err.message || 'Không thể cập nhật trạng thái tài khoản');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
        <Settings className="w-6 h-6 text-blue-700" />
        Quản trị hệ thống
      </h1>

      {adminError && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-2">
          <span>{adminError}</span>
          <button
            type="button"
            onClick={() => setAdminError('')}
            className="text-xs font-semibold text-red-800 hover:underline cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex space-x-2 border-b border-slate-200">
        <button
          onClick={() => setActiveTab('users')}
          className={clsx(
            'flex items-center gap-2 py-2.5 px-4 text-sm font-semibold border-b-2 transition',
            activeTab === 'users'
              ? 'border-blue-700 text-blue-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          )}
        >
          <Users className="w-4 h-4" /> Người dùng
        </button>
        <button
          onClick={() => setActiveTab('depts')}
          className={clsx(
            'flex items-center gap-2 py-2.5 px-4 text-sm font-semibold border-b-2 transition',
            activeTab === 'depts'
              ? 'border-blue-700 text-blue-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          )}
        >
          <Building className="w-4 h-4" /> Đơn vị
        </button>

        <button
          onClick={() => setActiveTab('audit')}
          className={clsx(
            'flex items-center gap-2 py-2.5 px-4 text-sm font-semibold border-b-2 transition',
            activeTab === 'audit'
              ? 'border-blue-700 text-blue-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          )}
        >
          <History className="w-4 h-4" /> Nhật ký hệ thống
        </button>
      </div>

      {/* NỘI DUNG TỪNG TAB */}
      {activeTab === 'users' && (
        <Card className="space-y-4">
          <div className="flex justify-between items-center border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-800">
              Danh sách tài khoản ({users.length})
            </h3>
            <Button size="sm" variant="primary" onClick={() => setShowCreateUser(true)} className="gap-1.5">
              <UserPlus className="w-3.5 h-3.5" /> Cấp tài khoản mới
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-xs uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-3 text-left w-36">Tên đăng nhập</th>
                  <th className="py-3 px-3 text-left">Họ và tên</th>
                  <th className="py-3 px-3 text-left w-40">Chức danh</th>
                  <th className="py-3 px-3 text-left">Đơn vị</th>
                  <th className="py-3 px-3 text-center w-44">Vai trò</th>
                  <th className="py-3 px-3 text-center w-28">Trạng thái</th>
                  <th className="py-3 px-3 text-center w-24">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Đang tải danh sách tài khoản...
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Chưa có tài khoản cán bộ nào.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-3 text-left font-mono font-bold text-blue-700">{u.username}</td>
                      <td className="py-3 px-3 text-left font-semibold text-slate-900">{u.full_name}</td>
                      <td className="py-3 px-3 text-left text-slate-600">{u.position_title}</td>
                      <td className="py-3 px-3 text-left text-slate-700">{u.department.name}</td>
                      <td className="py-3 px-3 text-center">
                        <span className="inline-block font-semibold text-xs text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-md border border-blue-200/80">
                          {getSystemRoleLabel(u.system_role)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className={clsx('text-xs font-semibold px-2.5 py-0.5 rounded-md inline-block border', u.is_active ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-red-50 text-red-800 border-red-200')}>
                          {u.is_active ? 'Hoạt động' : 'Khóa'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        {u.id !== user.id && (
                          <button
                            type="button"
                            onClick={() => void handleToggleUserActive(u)}
                            className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                          >
                            {u.is_active ? 'Khóa' : 'Mở khóa'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'depts' && (
        <Card className="space-y-6">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-800">
              Cơ cấu đơn vị ({departments.length})
            </h3>
          </div>

          {/* Khối Đơn vị nội bộ */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Đơn vị nội bộ
              </h4>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {departments
                .filter((d) => d.is_internal)
                .map((d) => {
                  const deptUsers = users.filter((u) => u.department?.id === d.id);
                  return (
                    <div
                      key={d.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition-all flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">{d.name}</span>
                        <span className="text-xs font-medium text-slate-500 shrink-0">
                          {deptUsers.length} cán bộ
                        </span>
                      </div>

                      <div className="pt-2 border-t border-slate-200/70 flex flex-wrap gap-1.5">
                        {deptUsers.length > 0 ? (
                          deptUsers.map((u) => (
                            <span
                              key={u.id}
                              className="text-xs px-2.5 py-1 bg-white rounded-md border border-slate-200 text-slate-800 font-medium shadow-2xs"
                            >
                              {u.full_name} ({u.position_title})
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-slate-400 italic">Chưa có cán bộ</span>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Khối Đơn vị phối hợp bên ngoài */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0" />
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Đơn vị phối hợp bên ngoài
              </h4>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {departments
                .filter((d) => !d.is_internal)
                .map((d) => {
                  const deptUsers = users.filter((u) => u.department?.id === d.id);
                  return (
                    <div
                      key={d.id}
                      className="p-4 rounded-xl border border-amber-200/80 bg-amber-50/30 hover:bg-amber-50/50 transition-all flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">{d.name}</span>
                        <span className="text-xs font-medium text-amber-800 shrink-0">
                          {deptUsers.length} cán bộ
                        </span>
                      </div>

                      <div className="pt-2 border-t border-amber-200/60 flex flex-wrap gap-1.5">
                        {deptUsers.length > 0 ? (
                          deptUsers.map((u) => (
                            <span
                              key={u.id}
                              className="text-xs px-2.5 py-1 bg-white rounded-md border border-amber-200 text-slate-800 font-medium shadow-2xs"
                            >
                              {u.full_name} ({u.position_title})
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-slate-400 italic">Chưa có cán bộ</span>
                        )}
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
          <h3 className="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2.5">
            Nhật ký xử lý hệ thống ({logs.length})
          </h3>
          <div className="space-y-2 max-h-[600px] overflow-y-auto text-sm">
            {logs.map((item, idx) => {
              const detailText = formatAuditDetail(item.detail);
              return (
                <div key={idx} className="p-3 bg-slate-50/70 rounded-lg border border-slate-200 flex items-start justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="font-bold text-blue-900">{getAuditActionLabel(item.action)}</span>
                    <p className="text-xs text-slate-600">
                      Thực hiện bởi: <strong>{item.user_name}</strong>
                    </p>
                    {detailText && (
                      <p className="text-xs text-slate-500 mt-0.5">{detailText}</p>
                    )}
                  </div>
                  <span className="text-xs font-mono text-slate-400 shrink-0">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="relative py-3.5 px-6 border-b border-slate-200 flex items-center justify-center">
              <h3 className="text-base font-bold text-slate-900 text-center">
                Cấp tài khoản cán bộ mới
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateUser(false)}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                title="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="p-5 space-y-3 text-xs">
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
                <label className="block font-semibold text-slate-700 mb-1">Mật khẩu khởi tạo</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Tối thiểu 6 ký tự"
                  className="w-full px-2.5 py-1.5 border rounded border-slate-300"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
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
                <Button type="submit" variant="primary" size="sm" loading={creatingUser}>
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
