import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), admin: vi.fn(), values: vi.fn(), upsert: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/admin-auth', () => ({ isAdminRequest: mocks.admin }));
vi.mock('@/lib/api-security', () => ({ validateOrigin: () => null, checkUserRateLimit: async () => null }));
vi.mock('@/db', () => ({
  db: {
    insert: () => ({
      values: (v: unknown) => {
        mocks.values(v);
        return { onConflictDoUpdate: async (c: unknown) => mocks.upsert(c) };
      },
    }),
  },
}));
import { POST } from './route';

const req = (body: unknown) => new Request('http://localhost/api/tests/readiness/outcome', { method: 'POST', body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: 'u1' } });
  mocks.admin.mockResolvedValue(true);
});

describe('POST /api/tests/readiness/outcome', () => {
  it('ไม่ล็อกอิน → 401', async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await POST(req({ passed: true }))).status).toBe(401);
  });

  it('ไม่ใช่แอดมิน (ช่วงปิด) → 403', async () => {
    mocks.admin.mockResolvedValue(false);
    expect((await POST(req({ passed: true }))).status).toBe(403);
  });

  it('body ไม่ใช่ boolean → 400', async () => {
    expect((await POST(req({ passed: 'yes' }))).status).toBe(400);
  });

  it('บันทึกแบบเขียนทับค่าเดิมของผู้ใช้', async () => {
    const res = await POST(req({ passed: false }));
    expect(res.status).toBe(200);
    expect(mocks.values).toHaveBeenCalledWith({ userId: 'u1', passed: false });
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ set: expect.objectContaining({ passed: false }) }));
  });
});
