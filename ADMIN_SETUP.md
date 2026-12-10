# Admin Panel Setup Guide

## OpenRouter — ตรวจเหตุผล Tap & Select

1. สร้าง OpenRouter API key แล้วตั้ง `OPENROUTER_API_KEY` ใน environment **ฝั่ง server เท่านั้น** (local ใช้ `.env.local`) ห้ามใช้ prefix `NEXT_PUBLIC_` และห้าม commit key
2. Restart server หลังตั้ง key; ระบบตั้งค่าใช้ Upstash credentials เดิม ไม่ต้อง migrate database
3. เข้าด้วยบัญชี admin → **จัดการ AI** (`/admin/ai-settings`)
4. ระบุ OpenRouter model ID ที่รองรับ **structured outputs / JSON Schema**, แนวทาง feedback และ output token limit (300–2000)
5. กด **ทดสอบการเชื่อมต่อ** ด้วยโจทย์ตัวอย่าง: ใช้ค่าบนฟอร์มและอาจใช้เครดิต แต่ไม่บันทึกหรือเปิด AI อัตโนมัติ
6. เปิด **AI ตรวจเหตุผล** แล้วกด **บันทึกการตั้งค่า** (ค่าเริ่มต้นปิด)

Flow ตรวจคำตอบ (ใช้กับทุกข้อ ทั้งข้อสอบจริงและ Tap & Select): เลือกตัวเลือก → เขียนเหตุผล → กด **ตรวจคำตอบ** → เฉลยสีถูก/ผิด + feedback ภาษาไทย → ข้อต่อไป; ข้อสุดท้ายเปลี่ยนเป็น **ส่งคำตอบ** หลังตรวจ ระบบตรวจตัวเลือกจากเฉลยในฐานข้อมูลผ่าน `POST /api/tests/check-answer` (Tap ใช้ `/api/tests/tap-reason` แล้วคืนผลตรวจพร้อมกัน) ส่วน AI ประเมินความเข้าใจแยกเป็น ถูกต้อง / ถูกบางส่วน / คลาดเคลื่อน / ไม่ชัดเจน โดยไม่เปลี่ยนคะแนนสอบหรือให้ +50

- **เฉลยไม่ถูกส่งมากับ payload ของผู้เรียน** — `/api/test-sets/[id]` ถอด `correctAnswer`, `item.correct` และ `blanks[].correctAnswer` ออก เฉลยจึงมาตอนกดตรวจเท่านั้น (โหมดพรีวิว `?preview=1` ของแอดมินยังได้เฉลยครบ)
- ข้างหน้าได้ต่อเมื่อข้อที่ตอบไว้ผ่านการตรวจแล้ว; ข้อที่ยังไม่ตอบข้ามได้เหมือนเดิม
- ช่องกรอกคำในบทความ (form-meaning) ไม่มีการ์ดสีถูก/ผิด จึงแสดงผลตรวจเป็นข้อความสั้นแทน

- ตั้งค่าที่ Redis key `ai:tap-select:settings` เท่านั้น **ไม่เกี่ยวกับ `maintenance:mode` และห้ามปิด maintenance เพื่อทดสอบ**
- API key ไม่บันทึกใน Redis และ API ส่งกลับเฉพาะสถานะว่าตั้ง key แล้วหรือไม่
- ส่งโจทย์ ตัวเลือก เฉลย และเหตุผลไป OpenRouter ไม่ส่งชื่อ อีเมล หรือ user ID; เหตุผล/feedback เก็บใน state ของหน้าเท่านั้น รีโหลดแล้วหาย
- จำกัดเหตุผล 1,500 ตัวอักษร, ผู้เรียน 6 ครั้ง/นาที, admin test 3 ครั้ง/นาที และ provider timeout 25 วินาที
- ถ้า AI ปิด แสดงผลตัวเลือกพร้อมข้อความว่าไม่ได้ตรวจเหตุผล; หาก provider ล้มเหลว ผู้เรียนลองใหม่หรือข้ามการตรวจได้
- ถ้าทดสอบไม่สำเร็จ ตรวจ key, เครดิต, model ID และการรองรับ JSON Schema; ห้ามนำข้อความลับจาก provider ไปแสดง browser



