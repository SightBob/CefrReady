import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import TestResults from './TestResults';

/**
 * การ์ดคะแนน (Figma 75:70702) — แสดงเฉพาะสถานะความพร้อมสอบ A2
 * ห้ามแสดงระดับ CEFR (A1–C2) ที่ประเมินจากคะแนน
 */
const render = (props: {
  score: number;
  totalQuestions: number;
  cefrLevel?: string | null;
}) =>
  renderToStaticMarkup(
    <TestResults
      score={props.score}
      totalQuestions={props.totalQuestions}
      sectionId="focus-form"
      onRestart={() => {}}
      cefrLevel={props.cefrLevel ?? undefined}
    />,
  );

describe('TestResults — สถานะความพร้อมสอบ A2', () => {
  it('คะแนน 100% → พร้อมสอบ A2', () => {
    const html = render({ score: 10, totalQuestions: 10 });
    expect(html).toContain('ผลประเมินความพร้อมสอบ A2');
    expect(html).toContain('พร้อมสอบ A2');
    expect(html).not.toContain('ระดับที่ประเมินได้');
  });

  it('คะแนน 20% → ควรทบทวนก่อน', () => {
    const html = render({ score: 2, totalQuestions: 10 });
    expect(html).toContain('ผลประเมินความพร้อมสอบ A2');
    expect(html).toContain('ควรทบทวน');
    expect(html).toContain('ควรทบทวนก่อน เริ่มจากหัวข้อที่ตอบผิดบ่อย');
    expect(html).not.toContain('ระดับที่ประเมินได้');
  });

  it('คะแนน 60% → ใกล้พร้อม และยังแสดงชื่อทักษะเดิม', () => {
    const html = render({ score: 6, totalQuestions: 10 });
    expect(html).toContain('ผลประเมินความพร้อมสอบ A2');
    expect(html).toContain('ใกล้พร้อม');
    expect(html).toContain('ใกล้พร้อม ทบทวนหัวข้อที่พลาดอีกนิด');
    expect(html).toContain('ทักษะความเข้าใจไวยากรณ์');
    expect(html).not.toContain('ระดับที่ประเมินได้');
  });

  it('cefrLevel จาก server (Full Test) ไม่ถูกนำมาแสดงเป็นระดับอีก', () => {
    const html = render({ score: 10, totalQuestions: 10, cefrLevel: 'B1' });
    expect(html).not.toContain('ระดับที่ประเมินได้');
    expect(html).not.toContain(': B1');
    expect(html).toContain('ผลประเมินความพร้อมสอบ A2');
    expect(html).toContain('พร้อมสอบ A2');
  });

  it('บรรทัดคะแนนและข้อความกำกับท้ายหน้ายังอยู่', () => {
    const html = render({ score: 6, totalQuestions: 10 });
    expect(html).toContain('ได้คะแนน ');
    expect(html).toContain('(คิดเป็น 60%)');
    expect(html).toContain('w-[434px]');
    expect(html).toContain('ไม่ใช่ผลสอบอย่างเป็นทางการ');
  });
});
