import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db';
import { readinessOutcomes } from '@/db/schema';
import { auth } from '@/lib/auth';
import { isAdminRequest } from '@/lib/admin-auth';
import { validateOrigin, checkUserRateLimit } from '@/lib/api-security';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ passed: z.boolean() });

/** POST /api/tests/readiness/outcome — ผู้ใช้แจ้งผลสอบ มทส. จริง (ผ่าน/ไม่ผ่าน A2) ใช้ปรับเส้นตัดโซน */
export async function POST(request: Request) {
  const originError = validateOrigin(request);
  if (originError) return originError;
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  // ชั่วคราว: เฉพาะแอดมินเหมือนส่วนอื่นของชุดวัด
  if (!(await isAdminRequest())) {
    return NextResponse.json({ success: false, error: 'ชุดวัดยังไม่เปิดให้ใช้งาน' }, { status: 403 });
  }

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ success: false, error: parsed.error.flatten() }, { status: 400 });

  const rateLimitError = await checkUserRateLimit(userId, { windowMs: 60_000, maxRequests: 5, keySuffix: 'readiness-outcome' });
  if (rateLimitError) return rateLimitError;

  try {
    const now = new Date();
    await db.insert(readinessOutcomes)
      .values({ userId, passed: parsed.data.passed })
      .onConflictDoUpdate({ target: readinessOutcomes.userId, set: { passed: parsed.data.passed, updatedAt: now } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[readiness/outcome] Failed:', error);
    return NextResponse.json({ success: false, error: 'บันทึกไม่สำเร็จ' }, { status: 500 });
  }
}
