/**
 * test_abandoned ต้องรอดถึง PostHog ตอนผู้ใช้ปิดหน้า
 *
 * เดิมใช้ posthog.capture() เฉย ๆ ใน listener ของ pagehide ซึ่งลงทะเบียน
 * "หลัง" listener ที่ PostHog สร้างไว้เองตอน init → flush ของ PostHog ทำงาน
 * ก่อน event ของเราจะเข้าคิว ผลคือ event ค้างในหน่วยความจำและหายไปพร้อมหน้า
 *
 * แก้ด้วยการบังคับส่งทันทีผ่าน sendBeacon ซึ่งเบราว์เซอร์ยังส่งต่อให้แม้หน้า
 * เพจถูกปิดไปแล้ว
 *
 * เทสอ่านซอร์สตรง (แนวเดียวกับ page-refresh-state.test.ts) เพราะหน้าเป็น
 * client component ขนาดใหญ่ที่ผูกกับ API หลายตัว
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const pageSrc = readFileSync(
  join(process.cwd(), 'src/app/tests/[sectionId]/[setId]/page.tsx'),
  'utf8',
);

const abandonEffect = pageSrc.slice(
  pageSrc.indexOf('// test_abandoned'),
  pageSrc.indexOf('const getQuestionChoices'),
);

describe('test_abandoned ส่งถึง PostHog แม้หน้าเพจถูกปิด', () => {
  it('ผูก listener กับ pagehide', () => {
    expect(abandonEffect).toContain("window.addEventListener('pagehide', onPageHide)");
    expect(abandonEffect).toContain("window.removeEventListener('pagehide', onPageHide)");
  });

  it('ตอน unload ส่งแบบ sendBeacon ทันที ไม่รอ batch', () => {
    expect(abandonEffect).toContain('send_instantly: true');
    expect(abandonEffect).toContain("transport: 'sendBeacon'");
  });

  it('ตอนออกด้วยการเปลี่ยนหน้าในแอป (unmount) ส่งแบบปกติ', () => {
    // cleanup ต้องเรียกด้วย unload = false ไม่ใช่ true
    expect(abandonEffect).toContain('fireAbandoned(false);');
    expect(abandonEffect).toContain('const onPageHide = () => fireAbandoned(true);');
  });

  it('กันส่งซ้ำเมื่อส่งข้อสอบไปแล้วหรือส่งไปแล้วครั้งหนึ่ง', () => {
    expect(abandonEffect).toContain('if (submittedRef.current || abandonSentRef.current) return;');
  });

  it('ยังแนบข้อมูลที่ใช้วินิจฉัยครบ', () => {
    for (const key of [
      'section_id',
      'test_set_id',
      'attempt_key',
      'answered_count',
      'total_questions',
      'time_spent_seconds',
      'last_question_position',
    ]) {
      expect(abandonEffect).toContain(`${key}:`);
    }
  });
});

describe('test_abandoned ไม่ยิงปลอม (PostHog 20 พ.ย.–11 ธ.ค. 2026: ~190 event ปลอม)', () => {
  it('effect ผูกแค่ posthog/section/set — รหัสรอบและจำนวนข้ออ่านผ่าน ref ไม่ใช่ dependency', () => {
    // ถ้าผูก attemptKeyForAnalytics: กด "ทำอีกครั้ง" → รหัสรอบใหม่ → cleanup ยิง "เลิกทำ" 0 วินาที
    expect(abandonEffect).toContain('}, [posthog, sectionId, setId]);');
    expect(abandonEffect).toContain('abandonContextRef.current.attemptKey()');
    expect(abandonEffect).not.toMatch(/\[posthog, sectionId, setId, [^\]]*attemptKeyForAnalytics/);
  });

  it('form-meaning: ส่งสำเร็จแล้วปิด test_abandoned (เดิมยิงตอนออกจากหน้าผล)', () => {
    expect(pageSrc).toContain('onSubmitted={() => { submittedRef.current = true; }}');
    expect(pageSrc).toContain('attemptKey={attemptKeyForAnalytics()}');
  });
});

describe('FormMeaningQuiz ใส่ attempt_key ใน event (เดิม test_submitted ของ form-meaning ไม่มีเลย)', () => {
  const quizSrc = readFileSync(join(process.cwd(), 'src/components/FormMeaningQuiz.tsx'), 'utf8');
  it('test_submitted / question_answered / test_submit_failed มี attempt_key', () => {
    expect(quizSrc.match(/attempt_key: attemptKey \?\? null/g)?.length).toBe(3);
  });
  it('เรียก onSubmitted เมื่อส่งสำเร็จ', () => {
    expect(quizSrc).toContain('if (data.success) onSubmitted?.();');
  });
});
