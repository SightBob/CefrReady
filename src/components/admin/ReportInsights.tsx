'use client';

import type { ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle,
  Minus,
  Repeat,
  TrendingUp,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import { getReadiness } from '@/lib/readiness';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ReportsAnalytics {
  /** ช่วงเวลาของตารางรายพาร์ท/รายสัปดาห์ (วัน) */
  windowDays: number;
  activity: {
    activeUsers30d: number;
    activeUsersPrev30d: number;
    completed30d: number;
    completedPrev30d: number;
    cancelled30d: number;
    /** ทำไม่จบ = ยกเลิกโดยไม่มีชุดเดิมที่สำเร็จภายหลัง + draft ค้างเกิน 1 วัน */
    notFinished30d: number;
    finishRate30d: number;
    newUsers30d: number;
    newUsersPrev30d: number;
    avgScore30d: number | null;
    avgScorePrev30d: number | null;
  };
  retention: {
    /** ผู้ใช้ที่เริ่มทำครั้งแรก ≥30 วันแล้ว — ใช้เป็นฐานเดียวกันทุกช่วง */
    cohort: number;
    returned1d: number;
    returned7d: number;
    returned30d: number;
  };
  funnel: {
    registered: number;
    started: number;
    attempts3: number;
    attempts5: number;
    parts3: number;
  };
  neverStarted: number;
  perPart: Array<{
    testTypeId: string;
    testTypeName: string;
    users: number;
    completed: number;
    cancelled: number;
    notFinished: number;
    inProgress: number;
    notFinishedRate: number;
    avgScore: number | null;
    progression: {
      users: number;
      firstAvg: number;
      lastAvg: number;
      delta: number;
    } | null;
  }>;
  weekly: Array<{
    weekStart: string;
    attempts: number;
    activeUsers: number;
  }>;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const nf = new Intl.NumberFormat('th-TH');

const PART_COLORS: Record<string, string> = {
  'focus-form': 'bg-blue-500',
  'focus-meaning': 'bg-emerald-500',
  'form-meaning': 'bg-purple-500',
  'listening': 'bg-orange-500',
};

function pct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

function formatWeek(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
  });
}

function scoreTone(score: number): string {
  const readiness = getReadiness(score);
  if (readiness === 'ready') return 'text-emerald-600';
  if (readiness === 'near') return 'text-amber-600';
  return 'text-rose-500';
}

