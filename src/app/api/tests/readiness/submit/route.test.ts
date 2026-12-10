import { beforeEach, describe, expect, it, vi } from 'vitest';
import { READINESS_FORMS } from '@/lib/readiness-check/forms';

const mocks = vi.hoisted(() => ({
  select: vi.fn(), auth: vi.fn(), admin: vi.fn(), inserted: [] as unknown[],
}));
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/admin-auth', () => ({ isAdminRequest: mocks.admin }));
vi.mock('@/lib/api-security', () => ({
  validateOrigin: () => null, checkIpThrottle: async () => null, checkUserRateLimit: async () => null,
}));
vi.mock('@/db', () => {
  const tx = {
    insert: () => ({
      values: (v: unknown) => {
        mocks.inserted.push(v);
        return Object.assign(Promise.resolve(), { returning: async () => [{ id: 77 }] });
      },
    }),
  };
  return { db: { select: mocks.select, transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } };
});
import { POST } from './route';

const req = (body: unknown) => new Request('http://localhost/api/tests/readiness/submit', {
  method: 'POST', body: JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.inserted.length = 0;
  mocks.auth.mockResolvedValue({ user: { id: 'u1' } });
  mocks.admin.mockResolvedValue(true);
  const rows = READINESS_FORMS.A.map((id) => ({
    id, testTypeId: 'focus-form', correctAnswer: 'A', explanation: null, article: null,
  }));
  const chain = { from: () => chain, where: async () => rows };
  mocks.select.mockReturnValue(chain);
});

describe('POST /api/tests/readiness/submit', () => {
  it('ไม่ใช่แอดมิน → 403', async () => {
    mocks.admin.mockResolvedValue(false);
    expect((await POST(req({ form: 'A', answers: {} }))).status).toBe(403);
  });

  it('ไม่ล็อกอิน → 401', async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await POST(req({ form: 'A', answers: {} }))).status).toBe(401);
  });

  it('ฟอร์มไม่ถูกต้อง → 400', async () => {
    expect((await POST(req({ form: 'C', answers: {} }))).status).toBe(400);
  });

  it('ให้คะแนนจาก DB บันทึก attempt + คำตอบทุกข้อ', async () => {
    const ids = READINESS_FORMS.A;
    const answers = Object.fromEntries(ids.slice(0, 20).map((id) => [String(id), 'A']));
    const res = await POST(req({ form: 'A', answers }));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data).toMatchObject({ attemptId: 77, correct: 20, total: ids.length, zone: 'below' });
    expect(mocks.inserted[0]).toMatchObject({ testTypeId: 'readiness-check', status: 'completed', correctAnswers: 20 });
    expect(mocks.inserted[1]).toHaveLength(ids.length);
  });
});
