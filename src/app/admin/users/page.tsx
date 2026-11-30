'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, Users, Search, Trash2, Mail, Calendar, BarChart2, ChevronUp, ChevronDown, Loader2, AlertTriangle, Shield, ShieldOff, FlaskConical, FileText } from 'lucide-react';
import { toast } from 'sonner';
import ConfirmModal from '@/components/ConfirmModal';
import { getReadiness } from '@/lib/readiness';

interface User {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  isAdmin: boolean;
  isTaster: boolean;
  createdAt: string;
  totalAttempts: number;
  avgScore: number | null;
  lastAttempt: string | null;
}

type SortKey = 'name' | 'email' | 'createdAt' | 'totalAttempts' | 'avgScore';
type SortDir = 'asc' | 'desc';

const TEST_TYPE_LABELS: Record<string, string> = {
  'focus-form': 'Focus on Form',
  'focus-meaning': 'Focus on Meaning',
  'form-meaning': 'Form & Meaning',
  listening: 'Listening',
  full: 'Full Test',
};

/** ผลสอบของผู้ใช้หนึ่งคน — เปิดหน้า /review/[attemptId] ได้ */
interface AttemptRow {
  id: number;
  testTypeId: string;
  score: string | null;
  correctAnswers: number | null;
  totalQuestions: number | null;
  completedAt: string | null;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [adminTarget, setAdminTarget] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [tasterTarget, setTasterTarget] = useState<User | null>(null);
  const [attemptsTarget, setAttemptsTarget] = useState<User | null>(null);
  const [attemptRows, setAttemptRows] = useState<AttemptRow[]>([]);
  const [attemptsLoading, setAttemptsLoading] = useState(false);

