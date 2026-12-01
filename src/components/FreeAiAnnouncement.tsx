'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { FacebookLogo } from '@phosphor-icons/react';
import { X } from 'lucide-react';

/**
 * ประกาศแจก AI Tutor ฟรีผ่าน Facebook Page — แสดงเฉพาะหน้าแรกและหน้า /tests
 * (ไม่รบกวนหน้าทำข้อสอบ/อื่น ๆ)
 *
 * พฤติกรรม: ขึ้นทุกครั้งที่เข้าหน้านั้น จนกว่าผู้ใช้จะติ๊ก "ไม่ต้องแสดงอีก"
 * แล้วปิด — ปุ่ม X / พื้นหลัง / Esc แค่ปิดรอบนี้ ไม่จำ
 *
 * เปลี่ยนเนื้อหา/รอบประกาศใหม่ = bump เวอร์ชันใน STORAGE_KEY
 */
const STORAGE_KEY = 'cefr-ready:announcement:free-ai:v3';
const SHOW_ON = new Set(['/', '/tests']);
const FACEBOOK_URL = 'https://www.facebook.com/profile.php?id=61590152890102';

export default function FreeAiAnnouncement() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!SHOW_ON.has(pathname)) {
      setOpen(false);
      return;
    }
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === 'dismissed') return;
    } catch {
      // โหมดส่วนตัว/ที่เก็บถูกบล็อก — แสดงได้ แต่จำไม่ได้
    }
    setDontShowAgain(false);
    setOpen(true);
  }, [pathname]);

  const close = useCallback(() => {
    setOpen(false);
    if (!dontShowAgain) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, 'dismissed');
    } catch {
      // ไม่เป็นไร — แค่จำสถานะไม่ได้
    }
  }, [dontShowAgain]);

  // Esc ปิด (ไม่จำสถานะ) + ล็อกการเลื่อนพื้นหลัง + โฟกัสเข้าตัว dialog
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200"
        onClick={close}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="free-ai-title"
        aria-describedby="free-ai-desc"
        className="relative max-h-[calc(100dvh-2rem)] w-full max-w-[440px] overflow-y-auto rounded-[24px] border border-[#DEEBF6] bg-white shadow-[0_24px_64px_-24px_rgba(15,23,42,0.45)] outline-none animate-in zoom-in-95 fade-in duration-200"
      >
        {/* Hero — น้องนากมาสคอตบนพื้นฟ้าอ่อน */}
        <div className="relative h-[150px] overflow-hidden bg-[radial-gradient(90%_85%_at_50%_120%,#FFFFFF_0%,#EDF6FD_58%,#DFEEFA_100%)] max-[380px]:h-[126px]">
          <div className="absolute -left-10 top-4 size-28 rounded-full bg-[#D5E8F8]/60" aria-hidden="true" />
          <div className="absolute -right-8 -top-10 size-32 rounded-full bg-[#E4F1FB]/70" aria-hidden="true" />
          <Image
            src="/logo-otter/otter-flag1.webp"
            alt="น้องนาก มาสคอต CEFR Ready"
            width={827}
            height={608}
            className="absolute bottom-0 left-1/2 z-10 h-[140px] w-auto -translate-x-1/2 drop-shadow-[0_6px_10px_rgba(15,23,42,0.12)] max-[380px]:h-[116px]"
          />
          {/* เฟดขอบล่างให้มาสคอตกลืนกับการ์ดขาว */}
          <div className="absolute inset-x-0 bottom-0 z-20 h-6 bg-gradient-to-b from-transparent to-white" aria-hidden="true" />
        </div>

        <button
          type="button"
          onClick={close}
          aria-label="ปิดประกาศ"
          className="absolute right-3 top-3 z-10 flex size-11 items-center justify-center rounded-full bg-white/90 text-slate-500 shadow-sm backdrop-blur-sm transition-colors hover:bg-white hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A95C6] focus-visible:ring-offset-2"
        >
          <X className="size-5" aria-hidden="true" />
        </button>

        <div className="px-6 pb-6 pt-4 max-[380px]:px-5">
          <h2 id="free-ai-title" className="text-center text-[22px] font-bold leading-snug text-[#334155]">
            แจก AI Tutor ใช้ฟรี
          </h2>
          <p id="free-ai-desc" className="mt-1 text-center text-[15px] leading-7 text-[#53657F]">
            เพียงทำ 2 ขั้นตอนนี้ ก็ใช้ AI Tutor ได้ฟรี
          </p>

          <ol className="mt-4 space-y-3">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-[#5A95C6] text-[13px] font-bold text-white">
                1
              </span>
              <span className="text-[15px] leading-6 text-[#3E4A5C]">
                ติดตามเพจ Facebook <span className="font-semibold">CEFR Ready</span>
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-[#5A95C6] text-[13px] font-bold text-white">
                2
              </span>
              <span className="text-[15px] leading-6 text-[#3E4A5C]">
                ส่ง Gmail ที่ใช้สมัคร CEFR Ready มาทางข้อความ (Messenger) ของเพจ
              </span>
            </li>
          </ol>

          <p className="mt-3 rounded-[12px] bg-[#F4F8FC] px-4 py-3 text-[14px] leading-6 text-[#53657F]">
            ทีมงานจะเปิดสิทธิ์ AI Tutor ให้ใช้ฟรี — ไม่มีค่าใช้จ่าย
          </p>

          <a
            href={FACEBOOK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-[#5A95C6] px-4 text-[15px] font-bold text-white transition-colors hover:bg-[#4A85B6] active:bg-[#407AA8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A95C6] focus-visible:ring-offset-2"
          >
            <FacebookLogo className="size-5" weight="fill" aria-hidden="true" />
            ไปที่ Facebook
          </a>

          <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-[12px] px-2 text-[14px] font-medium text-slate-600 transition-colors hover:bg-slate-50">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(event) => setDontShowAgain(event.target.checked)}
              className="size-5 shrink-0 accent-[#5A95C6]"
            />
            ไม่ต้องแสดงประกาศนี้อีก
          </label>

          <button
            type="button"
            onClick={close}
            className="flex min-h-11 w-full items-center justify-center rounded-[12px] text-[14px] font-semibold text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A95C6] focus-visible:ring-offset-2"
          >
            เข้าใจแล้ว
          </button>

          <p className="mt-1 text-center text-[12px] leading-5 text-slate-400">
            ถ้าไม่ติ๊ก ประกาศจะแสดงอีกครั้งเมื่อกลับมาหน้านี้
          </p>
        </div>
      </div>
    </div>
  );
}
