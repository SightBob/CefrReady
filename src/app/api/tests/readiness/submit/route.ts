import { NextResponse } from 'next/server';
import { z } from 'zod';
import { inArray } from 'drizzle-orm';
import { db } from '@/db';
import { questions, testAttempts, userAnswers } from '@/db/schema';
import { auth } from '@/lib/auth';
import { isAdminRequest } from '@/lib/admin-auth';
import { validateOrigin, checkIpThrottle, checkUserRateLimit } from '@/lib/api-security';
import { READINESS_FORMS, READINESS_TEST_TYPE_ID, scoreReadiness } from '@/lib/readiness-check/forms';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  form: z.enum(['A', 'B']),
  // key = questionId, value = ตัวเลือก (A–D) หรือ JSON คำตอบรายช่องของ cloze
  answers: z.record(z.string().regex(/^\d+$/), z.string().max(5_000)),
  startedAt: z.string().datetime().optional(),
});

/** POST /api/tests/readiness/submit — ส่งคำตอบชุดวัดความพร้อม A2 ทั้งชุดครั้งเดียว */
export async function POST(request: Request) {
  const originError = validateOrigin(request);
  if (originError) return originError;
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  // ชั่วคราว: เปิดเฉพาะแอดมินจนกว่าจะเปิดชุดวัดให้ผู้ใช้ (คู่กับ /tests/readiness)
  if (!(await isAdminRequest())) {
    return NextResponse.json({ success: false, error: 'ชุดวัดยังไม่เปิดให้ใช้งาน' }, { status: 403 });
  }

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ success: false, error: parsed.error.flatten() }, { status: 400 });
  const { form, answers, startedAt } = parsed.data;

  const errors = await Promise.all([
    checkIpThrottle(request, { keySuffix: 'readiness-submit' }),
    checkUserRateLimit(userId, { windowMs: 60_000, maxRequests: 5, keySuffix: 'readiness-submit' }),
  ]);
  for (const error of errors) if (error) return error;

  try {
    const ids = READINESS_FORMS[form];
    const rows = await db.select().from(questions).where(inArray(questions.id, [...ids]));
    if (rows.length !== ids.length) throw new Error(`Form ${form} missing questions`);
    const ordered = ids.map((id) => rows.find((row) => row.id === id)!);
    const result = scoreReadiness(ordered, answers);

    const now = new Date();
    const started = startedAt && new Date(startedAt) < now ? new Date(startedAt) : now;
    const attemptId = await db.transaction(async (tx) => {
      const [attempt] = await tx.insert(testAttempts).values({
        userId,
        testTypeId: READINESS_TEST_TYPE_ID,
        score: result.rawPercentage.toFixed(2),
        totalQuestions: result.total,
        correctAnswers: result.correct,
        startedAt: started,
        completedAt: now,
        status: 'completed',
      }).returning({ id: testAttempts.id });
      await tx.insert(userAnswers).values(result.results.map((r) => ({
        attemptId: attempt.id,
        questionId: r.questionId,
        selectedAnswer: r.userAnswer,
        isCorrect: r.isCorrect,
        createdAt: now,
      })));
      return attempt.id;
    });

    return NextResponse.json({
      success: true,
      data: {
        attemptId,
        form,
        percentage: result.percentage,
        correct: result.correct,
        total: result.total,
        zone: result.zone,
        parts: result.parts,
      },
    });
  } catch (error) {
    console.error('[readiness/submit] Failed:', error);
    return NextResponse.json({ success: false, error: 'บันทึกผลไม่สำเร็จ' }, { status: 500 });
  }
}
