'use client';

import { Suspense } from 'react';
import { usePathname } from 'next/navigation';
import Header from './Header';
import Footer from './Footer';

// Exam pages render their own chrome — no site header/footer
// Covers section sets (/tests/[sectionId]/[setId]), full mock exam + results,
// the demo exam flow (/demo/intro → /demo/exam) which mirrors the same layout,
// and the A2 readiness check (/tests/readiness → /tests/readiness/exam), like set intro → exam
const EXAM_PATH = /^\/(?:tests\/(?:readiness(?:\/|$)|[a-z-]+\/\d+|full\/(?:exam|results))|demo\/(?:intro|exam))/;

// Section landing pages (/tests/focus-form, /tests/listening, …) render without
// the site header — Figma 60:174 has no navbar. `/tests/full` keeps its header,
// it is not a `[sectionId]` page.
const SECTION_PATH = /^\/tests\/(?!full(?:\/|$))[a-z-]+\/?$/;

export default function ChromeShell({
  children,
  headerFallback,
  mainFallback,
}: {
  children: React.ReactNode;
  headerFallback: React.ReactNode;
  mainFallback: React.ReactNode;
  // Header/Footer ถูก import มาในไฟล์นี้ ไม่ใช่รับเป็น prop จาก layout
  //
  // ถ้า layout.tsx ส่ง header={<Header />} (element ที่สร้างไว้แล้ว) React จะ
  // bail out เมื่อ render element เดิมซ้ำ ทำให้ usePathname() ใน HeaderClient
  // ไม่อัปเดต — เมนูจะไฮไลต์ผิดหน้า และ effect ที่ผูกกับ pathname
  // (เช่นเลื่อนไป #levels จากหน้าอื่น) จะไม่ทำงาน
  // ส่ง function ข้าม server→client ก็ไม่ได้ (RSC ไม่อนุญาต) จึงต้อง import ในไฟล์นี้
}) {
  const pathname = usePathname();
  const isExamPage = EXAM_PATH.test(pathname);
  const isAdminPage = pathname.startsWith('/admin');
  const isFullScreenPage = isExamPage || isAdminPage;
  const hideHeader = isFullScreenPage || SECTION_PATH.test(pathname);

  return (
    <div className="min-h-screen flex flex-col font-sans">
      {!hideHeader && (
        <Suspense fallback={headerFallback}>
          <Header />
        </Suspense>
      )}
      {/* pt matches the header: 64px on mobile (Figma 172:7380), 88px from lg up. */}
      <main className={hideHeader ? 'flex-1' : 'flex-1 pt-[64px] min-[992px]:pt-[88px] bg-white'}>
        <Suspense fallback={mainFallback}>{children}</Suspense>
      </main>
      {!isFullScreenPage && <Footer />}
    </div>
  );
}
