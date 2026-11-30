/**
 * Section "เกณฑ์คะแนนความพร้อมสอบ A2" — แสดงเกณฑ์คะแนนให้ผู้ใช้เห็นชัดๆ
 *
 * เปลี่ยนจากคำอธิบายล้วนกลับมาเป็นการ์ดเกณฑ์คะแนน (แบบเดิม) แต่ใช้เกณฑ์
 * ความพร้อมสอบ A2 จาก src/lib/readiness.ts แทนตาราง A1–C2/1–120 เดิม
 *
 * คงโครง section/กล่องเส้นปะ/แถบเหลืองเดิมไว้ทั้งหมด
 */
import { NEAR_THRESHOLD, READY_THRESHOLD } from '@/lib/readiness';

const CRITERIA = [
  {
    label: 'พร้อมสอบ A2',
    range: `${READY_THRESHOLD}% ขึ้นไป`,
    note: 'ถึงเกณฑ์ผ่านของ มทส.',
    highlight: true,
  },
  {
    label: 'ใกล้พร้อม',
    range: `${NEAR_THRESHOLD}–${READY_THRESHOLD - 1}%`,
    note: 'ทบทวนหัวข้อที่พลาดอีกนิด',
    highlight: false,
  },
  {
    label: 'ควรทบทวน',
    range: `ต่ำกว่า ${NEAR_THRESHOLD}%`,
    note: 'เริ่มจากหัวข้อที่ตอบผิดบ่อย',
    highlight: false,
  },
];

export default function HomeLevels() {
  return (
    <section
      className="px-4 max-md:px-0 pb-[44px] max-md:pb-[13px]"
      id="levels"
    >
      {/* แถบเหลืองเหนือหัวข้อ — Figma 348:837 (ทับขอบบนกล่องเส้นปะ 9px จึงต้องวาดทับกล่อง) */}
      <div
        aria-hidden="true"
        className="relative z-10 mx-auto h-[26px] max-md:h-[18px] max-w-[1329px] rounded-[14px] bg-[#FDF2C3]"
      />

      {/* กล่องพื้นขาว + เส้นปะ — คงโครงเดิมจาก Figma 348:836 */}
      <div className="relative mx-auto max-w-[1251px] rounded-b-[30px] bg-white px-6 pb-10 sm:px-10">
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          style={{ clipPath: "inset(0 -4px -4px -4px)" }}
          aria-hidden="true"
        >
          <rect
            x="0"
            y="-60"
            rx="30"
            style={{
              width: "100%",
              height: "calc(100% + 60px)",
            }}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="4"
            strokeDasharray="4 8 12 16"
            strokeLinecap="round"
          />
        </svg>

        <div className="mx-auto max-w-[900px] pt-[29px] text-center max-md:pt-[20px]">
          <h2 className="text-[26px] max-md:text-[20px] font-bold text-[#63717C]">
            เกณฑ์คะแนนความพร้อมสอบ A2
          </h2>
          <p className="mt-3 text-[15px] leading-7 text-[#64748B] max-md:text-[14px] max-md:leading-[24px]">
            เทียบคะแนนที่ได้กับเกณฑ์ด้านล่าง เพื่อดูว่าคุณพร้อมสอบ A2 หรือยัง
          </p>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {CRITERIA.map((item) => (
              <div
                key={item.label}
                className={`rounded-[18px] border-2 border-white px-4 py-5 ${
                  item.highlight ? 'bg-[#FFF5CF]' : 'bg-[#F5F5F5]'
                }`}
              >
                <p className="text-[18px] font-bold text-[#63717C]">{item.label}</p>
                <p className="mt-1 text-[16px] font-semibold text-[#585858]">
                  {item.range}
                </p>
                <p className="mt-2 text-[13px] leading-5 text-[#64748B]">
                  {item.note}
                </p>
              </div>
            ))}
          </div>

          <p className="mt-5 text-[13px] leading-6 text-[#8293A9]">
            ผลที่ได้เป็นการประเมินความพร้อมเบื้องต้นจากแบบฝึกหัด ไม่ใช่ผลสอบอย่างเป็นทางการ
          </p>
        </div>
      </div>
    </section>
  );
}
