import type { Metadata } from 'next';
import { getCachedSections } from '@/lib/sections';
import { auth } from '@/lib/auth';
import { getSectionMaintenanceMap } from '@/lib/test-section-maintenance';
import { isAdminRequest } from '@/lib/admin-auth';
import { getReadinessRounds } from '@/lib/readiness-check/rounds';
import { getResumableDrafts } from '@/lib/test-draft';
import { lastActiveLabel } from '@/lib/test-draft-resume';
import type { SectionData } from '@/components/SectionCard';
import type { ResumeDraftItem } from '@/components/ResumeDraftsCard';
import TestsPageClient from './TestsPageClient';
import { OG_IMAGE } from '@/lib/seo';


export const metadata: Metadata = {
  title: 'ข้อสอบ CEFR ทุกทักษะ',
  description: 'ฝึกทำแนวข้อสอบ A2 ครบทั้ง 4 ทักษะ Focus on Form, Focus on Meaning, Form & Meaning และ Listening พร้อมดูความพร้อมก่อนสอบจริง',
  alternates: { canonical: 'https://cefr-ready.site/tests' },
  openGraph: {
    ...OG_IMAGE,
    title: 'ข้อสอบ CEFR ทุกทักษะ | CEFR Ready',
    description: 'ฝึกทำแนวข้อสอบ A2 ครบทั้ง 4 ทักษะ Focus on Form, Focus on Meaning, Form & Meaning และ Listening พร้อมดูความพร้อมก่อนสอบจริง',
    url: 'https://cefr-ready.site/tests',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ข้อสอบ CEFR ทุกทักษะ | CEFR Ready',
    description: 'ฝึกทำแนวข้อสอบ A2 ครบทั้ง 4 ทักษะ Focus on Form, Focus on Meaning, Form & Meaning และ Listening พร้อมดูความพร้อมก่อนสอบจริง',
  },
};

async function getSections() {
  try {
    return await getCachedSections();
  } catch (err) {
    console.error('[tests/page] Failed to fetch sections:', err);
  }
  return [];
}

export default async function TestsPage() {
  const [sections, session, maintenance, isAdmin] = await Promise.all([
    getSections(),
    auth(),
    getSectionMaintenanceMap(),
    isAdminRequest(),
  ]);
  // ชั่วคราว: Full Test เฉพาะแอดมิน — คนอื่นเห็นสถานะ "ปิดปรับปรุง"; แอดมินเห็นการ์ดปกติแม้ flag full เปิดอยู่
  maintenance.full = !isAdmin;
  const user = session?.user
    ? { name: session.user.name ?? null, email: session.user.email ?? null }
    : null;
  // การ์ดชุดวัดเปลี่ยนข้อความตามรอบ (ยังไม่เคยทำ → ชวนวัดก่อนฝึก, ทำรอบแรกแล้ว → ชวนวัดก่อนสอบจริง)
  const readinessEnabled = isAdmin;
  const rounds = readinessEnabled && session?.user?.id ? await getReadinessRounds(session.user.id) : [];
  const readiness = {
    roundsDone: rounds.length,
    lastPct: rounds.length ? Math.round(rounds[rounds.length - 1].score) : null,
  };
  const resumeItems = session?.user?.id
    ? await getResumeItems(session.user.id, sections, maintenance)
    : [];
  return (
    <TestsPageClient
      sections={sections}
      user={user}
      maintenanceSections={maintenance}
      readinessEnabled={readinessEnabled}
      readiness={readiness}
      resumeItems={resumeItems}
    />
  );
}

/** ชุดที่ทำค้าง (สูงสุด 3) — ข้ามพาร์ทที่ปิดปรับปรุงและชุดที่ถูกปิดใช้งาน · พลาดก็แค่ไม่แสดงการ์ด */
async function getResumeItems(
  userId: string,
  sections: SectionData[],
  maintenance: Record<string, boolean>,
): Promise<ResumeDraftItem[]> {
  try {
    const openSections = sections.filter((section) => !maintenance[section.id]);
    const drafts = await getResumableDrafts(userId, openSections.map((section) => section.id));
    const now = new Date();
    return drafts.flatMap((draft) => {
      const section = openSections.find((s) => s.id === draft.sectionId);
      const set = section?.testSets.find((s) => s.id === draft.setId && s.isActive);
      if (!section || !set) return [];
      return [{
        href: `/tests/${section.id}/${set.id}`,
        setName: set.name,
        sectionName: section.name,
        done: draft.done,
        total: draft.total,
        resumeQuestion: draft.resumeQuestion,
        lastActive: lastActiveLabel(draft.updatedAt, now),
      }];
    }).slice(0, 3);
  } catch (err) {
    console.error('[tests/page] Failed to load resumable drafts:', err);
    return [];
  }
}
