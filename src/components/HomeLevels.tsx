/**
 * Section "เตรียมให้พร้อมสำหรับสอบ A2" — แทนตารางระดับ A1–C2 เดิม
 *
 * เหตุผล: เว็บใช้แนวข้อสอบ A2 ของ มทส. (SUT) และผลที่ผู้ใช้เห็นคือ
 * "ความพร้อมสอบ A2" ไม่ใช่การตัดสินระดับ CEFR A1–C2 (ข้อมูลไม่พอรองรับ)
 * จึงเลิกแสดงช่วงคะแนน 1–120 ที่ไม่ตรงกับเกณฑ์จริง และอธิบายเป้าหมายให้ตรง
 *
 * คงโครงsection/กล่องเส้นปะ/แถบเหลืองเดิมไว้ทั้งหมด — เปลี่ยนเฉพาะเนื้อหา
 */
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

        <div className="mx-auto max-w-[760px] pt-[29px] text-center max-md:pt-[20px]">
          <h2 className="text-[26px] max-md:text-[20px] font-bold text-[#63717C]">
            เตรียมให้พร้อมสำหรับสอบ A2
          </h2>
          <p className="mt-4 text-[15px] leading-7 text-[#64748B] max-md:mt-3 max-md:text-[14px] max-md:leading-[24px]">
            CEFR Ready ใช้แนวข้อสอบ A2 ของ มทส. (SUT) ให้คุณฝึกครบทั้ง 4 ทักษะ
            แล้วดูสถานะความพร้อม 3 ระดับ — พร้อมสอบ A2 / ใกล้พร้อม / ควรทบทวน
            พร้อมคำแนะนำว่าควรทบทวนหัวข้อไหนต่อ
          </p>
          <p className="mt-3 text-[13px] leading-6 text-[#8293A9]">
            ผลที่ได้เป็นการประเมินความพร้อมเบื้องต้นจากแบบฝึกหัด ไม่ใช่ผลสอบอย่างเป็นทางการ
          </p>
        </div>
      </div>
    </section>
  );
}
