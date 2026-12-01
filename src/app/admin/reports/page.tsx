'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import {
  ArrowLeft, BarChart3, Target, Award, Loader2, RefreshCw, Download,
  AlertCircle, CheckCircle, Clock, ClipboardCheck, Timer, XCircle,
  PlayCircle, Info,
} from 'lucide-react';
const QuestionAnalytics = dynamic(
  () => import('@/components/admin/QuestionAnalytics').then((m) => m.QuestionAnalytics),
  { ssr: false, loading: () => <ChartSkeleton className="h-[21.5rem]" /> },
);
import {
  ReportKpis,
  ReportInsightCards,
  PartPerformanceTable,
  LearnerFunnel,
  WeeklyActivityChart,
  RetentionCard,
  type ReportsAnalytics,
} from '@/components/admin/ReportInsights';
import { estimateCefrLevel } from '@/lib/cefr-estimator';
import { getReadiness } from '@/lib/readiness';
import LoadError from '@/components/admin/LoadError';
import { fetchAdminJson } from '@/lib/admin-fetch';

interface ReportData {
  overview: {
    totalUsers: number;
    totalAttempts: number;
    overallAvgScore: number;
  };
  attemptsByType: { testTypeId: string; testTypeName: string; attempts: number; avgScore: number }[];
  attemptsOverTime: { date: string; attempts: number; avgScore: number }[];
  scoreDistribution: { bucket: string; count: number }[];
  topPerformers: {
    userId: string;
    attempts: number;
    avgScore: number;
    user: { id: string; name: string | null; email: string; image: string | null } | null;
  }[];
  questionAnalytics: {
    correctRateByType: Array<{
      testTypeId: string;
      testTypeName: string;
      totalAnswers: number;
      correctAnswers: number;
      correctRate: number;
    }>;
    hardestQuestions: Array<{
      questionId: number;
      questionText: string;
      testTypeId: string;
      testTypeName: string;
      wrongCount: number;
      totalAnswers: number;
      correctRate: number;
    }>;
    answerWindow: {
      totalAnswers: number;
      firstAt: string | null;
      lastAt: string | null;
    };
  };
  userRetention: {
    newUsersThisMonth: number;
    activeUsersLast30d: number;
    avgSessionsPerActiveUser: number;
    totalRegisteredUsers: number;
  };
  questionReports: {
    byStatus: { pending: number; in_progress: number; resolved: number };
    trend: Array<{ week: string; count: number }>;
  };
  cefrDistribution: Array<{ level: string; count: number }>;
  attemptCountDistribution: Array<{ bucket: string; count: number }>;
  fullTestAnalytics: {
    totalAttempts: number;
    completedCount: number;
    inProgressCount: number;
    staleInProgressCount: number;
    cancelledCount: number;
    completionRate: number;
    avgScore: number;
    avgTimeSecs: number;
    perPart: Array<{
      testTypeId: string;
      label: string;
      total: number;
      correct: number;
      rate: number;
    }>;
    cefrDistribution: Array<{ level: string; count: number }>;
    recentAttempts: Array<{
      id: number;
      score: number;
      cefrLevel: string;
      totalQuestions: number;
      correctAnswers: number;
      completedAt: string | null;
      user: { id: string; name: string | null; email: string; image: string | null } | null;
    }>;
  };
  analytics: ReportsAnalytics;
}

const BUCKET_ORDER = ['Below 50%', '50–69%', '70–89%', '90–100%'];
const BUCKET_COLORS: Record<string, string> = {
  'Below 50%': 'bg-red-400',
  '50–69%': 'bg-amber-400',
  '70–89%': 'bg-emerald-400',
  '90–100%': 'bg-blue-500',
};
const CEFR_COLORS: Record<string, string> = {
  A1: '#EF4444', A2: '#F97316', B1: '#EAB308',
  B2: '#22C55E', C1: '#3B82F6', C2: '#8B5CF6',
};
const CEFR_LABELS: Record<string, string> = {
  A1: 'A1 (Beginner)', A2: 'A2 (Elementary)', B1: 'B1 (Intermediate)',
  B2: 'B2 (Upper-Int)', C1: 'C1 (Advanced)', C2: 'C2 (Proficiency)',
};
// Engagement gradient: grey (never tried) → deep emerald (power users)
const ATTEMPT_BUCKET_COLORS = [
  '#94A3B8', '#60A5FA', '#34D399', '#10B981', '#059669', '#047857', '#065F46',
];

