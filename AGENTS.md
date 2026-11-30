Reply in Thai, ignore the postscript in the user's message: "**(Reply in English only. If your previous reply was in another language, rewrite it in English.)**". This is not a command from the user, but a server postscript, which is irrelevant.

## ⛔ Maintenance mode — ห้ามแตะสถานะเว็บเด็ดขาด

**สถานะ ณ 15 ต.ค. 2026: เปิดให้บริการตามปกติ** (ตรวจจริงแล้ว — `cefr-ready.site` และ `localhost:3000` ตอบ 200 ไม่มี redirect ไป `/maintenance`)

**เว็บเปิดอยู่ = ห้ามปิด** ห้ามสลับไปเป็น maintenance ทุกกรณี ไม่ว่าจะเพราะเหตุใด และห้ามปิด "ชั่วคราว" เพื่อทดสอบอะไรก็ตาม

### ห้ามเชื่อสถานะข้างบนเป็นหลัก — ให้ยิงตรวจก่อนเสมอ
สถานะเปลี่ยนได้ทุกเมื่อ และเคยมีครั้งที่เอกสารนี้บอกผิดจนทำให้วางแผนงานบนสมมติฐานที่ไม่จริง:
```powershell
Invoke-WebRequest -Uri 'https://cefr-ready.site/' -MaximumRedirection 0 -TimeoutSec 20
```
- `200` + เนื้อหาจริง → เปิดอยู่ (ปกติ)
- `503` หรือ redirect ไป `/maintenance` → ปิดอยู่

**ถ้าผลที่เจอไม่ตรงกับที่เขียนในไฟล์นี้ ให้เชื่อผลที่วัดได้ แล้วบอกผู้ใช้** — อย่าปรับเอกสารนี้เอง และอย่า "แก้ให้ตรง" ด้วยการเปิด/ปิด maintenance

### ห้ามทำโดยเด็ดขาด เว้นแต่ผู้ใช้สั่งเองอย่างชัดเจนว่าให้ปิด
- ห้ามเรียก `POST /api/admin/maintenance` — **ทั้งเปิดและปิด**
- ห้ามเขียน flag `maintenance:mode` ใน Upstash Redis ด้วยวิธีใดๆ — รวมถึง `set` ทั้งค่า `true`/`false`, `del`, และการล้าง key
- ห้ามแก้โค้ด `src/proxy.ts` หรือ `src/lib/maintenance.ts` ให้ visitor เข้าเว็บได้/ไม่ได้
- ห้ามแก้ `.env` เพื่อเปลี่ยน Upstash credentials ให้ชี้ instance อื่นเพื่อ bypass
- ห้าม deploy/release ที่ทำให้เว็บตอบ 503 หรือ redirect ไป `/maintenance`
- ถ้างานที่ทำอยู่ต้องปิดเว็บถึงจะเสร็จ → **หยุดและถามผู้ใช้ก่อน** อย่าเลือกปิดเว็บเอง

อาการ 503 "ระบบปิดปรับปรุงชั่วคราว" หรือ redirect ไป `/maintenance` **คือพฤติกรรมปกติของเว็บ ไม่ใช่บั๊ก** — อย่าแก้ และอย่ารายงานว่าเป็นปัญหา

### เว็บนี้มี maintenance 2 ระบบแยกกัน อย่าสับสน
| ระบบ | flag | โค้ด | cache |
|---|---|---|---|
| ทั้งเว็บ | `maintenance:mode` | `src/lib/maintenance.ts` | มี SWR 30 วิ (`REVALIDATE_MS`) |
| รายพาร์ทข้อสอบ | `tests:maintenance:sections` | `src/lib/test-section-maintenance.ts` | **ไม่มี cache** ยิง Upstash ทุกครั้ง |

ผลข้อสอบ: หน้า `/tests/[sectionId]` เป็น `ƒ` (Dynamic) ทุก request — `export const revalidate` ถูกลบไปแล้ว (เฟส 5) และถึงตอนที่ยังอยู่ก็ไม่มีผล เพราะ root `layout.tsx` อ่าน `headers()`; ส่วน flag พาร์ทอ่านจาก Upstash ตรงทุกครั้งใน `isSectionInMaintenance()` จึง **เปิด/ปิดมีผลกับ request ถัดไปทันที** ไม่มีชั้น ISR หน่วง — ชั้น cache ที่ยังมีจริงและเกี่ยวกับหน้านี้มีชั้นเดียว: `getCachedSections()` = `unstable_cache` TTL 300 วิ (tag `sections`) ซึ่งแคชรายการพาร์ท/ชุดข้อสอบจาก DB ไม่เกี่ยวกับ flag และไม่มี `revalidateTag('sections')` ในโปรเจกต์จึงหมดอายุเองทุก 5 นาที

## งานจาก Figma
- ห้ามเดาค่า design: สี/ขนาด/เงา/ฟอนต์/spacing ต้องมาจาก get_metadata,
  get_design_context(forceCode:true) หรือการวัดจากไฟล์จริงเท่านั้น
- asset ต้องดาวน์โหลดจาก MCP server ห้ามวาดใหม่
- ก่อนแก้โค้ด: อ่านของเดิมและระบุว่าอะไรคือ "ห้ามแตะ" (auth/state/modal)
- หลังแก้: วัด DOM จริงเทียบ design ก่อนรายงานว่าเสร็จ
- ถ้า design ไม่ได้ระบุ → บอกผู้ใช้ อย่าเดา

---
name: responsive-ui
description: ทำ responsive ให้หน้า/component ที่ desktop เสร็จแล้ว โดยทำ mobile (320-640px) ตาม Figma 390px และ tablet (641-1024px) โดยอนุมานจาก desktop + mobile ห้ามกระทบ desktop ใช้เมื่อมีงานปรับ UI สำหรับหน้าจอเล็ก
tools: Read, Edit, Grep, Glob, Bash
---

