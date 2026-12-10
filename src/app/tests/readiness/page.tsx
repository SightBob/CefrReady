import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { and, count, eq } from 'drizzle-orm';
import { db } from '@/db';
import { readinessOutcomes, testAttempts } from '@/db/schema';
import { auth } from '@/lib/auth';
import { isAdminRequest } from '@/lib/admin-auth';
import {
  READINESS_NEAR_PCT,
  READINESS_REACHED_PCT,
  READINESS_TEST_TYPE_ID,
  pickReadinessForm,
} from '@/lib/readiness-check/forms';
import { ReadinessIntroTracker } from '@/components/AnalyticsTrackers';
import ReadinessOutcomeAsk from './ReadinessOutcomeAsk';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'เช็กความพร้อม A2',
  robots: { index: false },
};

const PARTS = ['ไวยากรณ์ 12 ข้อ', 'ความหมายจากบทสนทนา 12 ข้อ', 'เติมคำในบทความ 1 บท', 'การฟัง 12 ข้อ (เตรียมหูฟัง)'];

const RULES = [
  'ไม่จับเวลา ย้อนกลับแก้ข้อก่อนหน้าได้ ข้อที่ไม่ตอบนับว่าผิด',
  'ผลออกทีเดียวตอนท้าย · ปิดหน้านี้แล้วคำตอบเก็บไว้เฉพาะในแท็บเดิม',
  'วัดซ้ำได้หลังฝึก (แนะนำเว้น 1–2 สัปดาห์) ครั้งหน้าสลับเป็นอีกฟอร์ม',
];

const ZONES = [
  { label: 'ถึง A2', range: `${READINESS_REACHED_PCT}%+`, dot: 'bg-[#58CC02]' },
  { label: 'ใกล้ถึง', range: `${READINESS_NEAR_PCT}–${READINESS_REACHED_PCT - 1}%`, dot: 'bg-[#FFDB40]' },
  { label: 'ยังไม่ถึง', range: `<${READINESS_NEAR_PCT}%`, dot: 'bg-[#F28B8B]' },
];

/**
 * หน้าแนะนำชุดวัดความพร้อม A2 — โครงเดียวกับหน้า intro Full Test (.intro-fluid)
 * ผู้ใช้อ่านรายละเอียดก่อน แล้วกด "เริ่มทำ" ไปที่ /tests/readiness/exam
 */
