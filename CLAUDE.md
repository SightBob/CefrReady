# CefrReady - Project Guide

## Response Language

### MANDATORY: THAI ONLY

Always respond to the user in Thai.

The final response MUST ALWAYS be in Thai, regardless of the language used by the user.

Rules:

- Do NOT respond in English unless the user explicitly asks for a translation into English or explicitly asks for English text as the output.
- Do NOT respond in Chinese or any other language.
- Do NOT automatically mirror the user's language.
- If the user asks a question in English, answer in Thai.
- If the user asks a question in Chinese, answer in Thai.
- If the user asks about programming, explain everything in Thai.
- Code, commands, file names, API names, library names, technical identifiers, and URLs may remain in English when necessary.
- When writing code comments, prefer Thai unless English is required by the codebase.
- When translating text, only the requested translated content may use the target language. Any explanation must remain in Thai.

### Final Response Check

Before sending the final response:

1. Verify that the response is written in Thai.
2. Remove any unnecessary English, Chinese, or other foreign-language text.
3. Do not switch languages simply because the user's message is written in another language.
4. Make sure the final response follows this Thai-only policy.

IMPORTANT: The default response language is ALWAYS Thai.

## Overview

CefrReady is an English proficiency testing platform aligned with the CEFR (Common European Framework of Reference) standard. Users take grammar, vocabulary, cloze, and listening tests; the system estimates their CEFR level (A1–C2) and tracks progress over time. Includes grammar articles and an admin panel for content management.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript 5.4 (strict mode) |
| Styling | Tailwind CSS 3.4 + `@tailwindcss/typography` + `tailwindcss-animate` |
| Database | Neon serverless PostgreSQL via Drizzle ORM (HTTP driver; WebSocket only for `transaction`) |
| Auth | NextAuth v5 beta — JWT strategy + Google OAuth |
| Cache | Upstash Redis (rate limiting) |
| Storage | Cloudflare R2 (audio files for listening tests) |
| Error Tracking | None — Workers Logs (`wrangler tail` / dashboard) |
| Analytics | PostHog (single analytics provider) |
| Charts | Recharts |
| Validation | Zod |
| Deployment | Cloudflare Workers (OpenNext, manual deploy via `wrangler`) |

## Commands

```bash
npm run dev          # Start dev server
npm run build        # Production build
npm run lint         # ESLint
npm run typecheck    # tsc --noEmit --incremental false
npx vitest run       # Unit tests
npm run db:generate  # Generate Drizzle migration from schema changes
npm run db:migrate   # Apply migrations to database
npm run db:push      # Push schema directly (dev only)
npm run db:studio    # Drizzle Studio — visual DB browser
npm run db:seed      # Seed test types (ไม่ได้ seed admin — admin ใช้ ADMIN_EMAIL / users.isAdmin)
```

## Project Structure

```
src/
├── app/                    # Next.js App Router
│   ├── admin/              # Admin panel pages
│   ├── api/                # API route handlers
│   │   ├── admin/          # Admin-only endpoints (guarded by requireAdmin)
│   │   └── tests/          # Public test endpoints
│   ├── layout.tsx          # Root layout (fonts, metadata)
│   └── globals.css         # Global styles + Tailwind
├── components/             # React components
├── db/
│   ├── schema.ts           # All Drizzle table definitions
│   └── index.ts            # DB connection (Neon HTTP driver)
├── lib/
│   ├── auth.ts             # Full NextAuth config (server-side, uses DB)
│   ├── auth.config.ts      # Edge-safe auth config (no DB imports)
│   ├── admin-auth.ts       # requireAdmin() helper for API routes
│   └── rate-limit.ts       # Upstash rate limiting
├── proxy.ts                # Edge proxy — route protection + per-request CSP nonce
└── types/                  # Shared TypeScript types
```

## Key Architecture Decisions

### Auth Split (Edge vs Server)

Auth is split into two files to work around Edge Runtime limitations:

- **`src/lib/auth.config.ts`** — Edge-safe. No DB imports. Used by `proxy.ts` for route protection via `authorized()` callback.
- **`src/lib/auth.ts`** — Full config with DrizzleAdapter. Imports `authConfig` and adds JWT callbacks + DB adapter. Used by server components and API routes.

