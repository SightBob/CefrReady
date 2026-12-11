/**
 * สรุป draft ที่ค้างไว้สำหรับการ์ด "ทำค้างไว้" (หน้า /tests และหน้ารายการชุด)
 * แยกจาก test-draft.ts (ที่ import db) เพื่อให้เทสต์ได้โดยไม่ต้องมี DATABASE_URL
 */
import type { TestDraft } from './test-draft-payload';

/** ชุดที่ค้างเกินนี้ถือว่าเลิกทำแล้ว ไม่ชวนกลับ */
export const RESUME_MAX_AGE_DAYS = 14;

export type DraftSummary = {
  /** จำนวนข้อที่ตรวจแล้ว */
  done: number;
  /** จำนวนข้อทั้งชุด (นับรายช่องแบบเดียวกับหน้าสอบ) */
  total: number;
  /** ข้อที่จะเปิดเมื่อกดทำต่อ (เริ่มที่ 1) — ตรรกะเดียวกับ firstUncheckedIndex ในหน้าสอบ */
  resumeQuestion: number;
};

/**
 * null = ไม่นับเป็นชุดค้าง (ตรงกับหน้าสอบที่ข้าม draft ข้อ 0 ที่ไม่มีคำตอบ)
 * draft รุ่นเก่าที่ไม่มี seed หน้าสอบคืนแค่ตำแหน่งข้อ ไม่คืนเฉลย → นับ done = 0 ให้ตรงกัน
 */
export function summarizeDraft(draft: TestDraft): DraftSummary | null {
  const total = draft.answers.length;
  if (total === 0) return null;
  if (draft.index === 0 && draft.answers.every((value) => value === null)) return null;

  const checked = draft.choiceSeed ? draft.checked : {};
  const done = Object.keys(checked).filter((key) => Number(key) < total).length;

  let resume = draft.index;
  if (resume < total && resume in checked) {
    for (let i = 0; i < total; i += 1) {
      if (!(i in checked)) {
        resume = i;
        break;
      }
    }
  }
  const resumeQuestion = Math.min(resume, total - 1) + 1;
  return { done, total, resumeQuestion };
}

/** "วันนี้" / "เมื่อวาน" / "3 วันก่อน" — คำนวณฝั่งเซิร์ฟเวอร์แล้วส่งเป็นข้อความ (กัน hydration ไม่ตรง) */
export function lastActiveLabel(updatedAt: Date, now: Date = new Date()): string {
  const days = Math.floor((now.getTime() - updatedAt.getTime()) / 86_400_000);
  if (days <= 0) return 'ทำล่าสุดวันนี้';
  if (days === 1) return 'ทำล่าสุดเมื่อวาน';
  return `${days} วันก่อน`;
}
