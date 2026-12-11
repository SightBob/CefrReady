import { inArray } from 'drizzle-orm';
import { db } from '@/db';
import { testAttempts, questions, type DbQuestion } from '@/db/schema';
import { calculateFullTestResult } from './result';
import type { AttemptPathEntry } from './state';

export interface AttemptDisplay {
  score: number;
  totalQuestions: number;
  correctAnswers: number;
}

/**
 * Full Test เก่าบางรอบบันทึก total_questions/correct_answers แบบนับช่อง Cloze
 * แยกเป็นรายข้อ (เช่น 52 ข้อแทน 45) ทำให้ /progress และ /review ไม่ตรงกับหน้าผลสอบ
 * ฟังก์ชันนี้คำนวณตัวเลขแสดงผลจาก adaptive_path ด้วยตัวเดียวกับหน้าผลสอบ
 * โดยคืน Map เฉพาะ attempt ชนิด full-test — ชนิดอื่นอ่านคอลัมน์เดิมตามปกติ
 */
export async function resolveFullTestDisplays(
  rows: Array<{ id: number; testTypeId: string }>,
): Promise<Map<number, AttemptDisplay>> {
  const displays = new Map<number, AttemptDisplay>();
  const ids = rows.filter((row) => row.testTypeId === 'full-test').map((row) => row.id);
  if (!ids.length) return displays;

  const attempts = await db
    .select({ id: testAttempts.id, adaptivePath: testAttempts.adaptivePath })
    .from(testAttempts)
    .where(inArray(testAttempts.id, ids));

  const legacyIds = new Set<number>();
  const paths = new Map<number, AttemptPathEntry[]>();
  for (const attempt of attempts) {
    const path = (attempt.adaptivePath ?? []) as AttemptPathEntry[];
    paths.set(attempt.id, path);
    for (const entry of path) if (!entry.questionSnapshot) legacyIds.add(entry.questionId);
  }

  const legacyQuestions: DbQuestion[] = legacyIds.size
    ? await db.select().from(questions).where(inArray(questions.id, [...legacyIds]))
    : [];

  for (const [id, path] of paths) {
    const result = calculateFullTestResult(path, legacyQuestions);
    displays.set(id, {
      score: result.score,
      totalQuestions: result.totalQuestions,
      correctAnswers: result.correctAnswers,
    });
  }
  return displays;
}
