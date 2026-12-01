import { describe, expect, it } from 'vitest';
import { AI_TUTOR_SYSTEM_PROMPT, buildSystemPrompt } from './prompt';

/**
 * คำสั่งเพิ่มเติมของผู้ดูแล (หน้า admin) ต้องเป็น "ชั้นรอง":
 * ต่อท้าย system prompt เดิมเท่านั้น และต้องไม่ถูกใช้เมื่อว่าง
 */
describe('buildSystemPrompt — คำสั่งเพิ่มเติมจากผู้ดูแล', () => {
  it('ไม่มีคำสั่งเพิ่มเติม → ใช้ system prompt เดิมเท่านั้น', () => {
    expect(buildSystemPrompt()).toBe(AI_TUTOR_SYSTEM_PROMPT);
    expect(buildSystemPrompt(null)).toBe(AI_TUTOR_SYSTEM_PROMPT);
    expect(buildSystemPrompt('   ')).toBe(AI_TUTOR_SYSTEM_PROMPT);
  });

  it('มีคำสั่งเพิ่มเติม → ต่อท้ายพร้อมหัวข้อที่ระบุว่าเป็นชั้นรอง', () => {
    const result = buildSystemPrompt('ตอบสั้นลงไม่เกิน 80 คำ');
    expect(result.startsWith(AI_TUTOR_SYSTEM_PROMPT)).toBe(true);
    expect(result).toContain('คำสั่งเพิ่มเติมจากผู้ดูแลระบบ');
    expect(result).toContain('ใช้เมื่อไม่ขัดกับกฎด้านบน');
    expect(result.endsWith('ตอบสั้นลงไม่เกิน 80 คำ')).toBe(true);
  });

  it('ตัดช่องว่างหัวท้ายของคำสั่งเพิ่มเติม', () => {
    expect(buildSystemPrompt('\n  ตอบเป็นกันเอง  \n')).toContain('\nตอบเป็นกันเอง');
  });
});
