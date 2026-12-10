import { NextRequest, NextResponse } from 'next/server';
import { denyUnlessFullTestAllowed } from '@/lib/full-test/access';
import { z } from 'zod';
import { db } from '@/db';
import { testAttempts } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/auth-utils';
import { validateOrigin, checkIpThrottle, checkUserRateLimit } from '@/lib/api-security';

const bodySchema = z.object({ attemptId: z.number().int().positive() });

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const originError = validateOrigin(request);
  if (originError) return originError;

  const ipThrottleError = await checkIpThrottle(request, { keySuffix: 'full-cancel' });
  if (ipThrottleError) return ipThrottleError;

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const accessError = await denyUnlessFullTestAllowed();
  if (accessError) return accessError;

  const rateLimitError = await checkUserRateLimit(user.id, { windowMs: 60_000, maxRequests: 10, keySuffix: 'cancel' });
  if (rateLimitError) return rateLimitError;

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: parsed.error.flatten() }, { status: 400 });
  }

  const result = await db
    .update(testAttempts)
    .set({ status: 'cancelled' })
    .where(
      and(
        eq(testAttempts.id, parsed.data.attemptId),
        eq(testAttempts.userId, user.id),
        eq(testAttempts.status, 'in_progress')
      )
    )
    .returning();

  if (result.length === 0) {
    return NextResponse.json(
      { success: false, error: 'Attempt not found or already completed' },
      { status: 400 }
    );
  }

  return NextResponse.json({ success: true });
}