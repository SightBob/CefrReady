import Image from 'next/image';
import Link from 'next/link';
import type { TestSetData } from '@/components/TestSetCard';

interface SectionTestSetCardProps {
  testSet: TestSetData;
  sectionId: string;
  /** Section-level duration (minutes). Test sets have no duration of their own. */
  duration: number | null;
  /** ชุดนี้ทำค้างไว้ — ขอบเหลือง + ป้าย "ทำค้าง x/y" และกดแล้วเข้าหน้าสอบตรง (ไปข้อที่ค้าง) */
  resume?: { done: number; total: number } | null;
}

/**
 * Test-set card for the section page — Figma 60:188 (Focus on Form).
 * Links to the set detail page (/intro), which then hands over to the quiz.
 * Geometry is taken verbatim from the design frame; the only concession is
 * that Figma's own numbers overflow the card by 5px (13 + 87 + 7 + 30 + 20 =
 * 157 inside a 152px frame), so the meta row renders at y=107 with 15px of
 * visible space below it, exactly as Figma renders it.
 */
export default function SectionTestSetCard({ testSet, sectionId, duration, resume = null }: SectionTestSetCardProps) {
  const href = resume ? `/tests/${sectionId}/${testSet.id}` : `/tests/${sectionId}/${testSet.id}/intro`;
  return (
    <Link href={href} className="group block">
      <div
        className={`relative flex h-[152px] w-full flex-col overflow-hidden rounded-[20px] border-[1.4px] bg-white px-[21px] pt-[13px] transition-transform duration-200 hover:-translate-y-0.5 ${
          resume ? 'border-[#FFDB40] shadow-[2px_2px_0px_0px_#FFDB40]' : 'border-[#DEEBF6] shadow-[2px_2px_0px_0px_#DEEBF6]'
        }`}
      >
        {/* Title + description — 87px block (title 26 + gap 10 + description 51) */}
        <div className="flex h-[87px] flex-col gap-[10px]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate text-[16px] font-semibold leading-[26px] text-[#334155]">
              {testSet.name}
            </h3>
            {resume && (
              <span className="shrink-0 whitespace-nowrap rounded-[30px] bg-[#FFF0AE] px-[10px] py-[2px] text-[11px] font-semibold text-[#6C5F2D]">
                ทำค้าง {resume.done}/{resume.total}
              </span>
            )}
          </div>
          <p className="line-clamp-2 text-[13px] font-medium leading-[21px] text-[#53657F]">
            {testSet.description ?? ''}
          </p>
        </div>

        {/* Meta row — 30px, arrow chip pinned to the right */}
        <div className="mt-[7px] flex items-center justify-between">
          <div className="flex items-center gap-[12px] text-[13px] font-medium text-[#555555]">
            {duration != null && (
              <span className="flex items-center gap-1 whitespace-nowrap">
                <Image src="/icons/clock.svg" alt="" width={14} height={14} aria-hidden="true" />
                {duration} นาที
              </span>
            )}
            <span className="flex items-center gap-1 whitespace-nowrap">
              <Image src="/icons/grid.svg" alt="" width={14} height={14} aria-hidden="true" />
              {testSet.questionCount} ข้อ
            </span>
          </div>
          <div className="flex h-[30px] w-[39px] shrink-0 items-center justify-center rounded-[12px] bg-[#8EBEE6]">
            <Image src="/icons/arrow-right.svg" alt="" width={14} height={14} aria-hidden="true" />
          </div>
        </div>
        {resume && (
          <div aria-hidden="true" className="absolute bottom-0 left-0 h-[4px] w-full bg-[#FFF6CF]">
            <div className="h-full bg-[#FFDB40]" style={{ width: `${Math.round((resume.done / resume.total) * 100)}%` }} />
          </div>
        )}
      </div>
    </Link>
  );
}