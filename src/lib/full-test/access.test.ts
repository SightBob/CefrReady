import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ isAdminRequest: vi.fn() }));
vi.mock('@/lib/admin-auth', () => ({ isAdminRequest: mocks.isAdminRequest }));
import { denyUnlessFullTestAllowed } from './access';

describe('denyUnlessFullTestAllowed', () => {
  beforeEach(() => mocks.isAdminRequest.mockReset());

  it('แอดมินผ่าน (คืน null)', async () => {
    mocks.isAdminRequest.mockResolvedValue(true);
    expect(await denyUnlessFullTestAllowed()).toBeNull();
  });

  it('ผู้ใช้ทั่วไปได้ 403 พร้อม success:false', async () => {
    mocks.isAdminRequest.mockResolvedValue(false);
    const res = await denyUnlessFullTestAllowed();
    expect(res?.status).toBe(403);
    expect(await res?.json()).toMatchObject({ success: false });
  });
});
