import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import {
  users, testAttempts, testTypes, userProgress,
  userAnswers, questions, questionReports,
} from '@/db/schema';
import { count, sql } from 'drizzle-orm';
import { withAdmin } from '@/lib/admin-route';
import { countableAnswerFilter } from '@/lib/question-stats';
import { estimateCefrLevel } from '@/lib/cefr-estimator';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { error } = await withAdmin({ keySuffix: 'admin:reports', maxRequests: 20 });
  if (error) return error;

  try {
    // --- Overview stats ---
    const [[totalUsers], [totalAttempts], testTypeList] = await Promise.all([
      db.select({ count: count() }).from(users),
      db.select({
        count: count(),
        // ผู้ที่เคยเริ่มทำอย่างน้อย 1 ครั้ง (รวมรอบที่ยกเลิก) — ใช้กับ funnel
        distinctUsers: sql<number>`COUNT(DISTINCT ${testAttempts.userId})`,
      }).from(testAttempts),
      db.select().from(testTypes),
    ]);

    // --- Average score overall ---
    const [[overallAvg], attemptsByType, attemptsOverTime, scoreDistribution, topPerformers] = await Promise.all([
      db
      .select({
        avg: sql<number>`ROUND(AVG(CAST(${testAttempts.score} AS NUMERIC)), 1)`,
      })
      .from(testAttempts)
      .where(sql`${testAttempts.status} = 'completed' AND ${testAttempts.score} IS NOT NULL`),

    // --- Attempts per test type ---
    db
      .select({
        testTypeId: testAttempts.testTypeId,
        attempts: count(),
        avgScore: sql<number>`ROUND(AVG(CAST(${testAttempts.score} AS NUMERIC)), 1)`,
      })
      .from(testAttempts)
      .groupBy(testAttempts.testTypeId),

    // --- Attempts per day (last 30 days) ---
    db
      .select({
        date: sql<string>`DATE(${testAttempts.completedAt})`,
        attempts: count(),
        avgScore: sql<number>`ROUND(AVG(CAST(${testAttempts.score} AS NUMERIC)), 1)`,
      })
      .from(testAttempts)
      .where(sql`${testAttempts.completedAt} >= NOW() - INTERVAL '30 days'`)
      .groupBy(sql`DATE(${testAttempts.completedAt})`)
      .orderBy(sql`DATE(${testAttempts.completedAt})`),

    // --- Score distribution (buckets: <50, 50-69, 70-89, 90-100) ---
    db
      .select({
        bucket: sql<string>`
          CASE
            WHEN CAST(${testAttempts.score} AS NUMERIC) < 50 THEN 'Below 50%'
            WHEN CAST(${testAttempts.score} AS NUMERIC) < 70 THEN '50–69%'
            WHEN CAST(${testAttempts.score} AS NUMERIC) < 90 THEN '70–89%'
            ELSE '90–100%'
          END
        `,
        count: count(),
      })
      .from(testAttempts)
      .where(sql`${testAttempts.status} = 'completed' AND ${testAttempts.score} IS NOT NULL`)
      .groupBy(sql`
        CASE
          WHEN CAST(${testAttempts.score} AS NUMERIC) < 50 THEN 'Below 50%'
          WHEN CAST(${testAttempts.score} AS NUMERIC) < 70 THEN '50–69%'
          WHEN CAST(${testAttempts.score} AS NUMERIC) < 90 THEN '70–89%'
          ELSE '90–100%'
        END
      `),

    // --- Top performers (users with highest avg score, min 3 attempts) ---
    db
      .select({
        userId: testAttempts.userId,
        attempts: count(),
        avgScore: sql<number>`ROUND(AVG(CAST(${testAttempts.score} AS NUMERIC)), 1)`,
      })
      .from(testAttempts)
      // เฉพาะรอบที่ทำสำเร็จและมีคะแนน — attempt ที่ยกเลิกมี score เป็น NULL
      // และถ้าไม่กรองจะติดอันดับต้นเพราะ Postgres เรียง NULL ขึ้นก่อนใน ORDER BY ... DESC
      .where(sql`${testAttempts.status} = 'completed' AND ${testAttempts.score} IS NOT NULL`)
      .groupBy(testAttempts.userId)
      .having(sql`COUNT(*) >= 3`)
      .orderBy(sql`AVG(CAST(${testAttempts.score} AS NUMERIC)) DESC`)
      .limit(5),
    ]);

    // Hydrate top performers with user info
    const userIds = topPerformers.map((p) => p.userId);
    const topUsers =
      userIds.length > 0
        ? await db
            .select({ id: users.id, name: users.name, email: users.email, image: users.image })
            .from(users)
            .where(sql`${users.id} = ANY(ARRAY[${sql.join(userIds.map((id) => sql`${id}`), sql`, `)}]::text[])`)
        : [];

    const userMap = new Map(topUsers.map((u) => [u.id, u]));
    const topPerformersHydrated = topPerformers.map((p) => ({
      ...p,
      avgScore: Number(p.avgScore),
      user: userMap.get(p.userId) ?? null,
    }));

    // Add test type names to attemptsByType
    const testTypeMap = new Map(testTypeList.map((t) => [t.id, t.name]));
    const attemptsByTypeNamed = attemptsByType.map((a) => ({
      ...a,
      avgScore: Number(a.avgScore),
      testTypeName: testTypeMap.get(a.testTypeId) ?? a.testTypeId,
    }));

    // ─── ภาพรวมเชิงวิเคราะห์: เทียบ 30 วัน, retention, รายพาร์ท, รายสัปดาห์, progression ───
    // ทุก aggregate รันพร้อมกันเพื่อลด round-trip ไป Neon (pool ฝั่ง worker = 3)
    const [
      activityComparisonRows,
      newUsersComparisonRows,
      retentionCohortRows,
      perPartRecentRows,
      weeklyActivityRows,
      progressionRows,
    ] = await Promise.all([
      // 30 วันล่าสุด vs 30 วันก่อนหน้า — ขนาดการใช้งานและทิศทาง
      db
        .select({
          activeUsers30d: sql<number>`COUNT(DISTINCT ${testAttempts.userId}) FILTER (WHERE ${testAttempts.status} = 'completed' AND ${testAttempts.completedAt} >= NOW() - INTERVAL '30 days')`,
          activeUsersPrev30d: sql<number>`COUNT(DISTINCT ${testAttempts.userId}) FILTER (WHERE ${testAttempts.status} = 'completed' AND ${testAttempts.completedAt} >= NOW() - INTERVAL '60 days' AND ${testAttempts.completedAt} < NOW() - INTERVAL '30 days')`,
          completed30d: sql<number>`COUNT(*) FILTER (WHERE ${testAttempts.status} = 'completed' AND ${testAttempts.completedAt} >= NOW() - INTERVAL '30 days')`,
          completedPrev30d: sql<number>`COUNT(*) FILTER (WHERE ${testAttempts.status} = 'completed' AND ${testAttempts.completedAt} >= NOW() - INTERVAL '60 days' AND ${testAttempts.completedAt} < NOW() - INTERVAL '30 days')`,
          cancelled30d: sql<number>`COUNT(*) FILTER (WHERE ${testAttempts.status} = 'cancelled' AND ${testAttempts.updatedAt} >= NOW() - INTERVAL '30 days')`,
          // "ทำไม่จบ" ที่เชื่อถือได้: สถานะ cancelled อย่างเดียวมี draft ที่ระบบปิดอัตโนมัติ
          // หลังผู้ใช้ทำชุดเดิมสำเร็จปนอยู่จำนวนมาก (เช่น start ใหม่แล้วส่งชุดใหม่)
          // จึงนับเฉพาะ cancelled ที่ไม่มีชุดเดียวกันที่ทำสำเร็จภายหลัง + draft ที่ค้างเกิน 1 วัน
          notFinished30d: sql<number>`(
            COUNT(*) FILTER (WHERE ${testAttempts.status} = 'cancelled'
              AND ${testAttempts.updatedAt} >= NOW() - INTERVAL '30 days'
              AND NOT EXISTS (
                SELECT 1 FROM test_attempts t
                WHERE t.user_id = test_attempts.user_id
                  AND t.test_type_id = test_attempts.test_type_id
                  AND t.test_set_id IS NOT DISTINCT FROM test_attempts.test_set_id
                  AND t.status = 'completed'
              ))
            + COUNT(*) FILTER (WHERE ${testAttempts.status} = 'in_progress'
              AND COALESCE(${testAttempts.lastActivityAt}, ${testAttempts.startedAt}) >= NOW() - INTERVAL '30 days'
              AND COALESCE(${testAttempts.lastActivityAt}, ${testAttempts.startedAt}) < NOW() - INTERVAL '1 day'
              AND NOT EXISTS (
                SELECT 1 FROM test_attempts t
                WHERE t.user_id = test_attempts.user_id
                  AND t.test_type_id = test_attempts.test_type_id
                  AND t.test_set_id IS NOT DISTINCT FROM test_attempts.test_set_id
                  AND t.status = 'completed'
              ))
          )`,
          avgScore30d: sql<number | null>`ROUND(AVG(CAST(${testAttempts.score} AS NUMERIC)) FILTER (WHERE ${testAttempts.status} = 'completed' AND ${testAttempts.completedAt} >= NOW() - INTERVAL '30 days'), 1)`,
          avgScorePrev30d: sql<number | null>`ROUND(AVG(CAST(${testAttempts.score} AS NUMERIC)) FILTER (WHERE ${testAttempts.status} = 'completed' AND ${testAttempts.completedAt} >= NOW() - INTERVAL '60 days' AND ${testAttempts.completedAt} < NOW() - INTERVAL '30 days'), 1)`,
        })
        .from(testAttempts),

      // ผู้สมัครใหม่ 30 วันล่าสุด vs 30 วันก่อนหน้า
      db
        .select({
          newUsers30d: sql<number>`COUNT(*) FILTER (WHERE ${users.createdAt} >= NOW() - INTERVAL '30 days')`,
          newUsersPrev30d: sql<number>`COUNT(*) FILTER (WHERE ${users.createdAt} >= NOW() - INTERVAL '60 days' AND ${users.createdAt} < NOW() - INTERVAL '30 days')`,
        })
        .from(users),

      // Retention แบบ cohort เดียวกัน: เอาเฉพาะคนที่เริ่มทำครั้งแรก ≥30 วันแล้ว
      // แล้วดูว่ากลับมาทำอีกครั้งภายใน 1 / 7 / 30 วันหรือไม่
      // (ถ้าไม่กรอง cohort ให้พร้อมกัน คนใหม่จะทำให้ตัวเลข 30 วันดูแย่กว่าความจริง)
      db
        .select({
          cohort: count(),
          returned1d: sql<number>`COUNT(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM test_attempts ta
            WHERE ta.user_id = first_attempts.user_id
              AND ta.status = 'completed'
              AND ta.completed_at > first_attempts.first_at
              AND ta.completed_at <= first_attempts.first_at + INTERVAL '1 day'
          ))`,
          returned7d: sql<number>`COUNT(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM test_attempts ta
            WHERE ta.user_id = first_attempts.user_id
              AND ta.status = 'completed'
              AND ta.completed_at > first_attempts.first_at
              AND ta.completed_at <= first_attempts.first_at + INTERVAL '7 days'
          ))`,
          returned30d: sql<number>`COUNT(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM test_attempts ta
            WHERE ta.user_id = first_attempts.user_id
              AND ta.status = 'completed'
              AND ta.completed_at > first_attempts.first_at
              AND ta.completed_at <= first_attempts.first_at + INTERVAL '30 days'
          ))`,
        })
        .from(sql`(
          SELECT user_id, MIN(completed_at) AS first_at
          FROM test_attempts
          WHERE status = 'completed'
          GROUP BY user_id
        ) AS first_attempts`)
        .where(sql`first_attempts.first_at <= NOW() - INTERVAL '30 days'`),

      // ผลรายพาร์ท 60 วันล่าสุด (ไม่รวม Full Mock Exam ซึ่งมีหน้าของตัวเอง)
      db
        .select({
          testTypeId: testAttempts.testTypeId,
          users: sql<number>`COUNT(DISTINCT ${testAttempts.userId}) FILTER (WHERE ${testAttempts.status} = 'completed')`,
          completed: sql<number>`COUNT(*) FILTER (WHERE ${testAttempts.status} = 'completed')`,
          cancelled: sql<number>`COUNT(*) FILTER (WHERE ${testAttempts.status} = 'cancelled')`,
          inProgress: sql<number>`COUNT(*) FILTER (WHERE ${testAttempts.status} = 'in_progress')`,
          notFinished: sql<number>`(
            COUNT(*) FILTER (WHERE ${testAttempts.status} = 'cancelled'
              AND NOT EXISTS (
                SELECT 1 FROM test_attempts t
                WHERE t.user_id = test_attempts.user_id
                  AND t.test_type_id = test_attempts.test_type_id
                  AND t.test_set_id IS NOT DISTINCT FROM test_attempts.test_set_id
                  AND t.status = 'completed'
              ))
            + COUNT(*) FILTER (WHERE ${testAttempts.status} = 'in_progress'
              AND COALESCE(${testAttempts.lastActivityAt}, ${testAttempts.startedAt}) < NOW() - INTERVAL '1 day'
              AND NOT EXISTS (
                SELECT 1 FROM test_attempts t
                WHERE t.user_id = test_attempts.user_id
                  AND t.test_type_id = test_attempts.test_type_id
                  AND t.test_set_id IS NOT DISTINCT FROM test_attempts.test_set_id
                  AND t.status = 'completed'
              ))
          )`,
          avgScore: sql<number | null>`ROUND(AVG(CAST(${testAttempts.score} AS NUMERIC)) FILTER (WHERE ${testAttempts.status} = 'completed'), 1)`,
        })
        .from(testAttempts)
        .where(sql`${testAttempts.testTypeId} <> 'full-test'
          AND COALESCE(${testAttempts.completedAt}, ${testAttempts.updatedAt}) >= NOW() - INTERVAL '60 days'`)
        .groupBy(testAttempts.testTypeId),

      // 12 สัปดาห์ล่าสุด — เห็นการเติบโตเกินกว่าช่วง 30 วันที่กราฟเดิมครอบคลุม
      db
        .select({
          weekStart: sql<string>`TO_CHAR(DATE_TRUNC('week', ${testAttempts.completedAt}), 'YYYY-MM-DD')`,
          attempts: count(),
          activeUsers: sql<number>`COUNT(DISTINCT ${testAttempts.userId})`,
        })
        .from(testAttempts)
        .where(sql`${testAttempts.status} = 'completed'
          AND ${testAttempts.completedAt} >= DATE_TRUNC('week', NOW()) - INTERVAL '11 weeks'`)
        .groupBy(sql`DATE_TRUNC('week', ${testAttempts.completedAt})`)
        .orderBy(sql`DATE_TRUNC('week', ${testAttempts.completedAt})`),

      // แนวโน้มการเรียนรู้: ครั้งแรก vs ครั้งล่าสุดของคนที่ทำพาร์ทเดิม ≥3 ครั้ง
      // ใช้ข้อมูลตั้งแต่ 2026-10-01 ตาม docs/analytics-data-quality.md
      // (ก่อนหน้านั้นคำตอบรายข้อหายไม่สม่ำเสมอ ทำให้เทียบความยากของชุดไม่ได้)
      db
        .select({
          testTypeId: sql<string>`ranked.test_type_id`,
          users: count(),
          firstAvg: sql<number>`ROUND(AVG(CASE WHEN ranked.rf = 1 THEN ranked.score END)::numeric, 1)`,
          lastAvg: sql<number>`ROUND(AVG(CASE WHEN ranked.rl = 1 THEN ranked.score END)::numeric, 1)`,
        })
        .from(sql`(
          SELECT user_id, test_type_id, score,
            ROW_NUMBER() OVER (PARTITION BY user_id, test_type_id ORDER BY completed_at) AS rf,
            ROW_NUMBER() OVER (PARTITION BY user_id, test_type_id ORDER BY completed_at DESC) AS rl,
            COUNT(*) OVER (PARTITION BY user_id, test_type_id) AS n
          FROM test_attempts
          WHERE status = 'completed'
            AND completed_at >= '2026-10-01'
            AND score IS NOT NULL
            AND test_type_id <> 'full-test'
        ) AS ranked`)
        .where(sql`ranked.n >= 3 AND (ranked.rf = 1 OR ranked.rl = 1)`)
        .groupBy(sql`ranked.test_type_id`),
    ]);

    const activityComparison = activityComparisonRows[0];
    const newUsersComparison = newUsersComparisonRows[0];
    const retentionCohort = retentionCohortRows[0];
    const progressionByType = new Map(progressionRows.map((p) => [p.testTypeId, p]));

    // ─── New analytics queries (run in parallel where possible) ───────────────

    // 1. Question Analytics — correct rate by test type
    const [correctRateByType, hardestQuestionsRaw] = await Promise.all([
      db
      .select({
        testTypeId: questions.testTypeId,
        totalAnswers: count(),
        correctAnswers: sql<number>`SUM(CASE WHEN ${userAnswers.isCorrect} THEN 1 ELSE 0 END)`,
      })
      .from(userAnswers)
      .innerJoin(questions, sql`${userAnswers.questionId} = ${questions.id}`)
      // ข้ามคำตอบที่ส่งก่อนโจทย์ถูกแก้ — is_correct ของแถวนั้นอิงเฉลยเวอร์ชันเก่า
      .where(countableAnswerFilter())
      .groupBy(questions.testTypeId),

    // 2. Hardest questions — top 5 questions with most wrong answers
    db
      .select({
        questionId: userAnswers.questionId,
        questionText: questions.questionText,
        testTypeId: questions.testTypeId,
        totalAnswers: count(),
        correctAnswers: sql<number>`SUM(CASE WHEN ${userAnswers.isCorrect} THEN 1 ELSE 0 END)`,
      })
      .from(userAnswers)
      .innerJoin(questions, sql`${userAnswers.questionId} = ${questions.id}`)
      // ข้ามคำตอบที่ส่งก่อนโจทย์ถูกแก้ — is_correct ของแถวนั้นอิงเฉลยเวอร์ชันเก่า
      .where(countableAnswerFilter())
      .groupBy(userAnswers.questionId, questions.questionText, questions.testTypeId)
      .orderBy(sql`SUM(CASE WHEN NOT ${userAnswers.isCorrect} THEN 1 ELSE 0 END) DESC`)
      .limit(5),
    ]);

    const correctRateByTypeNamed = correctRateByType.map((r) => ({
      ...r,
      testTypeName: testTypeMap.get(r.testTypeId) ?? r.testTypeId,
      correctRate: r.totalAnswers > 0
        ? Math.round((Number(r.correctAnswers) / r.totalAnswers) * 1000) / 10
        : 0,
    }));

    // 3. ช่วงข้อมูลจริง — บอกได้ว่าสถิติข้างบนมาจากคำตอบกี่รายการ ช่วงไหน
    // ไม่มีตัวเลขนี้ แอดมินอ่านกราฟจากข้อมูล 2-3 คำตอบแล้วคิดว่าเป็นภาพรวมทั้งระบบ
    const [answerWindow] = await db
      .select({
        totalAnswers: count(),
        firstAt: sql<Date | null>`min(${userAnswers.createdAt})`,
        lastAt: sql<Date | null>`max(${userAnswers.createdAt})`,
      })
      .from(userAnswers)
      .innerJoin(questions, sql`${userAnswers.questionId} = ${questions.id}`)
      .where(countableAnswerFilter());

    const hardestQuestions = hardestQuestionsRaw.map((q) => {
      const total = Number(q.totalAnswers);
      const wrong = total - Number(q.correctAnswers);
      return {
        questionId: q.questionId,
        questionText: q.questionText,
        testTypeId: q.testTypeId,
        testTypeName: testTypeMap.get(q.testTypeId) ?? q.testTypeId,
        wrongCount: wrong,
        totalAnswers: total,
        correctRate: total > 0
          ? Math.round((Number(q.correctAnswers) / total) * 1000) / 10
          : 0,
      };
    });

    // 4. User retention — new users this month, active users, avg sessions
    const now = new Date();
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);

    const [[userRetention], [activeUsers]] = await Promise.all([
      db
      .select({
        newUsersThisMonth: count(),
      })
      .from(users)
      .where(sql`${users.createdAt} >= ${firstOfMonth}::date`),

    db
      .select({
        activeUserCount: sql<number>`
          COUNT(DISTINCT ${testAttempts.userId})
        `,
        totalSessions: count(),
      })
      .from(testAttempts)
      .where(sql`${testAttempts.completedAt} >= NOW() - INTERVAL '30 days'`),
    ]);

    // The overview already fetched this count; do not scan users again.
    const totalRegUsers = totalUsers;

    const avgSessionsPerActiveUser = activeUsers && Number(activeUsers.activeUserCount) > 0
      ? Math.round((Number(activeUsers.totalSessions) / Number(activeUsers.activeUserCount)) * 10) / 10
      : 0;

    // 5. Question reports summary
    const [reportSummary, reportTrend] = await Promise.all([
      db
      .select({
        status: questionReports.status,
        count: count(),
      })
      .from(questionReports)
      .groupBy(questionReports.status),

    db
      .select({
        week: sql<string>`TO_CHAR(${questionReports.createdAt}, 'YYYY-IW')`,
        count: count(),
      })
      .from(questionReports)
      .where(sql`${questionReports.createdAt} >= NOW() - INTERVAL '30 days'`)
      .groupBy(sql`TO_CHAR(${questionReports.createdAt}, 'YYYY-IW')`)
      .orderBy(sql`TO_CHAR(${questionReports.createdAt}, 'YYYY-IW')`),
    ]);

    const reportsByStatus = {
      pending: 0,
      in_progress: 0,
      resolved: 0,
    };
    for (const r of reportSummary) {
      if (r.status === 'pending') reportsByStatus.pending = Number(r.count);
      else if (r.status === 'in_progress') reportsByStatus.in_progress = Number(r.count);
      else if (r.status === 'resolved') reportsByStatus.resolved = Number(r.count);
    }

    // 6, 6b, 7 — สาม aggregate ที่ไม่พึ่งผลของกัน รันพร้อมกันได้ (pool มี max: 3)
    const [userAvgScores, completedAttemptsPerUser, fullTestAttempts] = await Promise.all([
      // 6. CEFR level distribution — estimate from avg scores per user
      db
        .select({
          userId: testAttempts.userId,
          avgScore: sql<number>`ROUND(AVG(CAST(${testAttempts.score} AS NUMERIC)), 1)`,
        })
        .from(testAttempts)
        .where(sql`${testAttempts.status} = 'completed' AND ${testAttempts.score} IS NOT NULL`)
        .groupBy(testAttempts.userId),

      // 6b. Completed attempts per user × test type — ใช้ทั้ง distribution และ funnel
      db
        .select({
          userId: testAttempts.userId,
          testTypeId: testAttempts.testTypeId,
          cnt: count(),
        })
        .from(testAttempts)
        .where(sql`${testAttempts.status} = 'completed'`)
        .groupBy(testAttempts.userId, testAttempts.testTypeId),

      // 7. Full Mock Exam analytics
      db
        .select({
          id: testAttempts.id,
          userId: testAttempts.userId,
          score: testAttempts.score,
          status: testAttempts.status,
          totalQuestions: testAttempts.totalQuestions,
          correctAnswers: testAttempts.correctAnswers,
          timeRemainingSeconds: testAttempts.timeRemainingSeconds,
          adaptivePath: testAttempts.adaptivePath,
          currentLevels: testAttempts.currentLevels,
          startedAt: testAttempts.startedAt,
          completedAt: testAttempts.completedAt,
          lastActivityAt: testAttempts.lastActivityAt,
        })
        .from(testAttempts)
        .where(sql`${testAttempts.testTypeId} = 'full-test'`)
        .orderBy(sql`${testAttempts.id} DESC`),
    ]);

    const cefrDist: Record<string, number> = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 };
    for (const u of userAvgScores) {
      const level = estimateCefrLevel(Number(u.avgScore));
      cefrDist[level] = (cefrDist[level] ?? 0) + 1;
    }

    const ATTEMPT_BUCKET_DEFS = [
      { bucket: '0 ครั้ง', test: (n: number) => n === 0 },
      { bucket: '1 ครั้ง', test: (n: number) => n === 1 },
      { bucket: '2–3 ครั้ง', test: (n: number) => n >= 2 && n <= 3 },
      { bucket: '4–5 ครั้ง', test: (n: number) => n >= 4 && n <= 5 },
      { bucket: '6–10 ครั้ง', test: (n: number) => n >= 6 && n <= 10 },
      { bucket: '11–20 ครั้ง', test: (n: number) => n >= 11 && n <= 20 },
      { bucket: 'มากกว่า 20 ครั้ง', test: (n: number) => n > 20 },
    ];
    // รวมจำนวนครั้งต่อคน (แถวถูกแบ่งตาม test type)
    const attemptsByUser = new Map<string, number>();
    const practicePartsByUser = new Map<string, Set<string>>();
    for (const row of completedAttemptsPerUser) {
      attemptsByUser.set(row.userId, (attemptsByUser.get(row.userId) ?? 0) + Number(row.cnt));
      if (row.testTypeId !== 'full-test') {
        const parts = practicePartsByUser.get(row.userId) ?? new Set<string>();
        parts.add(row.testTypeId);
        practicePartsByUser.set(row.userId, parts);
      }
    }

    const attemptBucketCounts = ATTEMPT_BUCKET_DEFS.map(() => 0);
    for (const n of attemptsByUser.values()) {
      const idx = ATTEMPT_BUCKET_DEFS.findIndex((b) => b.test(n));
      if (idx >= 0) attemptBucketCounts[idx]++;
    }
    // Users with zero completed attempts = total users minus users with any completed attempt
    attemptBucketCounts[0] = (totalUsers?.count ?? 0) - attemptsByUser.size;
    const attemptCountDistribution = ATTEMPT_BUCKET_DEFS.map((b, i) => ({
      bucket: b.bucket,
      count: attemptBucketCounts[i],
    }));

    // Funnel ผู้เรียน — นับผู้ใช้ไม่ซ้ำในแต่ละขั้น
    let usersWith3Attempts = 0;
    let usersWith5Attempts = 0;
    for (const n of attemptsByUser.values()) {
      if (n >= 3) usersWith3Attempts++;
      if (n >= 5) usersWith5Attempts++;
    }
    let usersWith3Parts = 0;
    for (const parts of practicePartsByUser.values()) {
      if (parts.size >= 3) usersWith3Parts++;
    }
    const registeredUsers = Number(totalUsers?.count ?? 0);
    const usersWhoStarted = Number(totalAttempts?.distinctUsers ?? 0);

    // 7. Full Mock Exam analytics — query already fetched above
    const totalFullTests = fullTestAttempts.length;
    const completedFullTests = fullTestAttempts.filter((a) => a.status === 'completed');
    const inProgressFullTests = fullTestAttempts.filter((a) => a.status === 'in_progress').length;
    const completedCount = completedFullTests.length;
    // in_progress ที่ไม่มีความเคลื่อนไหวเกิน 24 ชม. = ค้าง/ทิ้ง ไม่ใช่ "กำลังทำ"
    // (ข้อมูลจริงมี full test ค้างตั้งแต่ มิ.ย. 2026 — ถ้านับรวมจะเห็น "กำลังทำ 125" ทั้งที่ไม่มีใครทำอยู่)
    const activeInProgressFullTests = fullTestAttempts.filter((a) =>
      a.status === 'in_progress'
      && a.lastActivityAt != null
      && a.lastActivityAt.getTime() >= Date.now() - 24 * 60 * 60 * 1000,
    ).length;
    const staleInProgressCount = inProgressFullTests - activeInProgressFullTests;
    const cancelledCount = totalFullTests - completedCount - activeInProgressFullTests;

    const completionRate = totalFullTests > 0 ? Math.round((completedCount / totalFullTests) * 1000) / 10 : 0;

    // คะแนน 0% เป็นผลสอบที่ถูกต้อง (ทำแล้วไม่ได้เลย) — ต้องไม่ถูกตัดออกจากค่าเฉลี่ย
    const fullTestScores = completedFullTests
      .map((a) => parseFloat(a.score ?? 'NaN'))
      .filter((s) => Number.isFinite(s));
    const fullTestAvgScore = fullTestScores.length > 0
      ? Math.round((fullTestScores.reduce((s, v) => s + v, 0) / fullTestScores.length) * 10) / 10
      : 0;

    const fullTestTimesSecs = completedFullTests
      .filter((a) => a.timeRemainingSeconds != null)
      .map((a) => 3600 - (a.timeRemainingSeconds ?? 0));
    const avgTimeSecs = fullTestTimesSecs.length > 0
      ? Math.round(fullTestTimesSecs.reduce((s, v) => s + v, 0) / fullTestTimesSecs.length)
      : 0;

    const PART_LABELS: Record<string, string> = {
      'focus-form': 'Grammar',
      'focus-meaning': 'Vocabulary',
      'form-meaning': 'Cloze',
      'listening': 'Listening',
    };

    const perPartTotals: Record<string, { total: number; correct: number }> = {};
    for (const attempt of completedFullTests) {
      const path = (attempt.adaptivePath ?? []) as Array<{
        questionId: number; testTypeId: string; wasCorrect: boolean;
      }>;
      for (const entry of path) {
        const key = entry.testTypeId;
        if (!perPartTotals[key]) perPartTotals[key] = { total: 0, correct: 0 };
        perPartTotals[key].total++;
        if (entry.wasCorrect) perPartTotals[key].correct++;
      }
    }

    const fullTestPerPart = Object.entries(perPartTotals).map(([type, data]) => ({
      testTypeId: type,
      label: PART_LABELS[type] ?? type,
      total: data.total,
      correct: data.correct,
      rate: data.total > 0 ? Math.round((data.correct / data.total) * 1000) / 10 : 0,
    }));

    const fullTestCefrDist: Record<string, number> = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 };
    for (const score of fullTestScores) {
      const level = estimateCefrLevel(score);
      fullTestCefrDist[level] = (fullTestCefrDist[level] ?? 0) + 1;
    }

    const recentFullTests = completedFullTests.slice(0, 10).map((a) => {
      const sc = parseFloat(a.score ?? '0');
      return {
        id: a.id,
        score: sc,
        cefrLevel: estimateCefrLevel(sc),
        totalQuestions: a.totalQuestions ?? 0,
        correctAnswers: a.correctAnswers ?? 0,
        completedAt: a.completedAt ? new Date(a.completedAt).toISOString() : null,
      };
    });

    const recentFullTestUserIds = Array.from(new Set(completedFullTests.slice(0, 10).map((a) => a.userId)));
    const recentFullTestUsers = recentFullTestUserIds.length > 0
      ? await db
          .select({ id: users.id, name: users.name, email: users.email, image: users.image })
          .from(users)
          .where(sql`${users.id} = ANY(ARRAY[${sql.join(recentFullTestUserIds.map((id) => sql`${id}`), sql`, `)}]::text[])`)
      : [];
    const recentUserMap = new Map(recentFullTestUsers.map((u) => [u.id, u]));

    const fullTestAnalytics = {
      totalAttempts: totalFullTests,
      completedCount,
      inProgressCount: activeInProgressFullTests,
      staleInProgressCount,
      cancelledCount,
      completionRate,
      avgScore: fullTestAvgScore,
      avgTimeSecs,
      perPart: fullTestPerPart,
      cefrDistribution: Object.entries(fullTestCefrDist).map(([level, count]) => ({ level, count })),
      recentAttempts: recentFullTests.slice(0, 10).map((a) => {
        const attempt = completedFullTests.find((c) => c.id === a.id);
        return {
          ...a,
          user: attempt ? (recentUserMap.get(attempt.userId) ?? null) : null,
        };
      }),
    };

    // ─── ประกอบข้อมูลสำหรับส่วน "ข้อสรุปสำคัญ" ฝั่งหน้าเว็บ ─────────────────
    const completed30d = Number(activityComparison?.completed30d ?? 0);
    const cancelled30d = Number(activityComparison?.cancelled30d ?? 0);
    const notFinished30d = Number(activityComparison?.notFinished30d ?? 0);
    const finished30d = completed30d + notFinished30d;

    const analytics = {
      windowDays: 60,
      activity: {
        activeUsers30d: Number(activityComparison?.activeUsers30d ?? 0),
        activeUsersPrev30d: Number(activityComparison?.activeUsersPrev30d ?? 0),
        completed30d,
        completedPrev30d: Number(activityComparison?.completedPrev30d ?? 0),
        cancelled30d,
        notFinished30d,
        finishRate30d: finished30d > 0 ? Math.round((completed30d / finished30d) * 1000) / 10 : 0,
        newUsers30d: Number(newUsersComparison?.newUsers30d ?? 0),
        newUsersPrev30d: Number(newUsersComparison?.newUsersPrev30d ?? 0),
        avgScore30d: activityComparison?.avgScore30d == null ? null : Number(activityComparison.avgScore30d),
        avgScorePrev30d: activityComparison?.avgScorePrev30d == null ? null : Number(activityComparison.avgScorePrev30d),
      },
      retention: {
        cohort: Number(retentionCohort?.cohort ?? 0),
        returned1d: Number(retentionCohort?.returned1d ?? 0),
        returned7d: Number(retentionCohort?.returned7d ?? 0),
        returned30d: Number(retentionCohort?.returned30d ?? 0),
      },
      funnel: {
        registered: registeredUsers,
        started: usersWhoStarted,
        attempts3: usersWith3Attempts,
        attempts5: usersWith5Attempts,
        parts3: usersWith3Parts,
      },
      neverStarted: Math.max(0, registeredUsers - usersWhoStarted),
      perPart: perPartRecentRows.map((p) => {
        const prog = progressionByType.get(p.testTypeId);
        const notFinished = Number(p.notFinished);
        const finished = Number(p.completed) + notFinished;
        return {
          testTypeId: p.testTypeId,
          testTypeName: testTypeMap.get(p.testTypeId) ?? p.testTypeId,
          users: Number(p.users),
          completed: Number(p.completed),
          cancelled: Number(p.cancelled),
          notFinished,
          inProgress: Number(p.inProgress),
          notFinishedRate: finished > 0 ? Math.round((notFinished / finished) * 1000) / 10 : 0,
          avgScore: p.avgScore == null ? null : Number(p.avgScore),
          progression: prog
            ? {
                users: Number(prog.users),
                firstAvg: Number(prog.firstAvg),
                lastAvg: Number(prog.lastAvg),
                delta: Math.round((Number(prog.lastAvg) - Number(prog.firstAvg)) * 10) / 10,
              }
            : null,
        };
      }),
      weekly: weeklyActivityRows.map((w) => ({
        weekStart: w.weekStart,
        attempts: Number(w.attempts),
        activeUsers: Number(w.activeUsers),
      })),
    };

    return NextResponse.json({
      success: true,
      data: {
        overview: {
          totalUsers: totalUsers?.count ?? 0,
          totalAttempts: totalAttempts?.count ?? 0,
          overallAvgScore: overallAvg?.avg == null ? 0 : Number(overallAvg.avg),
        },
        attemptsByType: attemptsByTypeNamed,
        attemptsOverTime: attemptsOverTime.map((d) => ({
          ...d,
          avgScore: Number(d.avgScore),
        })),
        scoreDistribution,
        topPerformers: topPerformersHydrated,
        // New sections
        questionAnalytics: {
          correctRateByType: correctRateByTypeNamed,
          hardestQuestions,
          answerWindow: {
            totalAnswers: Number(answerWindow?.totalAnswers ?? 0),
            firstAt: answerWindow?.firstAt ?? null,
            lastAt: answerWindow?.lastAt ?? null,
          },
        },
        userRetention: {
          newUsersThisMonth: Number(userRetention?.newUsersThisMonth ?? 0),
          activeUsersLast30d: Number(activeUsers?.activeUserCount ?? 0),
          avgSessionsPerActiveUser,
          totalRegisteredUsers: totalRegUsers?.count ?? 0,
        },
        questionReports: {
          byStatus: reportsByStatus,
          trend: reportTrend,
        },
        cefrDistribution: Object.entries(cefrDist).map(([level, count]) => ({
          level,
          count,
        })),
        attemptCountDistribution,
        fullTestAnalytics,
        analytics,
      },
    });
  } catch (err) {
    console.error('[admin/reports] Error:', err);
    return NextResponse.json({ success: false, error: 'Failed to fetch reports' }, { status: 500 });
  }
}
