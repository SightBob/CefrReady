import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { userProgress, testAttempts, testTypes } from '@/db/schema';
import { eq, desc, and } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/auth-utils';
import { resolveFullTestDisplays } from '@/lib/full-test/display';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 }
      );
    }

    // Fetch all data in parallel — no interdependencies
    const [progressByType, recentAttempts, allTestTypes] = await Promise.all([
      db.select().from(userProgress).where(eq(userProgress.userId, user.id)),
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
        .where(and(eq(testAttempts.userId, user.id), eq(testAttempts.status, 'completed')))
        .orderBy(desc(testAttempts.completedAt))
        .limit(10),
      db.select().from(testTypes),
    ]);

    const testTypeMap = new Map<string, { name: string; icon: string }>();
    allTestTypes.forEach((tt) => {
      testTypeMap.set(tt.id, { name: tt.name, icon: tt.icon || '' });
    });

    // Calculate overall statistics
    let totalTests = 0;
    let totalScore = 0;
    const byCategory = progressByType.map((p) => {
      const testsTaken = p.testsTaken || 0;
      const avgScore = typeof p.averageScore === 'string' ? parseFloat(p.averageScore) : (p.averageScore || 0);
      totalTests += testsTaken;
      totalScore += (avgScore * testsTaken);
      return {
        testTypeId: p.testTypeId,
        averageScore: avgScore,
        testsTaken,
      };
    });

    const overallAverage = totalTests > 0 ? Math.round(totalScore / totalTests) : 0;

    // Format attempts with test type info
    const displays = await resolveFullTestDisplays(recentAttempts);
    const formattedAttempts = recentAttempts.map((attempt) => {
      const display = displays.get(attempt.id);
      return {
        id: attempt.id,
        testTypeId: attempt.testTypeId,
        testTypeName: testTypeMap.get(attempt.testTypeId)?.name || attempt.testTypeId,
        score: display?.score ?? (typeof attempt.score === 'string' ? parseFloat(attempt.score) : (attempt.score || 0)),
        totalQuestions: display?.totalQuestions ?? (attempt.totalQuestions || 0),
        correctAnswers: display?.correctAnswers ?? (attempt.correctAnswers || 0),
        cefrLevel: attempt.cefrLevel ?? null,
        completedAt: attempt.completedAt,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        overall: {
          testsTaken: totalTests,
          averageScore: overallAverage,
        },
        byCategory,
        recentAttempts: formattedAttempts,
      },
    });
  } catch (error) {
    console.error('Error fetching progress:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch progress' },
      { status: 500 }
    );
  }
}
