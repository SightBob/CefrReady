import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import TestResults, { type ReviewItem } from './TestResults';

/**
 * หน้าผลชุดสั้น (แบบ A) — แสดง "ถูก X/Y" + หัวข้อที่ควรทบทวน
 * ไม่ตัดสินระดับ CEFR และไม่ตัดสิน "ความพร้อมสอบ A2" จากชุดเดียว
 */
const wrongItem = (
  index: number,
  topic: string | null,
): ReviewItem => ({
  index,
  questionText: `Question ${index}`,
  userAnswer: 'A',
  correctAnswer: 'B',
  isCorrect: false,
  topic,
});

const render = (props: {
  score: number;
  totalQuestions: number;
  cefrLevel?: string | null;
  reviewItems?: ReviewItem[];
}) =>
  renderToStaticMarkup(
    <TestResults
      score={props.score}
      totalQuestions={props.totalQuestions}
      sectionId="focus-form"
      onRestart={() => {}}
      cefrLevel={props.cefrLevel ?? undefined}
      reviewItems={props.reviewItems}
    />,
  );

describe('TestResults — คะแนน + หัวข้อที่ควรทบทวน (ไม่ตัดสินระดับ)', () => {
  it('ตอบถูกครบ → แสดง ถูก X/Y และข้อความชม (ไม่ใช่ระดับ CEFR)', () => {
    const html = render({ score: 10, totalQuestions: 10 });
    expect(html).toContain('ถูก 10 / 10 ข้อ');
    expect(html).toContain('ยินดีด้วย! คุณตอบถูกครบทุกข้อ');
    expect(html).not.toContain('ผลประเมินความพร้อมสอบ A2');
    expect(html).not.toContain('ระดับที่ประเมินได้');
  });

  it('ตอบผิด 4 ข้อ → สรุปหัวข้อที่ควรทบทวน และไม่ขึ้นสถานะความพร้อม', () => {
    const html = render({
      score: 6,
      totalQuestions: 10,
      reviewItems: [
        wrongItem(2, 'Present Perfect'),
        wrongItem(4, 'Articles'),
        wrongItem(7, 'Present Perfect'),
        wrongItem(9, null),
      ],
    });
    expect(html).toContain('ถูก 6 / 10 ข้อ');
    expect(html).toContain('ควรทบทวน: Present Perfect · Articles · ข้อ 9');
    expect(html).not.toContain('ใกล้พร้อม');
    expect(html).not.toContain('พร้อมสอบ A2');
    expect(html).not.toContain('ระดับที่ประเมินได้');
  });

  it('ข้อผิดที่ไม่มีหัวข้อ → แสดงเลขข้อแทน', () => {
    const html = render({
      score: 8,
      totalQuestions: 10,
      reviewItems: [wrongItem(3, null), wrongItem(5, null)],
    });
    expect(html).toContain('ถูก 8 / 10 ข้อ');
    expect(html).toContain('ควรทบทวน: ข้อ 3, 5');
  });

  it('cefrLevel จาก server (Full Test) ไม่ถูกนำมาแสดงเป็นระดับอีก', () => {
    const html = render({ score: 10, totalQuestions: 10, cefrLevel: 'B1' });
    expect(html).not.toContain('ระดับที่ประเมินได้');
    expect(html).not.toContain(': B1');
    expect(html).toContain('ถูก 10 / 10 ข้อ');
  });

  it('บรรทัดคะแนนและข้อความกำกับท้ายหน้ายังอยู่', () => {
    const html = render({ score: 6, totalQuestions: 10 });
    expect(html).toContain('คิดเป็น 60%');
    expect(html).toContain('w-[434px]');
    expect(html).toContain('ไม่ใช่ผลสอบอย่างเป็นทางการ');
  });
});
