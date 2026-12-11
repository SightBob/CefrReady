import Link from 'next/link';
import { notFound } from 'next/navigation';
import { and, asc, eq, sql } from 'drizzle-orm';
import { ArrowLeft } from 'lucide-react';
import { db } from '@/db';
import { questions, readinessOutcomes, testAttempts, userAnswers, users } from '@/db/schema';
import { isAdminRequest } from '@/lib/admin-auth';
import {
  READINESS_FORMS,
  READINESS_NEAR_PCT,
  READINESS_REACHED_PCT,
  READINESS_TEST_TYPE_ID,
  READINESS_ZONE_LABELS,
  getReadinessZone,
  pickReadinessForm,
  type ReadinessZone,
} from '@/lib/readiness-check/forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ผลชุดวัดความพร้อม A2' };

const fmt = (d: Date | null) =>
  d ? d.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' }) : '-';

const ZONE_BADGE: Record<ReadinessZone, string> = {
  reached: 'bg-emerald-100 text-emerald-800',
  near: 'bg-amber-100 text-amber-800',
  below: 'bg-rose-100 text-rose-800',
};

const BANDS: Array<{ label: string; zone: ReadinessZone }> = [
  { label: `≥ ${READINESS_REACHED_PCT}% (ถึง A2)`, zone: 'reached' },
  { label: `${READINESS_NEAR_PCT}–${READINESS_REACHED_PCT - 1}% (ใกล้ถึง)`, zone: 'near' },
  { label: `< ${READINESS_NEAR_PCT}% (ยังไม่ถึง)`, zone: 'below' },
];

/**
 * รายงานชุดวัดความพร้อม A2 — ใช้ 2 อย่าง:
 * 1) ปรับเส้นตัดโซน: เทียบ % ชุดวัดล่าสุดของแต่ละคน กับผลสอบ มทส. จริงที่ผู้ใช้แจ้ง
 * 2) หาข้อที่มีปัญหา: % ตอบถูกรายข้อของชุดวัด
 */
