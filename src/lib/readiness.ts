/**
 * เกณฑ์ "ความพร้อมสอบ A2" — แหล่งความจริงเดียวของเกณฑ์ผ่านในเว็บ
 *
 * บริบท: CEFR Ready ใช้เตรียมสอบ A2 ของ มทส. ข้อสอบในระบบเป็นแนวข้อสอบ A2
 * คะแนนต่อชุดจึงใช้บอก "ความพร้อม" ได้ ไม่ใช่ตัดสินระดับ CEFR A1–C2
 * (การประเมินระดับ CEFR ยังเก็บไว้ใช้ภายใน/analytics เท่านั้น — ห้ามแสดงให้ผู้ใช้เห็น)
 *
 * กติกา:
 * - READY_THRESHOLD (70%)  = พร้อมสอบ A2
 * - NEAR_THRESHOLD (50%)   = ใกล้พร้อม (50–69)
 * - ต่ำกว่า NEAR           = ควรทบทวนก่อน
 *
 * ทุกจุดที่ต้องตัดสิน "ผ่าน/พร้อม" ต้องเรียก getReadiness() จากไฟล์นี้
 * ห้ามเขียนเลข 38/52/60/70 กระจายใน UI อีก
 */

export const READY_THRESHOLD = 70;
export const NEAR_THRESHOLD = 50;

/** จำนวนครั้งขั้นต่ำก่อนแสดง "แนวโน้ม" ที่หน้า progress (ชุดเดียวไม่ตัดสิน) */
export const MIN_TREND_ATTEMPTS = 3;

export type ReadinessStatus = 'ready' | 'near' | 'review';

/** แปลงเปอร์เซ็นต์คะแนนเป็นสถานะความพร้อม */
export function getReadiness(percentage: number): ReadinessStatus {
  if (percentage >= READY_THRESHOLD) return 'ready';
  if (percentage >= NEAR_THRESHOLD) return 'near';
  return 'review';
}

/** ข้อความไทยสำหรับผู้ใช้ — สถานะ + คำแนะนำสั้น 1 บรรทัด */
export const READINESS_LABELS: Record<ReadinessStatus, string> = {
  ready: 'พร้อมสอบ A2',
  near: 'ใกล้พร้อม ทบทวนหัวข้อที่พลาดอีกนิด',
  review: 'ควรทบทวนก่อน เริ่มจากหัวข้อที่ตอบผิดบ่อย',
};

/** ข้อความสั้นสำหรับพื้นที่แคบ (ชิปใน rail / ประวัติ) */
export const READINESS_SHORT_LABELS: Record<ReadinessStatus, string> = {
  ready: 'พร้อมสอบ A2',
  near: 'ใกล้พร้อม',
  review: 'ควรทบทวน',
};

/** ข้อความสั้นมากสำหรับชิป 48px ในประวัติ (มี aria-label เต็มกำกับ) */
export const READINESS_TINY_LABELS: Record<ReadinessStatus, string> = {
  ready: 'พร้อม',
  near: 'ใกล้',
  review: 'ทบทวน',
};