function ChangeChip({ change, suffix }: { change: number; suffix: string }) {
  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  const tone =
    change > 0
      ? 'bg-emerald-50 text-emerald-600'
      : change < 0
        ? 'bg-rose-50 text-rose-600'
        : 'bg-slate-100 text-slate-500';

  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${tone}`}>
      <Icon className="h-3 w-3" aria-hidden />
      {change > 0 ? '+' : ''}
      {change}
      {suffix}
    </span>
  );
}

function PercentChange({ current, previous }: { current: number; previous: number }) {
  if (previous <= 0) {
    if (current <= 0) return <span className="text-xs text-slate-400">—</span>;
    return <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-500">ใหม่</span>;
  }
  return (
    <ChangeChip
      change={Math.round(((current - previous) / previous) * 100)}
      suffix="%"
    />
  );
}

function PointChange({ current, previous }: { current: number; previous: number }) {
  return <ChangeChip change={Math.round((current - previous) * 10) / 10} suffix=" คะแนน" />;
}

// ─── KPI row ──────────────────────────────────────────────────────────────────

function KpiCard({
  label,
  value,
  icon,
  iconBg,
  change,
  footnote,
  valueClassName = 'text-slate-900',
}: {
  label: string;
  value: string;
  icon: ReactNode;
  iconBg: string;
  change: ReactNode;
  footnote: string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-slate-500">{label}</p>
        <div className={`rounded-xl p-2 ${iconBg}`}>{icon}</div>
      </div>
      <p className={`mt-2 text-3xl font-bold tracking-tight ${valueClassName}`}>{value}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
        {change}
        <span>{footnote}</span>
      </div>
    </div>
  );
}

export function ReportKpis({ analytics }: { analytics: ReportsAnalytics }) {
  const a = analytics.activity;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard
        label="ผู้ใช้งาน 30 วัน"
        value={nf.format(a.activeUsers30d)}
        icon={<Users className="h-5 w-5 text-blue-600" />}
        iconBg="bg-blue-50"
        change={<PercentChange current={a.activeUsers30d} previous={a.activeUsersPrev30d} />}
        footnote={`จาก ${nf.format(a.activeUsersPrev30d)} คนใน 30 วันก่อน`}
      />
      <KpiCard
        label="แบบทดสอบที่ทำสำเร็จ 30 วัน"
        value={nf.format(a.completed30d)}
        icon={<CheckCircle className="h-5 w-5 text-emerald-600" />}
        iconBg="bg-emerald-50"
        change={<PercentChange current={a.completed30d} previous={a.completedPrev30d} />}
        footnote={`จาก ${nf.format(a.completedPrev30d)} ครั้งใน 30 วันก่อน`}
      />
      <KpiCard
        label="ผู้ใช้ใหม่ 30 วัน"
        value={nf.format(a.newUsers30d)}
        icon={<UserPlus className="h-5 w-5 text-purple-600" />}
        iconBg="bg-purple-50"
        change={<PercentChange current={a.newUsers30d} previous={a.newUsersPrev30d} />}
        footnote={`จาก ${nf.format(a.newUsersPrev30d)} คนใน 30 วันก่อน`}
      />
      <KpiCard
        label="คะแนนเฉลี่ย 30 วัน"
        value={a.avgScore30d == null ? '—' : `${a.avgScore30d}%`}
        valueClassName={a.avgScore30d == null ? 'text-slate-900' : scoreTone(a.avgScore30d)}
        icon={<TrendingUp className="h-5 w-5 text-amber-600" />}
        iconBg="bg-amber-50"
        change={
          a.avgScore30d != null && a.avgScorePrev30d != null ? (
            <PointChange current={a.avgScore30d} previous={a.avgScorePrev30d} />
          ) : (
            <span className="text-xs text-slate-400">—</span>
          )
        }
        footnote={
          a.avgScorePrev30d == null
            ? 'เกณฑ์พร้อมสอบ A2 = 70%'
            : `จาก ${a.avgScorePrev30d}% ใน 30 วันก่อน · เกณฑ์พร้อมสอบ 70%`
        }
      />
    </div>
  );
}

// ─── Insight cards ────────────────────────────────────────────────────────────

type InsightTone = 'positive' | 'warning' | 'neutral';

interface Insight {
  id: string;
  tone: InsightTone;
  icon: ReactNode;
  label: string;
  headline: string;
  detail: string;
}

const TONE_STYLES: Record<InsightTone, { card: string; icon: string }> = {
  positive: { card: 'border-emerald-100 bg-emerald-50/50', icon: 'bg-emerald-100 text-emerald-600' },
  warning: { card: 'border-amber-100 bg-amber-50/50', icon: 'bg-amber-100 text-amber-600' },
  neutral: { card: 'border-slate-100 bg-white', icon: 'bg-slate-100 text-slate-500' },
};

export function ReportInsightCards({ analytics }: { analytics: ReportsAnalytics }) {
  const insights: Insight[] = [];
  const { retention, activity, funnel } = analytics;

  if (retention.cohort >= 50) {
    const returnRate = pct(retention.returned30d, retention.cohort);
    const within7 = pct(retention.returned7d, retention.cohort);
    insights.push({
      id: 'retention',
      tone: returnRate >= 70 ? 'positive' : 'warning',
      icon: <Repeat className="h-5 w-5" />,
      label: 'การกลับมาของผู้ใช้',
      headline: `${100 - returnRate}% ไม่กลับมาภายใน 30 วัน`,
      detail: `จาก ${nf.format(retention.cohort)} คนที่เริ่มก่อน 30 วัน มี ${nf.format(retention.returned30d)} คนกลับมาทำอีกครั้ง — ${within7}% กลับมาภายใน 7 วันแรก`,
    });
  }

  const finished30d = activity.completed30d + activity.notFinished30d;
  if (finished30d >= 50) {
    const notFinishedRate = pct(activity.notFinished30d, finished30d);
    const worstPart = analytics.perPart
      .filter((p) => p.notFinished >= 10)
      .sort((a, b) => b.notFinishedRate - a.notFinishedRate)[0];
    insights.push({
      id: 'not-finished',
      tone: notFinishedRate >= 15 ? 'warning' : 'neutral',
      icon: <AlertTriangle className="h-5 w-5" />,
      label: 'การทำแบบทดสอบไม่จบ',
      headline: `เริ่มแล้วทำไม่จบ ${notFinishedRate}%`,
      detail: `${nf.format(activity.notFinished30d)} ครั้งใน 30 วัน${worstPart ? ` · ${worstPart.testTypeName} สูงสุด ${worstPart.notFinishedRate}%` : ''} — ไม่นับ draft ที่ระบบปิดอัตโนมัติ`,
    });
  }

  const learningCandidates = analytics.perPart.filter(
    (p) => p.progression != null && p.progression.users >= 30,
  );
  const learning = learningCandidates.sort(
    (a, b) => (b.progression?.delta ?? 0) - (a.progression?.delta ?? 0),
  )[0];
  const progression = learning?.progression;

  if (learning && progression) {
    insights.push({
      id: 'learning',
      tone: progression.delta > 0 ? 'positive' : 'neutral',
      icon: <TrendingUp className="h-5 w-5" />,
      label: 'แนวโน้มคะแนน',
      headline: `${learning.testTypeName} ${progression.delta > 0 ? '+' : ''}${progression.delta} คะแนน`,
      detail: `ครั้งแรก ${progression.firstAvg}% → ครั้งล่าสุด ${progression.lastAvg}% (${nf.format(progression.users)} คนที่ทำ ≥3 ครั้ง) — ยังไม่ได้ปรับความยากต่างชุด`,
    });
  }

  if (analytics.neverStarted > 0) {
    const neverPct = pct(analytics.neverStarted, funnel.registered);
    insights.push({
      id: 'onboarding',
      tone: neverPct >= 15 ? 'warning' : 'neutral',
      icon: <UserX className="h-5 w-5" />,
      label: 'การเริ่มต้นใช้งาน',
      headline: `${nf.format(analytics.neverStarted)} คนยังไม่เคยเริ่มทำข้อสอบ`,
      detail: `${neverPct}% ของผู้ใช้ทั้งหมด — ควรตรวจช่วงสมัคร → เริ่มทำครั้งแรก`,
    });
  }

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-800">ข้อสรุปสำคัญ</h2>
        <p className="text-xs text-slate-400">คำนวณจากข้อมูลจริง — ตัวเลขจะเปลี่ยนเมื่อมีผู้ทำแบบทดสอบเพิ่ม</p>
      </div>
      {insights.length === 0 ? (
        <div className="rounded-2xl border border-slate-100 bg-white p-6 text-sm text-slate-500">
          ยังมีข้อมูลไม่พอสำหรับสรุปแนวโน้ม
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {insights.map((insight) => {
            const tone = TONE_STYLES[insight.tone];
            return (
              <div key={insight.id} className={`rounded-2xl border p-5 shadow-sm ${tone.card}`}>
                <div className="flex items-start gap-3">
                  <div className={`rounded-xl p-2 ${tone.icon}`}>{insight.icon}</div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      {insight.label}
                    </p>
                    <p className="mt-1 text-lg font-bold leading-snug text-slate-900">{insight.headline}</p>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">{insight.detail}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ─── Per-part performance ────────────────────────────────────────────────────

export function PartPerformanceTable({ analytics }: { analytics: ReportsAnalytics }) {
  const parts = [...analytics.perPart].sort((a, b) => b.completed - a.completed);

  return (
    <div className="h-full rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <div className="mb-1 flex items-center gap-2">
        <BarChart3 className="h-5 w-5 text-blue-500" />
        <h2 className="text-lg font-bold text-slate-800">ผลลัพธ์รายพาร์ท</h2>
      </div>
      <p className="mb-5 text-xs text-slate-400">
        {analytics.windowDays} วันล่าสุด · ไม่รวม Full Mock Exam
      </p>

      {parts.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">ยังไม่มีข้อมูล</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="pb-3 pr-4 text-left text-xs font-semibold text-slate-400">พาร์ท</th>
                  <th className="pb-3 pr-4 text-right text-xs font-semibold text-slate-400">ผู้ทำ</th>
                  <th className="pb-3 pr-4 text-right text-xs font-semibold text-slate-400">สำเร็จ</th>
                  <th className="pb-3 pr-4 text-right text-xs font-semibold text-slate-400">ไม่จบ</th>
                  <th className="pb-3 pr-4 text-right text-xs font-semibold text-slate-400">คะแนนเฉลี่ย</th>
                  <th className="pb-3 text-right text-xs font-semibold text-slate-400">ครั้งแรก → ล่าสุด</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((part) => {
                  const progression = part.progression;
                  return (
                    <tr key={part.testTypeId} className="border-b border-slate-50 last:border-0">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          <span className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${PART_COLORS[part.testTypeId] ?? 'bg-slate-400'}`} />
                          <span className="whitespace-nowrap text-sm font-medium text-slate-700">
                            {part.testTypeName}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-right text-sm tabular-nums text-slate-600">
                        {nf.format(part.users)}
                      </td>
                      <td className="py-3 pr-4 text-right text-sm tabular-nums text-slate-600">
                        {nf.format(part.completed)}
                      </td>
                      <td className="py-3 pr-4 text-right">
                        {part.notFinished === 0 ? (
                          <span className="text-sm text-slate-300">—</span>
                        ) : (
                          <div
                            className="flex items-center justify-end gap-2"
                            title={`${nf.format(part.notFinished)} จาก ${nf.format(part.completed + part.notFinished)} ครั้ง`}
                          >
                            <div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${part.notFinishedRate >= 20 ? 'bg-rose-400' : part.notFinishedRate >= 10 ? 'bg-amber-400' : 'bg-slate-300'}`}
                                style={{ width: `${Math.min(100, part.notFinishedRate)}%` }}
                              />
                            </div>
                            <span className={`text-sm tabular-nums ${part.notFinishedRate >= 20 ? 'font-semibold text-rose-500' : 'text-slate-600'}`}>
                              {part.notFinishedRate}%
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-right">
                        {part.avgScore == null ? (
                          <span className="text-sm text-slate-300">—</span>
                        ) : (
                          <span className={`text-base font-bold ${scoreTone(part.avgScore)}`}>
                            {part.avgScore}%
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        {progression ? (
                          <div>
                            <span
                              className={`inline-flex items-center gap-0.5 text-sm font-semibold ${
                                progression.delta > 0
                                  ? 'text-emerald-600'
                                  : progression.delta < 0
                                    ? 'text-rose-500'
                                    : 'text-slate-500'
                              }`}
                            >
                              {progression.delta > 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : progression.delta < 0 ? <ArrowDownRight className="h-3.5 w-3.5" /> : null}
                              {progression.delta > 0 ? '+' : ''}
                              {progression.delta}
                            </span>
                            <p className="mt-0.5 whitespace-nowrap text-[10px] text-slate-400">
                              {progression.firstAvg}→{progression.lastAvg} · {nf.format(progression.users)} คน
                              {progression.users < 30 ? ' (น้อย)' : ''}
                            </p>
                          </div>
                        ) : (
                          <span className="text-sm text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[10px] text-slate-400 sm:hidden">← เลื่อนตารางเพื่อดูคอลัมน์เพิ่ม →</p>
          <p className="mt-4 text-[11px] leading-relaxed text-slate-400">
            ไม่จบ = ยกเลิกโดยไม่ได้ทำชุดเดิมสำเร็จภายหลัง หรือค้างเกิน 1 วัน (ไม่นับ draft ที่ระบบปิดอัตโนมัติ)
            · แนวโน้ม = เทียบครั้งแรกกับครั้งล่าสุดของคนที่ทำพาร์ทนั้น ≥3 ครั้ง (ตั้งแต่ ต.ค. 2026)
            — ยังไม่ปรับความยากต่างชุด จึงใช้ดูทิศทาง ไม่ใช่ตัดสินระดับ
          </p>
        </>
      )}
    </div>
  );
}

// ─── Learner funnel ──────────────────────────────────────────────────────────

export function LearnerFunnel({ analytics }: { analytics: ReportsAnalytics }) {
  const { funnel } = analytics;
  const stages = [
    { key: 'registered', label: 'ลงทะเบียน', value: funnel.registered, color: 'bg-slate-400' },
    { key: 'started', label: 'เคยทำข้อสอบ', value: funnel.started, color: 'bg-blue-400' },
    { key: 'attempts3', label: 'ทำสำเร็จ ≥3 ครั้ง', value: funnel.attempts3, color: 'bg-indigo-400' },
    { key: 'attempts5', label: 'ทำสำเร็จ ≥5 ครั้ง', value: funnel.attempts5, color: 'bg-violet-500' },
    { key: 'parts3', label: 'ครบ 3 พาร์ท', value: funnel.parts3, color: 'bg-fuchsia-500' },
  ];

  return (
    <div className="h-full rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-bold text-slate-800">เส้นทางผู้เรียน</h2>
      <p className="mb-5 text-xs text-slate-400">นับผู้ใช้ไม่ซ้ำ · % เทียบกับผู้สมัครทั้งหมด</p>

      {funnel.registered === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">ยังไม่มีข้อมูล</p>
      ) : (
        <div className="space-y-4">
          {stages.map((stage) => {
            const share = pct(stage.value, funnel.registered);
            return (
              <div key={stage.key}>
                <div className="mb-1 flex items-baseline justify-between gap-2">
                  <span className="text-sm text-slate-600">{stage.label}</span>
                  <span className="text-xs tabular-nums text-slate-500">
                    <span className="font-semibold text-slate-800">{nf.format(stage.value)}</span> คน · {share}%
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${stage.color}`}
                    style={{ width: `${Math.max(share, stage.value > 0 ? 2 : 0)}%` }}
                  />
                </div>
              </div>
            );
          })}
          <p className="rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-500">
            ขั้น “ทำสำเร็จ” นับเฉพาะรอบที่ส่งคำตอบแล้ว · “ครบ 3 พาร์ท” นับเฉพาะพาร์ทฝึก ไม่รวม Full Mock Exam
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Weekly activity ─────────────────────────────────────────────────────────

