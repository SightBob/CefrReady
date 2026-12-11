import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { questions, testAttempts, userAnswers } from '@/db/schema';
import { auth } from '@/lib/auth';
import { isAdminRequest } from '@/lib/admin-auth';
import {
  READINESS_FORMS,
  READINESS_TEST_TYPE_ID,
  getReadinessZone,
  readinessFormOf,
  scoreReadiness,
} from '@/lib/readiness-check/forms';
import { getReadinessRounds } from '@/lib/readiness-check/rounds';
import ReadinessResultView from '../../ReadinessResultView';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'ผลเช็กความพร้อม A2',
  robots: { index: false },
};

/**
 * หน้าผลชุดวัดที่มี URL ของตัวเอง — รีเฟรช/กลับมาดูจากประวัติได้ (เดิมผลอยู่แค่ใน state ของหน้าสอบ)
 * แสดงเฉพาะคะแนนรวม/รายพาร์ท ไม่เปิดเฉลย (ข้อคงที่ เปิดเฉลยแล้ววัดซ้ำไม่มีความหมาย)
 */
export default async function ReadinessResultPage(props: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await props.params;
  const id = Number(attemptId);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect(`/api/auth/signin?callbackUrl=/tests/readiness/result/${id}`);

  const [attempt] = await db
    .select()
    .from(testAttempts)
    .where(and(
      eq(testAttempts.id, id),
      eq(testAttempts.testTypeId, READINESS_TEST_TYPE_ID),
      eq(testAttempts.status, 'completed'),
    ))
    .limit(1);
  if (!attempt || (attempt.userId !== userId && !(await isAdminRequest()))) notFound();

  const answerRows = await db
    .select({ questionId: userAnswers.questionId, selectedAnswer: userAnswers.selectedAnswer })
    .from(userAnswers)
    .where(eq(userAnswers.attemptId, id));
  const form = answerRows.map((a) => readinessFormOf(a.questionId)).find((f) => f != null);
  if (!form) notFound();

  const ids = READINESS_FORMS[form];
  const [rows, rounds] = await Promise.all([
    db.select().from(questions).where(inArray(questions.id, [...ids])),
    getReadinessRounds(attempt.userId),
  ]);
  const ordered = ids.flatMap((qid) => rows.filter((r) => r.id === qid));
  const answers = Object.fromEntries(
    answerRows.filter((a) => a.selectedAnswer.trim() !== '').map((a) => [String(a.questionId), a.selectedAnswer]),
  );
  // รายพาร์ทคำนวณจากคำตอบที่เก็บไว้ · คะแนนรวมใช้ค่าที่บันทึกตอนส่ง ให้ตรงกับแถวประวัติเสมอ
  const { parts } = scoreReadiness(ordered, answers);
  const percentage = Math.round(Number(attempt.score ?? 0));
  const index = rounds.findIndex((r) => r.attemptId === id);

  return (
    <ReadinessResultView
      round={index + 1}
      roundsDone={rounds.length}
      questionCount={ids.length}
      result={{
        percentage,
        correct: attempt.correctAnswers ?? 0,
        total: attempt.totalQuestions ?? 0,
        zone: getReadinessZone(percentage),
        parts,
      }}
      previousPct={index > 0 ? rounds[index - 1].score : null}
    />
  );
}
