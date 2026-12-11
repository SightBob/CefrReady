import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { testAttempts } from '@/db/schema';
import { READINESS_TEST_TYPE_ID } from './forms';

export interface ReadinessRound {
  attemptId: number;
  /** % ที่บันทึกตอนส่ง (ยังไม่ปัด) */
  score: number;
  completedAt: Date | null;
}

/**
 * รอบชุดวัดที่ผู้ใช้ทำเสร็จแล้ว เก่าสุดก่อน — index + 1 = เลขรอบ (ใช้กับ readinessRoundLabel)
 * ใช้ร่วมกันทั้งหน้าแนะนำ หน้าผล หน้า /tests และประวัติ ให้เลขรอบตรงกันทุกที่
 */
export async function getReadinessRounds(userId: string): Promise<ReadinessRound[]> {
  const rows = await db
    .select({ id: testAttempts.id, score: testAttempts.score, completedAt: testAttempts.completedAt })
    .from(testAttempts)
    .where(and(
      eq(testAttempts.userId, userId),
      eq(testAttempts.testTypeId, READINESS_TEST_TYPE_ID),
      eq(testAttempts.status, 'completed'),
    ))
    .orderBy(asc(testAttempts.completedAt), asc(testAttempts.id));
  return rows.map((r) => ({ attemptId: r.id, score: Number(r.score ?? 0), completedAt: r.completedAt }));
}
