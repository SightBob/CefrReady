import Link from 'next/link';

export interface ResumeDraftItem {
  href: string;
  setName: string;
  sectionName: string;
  done: number;
  total: number;
  resumeQuestion: number;
  /** ข้อความเวลา คำนวณฝั่งเซิร์ฟเวอร์ (lastActiveLabel) */
  lastActive: string;
}

/**
 * การ์ด "ทำค้างไว้" บนหน้า /tests — แสดงเฉพาะเมื่อมีชุดค้าง
 * ที่มา: Replay Vision 79 วิดีโอ (ธ.ค. 2026) 71% ทำไปหลายข้อแล้วหยุด ระบบจำ draft ไว้ แต่ไม่มีทางกลับ
 */
export default function ResumeDraftsCard({ items }: { items: ResumeDraftItem[] }) {
  if (items.length === 0) return null;
  // mt มือถือ 52px: นากถือป้ายของหัวหน้า (absolute, lg:hidden) ยื่นลงมาใต้เส้นหยัก ~30px → เว้นให้พ้น
  return (
    <section
      aria-labelledby="resume-drafts-heading"
      className="mt-[52px] rounded-[20px] border-[1.4px] border-[#FFDB40] bg-[#FFFBEA] p-[14px] shadow-[2px_2px_0_0_#FFDB40] lg:mt-[21px] lg:rounded-[24px] lg:px-[28px] lg:py-[18px] lg:shadow-[3px_3px_0_0_#FFDB40]"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span aria-hidden="true" className="h-[8px] w-[8px] rounded-full bg-[#F5B400] lg:h-[9px] lg:w-[9px]" />
        <h2 id="resume-drafts-heading" className="text-[15px] font-bold text-[#574E29] lg:text-[18px]">
          ทำค้างไว้
        </h2>
        <span className="hidden text-[13px] font-medium text-[#8A7A3A] sm:inline lg:ml-2">
          กลับไปทำต่อจากข้อเดิม คำตอบที่ทำไว้ยังอยู่
        </span>
      </div>
      <div className="mt-[10px] grid grid-cols-1 gap-[10px] sm:grid-cols-2 lg:mt-[12px] lg:grid-cols-3 lg:gap-[16px]">
        {items.map((item) => {
          const pct = Math.round((item.done / item.total) * 100);
          return (
            <div key={item.href} className="flex flex-col rounded-[14px] bg-white p-[12px] lg:rounded-[16px] lg:p-[14px]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold leading-[22px] text-[#334155] lg:text-[15px]">{item.setName}</p>
                  {/* ชื่อชุดบางพาร์ทมีชื่อพาร์ทอยู่แล้ว ("Focus on Meaning - Set 7") — ไม่ต้องซ้ำ */}
                  {!item.setName.includes(item.sectionName) && (
                    <p className="truncate text-[12px] font-medium leading-[18px] text-[#6F7C8E]">{item.sectionName}</p>
                  )}
                </div>
                <p className="shrink-0 text-[12px] font-medium leading-[22px] text-[#6F7C8E] lg:text-[13px]">
                  {item.done}/{item.total} ข้อ
                </p>
              </div>
              <div
                role="progressbar"
                aria-valuenow={item.done}
                aria-valuemin={0}
                aria-valuemax={item.total}
                aria-label={`ทำแล้ว ${item.done} จาก ${item.total} ข้อ`}
                className="mt-[8px] h-[6px] overflow-hidden rounded-full bg-[#E6F0F8]"
              >
                <div className="h-full rounded-full bg-[#8EBEE6]" style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-[10px] flex items-center justify-between gap-2 lg:mt-[12px]">
                <span className="text-[11px] text-[#94A3B8] lg:text-[12px]">{item.lastActive}</span>
                <Link
                  href={item.href}
                  className="flex h-[32px] shrink-0 items-center rounded-[10px] border-b-[3px] border-r-[2px] border-[#FFDB40] bg-[#FFF0AE] px-[14px] text-[13px] font-semibold text-[#574E29] lg:h-[34px] lg:px-[16px] lg:text-[14px]"
                >
                  {item.done < item.total ? `ทำต่อข้อ ${item.resumeQuestion} →` : 'ทำต่อ →'}
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
