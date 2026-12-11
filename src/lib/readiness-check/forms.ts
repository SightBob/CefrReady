import { calculateScore } from '@/lib/score-utils';

/**
 * ชุดวัดความพร้อม A2 (benchmark) — ข้อคงที่ 2 ฟอร์ม ใช้วัดว่าใกล้เส้น A2 ของ มทส. แค่ไหน
 *
 * - ข้อทั้งหมดมาจากข้อสอบเดิมในระบบ (ห้ามเพิ่มข้อใหม่) คัดเมื่อ 10 ธ.ค. 2026
 * - ฟอร์ม A ใช้รอบแรก ฟอร์ม B ใช้รอบวัดซ้ำ สลับกันไปเรื่อยๆ (ดู pickReadinessForm)
 * - เปลี่ยนรายการข้อ = เส้นตัดด้านล่างใช้ไม่ได้แล้ว ต้องประเมิน Angoff ใหม่
 */
export const READINESS_TEST_TYPE_ID = 'readiness-check';

export type ReadinessForm = 'A' | 'B';

/** ลำดับพาร์ทเหมือน Full Test: ไวยากรณ์ → ความหมาย → เติมคำในบทความ → ฟัง */
export const READINESS_PART_ORDER = ['focus-form', 'focus-meaning', 'form-meaning', 'listening'] as const;

export const READINESS_FORMS: Record<ReadinessForm, readonly number[]> = {
  A: [
    2060, 2152, 2162, 2100, 2057, 2185, 2127, 2065, 2066, 2083, 2193, 2052,
    1657, 1713, 1604, 1666, 1702, 1492, 1658, 1665, 1638, 1651, 1697, 1626,
    1979,
    1263, 1283, 1267, 1286, 1268, 1269, 1270, 1285, 1261, 1274, 1280, 1273,
  ],
  B: [
    2169, 2172, 2054, 2183, 2116, 2187, 2051, 2139, 2104, 2132, 2047, 2070,
    1452, 1495, 1634, 1635, 1607, 1650, 1693, 1596, 1661, 1642, 1698, 1636,
    1983,
    1266, 1259, 1264, 1260, 1291, 1288, 1277, 1271, 1289, 1281, 1278, 1275,
  ],
};

/**
 * เส้นตัดโซน (% ของคะแนนรายชิ้น — cloze นับรายช่อง)
 * ที่มา: Angoff ผู้ประเมิน 1 คน 10 ธ.ค. 2026 → คนที่เพิ่งถึง A2 พอดีคาดว่าได้ ~66% ทั้งสองฟอร์ม
 * โซน "ใกล้ถึง" กว้าง ~1 SEM (~7 จุด) ใต้เส้น
 * ponytail: ยังไม่ได้เทียบผลสอบ มทส. จริง — เก็บผลผ่าน/ไม่ผ่านจากผู้ใช้กลุ่มทดลองแล้วปรับเลขสองตัวนี้
 */
export const READINESS_REACHED_PCT = 66;
export const READINESS_NEAR_PCT = 59;

export type ReadinessZone = 'reached' | 'near' | 'below';

export const READINESS_ZONE_LABELS: Record<ReadinessZone, string> = {
  reached: 'ถึง A2 ขึ้นไป',
  near: 'ใกล้ถึง A2',
  below: 'ยังไม่ถึง A2',
};

export function getReadinessZone(percentage: number): ReadinessZone {
  if (percentage >= READINESS_REACHED_PCT) return 'reached';
  if (percentage >= READINESS_NEAR_PCT) return 'near';
  return 'below';
}

/** รอบที่ 1, 3, 5… ได้ฟอร์ม A — รอบที่ 2, 4… ได้ฟอร์ม B (ไม่ต้องเก็บฟอร์มใน DB) */
export function pickReadinessForm(completedAttempts: number): ReadinessForm {
  return completedAttempts % 2 === 0 ? 'A' : 'B';
}

/**
 * ชื่อรอบที่ผู้ใช้เห็น (แทน "ฟอร์ม A/B" ที่ผู้ใช้ไม่รู้ว่าหมายถึงอะไร) — ตั้งตามลำดับรอบ ไม่ใช่ตามฟอร์ม
 * รอบ 1 = ฟอร์ม A, รอบ 2 = ฟอร์ม B เสมอ (pickReadinessForm) · รอบ 3+ ข้อซ้ำกับที่เคยทำ = "วัดซ้ำ"
 * short = ใช้ในแถวประวัติที่ช่องแคบ
 */
export function readinessRoundLabel(round: number, variant: 'full' | 'short' = 'full'): string {
  if (round === 1) return variant === 'full' ? 'วัดก่อนฝึก' : 'ก่อนฝึก';
  if (round === 2) return variant === 'full' ? 'วัดก่อนสอบจริง' : 'ก่อนสอบ';
  return 'วัดซ้ำ';
}

interface ScorableQuestion {
  id: number;
  testTypeId: string;
  correctAnswer: string | null;
  explanation: string | null;
  article?: unknown;
}

export interface ReadinessPartScore {
  testTypeId: string;
  correct: number;
  total: number;
}

/** ให้คะแนนชุดวัด: รวม + แยกพาร์ท (ข้อที่ไม่ตอบนับผิด) */
export function scoreReadiness<Q extends ScorableQuestion>(
  questions: Q[],
  answers: Record<string, string>,
) {
  const toAnswers = (qs: Q[]) =>
    qs.flatMap((q) => (answers[q.id] ? [{ questionId: q.id, selectedAnswer: answers[q.id] }] : []));
  const overall = calculateScore(toAnswers(questions), questions);
  const parts: ReadinessPartScore[] = READINESS_PART_ORDER.flatMap((part) => {
    const qs = questions.filter((q) => q.testTypeId === part);
    if (qs.length === 0) return [];
    const s = calculateScore(toAnswers(qs), qs);
    return [{ testTypeId: part, correct: s.correctCount, total: s.totalQuestions }];
  });
  // ปัดเป็นจำนวนเต็มก่อนตัดโซน — ตัวเลขที่ผู้ใช้เห็นกับป้ายโซนต้องตรงกันเสมอ (เช่น 65.9 → 66 = ถึง A2)
  const percentage = Math.round(overall.score);
  return {
    rawPercentage: overall.score,
    results: overall.results,
    correct: overall.correctCount,
    total: overall.totalQuestions,
    percentage,
    zone: getReadinessZone(percentage),
    parts,
  };
}

/** ข้อที่อยู่ในชุดวัด (ทั้งสองฟอร์ม) — ห้ามลบ และควรเตือนก่อนแก้ เพราะเส้นตัดคำนวณจากข้อชุดนี้ */
const READINESS_QUESTION_IDS = new Set([...READINESS_FORMS.A, ...READINESS_FORMS.B]);

/** คืนชื่อฟอร์มที่ใช้ข้อนี้ (A/B) หรือ null ถ้าไม่อยู่ในชุดวัด */
export function readinessFormOf(questionId: number): ReadinessForm | null {
  if (!READINESS_QUESTION_IDS.has(questionId)) return null;
  return READINESS_FORMS.A.includes(questionId) ? 'A' : 'B';
}
