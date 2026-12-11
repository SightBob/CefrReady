import { describe, expect, it } from 'vitest';
import { READINESS_FORMS, getReadinessZone, pickReadinessForm, readinessRoundLabel, scoreReadiness } from './forms';

const mcq = (id: number, testTypeId: string, correctAnswer = 'A') => ({
  id, testTypeId, correctAnswer, explanation: null, article: null,
});
const cloze = (id: number) => ({
  id, testTypeId: 'form-meaning', correctAnswer: null, explanation: null,
  article: { title: 't', text: '{{1}} {{2}}', blanks: [{ id: 1, correctAnswer: 'to' }, { id: 2, correctAnswer: 'was' }] },
});

describe('readiness-check forms', () => {
  it('ฟอร์ม A/B ไม่มีข้อซ้ำกัน', () => {
    const all = [...READINESS_FORMS.A, ...READINESS_FORMS.B];
    expect(new Set(all).size).toBe(all.length);
  });

  it('แบ่งโซนตามเส้น 66/59', () => {
    expect(getReadinessZone(66)).toBe('reached');
    expect(getReadinessZone(65.9)).toBe('near');
    expect(getReadinessZone(59)).toBe('near');
    expect(getReadinessZone(58.9)).toBe('below');
  });

  it('ปัดเศษก่อนตัดโซน: 29/44 = 65.9% → 66% = ถึง A2 (ตรงกับตัวเลขที่แสดง)', () => {
    const qs = Array.from({ length: 44 }, (_, i) => mcq(i + 1, 'focus-form'));
    const answers = Object.fromEntries(qs.slice(0, 29).map((q) => [q.id, 'A']));
    const r = scoreReadiness(qs, answers);
    expect(r.percentage).toBe(66);
    expect(r.zone).toBe('reached');
    expect(r.rawPercentage).toBeCloseTo(65.9, 1);
  });

  it('สลับฟอร์ม A → B → A', () => {
    expect([0, 1, 2].map(pickReadinessForm)).toEqual(['A', 'B', 'A']);
  });

  it('cloze นับรายช่อง ข้อที่ไม่ตอบนับผิด และแยกคะแนนรายพาร์ท', () => {
    const qs = [mcq(1, 'focus-form'), mcq(2, 'focus-form'), cloze(3), mcq(4, 'listening')];
    const r = scoreReadiness(qs, { 1: 'A', 2: 'B', 3: JSON.stringify({ 1: 'To ', 2: 'is' }) });
    expect(r.correct).toBe(2);
    expect(r.total).toBe(5);
    expect(r.percentage).toBe(40);
    expect(r.zone).toBe('below');
    expect(r.parts).toEqual([
      { testTypeId: 'focus-form', correct: 1, total: 2 },
      { testTypeId: 'form-meaning', correct: 1, total: 2 },
      { testTypeId: 'listening', correct: 0, total: 1 },
    ]);
  });
});

describe('readinessRoundLabel', () => {
  it('รอบ 1 = วัดก่อนฝึก (ฟอร์ม A), รอบ 2 = วัดก่อนสอบจริง (ฟอร์ม B), รอบ 3+ = วัดซ้ำ', () => {
    expect([1, 2, 3, 4].map((n) => readinessRoundLabel(n))).toEqual(['วัดก่อนฝึก', 'วัดก่อนสอบจริง', 'วัดซ้ำ', 'วัดซ้ำ']);
    expect([1, 2, 3].map((n) => readinessRoundLabel(n, 'short'))).toEqual(['ก่อนฝึก', 'ก่อนสอบ', 'วัดซ้ำ']);
    // ชื่อรอบต้องตรงกับฟอร์มที่ระบบสลับให้ (เลขรอบ = จำนวนที่ทำแล้ว + 1)
    expect([pickReadinessForm(0), pickReadinessForm(1)]).toEqual(['A', 'B']);
  });
});
