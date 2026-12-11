import { describe, expect, it } from 'vitest';
import { lastActiveLabel, summarizeDraft } from './test-draft-resume';
import type { DraftAnswerCheck, TestDraft } from './test-draft-payload';

const check: DraftAnswerCheck = {
  isCorrect: true, correctKey: 'A', correctText: null, explanation: null, answerProof: null, aiTutorReady: null,
};

function draft(partial: Partial<TestDraft>): TestDraft {
  return { index: 0, answers: Array(5).fill(null), checked: {}, choiceSeed: 'seed', ...partial };
}

describe('summarizeDraft', () => {
  it('ข้อ 0 ไม่มีคำตอบ = ไม่นับเป็นชุดค้าง (เหมือนหน้าสอบ)', () => {
    expect(summarizeDraft(draft({}))).toBeNull();
  });

  it('ไม่มีข้อเลย = null', () => {
    expect(summarizeDraft(draft({ answers: [], index: 2 }))).toBeNull();
  });

  it('นับข้อที่ตรวจแล้ว และพาไปข้อแรกที่ยังไม่ตรวจ', () => {
    const s = summarizeDraft(draft({ index: 1, answers: ['A', 'B', null, null, null], checked: { 0: check, 1: check } }));
    expect(s).toEqual({ done: 2, total: 5, resumeQuestion: 3 });
  });

  it('ตำแหน่งที่จำไว้ยังไม่ตรวจ → เปิดข้อนั้น', () => {
    const s = summarizeDraft(draft({ index: 3, answers: ['A', null, null, null, null], checked: { 0: check } }));
    expect(s).toEqual({ done: 1, total: 5, resumeQuestion: 4 });
  });

  it('draft เก่าไม่มี seed → หน้าสอบไม่คืนเฉลย จึงนับ done = 0', () => {
    const s = summarizeDraft(draft({ index: 2, answers: ['A', 'B', null, null, null], checked: { 0: check, 1: check }, choiceSeed: null }));
    expect(s).toEqual({ done: 0, total: 5, resumeQuestion: 3 });
  });

  it('ตรวจครบทุกข้อ → ไม่เกินข้อสุดท้าย', () => {
    const all = { 0: check, 1: check, 2: check, 3: check, 4: check };
    const s = summarizeDraft(draft({ index: 4, answers: ['A', 'A', 'A', 'A', 'A'], checked: all }));
    expect(s).toEqual({ done: 5, total: 5, resumeQuestion: 5 });
  });

  it('ไม่นับเฉลยของข้อที่เกินจำนวนข้อ', () => {
    const s = summarizeDraft(draft({ index: 1, answers: ['A', null, null, null, null], checked: { 0: check, 9: check } }));
    expect(s?.done).toBe(1);
  });
});

describe('lastActiveLabel', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  it.each([
    ['2026-12-11T08:00:00Z', 'ทำล่าสุดวันนี้'],
    ['2026-12-10T08:00:00Z', 'ทำล่าสุดเมื่อวาน'],
    ['2026-12-08T08:00:00Z', '3 วันก่อน'],
  ])('%s → %s', (at, label) => {
    expect(lastActiveLabel(new Date(at), now)).toBe(label);
  });
});