export default async function ReadinessIntroPage() {
  const session = await auth();
  const userId = session?.user?.id;
  // ชั่วคราว: เฉพาะแอดมินจนกว่าจะเปิดชุดวัด (คู่กับ /api/tests/readiness/submit)
  if (!userId || !(await isAdminRequest())) redirect('/tests');

  const [[{ done }], outcome] = await Promise.all([
    db
      .select({ done: count() })
      .from(testAttempts)
      .where(and(
        eq(testAttempts.userId, userId),
        eq(testAttempts.testTypeId, READINESS_TEST_TYPE_ID),
        eq(testAttempts.status, 'completed'),
      )),
    db.select({ id: readinessOutcomes.id }).from(readinessOutcomes).where(eq(readinessOutcomes.userId, userId)).limit(1),
  ]);
  // ถามผลสอบจริงเฉพาะคนที่เคยทำชุดวัดแล้วและยังไม่เคยแจ้ง
  const askOutcome = done > 0 && outcome.length === 0;
  const form = pickReadinessForm(done);

  return (
    <div className="intro-fluid flex min-h-svh flex-col bg-[#F7F7F7]">
      <ReadinessIntroTracker form={form} attemptNumber={done + 1} />
      <div className="relative mx-auto mt-[var(--intro-card-mt)] w-[var(--intro-card-w)] max-w-full shrink-0 rounded-[30px] bg-white">
        <Link
          href="/tests"
          aria-label="กลับไปหน้าข้อสอบ"
          className="absolute right-[var(--intro-close-right)] top-[var(--intro-close-top)] flex h-[var(--intro-close-h)] w-[var(--intro-close-w)] items-center justify-center rounded-[8px] border-b-[length:var(--intro-close-border)] border-r-[length:var(--intro-close-border)] border-[#C0BFB7] bg-white shadow-[0_0_0.3px_rgba(0,0,0,0.25)] md:border-l md:border-t"
        >
          <Image src="/tests/close-card.svg" alt="" width={20} height={20} unoptimized className="h-[var(--intro-close-icon)] w-[var(--intro-close-icon)] md:hidden" aria-hidden="true" />
          <Image src="/icons/close.svg" alt="" width={24} height={24} className="hidden h-[var(--intro-close-icon)] w-[var(--intro-close-icon)] md:block" aria-hidden="true" />
        </Link>

        <div aria-hidden="true" className="absolute left-1/2 top-[var(--intro-otter-top)] w-[var(--intro-otter-w)] -translate-x-1/2">
          <div className="absolute left-[var(--intro-sign-left)] top-[var(--intro-sign-top)] z-0 h-[var(--intro-sign-h)] w-[var(--intro-sign-w)] rounded-bl-[3px] rounded-br-[15px] border-r-[7px] border-[#FFDB40] bg-[#FFEDA0]" />
          <div className="relative z-10 h-[var(--intro-otter-inner-h)] w-[var(--intro-otter-w)] overflow-hidden md:overflow-visible">
            <Image
              src="/logo-otter/otter-exam.webp"
              alt=""
              width={174}
              height={174}
              className="absolute left-0 top-0 h-[var(--intro-otter-w)] w-[var(--intro-otter-w)] max-w-none md:h-auto"
            />
          </div>
        </div>

        <div className="flex flex-col items-center px-4 pb-5 pt-[var(--intro-text-top)] md:px-6">
          <h1 className="max-w-full text-center text-[length:var(--intro-title-size)] font-bold leading-[var(--intro-title-lh)] text-[#334155]">
            เช็กความพร้อม A2
          </h1>
          <p className="mt-[var(--intro-desc-gap)] w-full max-w-[var(--intro-desc-width)] text-center text-[length:var(--intro-desc-size)] font-semibold leading-[var(--intro-desc-lh)] text-[#334155]">
            ดูว่าตอนนี้คุณถึงเส้น A2 หรือยัง และพาร์ทไหนควรฝึกก่อน
          </p>
          <div className="mt-[var(--intro-stats-gap)] flex flex-col items-center gap-[11px] md:flex-row">
            {['37 ข้อ', 'ไม่จับเวลา', `ฟอร์ม ${form}`].map((text) => (
              <div key={text} className="flex h-[52px] w-[193px] items-center justify-center rounded-[14px] bg-[#F8F6EF]">
                <p className="text-center text-[length:var(--intro-bubble-size)] font-semibold leading-[24px] text-[#6C5F2D]">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto mt-[15px] w-[var(--intro-card-w)] max-w-full shrink-0 space-y-[14px] pb-[20px]">
        {askOutcome && <ReadinessOutcomeAsk />}
        <section className="rounded-[30px] bg-white px-4 pb-5 pt-[18px] md:px-6">
          <h2 className="text-center text-[16px] font-semibold leading-7 text-[#4a4a4a]">มี 4 พาร์ท</h2>
          <ul className="mt-2 flex flex-wrap justify-center gap-[8px]">
            {PARTS.map((p) => (
              <li key={p} className="rounded-full bg-[#F8F6EF] px-3 py-1.5 text-[13px] text-[#334155]">{p}</li>
            ))}
          </ul>

          <h2 className="mt-5 text-center text-[16px] font-semibold leading-7 text-[#4a4a4a]">ผลบอกเป็น 3 โซน</h2>
          <ul className="mt-2 grid grid-cols-3 gap-[8px]">
            {ZONES.map((z) => (
              <li key={z.label} className="rounded-[12px] bg-[#F8F6EF] px-2 py-2.5 text-center">
                <span aria-hidden="true" className={`mx-auto block size-[8px] rounded-full ${z.dot}`} />
                <p className="mt-1 text-[13px] font-semibold text-[#334155]">{z.label}</p>
                <p className="text-[12px] text-[#64748B]">{z.range}</p>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-center text-[12px] leading-5 text-[#64748B]">
            เป็นแนวทางเบื้องต้น ไม่ใช่ผลสอบจริงของ มทส.
          </p>

          <ul className="mt-4 w-full space-y-[6px]">
            {RULES.map((rule) => (
              <li key={rule} className="flex w-full items-start gap-[10px]">
                <span aria-hidden="true" className="mt-[7px] size-[6px] shrink-0 rounded-full bg-[#FFDB40]" />
                <p className="text-[13px] leading-[22px] text-[#475569]">{rule}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="mt-auto flex w-full shrink-0 justify-center bg-white shadow-[0_0_3.3px_rgba(172,172,172,0.25)]">
        <div className="flex w-full max-w-[1061px] items-center justify-center px-4 py-4 md:justify-end md:pr-[var(--intro-bar-pr)] xl:px-0">
          <Link
            href="/tests/readiness/exam"
            className="flex h-[var(--intro-cta-h)] w-full max-w-[var(--intro-cta-w)] items-center justify-center rounded-[14px] border-b-[3px] border-r-[2px] border-[#FFDB40] bg-[#FFF0AE] text-center text-[length:var(--intro-cta-size)] font-semibold text-[#524924] xl:h-[49px] xl:w-[216px] xl:max-w-none xl:border xl:border-b-4 xl:border-r-[3px] xl:text-[16px]"
          >
            เริ่มทำ
          </Link>
        </div>
      </div>
    </div>
  );
}
