import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND'); } }));
vi.mock('@/lib/sections', () => ({ getCachedSections: async () => [] }));

import Layout from './layout';

const run = (sectionId: string, setId: string) =>
  Layout({ children: null, params: Promise.resolve({ sectionId, setId }) });

describe('tests/[sectionId]/[setId] layout', () => {
  it('setId ไม่ใช่ตัวเลข (เช่น /tests/readiness/review) → 404 แทนค้างหน้าโหลด', async () => {
    await expect(run('readiness', 'review')).rejects.toThrow('NOT_FOUND');
    await expect(run('readiness', 'result')).rejects.toThrow('NOT_FOUND');
  });

  it('ชุดจริง (ตัวเลข) ผ่านตามเดิม', async () => {
    await expect(run('focus-form', '16')).resolves.toBeTruthy();
  });
});