---

## Admin Panel (สถานะ 10 ธ.ค. 2026)

เข้าที่ `/admin` (ต้องเป็น admin) — ตรวจสิทธิ์สองชั้น:
- `src/proxy.ts` กัน `/admin/*` ด้วย flag `isAdmin` ใน JWT
- ทุก handler ใต้ `/api/admin/*` เรียก `requireAdmin()` (`src/lib/admin-auth.ts`) ซึ่งตรวจ session, Origin ของ mutation และ `users.isAdmin`
- อีเมลที่ตั้งใน `ADMIN_EMAIL` (หรือ `DEFAULT_ADMIN_EMAIL` ใน `src/lib/admin-identity.ts`) ผ่านเสมอ เป็นทางกู้คืนสิทธิ์
- ตั้งสิทธิ์ admin ให้ผู้ใช้อื่นผ่านฟิลด์ `users.isAdmin` ใน DB

### หน้าที่มีจริง (`src/app/admin/`)

| หน้า | ใช้ทำอะไร |
|---|---|
| `/admin` | dashboard + สถิติ (`/api/admin/stats`) |
| `questions` | ค้นหา/กรอง/เพิ่ม/แก้/ลบข้อสอบ |
| `test-sets`, `test-types`, `test-explains` | จัดชุดข้อสอบ ประเภท และบทอธิบายระดับชุด |
| `question-pool` | ดู pool ข้อสอบตามประเภท/ระดับ (`/api/admin/question-pool`) |
| `question-reports`, `test-feedback`, `contacts` | เรื่องที่ผู้เรียนแจ้ง: ปัญหาข้อสอบ, feedback หลังสอบ, ข้อความติดต่อ |
| `reports` | รายงาน analytics (ใช้ได้เฉพาะข้อมูลที่เชื่อถือได้ — ดู `docs/analytics-data-quality.md`) |
| `ai-settings`, `tap-reasons` | Tap & Select (ตั้งค่า AI ตรวจเหตุผล + ดูเหตุผลที่ส่งมา) |
| `ai-tutor`, `ai-usage` | AI Tutor (ตั้งค่า สิทธิ์ผู้ใช้ audit) และการใช้ token — ดู `docs/ai-tutor-runbook.md` |
| `users`, `verb-banks` | จัดการผู้ใช้ และคลัง verb สำหรับ panel ช่วยเขียน |

API เสริม: `upload-audio` (R2 สำหรับ listening), `export`, `maintenance`, `test-sections-maintenance` — สองอันหลังคือ maintenance mode
**ห้ามเรียกเองเว้นแต่เจ้าของสั่ง** (ดู `AGENTS.md`)

### การนำข้อสอบเข้าระบบ

- ข้อสอบทั้งหมดต้องมาจากแนวข้อสอบจริงที่เจ้าของกำหนดเท่านั้น (ห้ามเพิ่มข้อใหม่เอง)
- แก้/เพิ่มผ่านหน้า `questions` หรือ `PUT /api/admin/questions/[id]`; การแก้เฉลย/โจทย์จะตั้ง `stats_cutoff_at` อัตโนมัติเพื่อไม่ให้สถิติเก่าปนกับข้อที่เปลี่ยนความหมาย
- ตั้งค่า DB: `npm run db:push` (dev) หรือ `npm run db:generate` + `npm run db:migrate`; seed ประเภทข้อสอบ `npm run db:seed`

### Schema อ้างอิง

ดู `src/db/schema.ts` (ไฟล์เดียว) — ตารางหลัก: `test_types`, `questions`, `test_sets`, `test_set_questions`, `test_attempts`, `user_answers`
