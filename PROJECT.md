# CEFR Ready — Project Overview

> สถานะ: ตรวจกับโค้ดจริง 10 ธ.ค. 2026 · กติกาการทำงานและสถานะงานปัจจุบันอยู่ใน `CLAUDE.md` / `AGENTS.md`

## About
แพลตฟอร์มฝึกข้อสอบ CEFR ออนไลน์ฟรี สำหรับนักศึกษาไทย โดยเฉพาะ มทส (SUT)

## Features

### 📝 Tests (ข้อสอบ — `/tests`)
- **Focus on Form** — ไวยากรณ์ (Grammar)
- **Focus on Meaning** — บทสนทนา/ความหมาย
- **Form & Meaning** — เติมคำในบทความ (Cloze)
- **Listening** — ฟังและตอบคำถาม (เสียงเก็บบน Cloudflare R2)
- **Full Test** (`/tests/full`) — ข้อสอบเต็มแบบ adaptive ประเมินระดับ CEFR
- ระดับ A1–C2 (เนื้อหาจริงเอียงไปที่ A2/B1 — ดู `docs/independent-review-2026-11-23.md`)
- ข้อสอบทั้งหมดมาจากแนวข้อสอบจริงที่เจ้าของกำหนด — ห้ามเพิ่มข้อสอบใหม่เอง

### 🎯 Demo (`/demo`)
- ทดลองทำข้อสอบฟรีโดยไม่ต้อง login (`/demo/intro` → `/demo/exam`)

### 🤖 AI
- **Tap & Select** — AI ตรวจเหตุผลที่ผู้เรียนเขียน (ตั้งค่าที่ `/admin/ai-settings`) — ดู `ADMIN_SETUP.md`
- **AI Tutor** — ถามต่อเกี่ยวกับข้อที่เพิ่งตอบ (เปิดตามสิทธิ์ผู้ใช้) — ดู `docs/ai-tutor-runbook.md`

### 📊 Progress & Review
- `/progress` — สถิติ ความพร้อมแบบแนวโน้มสะสม และประวัติ
- `/review/[attemptId]` — ทบทวนข้อที่ทำไปแล้ว
- ข้อจำกัดข้อมูลรายข้อ: ดู `docs/analytics-data-quality.md`

### 🔐 Admin Panel (`/admin`)
- จัดการข้อสอบ ชุดข้อสอบ ประเภท บทอธิบาย ผู้ใช้
- รายงานปัญหาข้อสอบ, feedback, ข้อความติดต่อ, AI Tutor / AI usage, analytics
- รายละเอียด: `ADMIN_SETUP.md`

### 📄 หน้าเนื้อหา/SEO
- `/cefr`, `/cefr-levels`, `/cefr-vs-ielts`, `/packages`, `/contact`, `/privacy`, `/terms`, `/refund`

## Tech Stack
- **Framework**: Next.js 16 (App Router), TypeScript strict
- **Auth**: NextAuth v5 (JWT) + Google OAuth
- **Database**: Neon PostgreSQL + Drizzle ORM
- **Cache / rate limit**: Upstash Redis
- **UI**: Tailwind CSS (+ Lucide และ Phosphor icons)
- **Deploy**: Cloudflare Workers (OpenNext, deploy ด้วย `npm run cf:build` + `npm run cf:deploy`) — cron รายวันผ่าน `wrangler.jsonc` + `worker.mjs`
- **Analytics**: PostHog · **Logs**: Workers Logs (ไม่มี Sentry)

## SEO
- JSON-LD: WebSite, Organization, Course, Quiz, Article, FAQ
- OpenGraph + Twitter metadata, canonical URLs
- Sitemap + robots.txt
- Google Search Console verified

## URL
- Production: https://cefr-ready.site
- GitHub: https://github.com/SightBob/CefrReady
