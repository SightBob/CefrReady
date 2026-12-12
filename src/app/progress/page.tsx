import type { Metadata } from 'next';
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { userProgress, testAttempts, testTypes, users, tapReasonSubmissions } from '@/db/schema';
import { eq, desc, and, sql, isNotNull } from 'drizzle-orm';
import ProgressContent from './ProgressContent';
import { resolveFullTestDisplays } from '@/lib/full-test/display';
import { READINESS_TEST_TYPE_ID, readinessRoundLabel } from '@/lib/readiness-check/forms';
import { getReadinessRounds } from '@/lib/readiness-check/rounds';
import { OG_IMAGE } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'ความก้าวหน้าของคุณ',
  description: 'ดูความก้าวหน้าและสถิติการฝึกแนวข้อสอบ A2 พร้อมสถานะความพร้อมก่อนสอบ',
  alternates: { canonical: 'https://cefr-ready.site/progress' },
  // หน้าส่วนตัว (ไม่ล็อกอินเห็นแค่ปุ่มเข้าสู่ระบบ) — ไม่มีอะไรให้ค้นเจอ
  robots: { index: false, follow: true },
  openGraph: {
    ...OG_IMAGE,
    title: 'ความก้าวหน้าของคุณ | CEFR Ready',
    description: 'ดูความก้าวหน้าและสถิติการฝึกแนวข้อสอบ A2 พร้อมสถานะความพร้อมก่อนสอบ',
    url: 'https://cefr-ready.site/progress',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ความก้าวหน้าของคุณ | CEFR Ready',
    description: 'ดูความก้าวหน้าและสถิติการฝึกแนวข้อสอบ A2 พร้อมสถานะความพร้อมก่อนสอบ',
  },
};

import TestsLoginPrompt from '../tests/TestsLoginPrompt';
import { ArrowLeft, Lock } from 'lucide-react';
import Link from 'next/link';

