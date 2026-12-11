import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ select: vi.fn() }));
vi.mock('@/db', () => ({ db: { select: mocks.select } }));

import { resolveFullTestDisplays } from './display';
import type { AttemptPathEntry } from './state';

const chain = (rows: unknown[]) => {
  const c = { from: () => c, where: async () => rows };
  return c;
};

/** path จริงจาก attempt 12492: 45 ข้อ, คอลัมน์ DB นับช่อง Cloze เป็นรายข้อ */
const path = [
  {
    questionId: 1, testTypeId: 'focus-form', cefrLevel: 'B1', difficulty: 'medium',
    wasCorrect: true, selectedAnswer: 'A', orderIndex: 0,
    questionSnapshot: { id: 1, article: null },
  },
  {
    questionId: 2, testTypeId: 'form-meaning', cefrLevel: 'B1', difficulty: 'medium',
    wasCorrect: false, selectedAnswer: '{"1":"i’m","2":" go "}', orderIndex: 1,
    questionSnapshot: { id: 2, article: { blanks: [{ id: 1, correctAnswer: "I'm" }, { id: 2, correctAnswer: 'go' }] } },
  },
] as unknown as AttemptPathEntry[];

beforeEach(() => {
  vi.clearAllMocks();
});

describe('resolveFullTestDisplays', () => {
  it('นับ Cloze เป็น 1 ข้อ และให้ผลตรงกับ calculateFullTestResult', async () => {
    mocks.select.mockImplementationOnce(() => chain([{ id: 1, adaptivePath: path }]));
    const displays = await resolveFullTestDisplays([{ id: 1, testTypeId: 'full-test' }]);
    expect(displays.get(1)).toEqual({ score: 100, totalQuestions: 2, correctAnswers: 2 });
  });

  it('ไม่แตะ attempt ชนิดอื่นและไม่ยิง query', async () => {
    const displays = await resolveFullTestDisplays([
      { id: 2, testTypeId: 'focus-form' },
      { id: 3, testTypeId: 'listening' },
    ]);
    expect(displays.size).toBe(0);
    expect(mocks.select).not.toHaveBeenCalled();
  });
});
