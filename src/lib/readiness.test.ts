import { describe, expect, it } from 'vitest';
import {
  getReadiness,
  MIN_TREND_ATTEMPTS,
  NEAR_THRESHOLD,
  READINESS_LABELS,
  READINESS_SHORT_LABELS,
  READINESS_TINY_LABELS,
  READY_THRESHOLD,
  type ReadinessStatus,
} from './readiness';

describe('readiness — เกณฑ์ความพร้อมสอบ A2', () => {
  it('ค่าคงที่ตรงตามที่ตกลง', () => {
    expect(READY_THRESHOLD).toBe(70);
    expect(NEAR_THRESHOLD).toBe(50);
    expect(MIN_TREND_ATTEMPTS).toBe(3);
  });

  it.each([
    [0, 'review'],
    [49, 'review'],
    [50, 'near'],
    [69, 'near'],
    [70, 'ready'],
    [100, 'ready'],
  ] as const)('%i%% → %s', (percentage, expected) => {
    expect(getReadiness(percentage)).toBe(expected);
  });

  it('มีข้อความครบทุกสถานะ', () => {
    const statuses: ReadinessStatus[] = ['ready', 'near', 'review'];
    for (const status of statuses) {
      expect(READINESS_LABELS[status].length).toBeGreaterThan(0);
      expect(READINESS_SHORT_LABELS[status].length).toBeGreaterThan(0);
      expect(READINESS_TINY_LABELS[status].length).toBeGreaterThan(0);
    }
    expect(READINESS_LABELS.ready).toBe('พร้อมสอบ A2');
  });

  it('ข้อความสถานะตรงตามสเปก (ล็อกไม่ให้หลุด)', () => {
    expect(READINESS_LABELS).toEqual({
      ready: 'พร้อมสอบ A2',
      near: 'ใกล้พร้อม ทบทวนหัวข้อที่พลาดอีกนิด',
      review: 'ควรทบทวนก่อน เริ่มจากหัวข้อที่ตอบผิดบ่อย',
    });
    expect(READINESS_TINY_LABELS).toEqual({
      ready: 'พร้อม',
      near: 'ใกล้',
      review: 'ทบทวน',
    });
  });
});