export function WeeklyActivityChart({ analytics }: { analytics: ReportsAnalytics }) {
  const weekly = analytics.weekly;
  const maxUsers = Math.max(...weekly.map((w) => w.activeUsers), 1);
  const maxAttempts = Math.max(...weekly.map((w) => w.attempts), 1);
  const peakWeek = weekly.reduce(
    (best, w) => (w.activeUsers > best.activeUsers ? w : best),
    weekly[0] ?? { weekStart: '', attempts: 0, activeUsers: 0 },
  );

  return (
    <div className="h-full rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-800">กิจกรรม 12 สัปดาห์ล่าสุด</h2>
        {weekly.length > 0 && (
          <p className="text-xs text-slate-400">
            สัปดาห์ที่คึกคักสุด: {formatWeek(peakWeek.weekStart)} · {nf.format(peakWeek.activeUsers)} คน
          </p>
        )}
      </div>
      <p className="mb-4 text-xs text-slate-400">แท่งบน = ผู้ใช้งาน (คน) · แท่งล่าง = การทดสอบที่สำเร็จ (ครั้ง)</p>

      {weekly.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">ยังไม่มีข้อมูล</p>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[520px]">
            <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
              <span>ผู้ใช้งาน</span>
              <span>สูงสุด {nf.format(maxUsers)} คน</span>
            </div>
            <div className="flex h-20 items-end gap-1 border-b border-slate-100">
              {weekly.map((week) => (
                <div key={week.weekStart} className="flex flex-1 items-end justify-center">
                  <div
                    className="w-full max-w-[26px] rounded-t bg-indigo-400 transition-all hover:bg-indigo-500"
                    style={{ height: `${Math.max(3, Math.round((week.activeUsers / maxUsers) * 76))}px` }}
                    title={`${formatWeek(week.weekStart)}: ${nf.format(week.activeUsers)} คน`}
                  />
                </div>
              ))}
            </div>

            <div className="mb-1 mt-4 flex items-center justify-between text-[11px] text-slate-400">
              <span>การทดสอบที่สำเร็จ</span>
              <span>สูงสุด {nf.format(maxAttempts)} ครั้ง</span>
            </div>
            <div className="flex h-20 items-end gap-1 border-b border-slate-100">
              {weekly.map((week) => (
                <div key={week.weekStart} className="flex flex-1 items-end justify-center">
                  <div
                    className="w-full max-w-[26px] rounded-t bg-emerald-400 transition-all hover:bg-emerald-500"
                    style={{ height: `${Math.max(3, Math.round((week.attempts / maxAttempts) * 76))}px` }}
                    title={`${formatWeek(week.weekStart)}: ${nf.format(week.attempts)} ครั้ง · ${nf.format(week.activeUsers)} คน`}
                  />
                </div>
              ))}
            </div>

            <div className="mt-1 flex gap-1">
              {weekly.map((week, index) => (
                <div key={week.weekStart} className="flex-1 text-center">
                  <span className={`text-[9px] text-slate-400 ${index % 2 === 0 ? '' : 'invisible'}`}>
                    {formatWeek(week.weekStart)}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] text-slate-400">
              สัปดาห์ล่าสุด ({formatWeek(weekly[weekly.length - 1].weekStart)}) ยังไม่ครบ 7 วัน
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Retention ───────────────────────────────────────────────────────────────

export function RetentionCard({ analytics }: { analytics: ReportsAnalytics }) {
  const { retention } = analytics;
  const rows = [
    { label: 'ภายใน 1 วัน', value: retention.returned1d, color: 'bg-blue-400' },
    { label: 'ภายใน 7 วัน', value: retention.returned7d, color: 'bg-indigo-400' },
    { label: 'ภายใน 30 วัน', value: retention.returned30d, color: 'bg-violet-500' },
  ];
  const afterFirstWeek = Math.max(0, retention.returned30d - retention.returned7d);

  return (
    <div className="h-full rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-bold text-slate-800">การกลับมาของผู้ใช้</h2>
      <p className="mb-5 text-xs text-slate-400">
        ผู้ที่เริ่มทำครั้งแรกก่อน 30 วันขึ้นไป ({nf.format(retention.cohort)} คน)
      </p>

      {retention.cohort === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">ยังไม่มีข้อมูลพอ</p>
      ) : (
        <div className="space-y-4">
          {rows.map((row) => {
            const share = pct(row.value, retention.cohort);
            return (
              <div key={row.label}>
                <div className="mb-1 flex items-baseline justify-between gap-2">
                  <span className="text-sm text-slate-600">{row.label}</span>
                  <span className="text-xs tabular-nums text-slate-500">
                    <span className="font-semibold text-slate-800">{nf.format(row.value)}</span> คน · {share}%
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${row.color}`}
                    style={{ width: `${Math.max(share, row.value > 0 ? 2 : 0)}%` }}
                  />
                </div>
              </div>
            );
          })}
          <p className="rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-500">
            ส่วนใหญ่กลับมาภายในสัปดาห์แรก — หลัง 7 วันมีผู้กลับมาเพิ่มอีก {nf.format(afterFirstWeek)} คน
            จึงควรวางแผนดึงผู้ใช้กลับมาหลังผ่านช่วงเริ่มต้น
          </p>
        </div>
      )}
    </div>
  );
}