export default async function AdminReadinessPage() {
  if (!(await isAdminRequest())) notFound();

  const [attempts, outcomes, itemStats] = await Promise.all([
    db
      .select({
        id: testAttempts.id,
        userId: testAttempts.userId,
        score: testAttempts.score,
        correct: testAttempts.correctAnswers,
        total: testAttempts.totalQuestions,
        completedAt: testAttempts.completedAt,
        email: users.email,
      })
      .from(testAttempts)
      .innerJoin(users, eq(users.id, testAttempts.userId))
      .where(and(eq(testAttempts.testTypeId, READINESS_TEST_TYPE_ID), eq(testAttempts.status, 'completed')))
      .orderBy(asc(testAttempts.completedAt)),
    db
      .select({ userId: readinessOutcomes.userId, passed: readinessOutcomes.passed, updatedAt: readinessOutcomes.updatedAt })
      .from(readinessOutcomes),
    db
      .select({
        questionId: userAnswers.questionId,
        testTypeId: questions.testTypeId,
        answers: sql<number>`count(*)::int`,
        correct: sql<number>`count(*) filter (where ${userAnswers.isCorrect})::int`,
      })
      .from(userAnswers)
      .innerJoin(testAttempts, eq(testAttempts.id, userAnswers.attemptId))
      .innerJoin(questions, eq(questions.id, userAnswers.questionId))
      .where(eq(testAttempts.testTypeId, READINESS_TEST_TYPE_ID))
      .groupBy(userAnswers.questionId, questions.testTypeId),
  ]);

  // รอบที่ n ของแต่ละคน → ฟอร์ม (A, B, A, …) ตามกติกาเดียวกับหน้าชุดวัด
  const seen = new Map<string, number>();
  const rows = attempts.map((a) => {
    const n = seen.get(a.userId) ?? 0;
    seen.set(a.userId, n + 1);
    const pct = Math.round(Number(a.score ?? 0));
    return { ...a, attemptNumber: n + 1, form: pickReadinessForm(n), pct, zone: getReadinessZone(pct) };
  });

  const users_ = new Set(rows.map((r) => r.userId)).size;
  const zoneCount = (z: ReadinessZone) => rows.filter((r) => r.zone === z).length;
  const avg = rows.length ? Math.round(rows.reduce((s, r) => s + r.pct, 0) / rows.length) : 0;

  // ปรับเส้น: ใช้รอบล่าสุดก่อนวันที่แจ้งผล (ไม่มี = รอบล่าสุด) ของแต่ละคนที่แจ้งผลแล้ว
  // นับเฉพาะรอบ 1–2 — รอบ 3+ ข้อซ้ำกับที่เคยทำ คะแนนสูงเกินจริง จะทำให้เส้นตัดเพี้ยน
  const calibration = outcomes.flatMap((o) => {
    const mine = rows.filter((r) => r.userId === o.userId && r.attemptNumber <= 2);
    const before = mine.filter((r) => r.completedAt && r.completedAt <= o.updatedAt);
    const last = (before.length ? before : mine).at(-1);
    return last ? [{ zone: last.zone, passed: o.passed }] : [];
  });

  const formOfQuestion = (id: number) => (READINESS_FORMS.A.includes(id) ? 'A' : READINESS_FORMS.B.includes(id) ? 'B' : '-');
  const items = [...itemStats].sort((a, b) => a.correct / a.answers - b.correct / b.answers);

  const card = 'rounded-xl border border-slate-100 bg-white p-6 shadow-sm';

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4">
          <Link href="/admin" className="text-slate-600 hover:text-primary-600"><ArrowLeft className="h-6 w-6" /></Link>
          <div>
            <h1 className="text-3xl font-bold text-slate-900">ผลชุดวัดความพร้อม A2</h1>
            <p className="mt-1 text-slate-600">เส้นตัดปัจจุบัน: ถึง A2 ≥ {READINESS_REACHED_PCT}% · ใกล้ถึง ≥ {READINESS_NEAR_PCT}% (ค่าจาก Angoff ยังไม่เทียบผลจริง)</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-6">
          {[
            ['ทำทั้งหมด', `${rows.length} ครั้ง`],
            ['ผู้ใช้', `${users_} คน`],
            ['เฉลี่ย', `${avg}%`],
            [READINESS_ZONE_LABELS.reached, zoneCount('reached')],
            [READINESS_ZONE_LABELS.near, zoneCount('near')],
            [READINESS_ZONE_LABELS.below, zoneCount('below')],
          ].map(([label, value]) => (
            <div key={String(label)} className={card}>
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
            </div>
          ))}
        </div>

        <section className={card}>
          <h2 className="text-xl font-bold text-slate-900">เทียบกับผลสอบ มทส. จริง ({calibration.length} คนที่แจ้งผล)</h2>
          <p className="mt-1 text-sm text-slate-500">
            ถ้าเส้นตัดดี: โซน &quot;ถึง A2&quot; ควรผ่านจริงเกือบทั้งหมด และโซน &quot;ยังไม่ถึง&quot; ควรผ่านน้อย · ต้องมีอย่างน้อย ~20–30 คนก่อนปรับเส้น · นับเฉพาะรอบ 1–2 (รอบ 3+ ข้อซ้ำ ไม่นำมาคิด)
          </p>
          <table className="mt-4 w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr><th className="py-2">โซนจากชุดวัดล่าสุด</th><th>แจ้งผล</th><th>ผ่านจริง</th><th>% ผ่าน</th></tr>
            </thead>
            <tbody>
              {BANDS.map((b) => {
                const inBand = calibration.filter((c) => c.zone === b.zone);
                const passed = inBand.filter((c) => c.passed).length;
                return (
                  <tr key={b.zone} className="border-t border-slate-100">
                    <td className="py-2">{b.label}</td>
                    <td>{inBand.length}</td>
                    <td>{passed}</td>
                    <td>{inBand.length ? `${Math.round((passed / inBand.length) * 100)}%` : '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section className={card}>
          <h2 className="text-xl font-bold text-slate-900">รายการล่าสุด</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-slate-500">
                <tr><th className="py-2">เวลา</th><th>ผู้ใช้</th><th>รอบ</th><th>ฟอร์ม</th><th>คะแนน</th><th>%</th><th>โซน</th></tr>
              </thead>
              <tbody>
                {[...rows].reverse().slice(0, 100).map((r) => (
                  <tr key={r.id} className="border-t border-slate-100">
                    <td className="py-2 text-slate-600">{fmt(r.completedAt)}</td>
                    <td className="max-w-[240px] truncate">{r.email ?? r.userId}</td>
                    <td>{r.attemptNumber}{r.attemptNumber > 2 && <span className="ml-1 text-xs text-slate-400">(ซ้ำ)</span>}</td>
                    <td>{r.form}</td>
                    <td>{r.correct}/{r.total}</td>
                    <td className="font-semibold">{r.pct}%</td>
                    <td><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ZONE_BADGE[r.zone]}`}>{READINESS_ZONE_LABELS[r.zone]}</span></td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr><td colSpan={7} className="py-6 text-center text-slate-500">ยังไม่มีคนทำชุดวัด</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className={card}>
          <h2 className="text-xl font-bold text-slate-900">% ตอบถูกรายข้อ (ยากสุดก่อน)</h2>
          <p className="mt-1 text-sm text-slate-500">ข้อที่ถูกน้อยผิดปกติ (เช่น ต่ำกว่า 20%) ควรตรวจเฉลย · cloze นับถูกเมื่อถูกครบทุกช่อง</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead className="text-left text-slate-500">
                <tr><th className="py-2">ข้อ</th><th>ฟอร์ม</th><th>พาร์ท</th><th>ตอบ</th><th>% ถูก</th></tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.questionId} className="border-t border-slate-100">
                    <td className="py-2"><Link href={`/admin/questions/${it.questionId}`} className="text-sky-700 hover:underline">#{it.questionId}</Link></td>
                    <td>{formOfQuestion(it.questionId)}</td>
                    <td>{it.testTypeId}</td>
                    <td>{it.answers}</td>
                    <td className="font-semibold">{Math.round((it.correct / it.answers) * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
