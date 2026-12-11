import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { testAttempts, userAnswers, questions, testTypes } from '@/db/schema';
import { eq, inArray, asc } from 'drizzle-orm';
import type { AttemptPathEntry } from '@/lib/full-test/state';
import type { DbQuestion } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth-utils';
import { isAdminRequest } from '@/lib/admin-auth';
import { isQuestionChangedSinceAttempt } from '@/lib/review-legacy';
import { resolveFullTestDisplays } from '@/lib/full-test/display';
import { READINESS_TEST_TYPE_ID } from '@/lib/readiness-check/forms';

export const dynamic = 'force-dynamic';

/**
 * GET /api/tests/attempts/[attemptId]
 * Fetch a test attempt with full question details and user answers for review.
 */
export async function GET(request: NextRequest, props: { params: Promise<{ attemptId: string }> }) {
  const params = await props.params;
  try {
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 }
      );
    }

    const attemptId = parseInt(params.attemptId);
    if (isNaN(attemptId)) {
      return NextResponse.json(
        { success: false, error: 'Invalid attempt ID' },
        { status: 400 }
      );
    }

    // Fetch attempt; owner only — ยกเว้นแอดมินที่ดูผลผู้เรียนจาก /admin/users
    const attempt = await db
      .select()
      .from(testAttempts)
      .where(eq(testAttempts.id, attemptId))
      .limit(1)
      .then(rows => rows[0]);

    if (!attempt || attempt.status !== 'completed') {
      return NextResponse.json(
        { success: false, error: 'Attempt not found' },
        { status: 404 }
      );
    }

    if (attempt.userId !== user.id && !(await isAdminRequest())) {
      // 404 เหมือนไม่มี attempt นี้ — ไม่ให้เดาว่า id ไหนมีอยู่จริง
      return NextResponse.json(
        { success: false, error: 'Attempt not found' },
        { status: 404 }
      );
    }

    // ชุดวัดความพร้อม A2 ใช้ข้อคงที่ — ห้ามเปิดเฉลยให้ผู้เรียน ไม่งั้นวัดซ้ำไม่มีความหมาย (แอดมินดูได้)
    if (attempt.testTypeId === READINESS_TEST_TYPE_ID && !(await isAdminRequest())) {
      return NextResponse.json(
        { success: false, error: 'Attempt not found' },
        { status: 404 }
      );
    }

    // Fetch test type info
    const testType = await db
      .select()
      .from(testTypes)
      .where(eq(testTypes.id, attempt.testTypeId))
      .limit(1)
      .then(rows => rows[0]);

    // Fetch user answers for this attempt
    const answers = await db
      .select()
      .from(userAnswers)
      .where(eq(userAnswers.attemptId, attemptId)).orderBy(asc(userAnswers.id));

    // Fetch all questions referenced by the answers
    const questionIds = answers.map(a => a.questionId);
    let dbQuestions: DbQuestion[] = [];
    if (questionIds.length > 0) {
      dbQuestions = await db
        .select()
        .from(questions)
        .where(inArray(questions.id, questionIds));
    }

    // Build review items: question + user answer merged
    const path = (attempt.adaptivePath ?? []) as AttemptPathEntry[];
    const legacyReviewItems = answers.map((answer, index) => {
      const snapshotQuestion = path[index]?.questionSnapshot;
      const question = snapshotQuestion ?? dbQuestions.find(q => q.id === answer.questionId);
      return {
        questionId: answer.questionId,
        question: question ? {
          id: question.id,
          testTypeId: question.testTypeId,
          questionText: question.questionText,
          optionA: question.optionA,
          optionB: question.optionB,
          optionC: question.optionC,
          optionD: question.optionD,
          correctAnswer: question.correctAnswer,
          explanation: question.explanation,
          conversation: question.conversation,
          audioUrl: question.audioUrl,
          transcript: question.transcript,
          article: question.article,
          tapExercise: question.tapExercise,
          cefrLevel: question.cefrLevel,
          difficulty: question.difficulty,
          orderIndex: index,
        } : null,
        userAnswer: answer.selectedAnswer,
        isCorrect: answer.isCorrect,
        // attempt เก่า: ถ้าโจทย์ถูกแก้หลังส่งคำตอบ ตัวเลือก/เฉลยที่เพิ่งดึงมาไม่ใช่ของเดิม
        questionChanged: isQuestionChangedSinceAttempt(
          snapshotQuestion ? null : dbQuestions.find(q => q.id === answer.questionId)?.updatedAt,
          attempt.completedAt,
        ),
      };
    });

    // New regular attempts keep immutable Review data in existing JSONB.
    // Full Test: ใช้ตัวเลขจาก adaptive_path ให้ตรงกับหน้าผลสอบ (แถวเก่านับช่อง Cloze เป็นรายข้อ)
    const display = (await resolveFullTestDisplays([{ id: attempt.id, testTypeId: attempt.testTypeId }])).get(attempt.id);
    let reviewItems = legacyReviewItems;
    if (attempt.currentLevels?.__review) {
      const snapshot: unknown = JSON.parse(attempt.currentLevels.__review);
      if (Array.isArray(snapshot)) reviewItems = snapshot as typeof legacyReviewItems;
    }
    return NextResponse.json({
      success: true,
      data: {
        attempt: {
          id: attempt.id,
          testTypeId: attempt.testTypeId,
          testTypeName: testType?.name || attempt.testTypeId,
          score: display?.score ?? parseFloat(attempt.score || '0'),
          totalQuestions: display?.totalQuestions ?? attempt.totalQuestions,
          correctAnswers: display?.correctAnswers ?? attempt.correctAnswers,
          startedAt: attempt.startedAt,
          completedAt: attempt.completedAt,
        },
        reviewItems,
      },
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Error fetching attempt review:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch attempt' },
      { status: 500 }
    );
  }
}
