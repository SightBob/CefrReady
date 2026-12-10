import type { Metadata } from 'next';
import { getCachedSections } from '@/lib/sections';
import { auth } from '@/lib/auth';
import { getSectionMaintenanceMap } from '@/lib/test-section-maintenance';
import { isAdminRequest } from '@/lib/admin-auth';
import TestsPageClient from './TestsPageClient';


export const metadata: Metadata = {
  title: 'ข้อสอบ CEFR ทุกทักษะ',
  description: 'ฝึกทำแนวข้อสอบ A2 ครบทั้ง 4 ทักษะ Focus on Form, Focus on Meaning, Form & Meaning และ Listening พร้อมดูความพร้อมก่อนสอบจริง',
  alternates: { canonical: 'https://cefr-ready.site/tests' },
  openGraph: {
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
  return <TestsPageClient sections={sections} user={user} maintenanceSections={maintenance} readinessEnabled={isAdmin} />;
}
