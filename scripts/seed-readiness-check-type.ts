import 'dotenv/config';
import { db } from '../src/db';
import { testTypes } from '../src/db/schema';

/**
 * เพิ่มประเภท 'readiness-check' (ชุดวัดความพร้อม A2) — ต้องมีก่อนบันทึกผลชุดวัด (FK ของ test_attempts)
 * active = 'false' เพื่อไม่ให้โผล่ในรายการพาร์ทฝึก · idempotent: มีอยู่แล้วไม่แตะ
 */
db.insert(testTypes)
  .values({
    id: 'readiness-check',
    name: 'เช็กความพร้อม A2',
    description: 'ชุดวัดมาตรฐานข้อคงที่ ครบ 4 พาร์ท',
    icon: 'clipboard-check',
    color: 'amber',
    questionCount: 37,
    active: 'false',
  })
  .onConflictDoNothing({ target: testTypes.id })
  .then(() => { console.log('ensured readiness-check test type'); process.exit(0); })
  .catch((err) => { console.error(err); process.exit(1); });
