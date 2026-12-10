import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/admin-auth';

/**
 * ชั่วคราว: Full Test ยังไม่เปิดให้ผู้ใช้ทั่วไป ใช้ได้เฉพาะแอดมิน (เช็กจาก DB ทุกครั้ง)
 * ตอนจะเปิดจริง: ลบไฟล์นี้ + ทุกจุดที่เรียก denyUnlessFullTestAllowed + เงื่อนไขที่หน้า
 * /tests/full และการ์ดบน /tests
 */
export async function denyUnlessFullTestAllowed(): Promise<NextResponse | null> {
  if (await isAdminRequest()) return null;
  return NextResponse.json({ success: false, error: 'Full Test ยังไม่เปิดให้ใช้งาน' }, { status: 403 });
}