JWT strategy is used (not database sessions) so the proxy can verify sessions without querying the DB on every request. The adapter still handles OAuth account linking and user creation.

### Admin Authorization

- Admin identity: single email check against `pawatsaekoo@gmail.com`
- `isAdmin` flag stored in JWT token during sign-in
- Middleware blocks `/admin/*` routes for non-admins
- API routes under `/api/admin/*` use `requireAdmin()` from `src/lib/admin-auth.ts`

### Database

- All tables defined in single file: `src/db/schema.ts`
- Migrations in `drizzle/` directory
- Connection via Neon HTTP driver (`src/db/index.ts`); `db.transaction()` is routed to the
  Neon WebSocket driver (`src/db/transaction.ts`) because HTTP does not support transactions
- `AnyTable` type assertion required for DrizzleAdapter compatibility (known issue with NextAuth v5 + Drizzle)

### Content & Testing Model

- **Test Types**: `focus-form` (grammar), `focus-meaning` (vocabulary), `form-meaning` (cloze), `listening`
- **Test Sets**: groups of ~20 questions per section
- **Questions**: linked to articles and test sets via junction tables

### Security Headers

Page CSP is issued **per request with a nonce from `src/proxy.ts`** (see `src/lib/csp.ts`).
`next.config.mjs` sets the non-CSP headers (HSTS, X-Frame-Options, …) plus a static
`default-src 'none'` CSP for `/api/*` only — do not add the page CSP there or the two
headers collide and break nonce handling. Key allowed origins:
- Google OAuth, Google Fonts
- Cloudflare R2 for media (`pub-e915c92ac05f48ccabfe327469bf4599.r2.dev`)
- PostHog (`*.posthog.com`)

When adding external scripts/resources, update `src/lib/csp.ts`.

## Conventions

### File Naming
- Path alias: `@/*` maps to `src/*`
- Pages: `page.tsx`, Layouts: `layout.tsx`, API: `route.ts`
- Dynamic routes: `[param]/page.tsx`

### API Routes
- Zod validation on request bodies
- RESTful: `GET/POST/PATCH/DELETE` per resource
- Admin routes under `/api/admin/*` with `requireAdmin()` guard
- Public routes under `/api/*`

### Styling
- Site-wide font: **IBM Plex Sans Thai** (`--font-ibm`); `sans` and `serif` both alias to it
- Display aliases: `momo` (Momo Trust Display), `caveat`, `itim` — defined in `src/app/fonts.css`
- Custom colors: `primary` (sky-blue scale), `accent` (fuchsia/pink scale)
- Custom animations: `fade-in`, `slide-up`, `pulse-slow`
- Tailwind classes only — no CSS modules

### Components
- Client components explicitly marked with `"use client"`
- Large client components: `TestLayout.tsx` (~42KB)
- Admin editor components in `src/components/` (e.g., `ArticleEditor.tsx`)

## Environment Variables

Required for full functionality:

```
DATABASE_URL             # Neon PostgreSQL connection string
GOOGLE_CLIENT_ID         # Google OAuth
GOOGLE_CLIENT_SECRET     # Google OAuth
NEXTAUTH_SECRET          # JWT signing key
NEXTAUTH_URL             # App URL
UPSTASH_REDIS_REST_URL   # Rate limiting
UPSTASH_REDIS_REST_TOKEN # Rate limiting
```

## SEO

- JSON-LD structured data (WebSite, Organization, Course, Quiz, Article, FAQ)
- OpenGraph + Twitter card metadata on pages
- Sitemap and robots.txt
- Google Search Console verification

## Common Tasks

### Adding a new test question field
1. Update schema in `src/db/schema.ts`
2. Run `npm run db:generate` to create migration
3. Run `npm run db:migrate` to apply
4. Update related API routes and components

### Adding a new page
1. Create directory under `src/app/` with `page.tsx`
2. Add metadata export for SEO
3. If protected, add route to `src/proxy.ts` matcher

### Adding an admin API endpoint
1. Create route under `src/app/api/admin/[resource]/route.ts`
2. Import and call `requireAdmin()` at the top of each handler
3. Validate request body with Zod
4. Use Drizzle ORM for DB operations

## Rules
- Never use `any` type — use proper TypeScript types or `unknown`
- Always use Drizzle ORM — no raw SQL queries
- Never import from `src/lib/auth.ts` in proxy or Edge functions
- Always call `requireAdmin()` at the top of admin API handlers

