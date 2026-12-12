import { MetadataRoute } from 'next';

export const revalidate = 3600; // re-generate every hour (ISR)

const BASE_URL = 'https://cefr-ready.site';

// Fixed build timestamp for static pages — avoids unnecessary recrawls
const BUILD_DATE = new Date('2026-05-24');

// หน้าที่ไม่ใส่ sitemap: /admin, /api, /maintenance (noindex), /review (noindex),
// หน้าสอบ (/tests/.../[setId], /tests/full/exam — noindex), /demo/intro
const STATIC_PAGES: { path: string; priority: number; changeFrequency: 'daily' | 'weekly' | 'monthly' }[] = [
  { path: '', priority: 1, changeFrequency: 'daily' },
  { path: '/tests', priority: 0.9, changeFrequency: 'weekly' },
  // /tests/full ถอดออก 12 ธ.ค. 2026 — redirect ไปหน้าปิดปรับปรุง (noindex) · ใส่กลับตอนเปิด Full Test
  // /cefr, /cefr-levels, /cefr-vs-ielts ถอดออก 11 ธ.ค. 2026 — ดึงบทความจาก DB (slug what-is-cefr,
  // cefr-levels-explained, cefr-vs-ielts-toefl) ที่ไม่เคยถูกสร้าง → ขึ้น "ไม่พบหน้า" แต่ตอบ 200 (soft 404)
  // สร้าง+publish บทความใน /admin แล้วค่อยใส่กลับ
  // /progress ถอดออก 12 ธ.ค. 2026 — หน้าส่วนตัว noindex
  // Demo page — ทางเข้าเดียว (ชุดผสมทุกทักษะ) หน้า demo รายพาร์ทถูกลบแล้ว
  { path: '/demo', priority: 0.8, changeFrequency: 'monthly' },
  // Test section pages
  { path: '/tests/focus-form', priority: 0.8, changeFrequency: 'weekly' },
  { path: '/tests/focus-meaning', priority: 0.8, changeFrequency: 'weekly' },
  { path: '/tests/form-meaning', priority: 0.8, changeFrequency: 'weekly' },
  { path: '/tests/listening', priority: 0.8, changeFrequency: 'weekly' },
  // หน้าข้อมูล/นโยบาย
  { path: '/packages', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/privacy', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/terms', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/refund', priority: 0.3, changeFrequency: 'monthly' },
];

// บทความใน DB ไม่มีหน้าของตัวเองแล้ว (ลบ /guide ออก) จึงมีแต่หน้า static ใน sitemap
export default function sitemap(): MetadataRoute.Sitemap {
  return STATIC_PAGES.map((page) => ({
    url: `${BASE_URL}${page.path}`,
    lastModified: BUILD_DATE,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));
}