export default async function ProgressPage() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <Link href="/" className="inline-flex items-center gap-2 text-slate-600 hover:text-primary-600 transition-colors mb-4">
            <ArrowLeft className="w-5 h-5" />
            Back to Home
          </Link>
          <h1 className="text-3xl md:text-4xl font-bold text-slate-900">Your Progress</h1>
          <p className="text-slate-600 mt-2">Track your improvement and view test history</p>
        </div>
        
        <TestsLoginPrompt />
        
        <div className="mt-8 opacity-50 pointer-events-none relative blur-sm">
           <div className="h-64 bg-slate-100 rounded-2xl border border-slate-200"></div>
        </div>
      </div>
    );
  }

  // Fetch progress data server-side
  const [progressByType, recentAttempts, allTestTypes, overallAgg, profileRow, rewardAgg, levelByType] = await Promise.all([
    db.select().from(userProgress).where(eq(userProgress.userId, session.user.id)),
    db
      .select({
        id: testAttempts.id,
        testTypeId: testAttempts.testTypeId,
        score: testAttempts.score,
        totalQuestions: testAttempts.totalQuestions,
        correctAnswers: testAttempts.correctAnswers,
        cefrLevel: testAttempts.cefrLevel,
        completedAt: testAttempts.completedAt,
      })
      .from(testAttempts)
      .where(and(eq(testAttempts.userId, session.user.id), eq(testAttempts.status, 'completed')))
      .orderBy(desc(testAttempts.completedAt))
      // Figma 172:497 — history panel is filtered by a day-range dropdown
      // (7/30/90/total) in the client, so fetch enough rows to filter.
      .limit(200),
    db.select().from(testTypes),
    db
      .select({
        totalTests: sql<number>`COALESCE(SUM(${userProgress.testsTaken}), 0)`,
        overallAverage: sql<number>`COALESCE(
          ROUND(
            SUM(${userProgress.averageScore}::numeric * ${userProgress.testsTaken})
            / NULLIF(SUM(${userProgress.testsTaken}), 0)
          ), 0
        )`,
      })
      .from(userProgress)
      .where(eq(userProgress.userId, session.user.id)),
    db
      .select({
        name: users.name,
        email: users.email,
        image: users.image,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1),
    // "คะแนนเก็บ" รวมจากเหตุผล Tap & Select — นับเฉพาะแถวที่ admin ให้คะแนนแล้ว
    // (แถวจะเกิดเฉพาะข้อย่อยที่ผู้เรียนเขียนเหตุผลจริง จึงมีแต่คนที่เขียนที่มีคะแนน)
    db
      .select({
        totalPoints: sql<number>`COALESCE(SUM(${tapReasonSubmissions.rewardPoints}), 0)`,
      })
      .from(tapReasonSubmissions)
      .where(
        and(
          eq(tapReasonSubmissions.userId, session.user.id),
          isNotNull(tapReasonSubmissions.rewardPoints)
        )
      ),
    // ระดับของผลล่าสุดต่อพาร์ท — Full Test เก็บระดับที่คำนวณตอนส่งไว้แล้ว
    // การ์ดสรุปจึงใช้ค่านี้ ไม่ใช่ประมาณจากคะแนนเฉลี่ย (เดิมการ์ดขึ้น A1
    // ขณะที่แถวประวัติของผลเดียวกันขึ้น A2)
    db.execute(sql`
      SELECT DISTINCT ON (test_type_id) test_type_id, cefr_level
      FROM test_attempts
      WHERE user_id = ${session.user.id}
        AND status = 'completed'
        AND cefr_level IS NOT NULL
      ORDER BY test_type_id, completed_at DESC NULLS LAST
    `),
  ]);

  // Build test type name map
  const testTypeMap = new Map<string, { name: string; icon: string }>();
  allTestTypes.forEach((tt) => {
    testTypeMap.set(tt.id, { name: tt.name, icon: tt.icon || '' });
  });

  const latestLevelByType = new Map<string, string>();
  for (const row of levelByType.rows as Array<{ test_type_id: string; cefr_level: string }>) {
    latestLevelByType.set(row.test_type_id, row.cefr_level);
  }

  // Build per-category breakdown (still needs rows; overall is computed by SQL)
  const byCategory = progressByType.map((p) => {
    const testsTaken = p.testsTaken || 0;
    const avgScore =
      typeof p.averageScore === 'string'
        ? parseFloat(p.averageScore)
        : p.averageScore || 0;
    return {
      testTypeId: p.testTypeId,
      averageScore: avgScore,
      testsTaken,
      cefrLevel: latestLevelByType.get(p.testTypeId) ?? null,
    };
  });

  const totalTests = Number(overallAgg?.[0]?.totalTests ?? 0);
  const overallAverage = Number(overallAgg?.[0]?.overallAverage ?? 0);
  // pg คืน SUM() ของ integer มาเป็น string → แปลงเป็น number ก่อนส่งให้ UI
  const rewardPoints = Number(rewardAgg?.[0]?.totalPoints ?? 0);

  // Full Test แถวเก่านับช่อง Cloze เป็นรายข้อ — คำนวณใหม่จาก adaptive_path ให้ตรงหน้าผลสอบ
  const attemptDisplays = await resolveFullTestDisplays(recentAttempts);

  // ชุดวัด A2: ชื่อเต็มยาวจนถูกตัดในแถวประวัติ → ชื่อสั้น + ชื่อรอบ (ก่อนฝึก/ก่อนสอบ/วัดซ้ำ)
  const readinessRoundOf = new Map(
    (recentAttempts.some((a) => a.testTypeId === READINESS_TEST_TYPE_ID) ? await getReadinessRounds(session.user.id) : [])
      .map((r, i) => [r.attemptId, i + 1]),
  );

  const formattedAttempts = recentAttempts.map((attempt) => {
    const display = attemptDisplays.get(attempt.id);
    return {
      id: attempt.id,
      testTypeId: attempt.testTypeId,
      testTypeName: attempt.testTypeId === READINESS_TEST_TYPE_ID
        ? 'ชุดวัด A2'
        : testTypeMap.get(attempt.testTypeId)?.name || attempt.testTypeId,
      subLabel: readinessRoundOf.has(attempt.id) ? readinessRoundLabel(readinessRoundOf.get(attempt.id)!, 'short') : null,
      score: display?.score ?? (typeof attempt.score === 'string' ? parseFloat(attempt.score) : attempt.score || 0),
      totalQuestions: display?.totalQuestions ?? (attempt.totalQuestions || 0),
      correctAnswers: display?.correctAnswers ?? (attempt.correctAnswers || 0),
      // Full Test: ระดับที่คำนวณตอนส่ง (ตรงกับหน้าผลสอบ) · พาร์ทอื่น = null → ประมาณจากเปอร์เซ็นต์
      cefrLevel: attempt.cefrLevel ?? null,
      completedAt: attempt.completedAt ? String(attempt.completedAt) : '',
    };
  });

  const profile = profileRow?.[0];

  const progressData = {
    overall: { testsTaken: totalTests, averageScore: overallAverage },
    rewardPoints,
    byCategory,
    recentAttempts: formattedAttempts,
    // Every test type in the catalogue, so the mobile picker can offer all of
    // them even when the user has never attempted one (they then show 0).
    testTypes: allTestTypes.map((tt) => ({ id: tt.id, name: tt.name })),
  };

  return (
    <ProgressContent
      progress={progressData}
      user={{
        name: profile?.name ?? session.user.name ?? session.user.email?.split('@')[0] ?? 'User',
        email: profile?.email ?? session.user.email ?? null,
        image: profile?.image ?? session.user.image ?? null,
        joinedAt: profile?.createdAt ? profile.createdAt.toISOString() : null,
      }}
    />
  );
}
