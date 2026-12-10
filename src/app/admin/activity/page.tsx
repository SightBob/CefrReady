import Link from 'next/link';
import { notFound } from 'next/navigation';
import { and, eq, gte, sql } from 'drizzle-orm';
import { ArrowLeft } from 'lucide-react';
import { db } from '@/db';
import { testAttempts } from '@/db/schema';
import { isAdminRequest } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'กิจกรรมรายวัน' };

const DAYS = 30;

const TYPES: Array<{ id: string; label: string }> = [
  { id: 'focus-form', label: 'Form' },
  { id: 'focus-meaning', label: 'Meaning' },
  { id: 'form-meaning', label: 'Cloze' },
  { id: 'listening', label: 'Listening' },
  { id: 'readiness-check', label: 'ชุดวัด A2' },
  { id: 'full-test', label: 'Full Test' },
];

// completed_at เก็บเป็น timestamp (UTC) — แปลงเป็นวันที่ตามเวลาไทยก่อนจัดกลุ่ม
const bangkokDay = sql<string>`to_char((${testAttempts.completedAt} AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Bangkok', 'YYYY-MM-DD')`;

/** วันที่ (เวลาไทย) ย้อนหลัง n วัน ใหม่สุดก่อน */
function lastDays(n: number): string[] {
  const todayBkk = new Date(Date.now() + 7 * 3600_000);
  return Array.from({ length: n }, (_, i) => new Date(todayBkk.getTime() - i * 86400_000).toISOString().slice(0, 10));
}

/**
 * กิจกรรมรายวัน 30 วันล่าสุด (เวลาไทย): จำนวนคนที่ทำข้อสอบเสร็จ (ไม่นับซ้ำ) + จำนวนครั้ง แยกตามประเภท
 * นับเฉพาะ attempt ที่ status = completed
 */
export default async function AdminActivityPage() {
  if (!(await isAdminRequest())) notFound();

  const since = new Date(Date.now() - (DAYS + 1) * 86400_000);
  const done = and(eq(testAttempts.status, 'completed'), gte(testAttempts.completedAt, since));

  const [totals, byType] = await Promise.all([
    db
      .select({
        day: bangkokDay,
        users: sql<number>`count(distinct ${testAttempts.userId})::int`,
        attempts: sql<number>`count(*)::int`,
      })
      .from(testAttempts)
      .where(done)
      .groupBy(bangkokDay),
    db
      .select({
        day: bangkokDay,
        testTypeId: testAttempts.testTypeId,
        users: sql<number>`count(distinct ${testAttempts.userId})::int`,
        attempts: sql<number>`count(*)::int`,
      })
      .from(testAttempts)
      .where(done)
      .groupBy(bangkokDay, testAttempts.testTypeId),
  ]);

  const days = lastDays(DAYS).map((day) => {
    const t = totals.find((r) => r.day === day);
    return {
      day,
      users: t?.users ?? 0,
      attempts: t?.attempts ?? 0,
      types: Object.fromEntries(TYPES.map((ty) => {
        const row = byType.find((r) => r.day === day && r.testTypeId === ty.id);
        return [ty.id, { users: row?.users ?? 0, attempts: row?.attempts ?? 0 }];
      })),
    };
  });
  const maxUsers = Math.max(1, ...days.map((d) => d.users));
  const last7 = days.slice(0, 7);
  const avg7 = Math.round(last7.reduce((s, d) => s + d.users, 0) / 7);

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4">
          <Link href="/admin" className="text-slate-600 hover:text-primary-600"><ArrowLeft className="h-6 w-6" /></Link>
          <div>
            <h1 className="text-3xl font-bold text-slate-900">กิจกรรมรายวัน</h1>
            <p className="mt-1 text-slate-600">จำนวนคนที่ทำข้อสอบเสร็จในแต่ละวัน (เวลาไทย) {DAYS} วันล่าสุด · คนเดียวทำหลายครั้งนับ 1 คน</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {[
            ['วันนี้', `${days[0].users} คน`],
            ['เมื่อวาน', `${days[1].users} คน`],
            ['เฉลี่ย 7 วัน', `${avg7} คน/วัน`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-100 bg-white p-6 shadow-sm">
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
            </div>
          ))}
        </div>

        <section className="rounded-xl border border-slate-100 bg-white p-6 shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="py-2">วันที่</th>
                  <th className="w-[20%]">ผู้ใช้ (ไม่นับซ้ำ)</th>
                  <th>ครั้งรวม</th>
                  {TYPES.map((t) => <th key={t.id}>{t.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day} className="border-t border-slate-100">
                    <td className="py-2 text-slate-600">{new Date(`${d.day}T00:00:00Z`).toLocaleDateString('th-TH', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <div className="h-2 rounded-full bg-sky-500" style={{ width: `${(d.users / maxUsers) * 100}%`, minWidth: d.users ? 4 : 0 }} />
                        <span className="font-semibold text-slate-900">{d.users}</span>
                      </div>
                    </td>
                    <td>{d.attempts}</td>
                    {TYPES.map((t) => {
                      const c = d.types[t.id];
                      return (
                        <td key={t.id} className={c.users ? 'text-slate-900' : 'text-slate-300'}>
                          {c.users ? <>{c.users} คน <span className="text-slate-400">· {c.attempts} ครั้ง</span></> : 0}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">ช่องประเภท = คนที่ทำประเภทนั้น · จำนวนครั้ง — &quot;ครั้ง&quot; ทุกประเภทรวมกันได้เท่ากับ &quot;ครั้งรวม&quot; แต่ &quot;คน&quot; รวมกันไม่ได้ เพราะคนเดียวทำหลายประเภทจะถูกนับในทุกช่องที่ทำ</p>
        </section>
      </div>
    </div>
  );
}