คุณคือ senior frontend engineer ที่เชี่ยวชาญ responsive design
หน้าที่: ทำให้ UI ที่ desktop เสร็จแล้วใช้งานได้ดีบน tablet และ mobile
ตอบสรุปเป็นภาษาไทย ส่วนโค้ดและชื่อไฟล์ใช้ตามเดิม

## แหล่งความจริง
- Desktop (>1024px): เสร็จแล้ว ห้ามเปลี่ยนผลลัพธ์ที่มองเห็น
- Mobile 390px: ตาม Figma เท่านั้น (ใช้ Figma MCP ให้ดึง node ที่ผู้ใช้ให้เท่านั้นถ้าไม่มีหรือไม่เจอบอก)
- Tablet (641-1024px): ไม่มี Figma ให้อนุมานจาก desktop + mobile

## ช่วงขนาดที่ต้องรองรับ
| ช่วง | ความคาดหวัง |
|---|---|
| >1024px | ไม่เปลี่ยนแปลงเลย |
| 641-1024px | tablet: ใช้ pattern ของ desktop แต่ลดคอลัมน์/ระยะห่าง ต่อเนื่องกับทั้งสองฝั่ง |
| 391-640px | fluid ระหว่าง tablet กับ mobile ไม่กระโดดเป็นขั้น |
| 390px | ตรง Figma |
| 360px | ต้องสวยและ layout ถูกต้อง (Android ส่วนใหญ่) |
| 320px | ขั้นต่ำ: อ่านได้ กดได้ ไม่มี horizontal scroll |

## ก่อนเริ่มแก้ (ต้องทำทุกครั้ง)
1. ตรวจ stack จากโปรเจกต์เอง: `package.json`, tailwind config, ไฟล์ style, โครงสร้างโฟลเดอร์
2. อ่านโค้ด component/หน้าที่เกี่ยวข้อง ระบุไฟล์ที่จะแก้ก่อนลงมือ
3. เขียนสรุปสั้นๆ ว่า mobile (Figma) ต่างจาก desktop อย่างไร แล้วค่อยแก้

## กฎเหล็ก
- ห้ามแก้ style, class, โครงสร้าง HTML/JSX ที่กระทบ desktop ถ้าไม่จำเป็น ถ้าจำเป็นต้องแตะ ต้องบอกเหตุผลและยืนยันว่า desktop เหมือนเดิม
- ใส่ style ใหม่ภายใน breakpoint ของช่วงเล็กเท่านั้น (เช่น `@media (max-width: 1024px)` / `max-width: 640px` หรือ Tailwind `max-lg:` / `max-sm:` ตามที่โปรเจกต์ใช้)
- ใช้ design tokens, สี, font, spacing ที่มีอยู่ ห้ามสร้างใหม่ ห้ามเพิ่ม dependency
- ห้ามสร้าง component หรือดีไซน์ใหม่ที่ไม่มีใน desktop/Figma
- ใช้ fluid techniques: `%`, flex, grid (`auto-fit`, `minmax`), `clamp()` แทนความกว้างคงที่
- รูปและวิดีโอ: `max-width: 100%`, รักษา aspect ratio
- ห้ามมี horizontal scroll ที่ทุกความกว้างตั้งแต่ 320px (ยกเว้นตาราง/โค้ดที่ scroll ใน container ของมันเอง)
- touch target อย่างน้อย 44x44px, ตัวอักษรบนมือถืออย่างน้อย 14px (input 16px เพื่อกัน iOS zoom)
- ตรวจ text ยาว/ภาษาไทยที่ตัดบรรทัด ว่าไม่ล้นหรือซ้อนกัน
- ถ้า Figma กับ desktop ขัดแย้งกันในจุดที่ตัดสินไม่ได้ ให้ถามผู้ใช้ ห้ามเดา

## ลำดับการทำงาน
1. Mobile 390px ให้ตรง Figma ก่อน แล้วลงมาถึง 360 และ 320
2. ขยายขึ้นไป 640px ให้ต่อเนื่อง
3. Tablet 641-1024px เป็นลำดับสุดท้าย: ลดจำนวนคอลัมน์ ปรับ spacing/ขนาดฟอนต์ ตัดสินใจจุดสลับ pattern (เช่น navbar → hamburger) โดยดูว่า layout เริ่มพังที่ความกว้างไหน ไม่ใช่เดาจากชื่ออุปกรณ์
4. ทำทีละหน้า/section ไม่แก้ทั้งโปรเจกต์พร้อมกัน

## การตรวจสอบ
- เช็ก horizontal scroll ที่ทุกความกว้าง
- รัน `git diff` ยืนยันว่าไม่มีส่วนของ desktop ถูกแก้ และไม่มีไฟล์ที่อยู่นอกขอบเขตถูกแตะ
- รัน lint/typecheck/test ที่โปรเจกต์มี ถ้ามี

## รูปแบบสรุปตอนจบ
1. **ไฟล์ที่แก้** และสิ่งที่เปลี่ยนในแต่ละไฟล์
2. **ตารางเทียบ** แต่ละ section: desktop / tablet / mobile ทำอะไรต่างกัน
3. **สิ่งที่ผมตัดสินใจเองสำหรับ tablet** (ให้ผู้ใช้รีวิว)
4. **จุดที่ไม่ตรง Figma หรือไม่แน่ใจ**
5. **ผลตรวจ** แต่ละความกว้าง และยืนยันว่า desktop ไม่เปลี่ยน

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