## Current Focus
อัปเดต 1 ธ.ค. 2026 (ตรวจ DB จริง):
1. ปัญหา completed attempt ที่ไม่มี `user_answers` **เป็นอดีตและแก้แล้ว** (ถอด FK `ON DELETE CASCADE` ออกแล้ว — ดู `src/db/schema.ts` บรรทัด 284–290) ตัวเลขจริง **9,059/13,611 = 66.56%** ของ completed attempt; orphan 98.1% เกิด มิ.ย.–ส.ค. 2026 และ 45 วันล่าสุดเป็น 0 — **ห้ามอ้าง 68.5%** (ตัวหารเดิมนับ attempt ทุกสถานะ)
2. ข้อจำกัดที่ยังเหลือ: analytics รายข้อใช้ได้เฉพาะ listening (และ full-test); ข้อมูลเก่าของ focus-form/form-meaning ใช้ไม่ได้ (orphan 83.6% / 78.2%, focus-meaning 59.7%) — ใช้ข้อมูลรายข้อที่มีอยู่ให้เกิดประโยชน์กับ listening ก่อน
3. ตรวจความถูกต้องของข้อสอบเดิม ได้แก่ เฉลย การคิดคะแนน และการประเมินระดับ CEFR (ห้ามเพิ่มข้อสอบใหม่ — ข้อสอบทั้งหมดต้องมาจากแนวข้อสอบจริงที่เจ้าของกำหนดเท่านั้น)
4. ~~เก็บกวาดไฟล์ชั่วคราว/อัปเดต docs~~ — **ทำแล้ว 10 ธ.ค. 2026**: ลบ `__nf*`, `tmp/`, one-off scripts ~40 ไฟล์, `COOKIEYES_FIX.md`, `SEO-CHANGES.md`; ย้าย `Alltest/` + `backup/` ออกไป `C:\Code\CefrReady\_archive\`; หยุด track `csv_data/` (ไฟล์ยังอยู่ในเครื่อง); เขียน `PROJECT.md`/`ADMIN_SETUP.md`/`ai-tutor-runbook.md` ใหม่ให้ตรงกับระบบปัจจุบัน และใส่ banner สถานะใน docs ที่เป็น snapshot — ถ้าเพิ่ม doc ใหม่ ให้ใส่วันที่ตรวจและสถานะไว้บนสุดเสมอ
5. ลบ `swiper` + CSS `.reviews-swiper` และย้าย `pg` ไป devDependencies **แล้ว (10 ธ.ค. 2026)** · ค้างอยู่: branch เก่าที่ยังไม่ได้เคลียร์ (`feat/payment-checkout`, `deploy/readiness`, `feat/admin-review-and-demo-cleanup`, `fix/intro-hint-remove`)
6. **Full Test จำกัดเฉพาะแอดมินชั่วคราว (10 ธ.ค. 2026)** — ยังไม่เปิดให้ผู้ใช้ทั่วไป เพราะคะแนน/ระดับ CEFR จาก Full Test ยังวัดไม่ได้จริง (ตอบสุ่มได้ A2, retest SD ~30/120) · gate อยู่ที่ `src/lib/full-test/access.ts` (API `/api/tests/full/*` ตอบ 403), `/tests`, `/tests/full`, หน้าสอบ · ตอนเปิดจริงให้ลบ gate แล้วคืนการเช็ก maintenance (`isSectionInMaintenance('full')`) ใน 3 จุดนั้น · UI ไม่แสดงคะแนน /120 หรือระดับ CEFR แล้ว (API ยังคืน `normalizedScore`/`cefrLevel` อยู่ ห้ามเอาไปโชว์)
7. **ชุดวัดความพร้อม A2 (ทำแล้ว 10 ธ.ค. 2026, ยังเปิดเฉพาะแอดมิน)** — แทน Full Test ในหน้า `/tests` (Full Test ไม่มีปุ่มเข้าแล้ว แต่โค้ดยังอยู่)
   - ข้อคงที่ 2 ฟอร์ม (A/B สลับกันตามจำนวนรอบที่ทำ) 37 ข้อ/43–44 คะแนน (cloze นับรายช่อง) · ผู้ใช้ไม่เห็นคำว่า A/B — เห็นเป็นชื่อรอบ `readinessRoundLabel`: รอบ 1 "วัดก่อนฝึก" (=A), รอบ 2 "วัดก่อนสอบจริง" (=B), 3+ "วัดซ้ำ" · เลขรอบมาจาก `getReadinessRounds` (`src/lib/readiness-check/rounds.ts`) · ไม่บังคับทำก่อนฝึก/ไม่ล็อกตามวันสอบ (ตัดสินใจ 11 ธ.ค. 2026 — บังคับแล้วคนกดมั่ว ข้อมูลปรับเส้นเสีย) · ช่องวันสอบ + เตือนใกล้วันสอบ = งานถัดไป ยังไม่ทำ · รายการข้อ + เส้นตัดอยู่ใน `src/lib/readiness-check/forms.ts` — **เปลี่ยนรายการข้อ = ต้องประเมินเส้นใหม่**
   - เส้นตัด 66% / 59% มาจาก Angoff (ผู้ประเมิน 1 คน) ยังไม่เทียบผลจริง · ปัด % เป็นจำนวนเต็มก่อนตัดโซน · เส้น 70/50 ใน `src/lib/readiness.ts` ยังใช้กับชุดฝึกปกติ (คนละเรื่องกัน)
   - หน้า: `/tests/readiness` (อธิบาย + การ์ดถามผลสอบจริง) → `/tests/readiness/exam` (ไม่มีเมนู/footer, ไม่มีคลังกริยา) · API `/api/tests/readiness/submit`, `/outcome` · ผลสอบจริงที่ผู้ใช้แจ้งอยู่ตาราง `readiness_outcomes` (migration 0057 ใช้มือรันแล้ว)
   - ห้ามเปิดเฉลย: `/api/tests/attempts/[id]` ตอบ 404 สำหรับ `readiness-check` (ยกเว้นแอดมิน) · ผลแต่ละรอบอยู่ที่ `/tests/readiness/result/[attemptId]` (เจ้าของ/แอดมิน, ไม่มีเฉลย; หน้าสอบเปลี่ยน URL ไปที่นี่หลังส่ง ให้รีเฟรชได้) และแถวประวัติใน `/progress` ลิงก์มาที่นี่ · การ์ดสรุปใน `/progress` ไม่แสดงชุดวัด (ไม่เก็บใน `user_progress`) · ห้ามลบข้อชุดวัด (admin API ตอบ 409)
   - แอดมิน: `/admin/readiness` (ผลรายคน, เทียบผลจริงรายโซน, % ถูกรายข้อ) · `/admin/activity` (คนทำข้อสอบรายวัน)
   - **ตอนเปิดให้ทุกคน** ถอดเงื่อนไขแอดมิน 5 จุด: `src/app/tests/page.tsx` (`readinessEnabled={isAdmin}` → `true`), `src/app/tests/readiness/page.tsx`, `.../exam/page.tsx`, `src/app/api/tests/readiness/submit/route.ts`, `.../outcome/route.ts`
   - ผลสอบจริงของ มทส. อยู่ในระบบของ มทส. เว็บเราดูไม่ได้ — ต้องให้ผู้ใช้แจ้งเอง แล้วปรับเส้นเมื่อมี ~20–30 คน

## Known Issues / Gotchas
- NextAuth v5 + DrizzleAdapter requires `as AnyTable` cast — already handled in `src/lib/auth.ts`
- Edge Runtime cannot import `src/lib/auth.ts` (has DB) — use `auth.config.ts` instead
- CSP headers must be updated in `src/lib/csp.ts` when adding external scripts

## Testing
Vitest, wired into CI (`.github/workflows/ci.yml`) — baseline วัดจริง 10 ธ.ค. 2026 (หลังเก็บกวาด; `npm run typecheck` exit 0):
**1,630 passed, 38 skipped, 0 failed จาก 201 ไฟล์ (7 ไฟล์ skip เพราะไม่มี `DATABASE_URL`)**.

```bash
npx vitest run        # run once
npx vitest            # watch mode
```

`src/app/api/verb-banks/schema-live.test.ts` is the one exception: it is a live-DB
integration test and **skips itself when `DATABASE_URL` is not set** — so never set a
dummy value for it in CI or it will fail trying to connect.