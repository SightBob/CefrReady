import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import FormMeaningFillCard from '@/components/FormMeaningFillCard';
import { mergeArticles } from './form-meaning-merge';

/**
 * บั๊ก Set 7 (qid 1993): ข้อความเรียง {{11}} ก่อน {{1}}…{{10}} แต่ blanks[] เรียง 11,1,2,…
 * การ replace ตามลำดับ array ทำให้ {{11}} กลายเป็นข้อความธรรมดา
 * → เห็น "{{11}}" บนบทความ และมีช่องให้เติมแค่ 10 จาก 11
 */
const setSevenLike = [
  {
    id: 1993,
    article: {
      title: 'Building Homes from Trash',
      text: "One man's trash is {{11}} man's treasure: that's {{1}} Professor {{2}} and {{10}}.",
      blanks: [
        { id: 11, correctAnswer: 'another' },
        { id: 1, correctAnswer: 'what' },
        { id: 2, correctAnswer: 'at' },
        { id: 10, correctAnswer: 'one' },
      ],
    },
  },
];

const render = (article: ReturnType<typeof mergeArticles>['article']) =>
  renderToStaticMarkup(
    <FormMeaningFillCard article={article} answers={{}} onInputChange={() => {}} />,
  );

describe('mergeArticles — renumber ตามลำดับ placeholder ในข้อความ', () => {
  it('placeholder ถูก renumber ตามข้อความ และไม่เหลือ marker เดิม', () => {
    const { article, globalToOriginal } = mergeArticles(setSevenLike, 'fallback');
    expect(article.text.match(/\{\{\d+\}\}/g)).toEqual([
      '{{1}}', '{{2}}', '{{3}}', '{{4}}',
    ]);
    expect(article.blanks.map((b) => b.id)).toEqual([1, 2, 3, 4]);
    // global 1 = ช่องที่อยู่หน้าสุดในข้อความ (id เดิม 11)
    expect(globalToOriginal.get(1)).toEqual({ questionId: 1993, originalBlankId: 11 });
    expect(globalToOriginal.get(2)).toEqual({ questionId: 1993, originalBlankId: 1 });
    expect(article.blanks[0].correctAnswer).toBe('another');
  });

  it('ข้อความที่ blanks[] เรียงไม่ตรงกันยังเรนเดอร์ช่องครบทุกช่อง ไม่มี {{...}} หลงเหลือ', () => {
    const { article } = mergeArticles(setSevenLike, 'fallback');
    const html = render(article);
    expect((html.match(/<input/g) ?? []).length).toBe(article.blanks.length);
    expect(html).not.toMatch(/\{\{\d+\}\}/);
  });
});
