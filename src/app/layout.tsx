import type { Metadata } from 'next';
import './globals.css';
// Self-hosted IBM Plex Sans Thai — next/font/google cannot reach
// fonts.googleapis.com on networks that block Google (see fonts.css).
import './fonts.css';
import ChromeShell from '@/components/ChromeShell';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { SessionProvider } from 'next-auth/react';
import { Suspense } from 'react';
import TopLoadingBar from '@/components/TopLoadingBar';

const BASE_URL = 'https://cefr-ready.site';
const SITE_NAME = 'CEFR Ready';

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#ffffff',
};

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  applicationName: SITE_NAME,
  publisher: SITE_NAME,
  authors: [{ name: SITE_NAME, url: BASE_URL }],
  creator: SITE_NAME,
  appleWebApp: {
    title: SITE_NAME,
    statusBarStyle: 'default',
    capable: true,
  },
  title: {
    default: 'CEFR Ready — แนวข้อสอบ CEFR มาตรฐานสากล ฝึกทักษะภาษาอังกฤษออนไลน์',
    template: `%s | ${SITE_NAME}`,
  },
  description:
    'แพลตฟอร์มฝึกข้อสอบ CEFR ออนไลน์ฟรี สำหรับเตรียมสอบ A2 ครอบคลุม Focus on Form, Focus on Meaning, Form & Meaning และ Listening พร้อมเฉลยและเช็กความพร้อมสอบ เหมาะสำหรับนักศึกษามหาวิทยาลัยที่ต้องสอบ CEFR',
  keywords: [
    'CEFR', 'ข้อสอบ CEFR', 'แนวข้อสอบ CEFR มทส', 'สอบภาษาอังกฤษ มทส',
    'CEFR SUT', 'เตรียมสอบ CEFR', 'ฝึกภาษาอังกฤษ', 'CEFR test online',
    'ข้อสอบภาษาอังกฤษ', 'แบบทดสอบ CEFR ออนไลน์', 'CEFR Ready',
    'Focus on Form', 'Focus on Meaning', 'Listening CEFR',
    'ข้อสอบมาตรฐาน CEFR A1 A2 B1 B2 C1 C2',
  ],
  // NOTE: ห้ามใส่ alternates.canonical ที่นี่ — metadata ของ layout จะ cascade
  // ไปทุก route ที่ไม่ประกาศ canonical เอง (เช่น /packages, /review จะชี้กลับหน้าหลัก)
  // แต่ละหน้าประกาศ canonical ของตัวเอง · หน้าหลักประกาศใน src/app/page.tsx
  openGraph: {
    type: 'website',
    locale: 'th_TH',
    url: BASE_URL,
    siteName: SITE_NAME,
    title: 'CEFR Ready — แนวข้อสอบ CEFR มาตรฐานสากล',
    description:
      'ฝึกข้อสอบเตรียมสอบ CEFR A2 ฟรี Focus on Form, Meaning, Listening พร้อมคำอธิบายทุกข้อ',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'CEFR Ready — แนวข้อสอบ CEFR มาตรฐานสากล',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CEFR Ready — แนวข้อสอบ CEFR มาตรฐานสากล',
    description: 'ฝึกข้อสอบเตรียมสอบ CEFR A2 ฟรี Focus on Form, Meaning, Listening',
    images: ['/opengraph-image.png'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  verification: { google: '1-4RDuUm7NJv9vcUaVgh3o02J-A49I1Ydw7FrZn4xt0' },
  icons: {
    icon: '/icon.png',
    shortcut: '/icon.png',
    apple: '/apple-icon.png',
  },
};

import ToasterWrapper from '@/components/ToasterWrapper';
import FreeAiAnnouncement from '@/components/FreeAiAnnouncement';
import { PostHogProvider, PHCapture } from '@/lib/posthog';
import { headers } from 'next/headers';
import { auth } from '@/lib/auth';

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // SECURITY: per-request CSP nonce issued by src/proxy.ts (report M1).
  // Reading headers() makes the layout dynamic — the standard trade-off of
  // nonce-based CSP.
  // Preserve per-request rendering for the CSP nonce and reuse the validated
  // session on hydration instead of immediately fetching /api/auth/session.
  const [, session] = await Promise.all([headers(), auth()]);
  return (
    <html lang="th">
      <head>
        <meta name="application-name" content={SITE_NAME} />
        <meta name="mobile-web-app-capable" content="yes" />
        {/* PostHog is the remaining third-party — warm the connection early. */}
        <link rel="preconnect" href="https://us.i.posthog.com" crossOrigin="" />
        {/*
          Preload the two font subsets every page's body text needs (Thai + Latin
          of weight 400, ~21 KB total). Without this the browser only discovers
          the woff2 after it has parsed fonts.css, so Thai text paints once in a
          fallback face and swaps (FOUT + small layout shift). Same files
          fonts.css declares — crossOrigin is required for font preloads.
        */}
        <link
          rel="preload"
          as="font"
          type="font/woff2"
          href="/fonts/ibm-plex-sans-thai-400-thai.woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          as="font"
          type="font/woff2"
          href="/fonts/ibm-plex-sans-thai-400-latin.woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className="font-sans">
        <Suspense fallback={null}>
          <TopLoadingBar />
        </Suspense>
        <SessionProvider session={session} refetchOnWindowFocus={false}>
          <PostHogProvider>
            <Suspense fallback={null}>
              <PHCapture />
            </Suspense>
            <ChromeShell
              headerFallback={<div className="h-16 bg-white border-b border-slate-100" aria-hidden="true" />}
              mainFallback={
                <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                  <div className="space-y-4">
                    <div className="h-5 w-32 bg-slate-100 rounded animate-pulse" />
                    <div className="h-8 w-64 bg-slate-200 rounded-lg animate-pulse" />
                    <div className="space-y-3 mt-6">
                      {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="h-20 bg-white border border-slate-100 rounded-2xl animate-pulse" />
                      ))}
                    </div>
                  </div>
                </div>
              }
            >
              {children}
            </ChromeShell>
          </PostHogProvider>
        </SessionProvider>
        {/* PostHog (idle-initialized) is the single analytics provider now;
            GA, Vercel Analytics and Speed Insights were removed to cut
            duplicate/non-functional tracking JS. PostHog collects web vitals. */}
        <ToasterWrapper />
        <FreeAiAnnouncement />
      </body>
    </html>
  );
}