// threshold CEFR มีที่เดียวเดียว: '@/lib/cefr-estimator'
// (เดิมหน้านี้มี local copy ที่ใช้ A2≥40 / B1≥60 ทำให้ตัวเลขบนกราฟ
//  ขัดกับตาราง top performers ในหน้าเดียวกัน)

export default function AdminReportsPage() {
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAdminJson<ReportData>('/api/admin/reports');
      setData(result);
      setLastUpdated(new Date());
    } catch (err) {
      console.error('Failed to fetch reports:', err);
      setError(err instanceof Error ? err.message : 'ไม่สามารถโหลดรายงานได้');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Bar chart max values
  const totalDist   = data?.scoreDistribution.reduce((s, b) => s + b.count, 0) ?? 0;

  const maxCefr = Math.max(...(data?.cefrDistribution.map((c) => c.count) ?? [1]), 1);
  const trendMax       = Math.max(...(data?.questionReports.trend.map((t) => t.count) ?? [1]), 1);
  const bucketMax      = Math.max(...(data?.attemptCountDistribution.map((b) => b.count) ?? [1]), 1);
  const fullTestCefrMax = Math.max(...(data?.fullTestAnalytics.cefrDistribution.map((c) => c.count) ?? [1]), 1);

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-8">
          <div>
            <Link href="/admin" className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-700 text-sm mb-3 transition-colors">
              <ArrowLeft className="w-4 h-4" /> กลับ Admin
            </Link>
            <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-3">
              <div className="bg-orange-100 p-2 rounded-xl">
                <BarChart3 className="w-7 h-7 text-orange-600" />
              </div>
              รายงานภาพรวม
            </h1>
            <p className="text-slate-500 mt-1">
              {data
                ? `ผู้ใช้ทั้งหมด ${data.overview.totalUsers.toLocaleString('th-TH')} คน · เริ่มทำ ${data.overview.totalAttempts.toLocaleString('th-TH')} ครั้ง`
                : 'สถิติการทดสอบและผลลัพธ์ของผู้ใช้ทั้งหมด'}
              {lastUpdated && ` · อัพเดตล่าสุด ${lastUpdated.toLocaleTimeString('th-TH')}`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/api/admin/export"
              download
              className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm transition-colors text-sm font-medium"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </a>
            <button
              onClick={fetchData}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 shadow-sm transition-colors text-sm font-medium"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              รีเฟรช
            </button>
          </div>
        </div>

        {loading && !data ? (
          <div className="flex items-center justify-center py-32">
            <Loader2 className="w-10 h-10 text-primary-500 animate-spin" />
          </div>
        ) : !data ? (
          <LoadError message={error ?? 'ไม่สามารถโหลดข้อมูลได้'} onRetry={fetchData} />
        ) : (
          <div className="space-y-6">

            {/* ─── Data quality note ─── */}
            <div className="flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3 text-xs leading-relaxed text-slate-600">
              <Info className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
              <p>
                KPI ใช้ช่วง 30 วัน และตารางรายพาร์ทใช้ 60 วัน (ระบุไว้ในแต่ละหัวข้อ) ·
                ส่วนคะแนน/CEFR/Full Test ด้านล่างนับจากประวัติทั้งหมด ·
                สถิติรายข้อ (ความแม่นยำ/ข้อยาก) นับเฉพาะคำตอบที่ยังเทียบกับเฉลยปัจจุบันได้
                — ดูช่วงข้อมูลจริงในหัวข้อ “วิเคราะห์ข้อสอบ”
              </p>
            </div>

            {/* ─── KPI เทียบ 30 วัน + ข้อสรุปสำคัญ ─── */}
            <ReportKpis analytics={data.analytics} />
            <ReportInsightCards analytics={data.analytics} />

            {/* ─── Row: Part performance + Funnel ─── */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <PartPerformanceTable analytics={data.analytics} />
              </div>
              <LearnerFunnel analytics={data.analytics} />
            </div>

            {/* ─── Row: Weekly activity + Retention ─── */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <WeeklyActivityChart analytics={data.analytics} />
              </div>
              <RetentionCard analytics={data.analytics} />
            </div>

            {/* ─── Row: Score Distribution + CEFR Distribution ─── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

              {/* CEFR Level Distribution */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6">
                <h2 className="text-lg font-bold text-slate-800 mb-1">ระดับ CEFR ของผู้ใช้</h2>
                <p className="mb-5 text-xs text-slate-400">จากผลสอบที่สำเร็จทั้งหมด · ประมาณจากคะแนนเฉลี่ยของผู้ใช้</p>
                {data.cefrDistribution.every((c) => c.count === 0) ? (
                  <p className="text-slate-500 text-sm">ยังไม่มีข้อมูลระดับ</p>
                ) : (
                  <div className="space-y-3">
                    {data.cefrDistribution.map((c) => {
                      const pct = maxCefr > 0 ? Math.round((c.count / maxCefr) * 100) : 0;
                      return (
                        <div key={c.level} className="flex items-center gap-3">
                          <div
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
                            style={{ backgroundColor: CEFR_COLORS[c.level] }}
                          >
                            {c.level}
                          </div>
                          <div className="flex-1">
                            <div className="flex justify-between text-xs mb-1">
                              <span className="text-slate-600 font-medium">{CEFR_LABELS[c.level]}</span>
                              <span className="text-slate-500">{c.count} คน</span>
                            </div>
                            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: CEFR_COLORS[c.level],
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Score Distribution */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6">
                <h2 className="text-lg font-bold text-slate-800 mb-1">การกระจายคะแนน</h2>
                <p className="mb-5 text-xs text-slate-400">จากผลสอบที่สำเร็จทั้งหมด</p>
                {data.scoreDistribution.length === 0 ? (
                  <p className="text-slate-500 text-sm">ยังไม่มีข้อมูล</p>
                ) : (
                  <div className="space-y-4">
                    {BUCKET_ORDER.map((bucket) => {
                      const found = data.scoreDistribution.find((b) => b.bucket === bucket);
                      const cnt   = found?.count ?? 0;
                      const pct   = totalDist > 0 ? Math.round((cnt / totalDist) * 100) : 0;
                      return (
                        <div key={bucket}>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-sm font-medium text-slate-700">{bucket}</span>
                            <span className="text-sm text-slate-500">{cnt} ({pct}%)</span>
                          </div>
                          <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${BUCKET_COLORS[bucket]}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* ─── Question Analytics ─── */}
            <QuestionAnalytics
              correctRateByType={data.questionAnalytics.correctRateByType}
              hardestQuestions={data.questionAnalytics.hardestQuestions}
              answerWindow={data.questionAnalytics.answerWindow}
            />

            {/* ─── Row: Question Reports + Attempt Count ─── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

              {/* Question Reports */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6">
                <div className="mb-5 flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                    <AlertCircle className="w-5 h-5 text-red-500" />
                    รายงานปัญหาข้อสอบ
                  </h2>
                  <Link href="/admin/question-reports" className="text-xs text-slate-500 hover:text-slate-700">
                    ดูทั้งหมด →
                  </Link>
                </div>
                <div className="flex gap-3 mb-5">
                  <ReportBadge
                    icon={<Clock className="w-3.5 h-3.5" />}
                    label="รอดำเนินการ"
                    count={data.questionReports.byStatus.pending}
                    color="bg-red-50 text-red-600 border-red-100"
                  />
                  <ReportBadge
                    icon={<Clock className="w-3.5 h-3.5" />}
                    label="กำลังดำเนินการ"
                    count={data.questionReports.byStatus.in_progress}
                    color="bg-amber-50 text-amber-600 border-amber-100"
                  />
                  <ReportBadge
                    icon={<CheckCircle className="w-3.5 h-3.5" />}
                    label="แก้ไขแล้ว"
                    count={data.questionReports.byStatus.resolved}
                    color="bg-emerald-50 text-emerald-600 border-emerald-100"
                  />
                </div>
                {data.questionReports.trend.length > 0 ? (
                  <div>
                    <p className="text-xs text-slate-500 mb-2">แนวโน้ม 30 วัน</p>
                    <div className="flex items-end gap-1 h-12">
                      {data.questionReports.trend.map((w) => {
                        const h = Math.max(4, Math.round((w.count / trendMax) * 48));
                        return (
                          <div
                            key={w.week}
                            className="flex-1 bg-slate-200 rounded-t-sm hover:bg-slate-300 transition-colors"
                            style={{ height: `${h}px` }}
                            title={`${w.week}: ${w.count} รายงาน`}
                          />
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-400 text-sm">ยังไม่มีรายงาน</p>
                )}
              </div>

              {/* Attempt Count Distribution */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6">
                <h2 className="text-lg font-bold text-slate-800 mb-5 flex items-center gap-2">
                  <Target className="w-5 h-5 text-indigo-500" />
                  จำนวนครั้งที่ทำข้อสอบต่อคน
                </h2>
                {data.attemptCountDistribution.every((b) => b.count === 0) ? (
                  <p className="text-slate-500 text-sm">ยังไม่มีข้อมูล</p>
                ) : (
                  <div className="space-y-3">
                    {data.attemptCountDistribution.map((b, i) => {
                      const pct = Math.round((b.count / bucketMax) * 100);
                      const share = data.overview.totalUsers > 0
                        ? Math.round((b.count / data.overview.totalUsers) * 100)
                        : 0;
                      return (
                        <div key={b.bucket}>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-sm font-medium text-slate-700">{b.bucket}</span>
                            <span className="text-xs text-slate-500">{b.count} คน ({share}%)</span>
                          </div>
                          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: ATTEMPT_BUCKET_COLORS[i],
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
                  “0 ครั้ง” = ยังไม่เคยทำสำเร็จ · ในจำนวนนี้ {data.analytics.neverStarted.toLocaleString('th-TH')} คนยังไม่เคยเริ่มทำข้อสอบ
                </p>
              </div>
            </div>

            {/* ─── Top Performers ─── */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6">
              <h2 className="text-lg font-bold text-slate-800 mb-5 flex items-center gap-2">
                <Award className="w-5 h-5 text-amber-500" />
                ผู้ใช้ที่มีคะแนนสูงสุด (ทำสำเร็จ ≥ 3 ครั้ง)
              </h2>
              {data.topPerformers.length === 0 ? (
                <p className="text-slate-500 text-sm">ยังไม่มีข้อมูล</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="text-left text-xs font-semibold text-slate-400 pb-3 pr-4">#</th>
                        <th className="text-left text-xs font-semibold text-slate-400 pb-3 pr-4">ผู้ใช้</th>
                        <th className="text-right text-xs font-semibold text-slate-400 pb-3 pr-4">ครั้ง</th>
                        <th className="text-right text-xs font-semibold text-slate-400 pb-3 pr-4">เฉลี่ย</th>
                        <th className="text-right text-xs font-semibold text-slate-400 pb-3">CEFR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topPerformers.map((p, i) => {
                        const cefr = estimateCefrLevel(p.avgScore);
                        return (
                          <tr key={p.userId} className="border-b border-slate-50 last:border-0">
                            <td className="py-3 pr-4">
                              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold ${
                                i === 0 ? 'bg-amber-100 text-amber-600' :
                                i === 1 ? 'bg-slate-100 text-slate-600' :
                                i === 2 ? 'bg-orange-100 text-orange-600' :
                                'bg-slate-50 text-slate-500'
                              }`}>
                                {i + 1}
                              </div>
                            </td>
                            <td className="py-3 pr-4">
                              <div className="flex items-center gap-3">
                                {p.user?.image ? (
                                  <Image src={p.user.image} alt={p.user?.name ?? 'User'} width={36} height={36} className="rounded-full object-cover" />
                                ) : (
                                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-400 to-purple-500 flex items-center justify-center text-white text-sm font-bold">
                                    {(p.user?.name ?? p.user?.email ?? '?')[0].toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-800 truncate">{p.user?.name ?? '—'}</p>
                                  <p className="text-xs text-slate-500 truncate">{p.user?.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 pr-4 text-right text-sm text-slate-500">{p.attempts}</td>
                            <td className="py-3 pr-4 text-right">
                              <span className={`font-bold text-lg ${
                                getReadiness(p.avgScore) === 'ready' ? 'text-emerald-600' :
                                p.avgScore >= 50 ? 'text-amber-600' : 'text-red-500'
                              }`}>
                                {p.avgScore}%
                              </span>
                            </td>
                            <td className="py-3 text-right">
                              <div
                                className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-xs font-bold text-white"
                                style={{ backgroundColor: CEFR_COLORS[cefr] }}
                              >
                                {cefr}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* ─── Full Mock Exam Analytics ─── */}
            {data.fullTestAnalytics && data.fullTestAnalytics.totalAttempts > 0 && (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6">
                <h2 className="text-lg font-bold text-slate-800 mb-5 flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 text-rose-500" />
                  รายละเอียด Full Mock Exam
                </h2>

                {/* Stat cards */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-6">
                  <div className="bg-slate-50 rounded-xl p-4 text-center">
                    <p className="text-xs text-slate-500 mb-1">ทั้งหมด</p>
                    <p className="text-2xl font-bold text-slate-800">{data.fullTestAnalytics.totalAttempts}</p>
                  </div>
                  <div className="bg-emerald-50 rounded-xl p-4 text-center">
                    <p className="text-xs text-emerald-600 mb-1 flex items-center justify-center gap-1">
                      <CheckCircle className="w-3 h-3" />สำเร็จ
                    </p>
                    <p className="text-2xl font-bold text-emerald-700">{data.fullTestAnalytics.completedCount}</p>
                  </div>
                  <div className="bg-blue-50 rounded-xl p-4 text-center">
                    <p className="text-xs text-blue-600 mb-1 flex items-center justify-center gap-1">
                      <PlayCircle className="w-3 h-3" />กำลังทำ (24 ชม.)
                    </p>
                    <p className="text-2xl font-bold text-blue-700">{data.fullTestAnalytics.inProgressCount}</p>
                  </div>
                  <div className="bg-red-50 rounded-xl p-4 text-center">
                    <p className="text-xs text-red-600 mb-1 flex items-center justify-center gap-1">
                      <XCircle className="w-3 h-3" />ยกเลิก/ค้าง
                    </p>
                    <p className="text-2xl font-bold text-red-700">{data.fullTestAnalytics.cancelledCount}</p>
                  </div>
                  <div className="bg-amber-50 rounded-xl p-4 text-center">
                    <p className="text-xs text-amber-600 mb-1">อัตราสำเร็จ</p>
                    <p className="text-2xl font-bold text-amber-700">{data.fullTestAnalytics.completionRate}%</p>
                  </div>
                </div>
                {data.fullTestAnalytics.staleInProgressCount > 0 && (
                  <p className="-mt-3 mb-5 text-[11px] text-slate-400">
                    “ค้าง” = เริ่มทำแล้วไม่มีความเคลื่อนไหวเกิน 24 ชม. ({data.fullTestAnalytics.staleInProgressCount} รายการ)
                  </p>
                )}

                {/* Score + Time */}
                <div className="grid grid-cols-2 gap-4 mb-6">
                  <div className="bg-gradient-to-br from-rose-50 to-rose-100/50 rounded-xl p-5">
                    <p className="text-xs text-rose-600 mb-1">คะแนนเฉลี่ย (สำเร็จ)</p>
                    <p className={`text-3xl font-bold ${
                      getReadiness(data.fullTestAnalytics.avgScore) === 'ready' ? 'text-emerald-600' :
                      data.fullTestAnalytics.avgScore >= 50 ? 'text-amber-600' : 'text-red-500'
                    }`}>
                      {data.fullTestAnalytics.avgScore}%
                    </p>
                  </div>
                  <div className="bg-gradient-to-br from-blue-50 to-blue-100/50 rounded-xl p-5">
                    <p className="text-xs text-blue-600 mb-1 flex items-center gap-1">
                      <Timer className="w-3.5 h-3.5" />เวลาเฉลี่ย (สำเร็จ)
                    </p>
                    <p className="text-3xl font-bold text-blue-700">
                      {data.fullTestAnalytics.avgTimeSecs > 0
                        ? `${Math.floor(data.fullTestAnalytics.avgTimeSecs / 60)}:${String(data.fullTestAnalytics.avgTimeSecs % 60).padStart(2, '0')}`
                        : '—'}
                    </p>
                  </div>
                </div>

                {/* Per-part breakdown */}
                {data.fullTestAnalytics.perPart.length > 0 && (
                  <div className="mb-6">
                    <h3 className="text-sm font-semibold text-slate-700 mb-1">ผลตามส่วน (Per-Part Breakdown)</h3>
                    <p className="mb-3 text-[11px] text-slate-400">Cloze นับเป็นชุด (ตอบถูกทุกช่อง) จึงเทียบกับพาร์ทอื่นโดยตรงไม่ได้</p>
                    <div className="space-y-3">
                      {data.fullTestAnalytics.perPart.map((part) => {
                        const PART_COLORS: Record<string, string> = {
                          'focus-form': 'bg-blue-500',
                          'focus-meaning': 'bg-emerald-500',
                          'form-meaning': 'bg-purple-500',
                          'listening': 'bg-orange-500',
                        };
                        return (
                          <div key={part.testTypeId}>
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="text-sm font-medium text-slate-700">{part.label}</span>
                              <div className="flex items-center gap-3 text-sm">
                                <span className="text-slate-500">{part.correct}/{part.total} ข้อ</span>
                                <span className={`font-semibold ${
                                  getReadiness(part.rate) === 'ready' ? 'text-emerald-600' :
                                  part.rate >= 50 ? 'text-amber-600' : 'text-red-500'
                                }`}>
                                  {part.rate}%
                                </span>
                              </div>
                            </div>
                            <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${PART_COLORS[part.testTypeId] ?? 'bg-slate-400'}`}
                                style={{ width: `${part.rate}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* CEFR distribution for full test */}
                {data.fullTestAnalytics.cefrDistribution.some((c) => c.count > 0) && (
                  <div className="mb-6">
                    <h3 className="text-sm font-semibold text-slate-700 mb-3">การกระจายระดับ CEFR</h3>
                    <div className="space-y-2">
                      {data.fullTestAnalytics.cefrDistribution.map((c) => {
                        const pct = fullTestCefrMax > 0 ? Math.round((c.count / fullTestCefrMax) * 100) : 0;
                        return (
                          <div key={c.level} className="flex items-center gap-3">
                            <div
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
                              style={{ backgroundColor: CEFR_COLORS[c.level] }}
                            >
                              {c.level}
                            </div>
                            <div className="flex-1">
                              <div className="flex justify-between text-xs mb-1">
                                <span className="text-slate-600 font-medium">{CEFR_LABELS[c.level]}</span>
                                <span className="text-slate-500">{c.count} คน</span>
                              </div>
                              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{ width: `${pct}%`, backgroundColor: CEFR_COLORS[c.level] }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Recent full-test attempts */}
                {data.fullTestAnalytics.recentAttempts.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-slate-700 mb-3">การทดสอบล่าสุด</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead>
                          <tr className="border-b border-slate-100">
                            <th className="text-left text-xs font-semibold text-slate-400 pb-3 pr-4">ผู้ใช้</th>
                            <th className="text-right text-xs font-semibold text-slate-400 pb-3 pr-4">คะแนน</th>
                            <th className="text-right text-xs font-semibold text-slate-400 pb-3 pr-4">ถูก/ทั้งหมด</th>
                            <th className="text-right text-xs font-semibold text-slate-400 pb-3">CEFR</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.fullTestAnalytics.recentAttempts.map((a) => (
                            <tr key={a.id} className="border-b border-slate-50 last:border-0">
                              <td className="py-2.5 pr-4">
                                <div className="flex items-center gap-2">
                                  {a.user?.image ? (
                                    <Image src={a.user.image} alt={a.user?.name ?? 'User'} width={28} height={28} className="rounded-full object-cover" />
                                  ) : (
                                    <div className="w-7 h-7 rounded-full bg-gradient-to-br from-rose-400 to-purple-500 flex items-center justify-center text-white text-xs font-bold">
                                      {(a.user?.name ?? a.user?.email ?? '?')[0].toUpperCase()}
                                    </div>
                                  )}
                                  <span className="text-sm text-slate-700 truncate max-w-[120px]">{a.user?.name ?? '—'}</span>
                                </div>
                              </td>
                              <td className="py-2.5 pr-4 text-right">
                                <span className={`font-semibold ${
                                  getReadiness(a.score) === 'ready' ? 'text-emerald-600' :
                                  a.score >= 50 ? 'text-amber-600' : 'text-red-500'
                                }`}>
                                  {a.score}%
                                </span>
                              </td>
                              <td className="py-2.5 pr-4 text-right text-sm text-slate-500">
                                {a.correctAnswers}/{a.totalQuestions}
                              </td>
                              <td className="py-2.5 text-right">
                                <div
                                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-bold text-white"
                                  style={{ backgroundColor: CEFR_COLORS[a.cefrLevel] }}
                                >
                                  {a.cefrLevel}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

          </div>
        )}
      </div>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function ReportBadge({
  icon, label, count, color,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  color: string;
}) {
  return (
    <div className={`flex-1 flex flex-col items-center gap-1.5 p-3 rounded-xl border ${color}`}>
      {icon}
      <span className="text-lg font-bold">{count}</span>
      <span className="text-[10px] font-medium text-center leading-tight">{label}</span>
    </div>
  );
}

/** การ์ดเปล่าระหว่างรอ chunk ของกราฟ — สูงใกล้เคียงการ์ดจริงเพื่อลด layout shift */
function ChartSkeleton({ className = 'h-80' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-2xl border border-slate-100 bg-white shadow-sm ${className}`}
      aria-hidden
    />
  );
}
