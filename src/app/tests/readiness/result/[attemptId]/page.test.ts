import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  isAdmin: vi.fn(),
  queue: [] as unknown[][],
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/admin-auth', () => ({ isAdminRequest: mocks.isAdmin }));
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); },
}));
/** db.select() แต่ละครั้งคืนแถวตามลำดับใน queue */
vi.mock('@/db', () => ({
  db: {
    select: () => {
      const rows = mocks.queue.shift() ?? [];
      const chain = {
        from: () => chain, where: () => chain, orderBy: () => chain, limit: () => chain,
        then: (resolve: (r: unknown[]) => unknown) => resolve(rows),
      };
      return chain;
    },
  },
}));

import Page from './page';

const ATTEMPT = {
  id: 9, userId: 'owner', testTypeId: 'readiness-check', status: 'completed',
  score: '65.91', correctAnswers: 29, totalQuestions: 44, completedAt: new Date('2026-12-10'),
};
const props = (id = '9') => ({ params: Promise.resolve({ attemptId: id }) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.queue = [];
  mocks.isAdmin.mockResolvedValue(false);
});

describe('/tests/readiness/result/[attemptId]', () => {
  it('ยังไม่ล็อกอิน → ไปหน้าล็อกอินพร้อม callback กลับหน้าผลเดิม', async () => {
    mocks.auth.mockResolvedValue(null);
    await expect(Page(props())).rejects.toThrow('REDIRECT:/api/auth/signin?callbackUrl=/tests/readiness/result/9');
  });

  it('ผลของคนอื่น (ไม่ใช่แอดมิน) → 404', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'someone-else' } });
    mocks.queue = [[ATTEMPT]];
    await expect(Page(props())).rejects.toThrow('NOT_FOUND');
  });

  it('ไม่มี attempt / id ไม่ถูกต้อง → 404', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'owner' } });
    mocks.queue = [[]];
    await expect(Page(props())).rejects.toThrow('NOT_FOUND');
    await expect(Page(props('abc'))).rejects.toThrow('NOT_FOUND');
  });

  it('เจ้าของเปิดได้ · % ปัดแล้วตรงกับโซน (65.91 → 66 = ถึง A2) · รอบที่ 2 เทียบกับรอบแรก', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'owner' } });
    const rounds = [{ id: 3, score: '50.00', completedAt: null }, { id: 9, score: '65.91', completedAt: null }];
    mocks.queue = [[ATTEMPT], [{ questionId: 2169, selectedAnswer: 'A' }], [], rounds];
    const el = (await Page(props())) as { props: Record<string, unknown> };
    expect(el.props).toMatchObject({ round: 2, roundsDone: 2, previousPct: 50 });
    expect(el.props.result).toMatchObject({ percentage: 66, zone: 'reached', correct: 29, total: 44 });
  });

  it('รอบแรก → ไม่มีคะแนนเทียบ · ยังเหลือรอบที่ 2', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'owner' } });
    mocks.queue = [[ATTEMPT], [{ questionId: 2060, selectedAnswer: 'A' }], [], [{ id: 9, score: '65.91', completedAt: null }]];
    const el = (await Page(props())) as { props: Record<string, unknown> };
    expect(el.props).toMatchObject({ round: 1, roundsDone: 1, previousPct: null });
  });
});
