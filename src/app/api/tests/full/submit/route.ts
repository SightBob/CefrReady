import { NextRequest, NextResponse } from 'next/server';
import { denyUnlessFullTestAllowed } from '@/lib/full-test/access';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth-utils';
import { submitAttempt } from '@/lib/full-test/submit-attempt';
import { validateOrigin, checkIpThrottle, checkUserRateLimit } from '@/lib/api-security';

const bodySchema = z.object({ attemptId: z.number().int().positive() });

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const originError = validateOrigin(request);
  if (originError) return originError;

  const ipThrottleError = await checkIpThrottle(request, { keySuffix: 'full-submit' });
  if (ipThrottleError) return ipThrottleError;

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const accessError = await denyUnlessFullTestAllowed();
  if (accessError) return accessError;

  const rateLimitError = await checkUserRateLimit(user.id, { windowMs: 60_000, maxRequests: 10, keySuffix: 'submit' });
  if (rateLimitError) return rateLimitError;

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const result = await submitAttempt(parsed.data.attemptId, user.id);
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';

    // Differentiate error types
    if (message.includes('not found')) {
      return NextResponse.json({ success: false, error: message }, { status: 404 });
    }
    // cancelled, already submitted, or already completed → 409 Conflict
    if (message.includes('cancelled') || message.includes('already')) {
      return NextResponse.json({ success: false, error: message }, { status: 409 });
    }
    console.error('[full/submit] Failed to save result:', err);
    return NextResponse.json({ success: false, error: 'Failed to save test result' }, { status: 500 });
  }
}