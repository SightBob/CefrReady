import Link from "next/link";
import {
  READINESS_NEAR_PCT,
  READINESS_REACHED_PCT,
  READINESS_ZONE_LABELS,
  readinessRoundLabel,
  type ReadinessPartScore,
  type ReadinessZone,
} from "@/lib/readiness-check/forms";

export interface ReadinessResult {
  percentage: number;
  correct: number;
  total: number;
  zone: ReadinessZone;
  parts: ReadinessPartScore[];
}

const PART_LABELS: Record<string, string> = {
  "focus-form": "ไวยากรณ์",
  "focus-meaning": "ความหมายจากบทสนทนา",
  "form-meaning": "เติมคำในบทความ",
  listening: "การฟัง",
};

const ZONE_STYLES: Record<ReadinessZone, { pill: string; hint: string }> = {
  reached: { pill: "bg-[#E9F7DF] text-[#2F6B0A] border-[#58CC02]", hint: "รักษาระดับไว้ ซ้อมพาร์ทที่ยังพลาดอีกนิดก่อนสอบ" },
  near: { pill: "bg-[#FFF6D1] text-[#6C5F2D] border-[#FFDB40]", hint: "อีกไม่กี่คะแนนก็ถึงเส้น เน้นฝึกพาร์ทที่คะแนนต่ำสุด" },
  below: { pill: "bg-[#FDECEC] text-[#9B2C2C] border-[#F28B8B]", hint: "เริ่มจากพาร์ทที่คะแนนต่ำสุดก่อน แล้วกลับมาวัดซ้ำ" },
};

/** ป้ายปุ่มแถบล่าง — สั้นพอให้ไม่ตัดบรรทัดบนมือถือ */
const PRACTICE_LABELS: Record<string, string> = {
  "focus-form": "ฝึกไวยากรณ์",
  "focus-meaning": "ฝึกความหมาย",
  "form-meaning": "ฝึกเติมคำ",
  listening: "ฝึกการฟัง",
};

/** หน่วยของแต่ละพาร์ท — cloze เป็นบทความเดียวหลายช่อง จึงนับเป็น "ช่อง" ไม่ใช่ "ข้อ" */
const unitOf = (part: string) => (part === "form-meaning" ? "ช่อง" : "ข้อ");