  const openAttempts = async (user: User) => {
    setAttemptsTarget(user);
    setAttemptRows([]);
    setAttemptsLoading(true);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`);
      const json = await res.json();
      if (json.success) {
        setAttemptRows(json.data ?? []);
      } else {
        toast.error('โหลดผลสอบไม่สำเร็จ', { description: json.error || 'กรุณาลองใหม่อีกครั้ง' });
      }
    } catch (err) {
      console.error('Failed to load attempts:', err);
      toast.error('เชื่อมต่อระบบไม่สำเร็จ', { description: 'ไม่สามารถโหลดผลสอบได้ กรุณาลองใหม่อีกครั้ง' });
    } finally {
      setAttemptsLoading(false);
    }
  };

  const toggleTaster = async (user: User) => {
    const next = !user.isTaster;
    const displayName = user.name ?? user.email;

    setTogglingId(user.id);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isTaster: next }),
      });
      const json = await res.json();
      if (json.success) {
        setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, isTaster: next } : u)));
        setTasterTarget(null);
        toast.success(next ? 'มอบสิทธิ์ Taster แล้ว' : 'ยกเลิกสิทธิ์ Taster แล้ว', {
          description: next
            ? `${displayName} สามารถเข้าใช้เว็บได้แม้ตอนเปิด Maintenance Mode`
            : `${displayName} จะไม่สามารถเข้าเว็บตอน Maintenance Mode ได้อีกต่อไป`,
        });
      } else {
        toast.error('อัปเดตสิทธิ์ไม่สำเร็จ', {
          description: json.error || 'กรุณาลองใหม่อีกครั้ง',
        });
      }
    } catch (err) {
      console.error('Toggle taster failed:', err);
      toast.error('อัปเดตสิทธิ์ไม่สำเร็จ', {
        description: 'เกิดปัญหาในการเชื่อมต่อ กรุณาลองใหม่อีกครั้ง',
      });
    } finally {
      setTogglingId(null);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      const res = await fetch('/api/admin/users');
      const json = await res.json();
      if (json.success) {
        setUsers(json.data);
      } else {
        toast.error('โหลดรายชื่อผู้ใช้ไม่สำเร็จ', {
          description: json.error || 'กรุณาลองใหม่อีกครั้ง',
        });
      }
    } catch (err) {
      console.error('Failed to fetch users:', err);
      toast.error('เชื่อมต่อระบบไม่สำเร็จ', {
        description: 'ไม่สามารถโหลดรายชื่อผู้ใช้ได้ กรุณาลองใหม่อีกครั้ง',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleToggleAdmin = async (user: User) => {
    const next = !user.isAdmin;
    const displayName = user.name ?? user.email;

    setTogglingId(user.id);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isAdmin: next }),
      });
      const json = await res.json();
      if (json.success) {
        setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, isAdmin: next } : u)));
        setAdminTarget(null);
        toast.success(next ? 'มอบสิทธิ์แอดมินแล้ว' : 'ยกเลิกสิทธิ์แอดมินแล้ว', {
          description: next
            ? `${displayName} สามารถเข้าถึงเครื่องมือสำหรับแอดมินได้แล้ว`
            : `${displayName} จะไม่สามารถเข้าถึงหน้าแอดมินได้หลังเข้าสู่ระบบครั้งถัดไป`,
        });
      } else {
        toast.error('อัปเดตสิทธิ์ไม่สำเร็จ', {
          description: json.error || 'กรุณาลองใหม่อีกครั้ง',
        });
      }
    } catch (err) {
      console.error('Toggle admin failed:', err);
      toast.error('อัปเดตสิทธิ์ไม่สำเร็จ', {
        description: 'เกิดปัญหาในการเชื่อมต่อ กรุณาลองใหม่อีกครั้ง',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: deleteTarget.id }),
      });
      if (res.ok) {
        setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
        toast.success('ลบผู้ใช้แล้ว', {
          description: `${deleteTarget.name ?? deleteTarget.email} ถูกนำออกจากระบบเรียบร้อย`,
        });
        setDeleteTarget(null);
      } else {
        const json = await res.json().catch(() => null);
        toast.error('ลบผู้ใช้ไม่สำเร็จ', {
          description: json?.error || 'กรุณาลองใหม่อีกครั้ง',
        });
      }
    } catch (err) {
      console.error('Delete failed:', err);
      toast.error('ลบผู้ใช้ไม่สำเร็จ', {
        description: 'เกิดปัญหาในการเชื่อมต่อ กรุณาลองใหม่อีกครั้ง',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const filtered = users
    .filter(
      (u) =>
        u.name?.toLowerCase().includes(search.toLowerCase()) ||
        u.email.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) => {
      let av: string | number | null = a[sortKey];
      let bv: string | number | null = b[sortKey];
      if (av === null) av = '';
      if (bv === null) bv = '';
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

  const SortIcon = ({ k }: { k: SortKey }) =>
    sortKey === k ? (
      sortDir === 'asc' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />
    ) : (
      <ChevronUp className="w-3.5 h-3.5 opacity-0 group-hover:opacity-40" />
    );

  const formatDate = (d: string | null) =>
    d ? new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '—';

  const scoreColor = (s: number | null) => {
    if (s === null) return 'text-slate-500';
    if (getReadiness(s) === 'ready') return 'text-emerald-600';
    if (s >= 50) return 'text-amber-600';
    return 'text-red-500';
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <Link href="/admin" className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-700 text-sm mb-3 transition-colors">
              <ArrowLeft className="w-4 h-4" /> กลับ Admin
            </Link>
            <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-3">
              <div className="bg-purple-100 p-2 rounded-xl">
                <Users className="w-7 h-7 text-purple-600" />
              </div>
              จัดการผู้ใช้งาน
            </h1>
            <p className="text-slate-500 mt-1">รายชื่อผู้ใช้งานทั้งหมดและสถิติการทดสอบ</p>
          </div>

          {/* Summary pill */}
          <div className="hidden md:flex items-center gap-3">
            <div className="bg-white rounded-xl px-5 py-3 shadow-sm border border-slate-200 text-center">
              <p className="text-2xl font-bold text-slate-900">{users.length}</p>
              <p className="text-xs text-slate-500">ผู้ใช้ทั้งหมด</p>
            </div>
            <div className="bg-white rounded-xl px-5 py-3 shadow-sm border border-slate-200 text-center">
              <p className="text-2xl font-bold text-emerald-600">
                {users.filter((u) => u.totalAttempts > 0).length}
              </p>
              <p className="text-xs text-slate-500">เคยทดสอบแล้ว</p>
            </div>
          </div>
        </div>

        {/* Search */}
        <div className="relative mb-6">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
          <input
            type="text"
            placeholder="ค้นหาชื่อหรืออีเมล..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-12 pr-4 py-3 bg-white border border-slate-200 rounded-xl shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-400 text-slate-700"
          />
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 text-primary-500 animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-20 text-center text-slate-500">
              <Users className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p>ไม่พบผู้ใช้</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-100">
                  <tr>
                    {(
                      [
                        { key: 'name', label: 'ผู้ใช้' },
                        { key: 'email', label: 'อีเมล' },
                        { key: 'createdAt', label: 'วันที่สมัคร' },
                        { key: 'totalAttempts', label: 'จำนวนทดสอบ' },
                        { key: 'avgScore', label: 'คะแนนเฉลี่ย' },
                      ] as { key: SortKey; label: string }[]
                    ).map(({ key, label }) => (
                      <th
                        key={key}
                        onClick={() => handleSort(key)}
                        className="group px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer hover:text-slate-700 select-none"
                      >
                        <span className="inline-flex items-center gap-1">
                          {label}
                          <SortIcon k={key} />
                        </span>
                      </th>
                    ))}
                    <th className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      ครั้งล่าสุด
                    </th>
                    <th className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      ผลสอบ
                    </th>
                    <th className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      แอดมิน
                    </th>
                    <th className="px-5 py-3.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filtered.map((user) => (
                    <tr key={user.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* User */}
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          {user.image ? (
                            <Image src={user.image} alt={user.name ?? user.email} width={32} height={32} className="rounded-full object-cover" />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-400 to-accent-500 flex items-center justify-center text-white text-xs font-bold">
                              {(user.name ?? user.email)[0].toUpperCase()}
                            </div>
                          )}
                          <span className="font-medium text-slate-800">{user.name ?? '—'}</span>
                        </div>
                      </td>

                      {/* Email */}
                      <td className="px-5 py-4 text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5" />
                          {user.email}
                        </span>
                      </td>

                      {/* Joined */}
                      <td className="px-5 py-4 text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" />
                          {formatDate(user.createdAt)}
                        </span>
                      </td>

                      {/* Attempts */}
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <BarChart2 className="w-4 h-4 text-slate-500" />
                          <span className={`font-semibold ${user.totalAttempts > 0 ? 'text-slate-800' : 'text-slate-300'}`}>
                            {user.totalAttempts}
                          </span>
                        </div>
                      </td>

                      {/* Avg score */}
                      <td className="px-5 py-4">
                        <span className={`font-bold text-base ${scoreColor(user.avgScore)}`}>
                          {user.avgScore !== null ? `${user.avgScore}%` : '—'}
                        </span>
                      </td>

                      {/* Last attempt */}
                      <td className="px-5 py-4 text-slate-500 text-xs">
                        {formatDate(user.lastAttempt)}
                      </td>

                      {/* Review attempts */}
                      <td className="px-5 py-4">
                        <button
                          onClick={() => void openAttempts(user)}
                          disabled={user.totalAttempts === 0}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          title="ดูผลสอบ / เฉลยของผู้ใช้คนนี้"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          ดูผล
                        </button>
                      </td>

                      {/* Admin toggle */}
                      <td className="px-5 py-4">
                        {user.email.toLowerCase() === 'pawatsaekoo@gmail.com' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700" title="Bootstrap admin — cannot be revoked via UI">
                            <Shield className="w-3.5 h-3.5" /> แอดมินหลัก
                          </span>
                        ) : (
                          <button
                            onClick={() => setAdminTarget(user)}
                            disabled={togglingId === user.id}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 active:scale-[0.98] disabled:opacity-50 ${
                              user.isAdmin
                                ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200 focus:ring-emerald-500'
                                : 'bg-slate-100 text-slate-500 hover:bg-slate-200 focus:ring-slate-400'
                            }`}
                            title={user.isAdmin ? 'ยกเลิกสิทธิ์แอดมิน' : 'มอบสิทธิ์แอดมิน'}
                          >
                            {togglingId === user.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : user.isAdmin ? (
                              <Shield className="w-3.5 h-3.5" />
                            ) : (
                              <ShieldOff className="w-3.5 h-3.5" />
                            )}
                            {user.isAdmin ? 'แอดมิน' : 'ผู้ใช้'}
                          </button>
                        )}
                      </td>

                      {/* Taster toggle */}
                      <td className="px-5 py-4">
                        <button
                          onClick={() => setTasterTarget(user)}
                          disabled={togglingId === user.id || user.isAdmin}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 active:scale-[0.98] disabled:opacity-50 ${
                            user.isTaster
                              ? 'bg-violet-100 text-violet-700 hover:bg-violet-200 focus:ring-violet-500'
                              : 'bg-slate-100 text-slate-500 hover:bg-slate-200 focus:ring-slate-400'
                          }`}
                          title={
                            user.isAdmin
                              ? 'แอดมินผ่าน maintenance อยู่แล้ว'
                              : user.isTaster
                                ? 'ยกเลิกสิทธิ์ Taster'
                                : 'มอบสิทธิ์ Taster — เข้าเว็บได้ตอน Maintenance Mode'
                          }
                        >
                          {togglingId === user.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FlaskConical className="w-3.5 h-3.5" />
                          )}
                          {user.isTaster ? 'Taster' : 'ผู้ใช้'}
                        </button>
                      </td>

                      {/* Delete */}
                      <td className="px-5 py-4">
                        <button
                          onClick={() => setDeleteTarget(user)}
                          className="p-1.5 rounded-lg text-slate-300 hover:text-red-500 hover:bg-red-50 transition-colors"
                          title="ลบผู้ใช้"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="text-center text-slate-500 text-xs mt-4">
          แสดง {filtered.length} จาก {users.length} ผู้ใช้
        </p>
      </div>

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-7">
            <div className="flex items-center gap-3 mb-4">
              <div className="bg-red-100 p-2 rounded-xl">
                <AlertTriangle className="w-6 h-6 text-red-600" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">ยืนยันการลบ</h2>
            </div>
            <p className="text-slate-600 mb-2">
              คุณแน่ใจหรือไม่ที่จะลบผู้ใช้ <span className="font-semibold text-slate-800">{deleteTarget.name ?? deleteTarget.email}</span>?
            </p>
            <p className="text-sm text-red-500 mb-6">ข้อมูลและประวัติการทดสอบทั้งหมดจะถูกลบออกอย่างถาวร</p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium transition-colors"
              >
                ยกเลิก
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white font-medium transition-colors flex items-center justify-center gap-2"
              >
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                ลบ
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={adminTarget !== null}
        title={adminTarget?.isAdmin ? 'ยกเลิกสิทธิ์แอดมิน' : 'มอบสิทธิ์แอดมิน'}
        description={
          adminTarget?.isAdmin
            ? `${adminTarget.name ?? adminTarget.email} จะเข้าถึงหน้าแอดมินไม่ได้หลังจากเข้าสู่ระบบใหม่`
            : `${adminTarget?.name ?? adminTarget?.email ?? 'ผู้ใช้นี้'} จะสามารถจัดการข้อสอบ ผู้ใช้ และข้อมูลระบบทั้งหมดได้`
        }
        confirmLabel={adminTarget?.isAdmin ? 'ยกเลิกสิทธิ์' : 'มอบสิทธิ์'}
        type={adminTarget?.isAdmin ? 'warning' : 'success'}
        isLoading={adminTarget !== null && togglingId === adminTarget.id}
        onCancel={() => setAdminTarget(null)}
        onConfirm={() => {
          if (adminTarget) void handleToggleAdmin(adminTarget);
        }}
      />

      <ConfirmModal
        isOpen={tasterTarget !== null}
        title={tasterTarget?.isTaster ? 'ยกเลิกสิทธิ์ Taster' : 'มอบสิทธิ์ Taster'}
        description={
          tasterTarget?.isTaster
            ? `${tasterTarget.name ?? tasterTarget.email} จะเข้าเว็บไม่ได้ตอน Maintenance Mode หลังเข้าสู่ระบบใหม่`
            : `${tasterTarget?.name ?? tasterTarget?.email ?? 'ผู้ใช้นี้'} จะสามารถเข้าใช้เว็บได้แม้ขณะเปิด Maintenance Mode (เหมาะกับ beta tester)`
        }
        confirmLabel={tasterTarget?.isTaster ? 'ยกเลิกสิทธิ์' : 'มอบสิทธิ์'}
        type={tasterTarget?.isTaster ? 'warning' : 'success'}
        isLoading={tasterTarget !== null && togglingId === tasterTarget.id}
        onCancel={() => setTasterTarget(null)}
        onConfirm={() => {
          if (tasterTarget) void toggleTaster(tasterTarget);
        }}
      />

      {/* ผลสอบของผู้ใช้ — เปิดหน้า /review/[attemptId] */}
      {attemptsTarget && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">ผลสอบ</h2>
                <p className="text-sm text-slate-500">{attemptsTarget.name ?? attemptsTarget.email}</p>
              </div>
              <button
                onClick={() => setAttemptsTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="ปิด"
              >
                ✕
              </button>
            </div>

            {attemptsLoading ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 className="w-6 h-6 text-primary-500 animate-spin" />
              </div>
            ) : attemptRows.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">ยังไม่มีผลสอบที่ส่งแล้ว</p>
            ) : (
              <ul className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
                {attemptRows.map((attempt) => (
                  <li key={attempt.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800">
                        {TEST_TYPE_LABELS[attempt.testTypeId] ?? attempt.testTypeId}
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatDate(attempt.completedAt)}
                        {attempt.totalQuestions ? ` · ${attempt.correctAnswers ?? 0}/${attempt.totalQuestions} ข้อ` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className={`text-sm font-bold ${scoreColor(attempt.score === null ? null : Number(attempt.score))}`}>
                        {attempt.score === null ? '—' : `${Math.round(Number(attempt.score))}%`}
                      </span>
                      <Link
                        href={`/review/${attempt.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-700 transition-colors"
                      >
                        ดูเฉลย
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
