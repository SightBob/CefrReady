import type { Blank } from '@/types/test';

export interface MergeableQuestion {
  id: number;
  article?: { title: string; text: string; blanks: Blank[] } | null;
}

export interface MergedArticle {
  title: string;
  text: string;
  blanks: Blank[];
}

/**
 * รวมบทความหลายข้อเป็นบทความเดียว และ renumber ช่องให้ไม่ชนกัน
 *
 * ต้องเดินตามลำดับ placeholder ที่อยู่ใน "ข้อความ" ไม่ใช่ลำดับใน blanks[]
 * — Set 7 ของ form-meaning มี {{11}} อยู่หน้าสุดแต่ blanks[] เรียง 11,1,2,…
 * ทำให้การ replace ทีละ blank ตาม array กลืน {{11}} เป็นข้อความธรรมดา
 * และช่องที่ 11 ไม่มี input ให้เติม
 */
export function mergeArticles(
  questions: MergeableQuestion[],
  fallbackTitle: string,
): {
  article: MergedArticle;
  globalToOriginal: Map<number, { questionId: number; originalBlankId: number }>;
} {
  const allBlanks: Blank[] = [];
  const globalToOriginal = new Map<number, { questionId: number; originalBlankId: number }>();
  let combinedText = '';
  let globalBlankId = 1;

  questions.forEach((q, index) => {
    if (!q.article) return;
    const blanksById = new Map(q.article.blanks.map((blank) => [blank.id, blank]));
    const text = q.article.text.replace(/\{\{(\d+)\}\}/g, (marker, rawId: string) => {
      const blank = blanksById.get(Number(rawId));
      // ไม่มีข้อมูลของช่องนี้ → เก็บ marker ไว้ ไม่เดาคำตอบ
      if (!blank) return marker;
      const id = globalBlankId++;
      allBlanks.push({ id, correctAnswer: blank.correctAnswer, hint: blank.hint });
      globalToOriginal.set(id, { questionId: q.id, originalBlankId: blank.id });
      return `{{${id}}}`;
    });
    if (index > 0) combinedText += ' ';
    combinedText += text;
  });

  const titles = questions.map((q) => q.article?.title).filter((t): t is string => !!t);
  const uniqueTitles = [...new Set(titles)];
  return {
    article: {
      title: uniqueTitles.length > 0 ? uniqueTitles.join(' • ') : fallbackTitle,
      text: combinedText,
      blanks: allBlanks,
    },
    globalToOriginal,
  };
}
