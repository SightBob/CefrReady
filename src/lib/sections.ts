import { db } from '@/db';
import { testTypes, testSets, testSetQuestions, questions } from '@/db/schema';
import { eq, and, asc, ne, sql, count as drizzleCount } from 'drizzle-orm';
import { unstable_cache } from 'next/cache';

export async function fetchSectionsFromDb() {
  const [sections, sets] = await Promise.all([
    db
      .select()
      .from(testTypes)
      .where(and(eq(testTypes.active, 'true'), ne(testTypes.id, 'tap-select')))
      .orderBy(asc(testTypes.id)),
    db
      .select({
        id: testSets.id,
        sectionId: testSets.sectionId,
        name: testSets.name,
        description: testSets.description,
        orderIndex: testSets.orderIndex,
        isActive: testSets.isActive,
        questionCount: drizzleCount(testSetQuestions.id),
      })
      .from(testSets)
      .leftJoin(testSetQuestions, eq(testSetQuestions.testSetId, testSets.id))
      .where(eq(testSets.isActive, true))
      .groupBy(testSets.id)
      // id เป็น tiebreaker: order_index ที่ซ้ำกัน (ข้อมูลเก่า/import) จะไม่ทำให้
      // ลำดับสลับไปมาแบบไม่แน่นอน — หน้า /tests/form-meaning เคยเจอ Set 1 กับ Set 4 สลับ
      .orderBy(asc(testSets.sectionId), asc(testSets.orderIndex), asc(testSets.id)),
  ]);

  /**
   * Form & Meaning: หนึ่ง "ข้อ" ใน test_set_questions คือบทความหนึ่งบทความ
   * ที่มีช่องว่างหลายช่อง (article.blanks) แต่ผู้เรียนเห็นเป็นหลายคำถาม
   * → การ์ดต้องนับช่องว่าง ไม่ใช่นับแถว (เดิมขึ้น "1 ข้อ" ทั้งที่สอบจริง 8 ช่อง)
   */
  const blankRows = await db
    .select({
      testSetId: testSetQuestions.testSetId,
      blanks: sql<number>`coalesce(sum(jsonb_array_length(coalesce(${questions.article} -> 'blanks', '[]'::jsonb))), 0)::int`,
    })
    .from(testSetQuestions)
    .innerJoin(questions, eq(questions.id, testSetQuestions.questionId))
    .groupBy(testSetQuestions.testSetId);
  const blanksBySet = new Map(blankRows.map((row) => [row.testSetId, Number(row.blanks)]));

  const result = sections.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    icon: s.icon,
    color: s.color,
    duration: s.duration,
    testSets: sets
      .filter((ts) => ts.sectionId === s.id)
      .map((ts) => ({
        ...ts,
        questionCount:
          s.id === 'form-meaning' && (blanksBySet.get(ts.id) ?? 0) > 0
            ? blanksBySet.get(ts.id)!
            : ts.questionCount,
      })),
  }));

  return result;
}

type Sections = Awaited<ReturnType<typeof fetchSectionsFromDb>>;

// All catalogue pages share the same public data and the same freshness policy.
// Keep authentication outside this cache; no session or user-specific data is stored.
// ใช้ตอนรันบน Node (dev/test) — บน Cloudflare Workers แคชนี้ "ไม่ทำงาน" เพราะ OpenNext ยังไม่ได้ตั้ง
// incremental cache (open-next.config.ts ว่าง) → ทุก request เคยยิง Neon 2 รอบ (TTFB หน้าแรก/tests ~800ms)
const nextCachedSections = unstable_cache(
  fetchSectionsFromDb,
  ['sections-with-sets'],
  { revalidate: 300, tags: ['sections'] }
);

/** อายุแคชเท่านโยบายเดิม (5 นาที) — แอดมินแก้ชุด/ข้อแล้วการ์ดจะอัปเดตภายในเวลานี้ */
export const SECTIONS_EDGE_TTL_SECONDS = 300;
/** แคชในหน่วยความจำของ isolate สั้นกว่า เพื่อไม่ให้ค่าค้างนานเกินแคชของ data center */
const SECTIONS_MEMORY_TTL_MS = 60_000;
// URL สมมติสำหรับใช้เป็น key ของ Cache API (ไม่มีหน้าจริง) · เปลี่ยน v เมื่อรูปข้อมูลเปลี่ยน
const SECTIONS_EDGE_KEY = 'https://cefr-ready.site/__cache/sections-with-sets/v1';

let memory: { at: number; data: Sections } | null = null;

/** Cache API ของ Cloudflare Workers (`caches.default`) — ไม่มีบน Node */
function edgeCache(): Cache | null {
  const storage = (globalThis as { caches?: { default?: Cache } }).caches;
  return storage?.default ?? null;
}

/**
 * รายการพาร์ท+ชุด (ข้อมูลสาธารณะ) แคช 2 ชั้นบน Workers: หน่วยความจำ isolate → Cache API ของ data center
 * แคชพลาด/พัง = ดึงจาก DB ตรง (ไม่ทำให้หน้าเสีย)
 */
export async function getCachedSections(): Promise<Sections> {
  const cache = edgeCache();
  if (!cache) return nextCachedSections();

  if (memory && Date.now() - memory.at < SECTIONS_MEMORY_TTL_MS) return memory.data;

  try {
    const hit = await cache.match(SECTIONS_EDGE_KEY);
    if (hit) {
      const data = (await hit.json()) as Sections;
      memory = { at: Date.now(), data };
      return data;
    }
  } catch (error) {
    console.error('[sections] edge cache read failed:', error);
  }

  const data = await fetchSectionsFromDb();
  memory = { at: Date.now(), data };
  try {
    await cache.put(
      SECTIONS_EDGE_KEY,
      new Response(JSON.stringify(data), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': `public, max-age=${SECTIONS_EDGE_TTL_SECONDS}`,
        },
      }),
    );
  } catch (error) {
    console.error('[sections] edge cache write failed:', error);
  }
  return data;
}

/** ให้เทสต์ล้างแคชหน่วยความจำระหว่างเคส */
export function resetSectionsMemoryCacheForTests() {
  memory = null;
}
