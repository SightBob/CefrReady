import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const mocks = vi.hoisted(() => ({ cache: vi.fn((fn) => fn) }));
vi.mock('next/cache', () => ({ unstable_cache: mocks.cache }));
vi.mock('@/db', () => ({ db: {} }));
import { fetchSectionsFromDb, getCachedSections, resetSectionsMemoryCacheForTests } from './sections';

const sample = [{ id: 'listening', name: 'Listening', description: null, icon: null, color: null, duration: 30, testSets: [] }];

function fakeEdgeCache(stored: unknown) {
  const match = vi.fn(async () => (stored ? new Response(JSON.stringify(stored)) : undefined));
  const put = vi.fn(async () => undefined);
  (globalThis as { caches?: unknown }).caches = { default: { match, put } };
  return { match, put };
}

afterEach(() => {
  delete (globalThis as { caches?: unknown }).caches;
  resetSectionsMemoryCacheForTests();
});

describe('shared section catalogue cache', () => {
  it('wraps the existing public query once with its unchanged five-minute policy', () => {
    expect(mocks.cache).toHaveBeenCalledTimes(1);
    expect(mocks.cache).toHaveBeenCalledWith(fetchSectionsFromDb, ['sections-with-sets'], {
      revalidate: 300, tags: ['sections'],
    });
  });

  it('on Workers serves the data-center cache without touching the DB, then memory', async () => {
    const edge = fakeEdgeCache(sample);
    expect(await getCachedSections()).toEqual(sample);
    expect(await getCachedSections()).toEqual(sample);
    // ครั้งที่สองมาจากหน่วยความจำ isolate — ไม่ถาม Cache API ซ้ำ
    expect(edge.match).toHaveBeenCalledTimes(1);
    expect(edge.put).not.toHaveBeenCalled();
  });

  it.each([
    'src/app/tests/page.tsx',
    'src/app/tests/[sectionId]/page.tsx',
    'src/app/tests/[sectionId]/[setId]/intro/page.tsx',
    'src/app/tests/[sectionId]/[setId]/explain/page.tsx',
    'src/app/api/sections/route.ts',
  ])('%s uses the shared cache rather than creating an independent entry', (file) => {
    const source = readFileSync(resolve(file), 'utf8');
    expect(source).toContain("import { getCachedSections } from '@/lib/sections'");
    expect(source).not.toContain('unstable_cache(');
  });
});