export default function ReadinessResultView({
  round,
  roundsDone,
  questionCount,
  result,
  previousPct = null,
}: {
  /** รอบของผลนี้ (1 = วัดก่อนฝึก, 2 = วัดก่อนสอบจริง, 3+ = วัดซ้ำ) */
  round: number;
  /** จำนวนรอบที่ผู้ใช้ทำเสร็จทั้งหมดตอนนี้ — ใช้บอกว่ารอบต่อไปคืออะไร */
  roundsDone: number;
  questionCount: number;
  result: ReadinessResult;
  /** % ของรอบก่อน — มีค่า = โชว์การเปลี่ยนแปลง (ให้ผู้ใช้เห็นว่าตัวเองดีขึ้น) */
  previousPct?: number | null;
}) {
  const pct = Math.round(result.percentage);
  const weakest = [...result.parts].sort((a, b) => a.correct / a.total - b.correct / b.total)[0];
  const cloze = result.parts.find((p) => p.testTypeId === "form-meaning");
  const delta = previousPct == null ? null : pct - Math.round(previousPct);
  const nextRound = roundsDone + 1;

  return (
    <div className="min-h-svh bg-[#F7F7F7] px-4 pb-[130px] pt-8 md:pt-12">
      <div className="mx-auto max-w-[560px] space-y-4">
        {/* ผลรวม: โซน → % → แถบเทียบเส้น → ที่มาของคะแนน */}
        <section className="rounded-[30px] bg-white px-6 pb-6 pt-7 text-center">
          <p className="text-[13px] font-semibold text-[#64748B]">ผลเช็กความพร้อม A2 · {readinessRoundLabel(round)}</p>
          <p className={`mx-auto mt-3 inline-block rounded-full border-2 px-5 py-1.5 text-[18px] font-bold ${ZONE_STYLES[result.zone].pill}`}>
            {READINESS_ZONE_LABELS[result.zone]}
          </p>
          <p className="mt-3 text-[44px] font-bold leading-none text-[#334155]">{pct}%</p>
          {delta !== null && (
            <p className="mt-2 text-[13px] font-semibold text-[#475569]">
              ครั้งก่อน {Math.round(previousPct!)}% →{" "}
              <span className={delta > 0 ? "text-[#2F6B0A]" : delta < 0 ? "text-[#9B2C2C]" : "text-[#64748B]"}>
                ครั้งนี้ {pct}% ({delta > 0 ? "+" : ""}{delta})
              </span>
            </p>
          )}
          <p className="mt-2 text-[14px] text-[#475569]">{ZONE_STYLES[result.zone].hint}</p>

          <div className="mt-6 text-left" aria-hidden="true">
            <div className="relative h-3 w-full overflow-hidden rounded-full">
              <div className="absolute inset-y-0 left-0 bg-[#F8C4C4]" style={{ width: `${READINESS_NEAR_PCT}%` }} />
              <div className="absolute inset-y-0 bg-[#FFE58A]" style={{ left: `${READINESS_NEAR_PCT}%`, width: `${READINESS_REACHED_PCT - READINESS_NEAR_PCT}%` }} />
              <div className="absolute inset-y-0 right-0 bg-[#BDE8A0]" style={{ left: `${READINESS_REACHED_PCT}%` }} />
            </div>
            <div className="relative h-0">
              <div className="absolute -top-[18px] -translate-x-1/2" style={{ left: `${Math.min(Math.max(pct, 2), 98)}%` }}>
                <div className="h-6 w-1 rounded-full bg-[#334155]" />
              </div>
            </div>
            {/* ป้ายโซนวางตรงกลางช่วงของตัวเอง (ช่วง "ใกล้ถึง" แคบ จึงไม่ใส่ตัวเลขบนแถบ) */}
            <div className="relative mt-2 h-4 text-[11px] font-semibold">
              <span className="absolute left-0 text-[#9B2C2C]">ยังไม่ถึง</span>
              <span className="absolute -translate-x-1/2 text-[#6C5F2D]" style={{ left: `${(READINESS_NEAR_PCT + READINESS_REACHED_PCT) / 2}%` }}>ใกล้ถึง</span>
              <span className="absolute right-0 text-[#2F6B0A]">ถึง A2</span>
            </div>
            <p className="mt-2 text-center text-[11px] text-[#94A3B8]">
              ถึง A2 = {READINESS_REACHED_PCT}% ขึ้นไป · ใกล้ถึง = {READINESS_NEAR_PCT}–{READINESS_REACHED_PCT - 1}%
            </p>
          </div>

          <div className="mt-5 rounded-[14px] bg-[#F8FAFC] px-4 py-3 text-[13px] leading-6 text-[#475569]">
            ทำครบ {questionCount} ข้อ · ได้ <b className="text-[#334155]">{result.correct}</b> จาก {result.total} คะแนน
            {cloze && (
              <span className="block text-[12px] text-[#94A3B8]">
                บทความเติมคำ 1 ข้อมี {cloze.total} ช่อง นับช่องละ 1 คะแนน
              </span>
            )}
          </div>
        </section>

        {/* แยกพาร์ท — หน่วยตามจริง (ข้อ/ช่อง) + ชี้พาร์ทที่ควรฝึกก่อน */}
        <section className="rounded-[30px] bg-white px-6 py-6">
          <h2 className="text-[16px] font-semibold text-[#4a4a4a]">แยกตามพาร์ท</h2>
          <ul className="mt-3 space-y-2">
            {result.parts.map((p) => {
              const isWeakest = p.testTypeId === weakest?.testTypeId;
              return (
                <li key={p.testTypeId} className={`rounded-[12px] px-4 py-3 ${isWeakest ? "bg-[#FFF6D1]" : "bg-[#F8F6EF]"}`}>
                  <div className="flex items-center justify-between gap-2 text-[14px]">
                    <span className="flex items-center gap-2 text-[#475569]">
                      {PART_LABELS[p.testTypeId] ?? p.testTypeId}
                      {isWeakest && (
                        <span className="rounded-full bg-[#FFDB40] px-2 py-0.5 text-[11px] font-semibold text-[#524924]">ฝึกก่อน</span>
                      )}
                    </span>
                    <span className="font-semibold text-[#334155]">
                      {p.correct}/{p.total} {unitOf(p.testTypeId)}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-white">
                    <div className="h-full rounded-full bg-[#58CC02]" style={{ width: `${(p.correct / p.total) * 100}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* รอบต่อไป — ชุดวัดมี 2 รอบที่ข้อไม่ซ้ำกัน ผู้ใช้หลายคนไม่รู้ จึงบอกตรงนี้พร้อมปุ่มไปทำต่อ */}
        {nextRound === 2 ? (
          <section className="rounded-[30px] bg-white px-6 py-5 text-center">
            <p className="text-[13px] font-semibold text-[#64748B]">รอบต่อไป</p>
            <h2 className="mt-1 text-[18px] font-bold text-[#334155]">{readinessRoundLabel(2)}</h2>
            <p className="mt-1 text-[13px] leading-6 text-[#475569]">
              37 ข้อ ไม่ซ้ำกับรอบนี้ · ทำต่อเลยเพื่อยืนยันผลก็ได้
              <br />
              หรือฝึกพาร์ทที่อ่อนก่อน แล้วค่อยทำใกล้วันสอบเพื่อดูว่าพัฒนาขึ้นแค่ไหน
            </p>
            <Link
              href="/tests/readiness"
              className="mx-auto mt-4 flex h-[44px] w-full max-w-[280px] items-center justify-center rounded-[12px] border border-[#eaeaea] bg-white text-[15px] font-semibold text-[#524924] shadow-[3px_3px_0px_#d5d3d3]"
            >
              ทำรอบ{readinessRoundLabel(2)}
            </Link>
          </section>
        ) : (
          <p className="rounded-[14px] bg-white px-4 py-3 text-center text-[13px] leading-6 text-[#475569]">
            ทำครบทั้ง 2 รอบแล้ว (วัดก่อนฝึก + วัดก่อนสอบจริง) · วัดอีกได้ แต่ข้อจะซ้ำกับรอบที่เคยทำ
            คะแนนอาจสูงกว่าความสามารถจริงเล็กน้อย
          </p>
        )}

        <p className="px-2 text-center text-[12px] leading-5 text-[#64748B]">
          ผลนี้เป็นแนวทางเบื้องต้น ไม่ใช่ผลสอบจริงของ มทส. เส้นแบ่งโซนยังอยู่ระหว่างปรับให้ตรงกับผลสอบจริง
        </p>

      </div>

      {/* แถบล่างติดจอ — แบบเดียวกับหน้าผลชุดฝึก (TestResults 75:70789) กดได้โดยไม่ต้องเลื่อน */}
      <div
        className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-center bg-white pt-4 drop-shadow-[0px_0px_3.3px_rgba(172,172,172,0.25)]"
        style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
      >
        <div className="flex w-full max-w-[700px] items-center gap-3 px-4 md:justify-between">
          <Link
            href="/tests"
            className="flex h-[48px] flex-1 items-center justify-center rounded-[10px] border border-[#eaeaea] bg-white px-3 text-center text-[15px] font-semibold text-[#524924] shadow-[3px_3px_0px_#d5d3d3] md:w-[213px] md:flex-none md:text-[16px]"
          >
            กลับหน้าข้อสอบ
          </Link>
          {weakest && (
            <Link
              href={`/tests/${weakest.testTypeId}`}
              className="flex h-[49px] flex-1 items-center justify-center rounded-[14px] border border-[#ffdb40] border-b-4 border-r-[3px] bg-[#fff0ae] px-3 text-center text-[15px] font-semibold text-[#524924] md:w-[216px] md:flex-none md:text-[16px]"
            >
              {PRACTICE_LABELS[weakest.testTypeId] ?? "ฝึกพาร์ทนี้"}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
