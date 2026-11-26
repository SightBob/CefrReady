# Analytics data quality — per-item answers

อัปเดต: 26 พ.ย. 2026

## ปัญหาเดิม

`user_answers` (คำตอบรายข้อ) เคยผูก FK กับ `questions` แบบ `ON DELETE CASCADE`
ผลคือ **ลบ/import ข้อสอบทับ = ประวัติคำตอบของผู้เรียนหาย** แต่แถว `test_attempts`
(คะแนนรวม) ยังอยู่ ทำให้เกิด attempt ที่ "completed แต่ไม่มีคำตอบรายข้อ"

ข้อสอบเก่าที่ไม่มีคำตอบรายข้อ (กู้คืนไม่ได้ เพราะตอนนั้นไม่ได้เก็บ):

| เดือน | completed | ไม่มีคำตอบ |
|---|---|---|
| 2026-06 | 4,530 | 4,202 |
| 2026-07 | 3,756 | 3,139 |
| 2026-08 | 2,904 | 1,549 |
| 2026-09 | 42 | 19 |
| 2026-10 | 697 | 16 |
| 2026-11 | 1,237 | 0 |

ตั้งแต่ ต.ค. 2026 การบันทึกครบ และ พ.ย. ไม่หายเลย → โค้ดปัจจุบันถูกต้อง

## สิ่งที่แก้แล้ว

- ตัด FK `user_answers.question_id → questions.id` ออก (ทั้ง CASCADE และ duplicate)
  → ลบข้อสอบได้เหมือนเดิม แต่ประวัติคำตอบไม่หาย (migration: `drizzle/0055_user_answers_keep_history.sql`)
- เก็บ FK `attempt_id` ไว้แบบ CASCADE (ลบ attempt = ลบคำตอบของ attempt นั้นถูกต้อง)
- ความถูกต้องของ `question_id` ถูกตรวจใน `POST /api/tests/submit` แล้ว (ต้องมีอยู่จริงก่อนบันทึก)

## กติกาการวิเคราะห์

**ใช้เฉพาะ attempt ตั้งแต่ 2026-10-01 เป็นต้นไป** สำหรับงานวัดผล/การเรียนรู้
หรือกรองเฉพาะ attempt ที่มีคำตอบรายข้อ:

```sql
-- ตัวอย่าง: attempt ที่เชื่อถือได้
SELECT ta.*
FROM test_attempts ta
WHERE ta.status = 'completed'
  AND ta.completed_at >= '2026-10-01'
  AND EXISTS (SELECT 1 FROM user_answers ua WHERE ua.attempt_id = ta.id);
```

## Guard — ตรวจว่าไม่กลับมาหายอีก

รันเป็นระยะ (เช่น cron รายวัน) — ควรได้ 0 แถวเสมอ:

```sql
SELECT ta.test_type_id, count(*) AS zero_answer_attempts
FROM test_attempts ta
WHERE ta.status = 'completed'
  AND ta.completed_at >= now() - interval '1 day'
  AND NOT EXISTS (SELECT 1 FROM user_answers ua WHERE ua.attempt_id = ta.id)
GROUP BY 1;
```

## หมายเหตุการวิเคราะห์ครั้งแรก (2026-10-01+)

เทียบคะแนนครั้งแรก vs ครั้งล่าสุดของคนที่ทำ ≥3 ครั้ง/พาร์ท:

| พาร์ท | คน | ครั้งแรก | ล่าสุด | เปลี่ยน |
|---|---|---|---|---|
| Listening | 98 | 37.4 | 57.8 | +20.3 |
| Focus on Meaning | 26 | 39.7 | 58.5 | +18.8 |
| Form & Meaning | 104 | 42.3 | 40.6 | −1.7 |
| Focus on Form | 146 | 63.4 | 57.5 | −5.9 |

**ยังสรุปไม่ได้ว่าแกรมม่าไม่ work** — แต่ละชุดข้อสอบยากไม่เท่ากัน
ต้องวัดซ้ำด้วยชุดเดียวกันหรือ normalize ตามความยากก่อน
