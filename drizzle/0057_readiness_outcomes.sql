-- ผลสอบ CEFR จริงของ มทส. ที่ผู้ใช้แจ้งเอง (ผ่าน/ไม่ผ่าน A2)
-- ใช้ปรับเส้นตัดโซนของชุดวัดความพร้อม A2 · 1 แถวต่อผู้ใช้ (แจ้งซ้ำ = เขียนทับ)
-- Idempotent: รันซ้ำได้
CREATE TABLE IF NOT EXISTS readiness_outcomes (
  id serial PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  passed boolean NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT readiness_outcomes_user_unique UNIQUE (user_id)
);
