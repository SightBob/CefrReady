import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { questions, testAttempts } from '@/db/schema';
import { auth } from '@/lib/auth';
import { isAdminRequest } from '@/lib/admin-auth';
import { sanitizeQuestionForClient } from '@/lib/sanitize-question';
import { READINESS_FORMS, READINESS_TEST_TYPE_ID, pickReadinessForm } from '@/lib/readiness-check/forms';
import ReadinessCheckClient, { type ReadinessQuestion } from '../ReadinessCheckClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'เช็กความพร้อม A2',
  robots: { index: false },
};

export default async function ReadinessCheckPage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect('/api/auth/signin?callbackUrl=/tests/readiness/exam');
  // ชั่วคราว: เฉพาะแอดมินจนกว่าจะเปิดชุดวัด (คู่กับ /api/tests/readiness/submit)
  if (!(await isAdminRequest())) redirect('/tests');

  // รอบที่ทำเสร็จแล้ว (ใหม่สุดก่อน) — ใช้ทั้งเลือกฟอร์มและเทียบคะแนนกับครั้งก่อน
  const past = await db
    .select({ score: testAttempts.score })
    .from(testAttempts)
    .where(and(
      eq(testAttempts.userId, userId),
      eq(testAttempts.testTypeId, READINESS_TEST_TYPE_ID),
      eq(testAttempts.status, 'completed'),
    ))
    .orderBy(desc(testAttempts.completedAt));
  const form = pickReadinessForm(past.length);
  const previousPct = past[0]?.score != null ? Number(past[0].score) : null;
  const ids = READINESS_FORMS[form];
  const rows = await db.select().from(questions).where(inArray(questions.id, [...ids]));

  const ordered: ReadinessQuestion[] = ids.flatMap((id) => {
    const row = rows.find((r) => r.id === id);
    if (!row) return [];
    const q = sanitizeQuestionForClient(row);
    return [{
      id: q.id,
      testTypeId: q.testTypeId,
      questionText: q.questionText,
      optionA: q.optionA, optionB: q.optionB, optionC: q.optionC, optionD: q.optionD,
      audioUrl: q.audioUrl,
      transcript: q.transcript,
      conversation: q.conversation as ReadinessQuestion['conversation'],
      article: q.article as ReadinessQuestion['article'],
    }];
  });
  if (ordered.length !== ids.length) throw new Error(`Readiness form ${form} is missing questions`);

  return <ReadinessCheckClient form={form} round={past.length + 1} questions={ordered} previousPct={previousPct} />;
}
