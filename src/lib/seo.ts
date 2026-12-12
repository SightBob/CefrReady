/**
 * ค่า metadata ที่ทุกหน้าต้องใช้ร่วมกัน
 *
 * Next.js merge metadata แบบตื้น: หน้าไหนประกาศ `openGraph` เอง จะทับ `openGraph` ของ root layout
 * ทั้งก้อน รวมถึง `images` → แชร์ลิงก์แล้วไม่มีรูป (ตรวจเจอ 12 ธ.ค. 2026)
 * หน้าที่ประกาศ `openGraph` ต้อง spread `OG_IMAGE` เข้าไปเสมอ
 */
export const OG_IMAGE = {
  images: [
    {
      url: '/opengraph-image.png',
      width: 1200,
      height: 630,
      alt: 'CEFR Ready — แนวข้อสอบ CEFR มาตรฐานสากล',
    },
  ],
};
