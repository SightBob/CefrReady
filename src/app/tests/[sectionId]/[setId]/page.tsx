'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useRouter, useParams, usePathname, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { BookOpen, Headphones, Layers, PenTool } from 'lucide-react';
import ConfirmModal from '@/components/ConfirmModal';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { toast } from 'sonner';
import { ApiError, apiFetch } from '@/lib/api-fetch';
import { createLatestRequestGuard, isAbortError } from '@/lib/latest-request';
import { MAX_TAP_REASON_LENGTH, tapAiFeedbackSchema, type TapReasonResult } from '@/lib/tap-ai';

import type { QuestionResult, Option, Blank } from '@/types/test';
import { usePostHog } from '@/lib/posthog';
import { estimateCefrLevel } from '@/lib/cefr-estimator';
import {
  buildTestSubmissionAnswers,
  countTestSetItems,
  createQuestionChoiceOptions,
  expandTestSetSlots,
  getChoiceOptionText,
  getDisplayedChoiceAnswer,
  getOriginalChoiceAnswer,
  getOriginalTapChoiceAnswer,
  shuffleTapExerciseChoices,
  type ShuffledChoiceOption,
  type TapChoiceKey,
  type TestSetSlot,
  type TapExerciseData,
  type TapExerciseItem,
} from '@/lib/test-set-slots';
import type { PublicTapExerciseData } from '@/lib/test-set-slots';
import dynamic from 'next/dynamic';
import TestExplainOverlay, { type TestExplainContent } from '@/components/TestExplainOverlay';
import { buildTopicRuns, firstSlotIndexForTopic, topicRunForSlot } from '@/lib/test-set-topics';
import {
  wasSetExplainRead,
  clearSetExplainRead,
} from '@/lib/test-explain-read';
import { topicsWithExplain } from '@/lib/set-intro';
import {
  loadTestProgress,
  loadTestProgressState,
  loadChoiceSeed,
  ensureChoiceSeed,
  rotateChoiceSeed,
  adoptChoiceSeed,
  saveTestProgress,
  saveTestProgressState,
  clearBlankAnswers,
  clearTestProgress,
  loadBlankAnswers,
  loadFinishedTest,
  saveFinishedTest,
  clearFinishedTest,
} from '@/lib/test-progress';
import { fetchTestDraft, createTestDraftPusher, clearTestDraft } from '@/lib/test-draft-sync';
import {
  attemptKeyStorageKey,
  getOrCreateAttemptKey,
} from '@/lib/ai-tutor/attempt-key';
import { endAiTutorAttempt } from '@/lib/ai-tutor/end-attempt';
import { useEndAiTutorAttempt } from '@/lib/ai-tutor/use-end-attempt';
import { groupTapReasonsByQuestion } from '@/lib/tap-reason-rewards';

const TestLayout = dynamic(() => import('@/components/TestLayout'), {
  loading: () => (
    <div className="min-h-[100dvh] bg-white">
      <div className="bg-white border-b border-slate-200 h-14" />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="bg-white rounded-2xl border border-slate-100 p-6 md:p-8 animate-pulse" style={{ minHeight: '500px' }} />
      </div>
    </div>
  ),
});

const ListeningAudioPlayer = dynamic(() => import('@/components/ListeningAudioPlayer'), {
  ssr: false,
  loading: () => <div className="animate-pulse bg-white rounded-2xl border border-slate-100 p-6 md:p-8" style={{ minHeight: '400px' }} />,
});
const TestResults = dynamic(() => import('@/components/TestResults'), {
  ssr: false,
  loading: () => <div className="animate-pulse bg-white rounded-2xl border border-slate-100 shadow-lg" style={{ minHeight: '400px' }} />,
});
const FocusFormQuestionCard = dynamic(() => import('@/components/FocusFormQuestionCard'));
const FormMeaningQuiz = dynamic(() => import('@/components/FormMeaningQuiz'));
const TestTapSelectCard = dynamic(() => import('@/components/TestTapSelectCard'));

const SECTION_HEADER: Record<string, { icon: React.ElementType; color: string }> = {
  'focus-form': { icon: PenTool, color: 'from-blue-500 to-cyan-500' },
  'focus-meaning': { icon: BookOpen, color: 'from-emerald-500 to-teal-500' },
  'form-meaning': { icon: Layers, color: 'from-purple-500 to-pink-500' },
  'listening': { icon: Headphones, color: 'from-orange-500 to-amber-500' },
};

// ─── Types ──────────────────────────────────────────────────────────────────

interface RawQuestion {
  id: number;
  testTypeId: string;
  questionText: string;
  optionA?: string | null;
  optionB?: string | null;
  optionC?: string | null;
  optionD?: string | null;
  correctAnswer?: string | null;
  explanation?: string | null;
  conversation?: { speaker: string; text: string }[] | null;
  audioUrl?: string | null;
  transcript?: string | null;
  article?: { title: string; text: string; blanks: Blank[] } | null;
  tapExercise?: TapExerciseData | PublicTapExerciseData | null;
  cefrLevel: string;
  difficulty?: string | null;
  grammarTopic?: string | null;
  orderIndex: number;
}

/** ผลตรวจคำตอบหนึ่ง slot — เฉลยมาจาก POST /api/tests/check-answer ตอนผู้เรียนกดตรวจ */
type AnswerCheck = {
  isCorrect: boolean;
  /** ป้ายเฉลยแบบต้นฉบับ (A/B/C/D) หรือ null ถ้าเป็นช่องกรอกคำ */
  correctKey: string | null;
  /** ข้อความเฉลยสำหรับช่องกรอกคำ */
  correctText: string | null;
  explanation: string | null;
  /**
   * หลักฐานว่าผู้เรียนกด "ตรวจคำตอบ" ของข้อนี้แล้ว (มีเฉพาะผู้ที่ผ่าน feature flag
   * AI Tutor) — ส่งตามไปกับ POST /api/ai-tutor เพื่อยืนยันว่าถามเกี่ยวกับข้อที่ตอบแล้ว
   */
  answerProof?: string | null;
  /**
   * ระบบ AI Tutor พร้อมให้ถามหรือไม่
   * - ไม่มีฟิลด์นี้ = ฟีเจอร์ปิดทั้งระบบ
   * - false = ระบบยังตั้งค่าไม่ครบ (เช่น ไม่ได้ตั้ง AI_TUTOR_PROOF_SECRET) → ต้องบอกผู้เรียนว่าเป็นปัญหาระบบ
   *   ไม่ใช่โทษว่า "ยังไม่ได้กดตรวจคำตอบ"
   */
  aiTutorReady?: boolean | null;
};

/** คืนคีย์คำตอบถูกจากเฉลยที่ติดมากับ payload (ไม่มีในข้อมูลชนิด Public ที่ถูกถอดเฉลย) */
function tapCorrectChoice(
  item: TapExerciseItem | Omit<TapExerciseItem, 'correct'> | undefined,
): TapChoiceKey | null {
  if (!item || !('correct' in item)) return null;
  return item.correct === 0 ? 'A' : item.correct === 1 ? 'B' : null;
}

interface SetData {
  id: number;
  sectionId: string;
  name: string;
  description: string | null;
  duration: number | null;
  questions: RawQuestion[];
}

// ─── Loading Spinner ─────────────────────────────────────────────────────────

function Spinner() {
  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100">
      <LoadingSpinner text="กำลังโหลดข้อสอบ..." />
    </div>
  );
}


// ─── Main Quiz Page ──────────────────────────────────────────────────────────

export default function SetQuizPage() {
  const router = useRouter();
  const params = useParams<{ sectionId: string; setId: string }>();
  const { status } = useSession();

  const sectionId = params.sectionId;
  const setId = parseInt(params.setId);

  // โหมดพรีวิวของแอดมิน (?preview=1): ดูหน้าสอบจริงพร้อมเนื้อหา explain ที่ยังไม่เผยแพร่
  // — ตัว API เป็นคนตรวจสิทธิ์ผู้ดูแลจริง ๆ ฝั่งนี้เป็นแค่การส่งธงกับแบนเนอร์
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const previewMode = searchParams.get('preview') === '1';
  const previewNotice = previewMode
    ? 'โหมดพรีวิวสำหรับแอดมิน — เห็นเนื้อหาที่ยังไม่เผยแพร่ (ฉบับร่าง/รอตรวจสอบ/ปิดชั่วคราว) ทั้งหน้าอธิบายและกิจกรรม Tap & Select แต่ผู้เรียนยังไม่เห็น'
    : undefined;
  /** เรื่องที่แอดมินขอเปิดตรง ๆ (?topic=…) — ใช้เฉพาะโหมดพรีวิว */
  const previewTopic = previewMode ? searchParams.get('topic') : null;

  /**
   * AI Tutor (Figma 580:27829) — ธงฝั่งเซิร์ฟเวอร์: เซิร์ฟเวอร์เช็ค master switch
   * + สิทธิ์ users.ai_tutor_access + rollout แล้วส่ง boolean มาให้ทางช่องทางเดียว
   * /api/tests/ai-tutor-access ไปเอาจาก query string ไม่ได้ และตัดสินใจที่เซิร์ฟเวอร์
   * (ไม่ใช่ธง env แบบ client โดยเดียว)
   */
  const [aiTutorEnabled, setAiTutorEnabled] = useState(false);
  /**
   * รหัสรอบการทำข้อสอบของ AI Tutor — สร้างใหม่เมื่อเริ่มรอบใหม่ (ทำซ้ำ/ส่งแล้ว)
   * เก็บใน sessionStorage ผูกกับชุดข้อสอบ → รีเฟรชในรอบเดิมยังเห็นบทสนทนาเดิม
   */
  const [attemptKey, setAttemptKey] = useState<string | null>(null);

  const [setData, setSetData] = useState<SetData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [maintenanceBlocked, setMaintenanceBlocked] = useState(false);

  // Gate: พาร์ทนี้ถูก admin ปิดปรับปรุง → หน้าแจ้งเฉพาะพาร์ท (เช่น เข้าทาง URL ตรง)
  useEffect(() => {
    apiFetch('/api/tests-maintenance')
      .then((res) => res.json())
      .then((data: { sections?: Record<string, boolean> } | null) => {
        if (data?.sections?.[sectionId]) {
          setMaintenanceBlocked(true);
          router.replace(`/tests/${sectionId}/maintenance`);
        }
      })
      .catch(() => undefined); // fail-open
  }, [router, sectionId]);

  // Standard quiz state (MCQ types)
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [tapReasons, setTapReasons] = useState<Record<string, string>>({});
  const [tapReasonResults, setTapReasonResults] = useState<Record<string, TapReasonResult>>({});
  const [tapReasonErrors, setTapReasonErrors] = useState<Record<string, string>>({});
  const [tapChecking, setTapChecking] = useState<Record<string, boolean>>({});
  const tapRequestVersions = useRef<Record<string, number>>({});
  const [answers, setAnswers] = useState<(string | null)[]>([]);
  const [scoredTotal, setScoredTotal] = useState<number | null>(null);
  const [results, setResults] = useState<QuestionResult[]>([]);
  const [isFinished, setIsFinished] = useState(false);
  const [score, setScore] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [unansweredCount, setUnansweredCount] = useState(0);
  const [testStartedAt, setTestStartedAt] = useState(() => new Date().toISOString());
  const [formMeaningTotalBlanks, setFormMeaningTotalBlanks] = useState(0);
  const [attemptId, setAttemptId] = useState<number | null>(null);
  const [testExplain, setTestExplain] = useState<import('@/components/TestExplainOverlay').TestExplainContent | null>(null);
  const [showTestExplain, setShowTestExplain] = useState(false);
  const explainCache = useRef(new Map<string, TestExplainContent | null>());
  const explainRequestId = useRef(0);
  // กัน response ของชุดเก่าทับ state ของชุดใหม่ตอนสลับชุดเร็ว ๆ
  const setRequestGuard = useRef(createLatestRequestGuard()).current;

  // เนื้อหา explain ของทุกเรื่องที่ผูกกับชุดนี้ (คีย์ตาม grammarTopic) — ชุดที่รวม
  // หลายเรื่องไว้จะเด้ง intro+explain ของเรื่องนั้นตอนขึ้นเรื่องใหม่
  const [topicExplains, setTopicExplains] = useState<Record<string, TestExplainContent>>({});
  const [explainsLoaded, setExplainsLoaded] = useState(false);

  // Listening state: track per-question whether audio has finished playing
  const [audioPlayedMap, setAudioPlayedMap] = useState<Record<number, boolean>>({});

  // ANSWER HIDING: เฉลยมาจาก POST /api/tests/check-answer ตอนผู้เรียนกด "ตรวจคำตอบ"
  // เท่านั้น payload ของชุดไม่มีเฉลยติดมา (Tap ใช้ tapReasonResults เป็นตัวบอกว่าตรวจแล้ว)
  const [checkedSlots, setCheckedSlots] = useState<Record<number, AnswerCheck>>({});
  const [checkingSlot, setCheckingSlot] = useState<Record<number, boolean>>({});
  const [checkErrors, setCheckErrors] = useState<Record<number, string>>({});

  // Set selector dropdown
  const [availableSets, setAvailableSets] = useState<{ id: number; name: string; description?: string | null }[]>([]);
  const mainSlots = useMemo(() => setData ? expandTestSetSlots(setData.questions) : [], [setData]);
  /** ช่วงเรื่องตามลำดับข้อสอบ — จุดที่ผู้เรียนจะเจอหน้า intro ของเรื่องใหม่ */
  const topicRuns = useMemo(() => (setData ? buildTopicRuns(setData.questions, mainSlots) : []), [setData, mainSlots]);
  // โหมดพรีวิวของแอดมิน: กระโดดไปข้อแรกของเรื่องที่ขอมา (?topic=…) เพื่อดูว่าเนื้อหาที่
  // ยังไม่เผยแพร่จะโผล่ตอนทำข้อสอบอย่างไร — ไม่แตะพฤติกรรมการสอบปกติ (ไม่มี topic = ไม่ขยับ)
  const previewJumped = useRef(false);
  useEffect(() => {
    if (!previewTopic || previewJumped.current || !setData) return;
    const slotIndex = firstSlotIndexForTopic(topicRuns, previewTopic);
    previewJumped.current = true;
    if (slotIndex === null || slotIndex <= 0 || slotIndex >= mainSlots.length) return;
    setCurrentQuestion(slotIndex);
  }, [previewTopic, setData, topicRuns, mainSlots.length]);

  // ลำดับตัวเลือกสลับด้วย seed ที่คงเดิมตลอดรอบ (เก็บใน sessionStorage ต่อชุด)
  // — เดิม seed อิงเวลาที่โหลดหน้า ทำให้ refresh แล้วลำดับเปลี่ยน คำตอบที่จำไว้
  // (เก็บเป็นป้ายบนจอ เช่น "C") ชี้ไปคนละตัวเลือก → ตอบถูกกลับขึ้นว่าผิด
  const [choiceShuffleSeed, setChoiceShuffleSeed] = useState('');
  useEffect(() => {
    setChoiceShuffleSeed(ensureChoiceSeed(sectionId, setId));
  }, [sectionId, setId]);
  const mainSlot = mainSlots[currentQuestion];
  const explainQuestionIndex = (mainSlot?.questionIndex ?? currentQuestion);
  const explainTopic = setData?.questions[explainQuestionIndex]?.grammarTopic?.trim() ?? '';

  useEffect(() => {
    if (status !== 'authenticated') return;
    apiFetch(`/api/test-sets?sectionId=${sectionId}`)
      .then(r => r.json())
      .then(d => { if (d.success) setAvailableSets(d.data); })
      .catch(() => {});
  }, [status, sectionId]);

  useEffect(() => {
    const requestId = ++explainRequestId.current;
    if (!explainTopic) {
      setTestExplain(null);
      setShowTestExplain(false);
      return;
    }
    const cached = explainCache.current.get(explainTopic);
    if (cached !== undefined) {
      setTestExplain(cached);
      return;
    }
    setTestExplain(null);
    apiFetch(`/api/test-explains/lookup?topic=${encodeURIComponent(explainTopic)}&setId=${setId}${previewMode ? '&preview=1' : ''}`, { cache: 'no-store' })
      .then((response) => response.json())
      .then((payload) => {
        if (requestId !== explainRequestId.current) return;
        const result = payload?.success && payload.data ? payload.data as import('@/components/TestExplainOverlay').TestExplainContent : null;
        explainCache.current.set(explainTopic, result);
        setTestExplain(result);
        // ไม่เปิดอัตโนมัติ — ผู้เรียนต้องกดปุ่ม “โหมดทบทวน” เองจึงจะเห็นเนื้อหาอธิบาย
        // (payload.auto จึงไม่ถูกใช้แล้ว แต่ API ยังส่งกลับมาไว้เผื่อหน้าอื่น)
      })
      .catch(() => {
        if (requestId === explainRequestId.current) setTestExplain(null);
      });
  }, [explainTopic, setId, previewMode]);

  // ─── ตำแหน่งข้อที่ค้างอยู่ (ผู้ใช้กำหนด 2026-10-25) ──────────────────
  // "รีเฟรชหน้าไหนก็ให้อยู่ตรงหน้านั้น" — จำข้อล่าสุดไว้ใน sessionStorage แล้ว
  // กลับมาเริ่มที่ข้อเดิม (เช่น ทำข้อ 2 อยู่ → refresh → ข้อ 2)
  const progressKey = `${sectionId}-${setId}`;
  /** ข้อที่ควรกลับมาเริ่มทำ: ถ้าข้อที่จำไว้ตรวจไปแล้ว เลื่อนไปข้อแรกที่ยังไม่ได้ตรวจ
      (กันจบชุดแล้วกลับมาเจอข้อเก่าที่เฉลยอยู่) — ตรวจครบทั้งชุดให้อยู่ข้อเดิมเพื่อรีวิว/กดส่ง */
  const firstUncheckedIndex = (index: number, checked: Record<number, unknown>, totalItems: number): number => {
    if (index >= totalItems || !(index in checked)) return index;
    for (let i = 0; i < totalItems; i += 1) {
      if (!(i in checked)) return i;
    }
    return index;
  };
  /** ชุดที่ state ปัจจุบันเป็นของ — กันค่าของชุดเก่าไปเขียนทับคีย์ของชุดใหม่ */
  const progressScope = useRef<string | null>(null);
  /** มีความคืบหน้าอยู่แล้วหรือยัง — true = เคยเริ่มชุดนี้ (รวมการ refresh) */
  const hasProgress = useRef(false);

  useEffect(() => {
    if (isNaN(setId)) return;
    // โหมดพรีวิว (?topic=…) เลือกข้อเอง — ห้ามค่าที่จำไว้ทับ
    if (previewTopic) {
      progressScope.current = progressKey;
      hasProgress.current = false;
      return;
    }
    const saved = loadTestProgress(sectionId, setId);
    progressScope.current = progressKey;
    hasProgress.current = saved !== null;
    setCurrentQuestion(saved ?? 0);
  }, [progressKey, sectionId, setId, previewTopic]);

  useEffect(() => {
    if (progressScope.current !== progressKey) return;
    saveTestProgress(sectionId, setId, currentQuestion);
  }, [currentQuestion, progressKey, sectionId, setId]);

  // คำตอบ + สถานะเฉลยก็ต้องรอด refresh ด้วย — เดิมเก็บแค่ตำแหน่งข้อ ทำให้กลับมาแล้ว
  // ตัวนับเป็น 0 และปุ่มเลขข้อขึ้น "ยังไม่ได้ตอบ" ทั้งที่ตอบไปแล้ว
  // รอให้โหลดชุดเสร็จก่อน (answers ว่าง = ยังไม่พร้อม) ไม่งั้นอาร์เรย์ว่างจะทับของเดิม
  useEffect(() => {
    if (previewMode || isNaN(setId)) return;
    if (!setData || answers.length === 0) return;
    if (progressScope.current !== progressKey) return;
    saveTestProgressState(sectionId, setId, {
      index: currentQuestion,
      answers,
      checked: checkedSlots,
    });
  }, [answers, checkedSlots, currentQuestion, previewMode, setId, sectionId, setData, progressKey]);

  // ─── ผลสอบที่ส่งแล้ว (2026-11-19) ────────────────────────────────────
  // หน้าผลอยู่แค่ในหน่วยความจำ → refresh หลังส่งแล้วได้หน้า "กำลังสอบ" ที่ตอบครบ
  // และกด "ส่งคำตอบ" ซ้ำได้ (สร้าง attempt ใหม่) จึงจำผลไว้ในแท็บเดียวกับความคืบหน้า
  useEffect(() => {
    if (previewMode || isNaN(setId)) return;
    const saved = loadFinishedTest(sectionId, setId);
    if (!saved) return;
    setScore(saved.score);
    setScoredTotal(saved.total);
    setFormMeaningTotalBlanks(saved.total);
    setResults(saved.results);
    setAttemptId(saved.attemptId);
    setIsFinished(true);
  }, [sectionId, setId, previewMode]);

  useEffect(() => {
    if (!isFinished || previewMode || isNaN(setId)) return;
    saveFinishedTest(sectionId, setId, {
      score,
      total: scoredTotal ?? formMeaningTotalBlanks,
      attemptId,
      results,
    });
  }, [isFinished, score, scoredTotal, formMeaningTotalBlanks, attemptId, results, sectionId, setId, previewMode]);

  // ─── Draft ในฐานข้อมูล ────────────────────────────────────────────────
  // sessionStorage ผูกกับแท็บ → เปิดแท็บใหม่/เปลี่ยนเครื่องแล้วความคืบหน้าหาย
  // จึง sync ขึ้น DB ด้วย: อ่านกลับเมื่อแท็บนี้ว่าง และ push แบบ debounce ขณะทำ
  const draftPusher = useRef<ReturnType<typeof createTestDraftPusher> | null>(null);
  const draftRequested = useRef(false);
  const [draftHydrated, setDraftHydrated] = useState(false);

  useEffect(() => {
    if (previewMode || isNaN(setId)) return;
    draftPusher.current = createTestDraftPusher(sectionId, setId);
    return () => {
      draftPusher.current?.dispose();
      draftPusher.current = null;
    };
  }, [previewMode, sectionId, setId]);

  // draft sync ตอนออกจากหน้า: pusher มี debounce 5 วิ — ถ้าผู้เรียนปิดแท็บ/สลับแอป
  // ก่อนครบกำหนด คำตอบจะไม่ถึงเซิร์ฟเวอร์ (sessionStorage ของแท็บนั้นก็หายไปด้วย)
  // ฟังทั้ง pagehide และ visibilitychange เพราะบนมือถือ pagehide ไม่ค่อยทำงาน
  //
  // แยกจาก listener ของ analytics ที่ page.tsx (pagehide → test_abandoned) โดยเจตนา:
  // อันนั้นยิง event อันนี้ sync draft — รวมกันจะทำให้ปิด analytics ไม่ได้โดยไม่กระทบ draft
  // flushNow() ปลอดภัยเมื่อไม่มีอะไรค้าง: cancel()/dispose() ตั้ง disposed=true ไว้แล้ว
  // และ flush() เซ็ต pending=null ก่อนส่ง → visibilitychange ต่อด้วย pagehide ไม่ยิงซ้ำ
  useEffect(() => {
    if (previewMode || isNaN(setId)) return;
    const flushDraft = () => {
      draftPusher.current?.flushNow();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushDraft();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushDraft);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushDraft);
    };
  }, [previewMode, setId]);

  useEffect(() => {
    if (previewMode || isNaN(setId) || !setData || draftRequested.current) return;
    if (progressScope.current !== progressKey) return;
    draftRequested.current = true;
    // แท็บนี้มีคำตอบค้างจริงอยู่แล้ว → ใช้ของแท็บนี้ ไม่ต้องรอเซิร์ฟเวอร์ (กันของเก่าทับ)
    // หมายเหตุ: index 0 + ไม่มีคำตอบ = แค่ marker จากการเข้าชุดครั้งแรก (เด้งผ่าน /explain)
    // ไม่ถือว่าเป็นความคืบหน้า จึงยังต้องดึง draft จากฐานข้อมูล
    const localState = loadTestProgressState(sectionId, setId);
    const hasLocalWork = localState !== null
      && (localState.index > 0 || localState.answers.some((value) => value !== null));
    if (hasLocalWork) {
      setDraftHydrated(true);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const draft = await fetchTestDraft(sectionId, setId);
        if (cancelled || !draft) return;
        const totalItems = countTestSetItems(setData.questions);
        if (draft.index === 0 && draft.answers.every((value) => value === null)) return;
        // คำตอบถูกเก็บเป็น "ป้ายบนจอ" (A/B/C/D หลังสลับ) จึงต้องยอมรับ seed ที่ draft
        // บันทึกไว้ "ก่อน" คืนคำตอบ ไม่งั้นแท็บใหม่/เครื่องอื่น (sessionStorage ว่าง)
        // จะสร้างลำดับตัวเลือกใหม่แล้วคำตอบเดิมชี้ไปคนละข้อ → ตรวจ/ส่งได้คะแนนผิด
        const draftSeed = typeof draft.choiceSeed === 'string' && draft.choiceSeed.trim()
          ? draft.choiceSeed
          : null;
        if (draftSeed) {
          setChoiceShuffleSeed(adoptChoiceSeed(sectionId, setId, draftSeed));
        }
        const restoredAnswers: (string | null)[] = Array(totalItems).fill(null);
        // draft รุ่นเก่าที่ไม่มี seed = ลำดับตัวเลือกคนละชุด → คืนแค่ตำแหน่งข้อ
        if (draftSeed) {
          draft.answers.forEach((value, arrayIndex) => {
            if (arrayIndex < restoredAnswers.length && value !== null) restoredAnswers[arrayIndex] = value;
          });
        }
        setAnswers(restoredAnswers);
        setCheckedSlots(draftSeed ? draft.checked : {});
        const resumeIndex = firstUncheckedIndex(draft.index, draftSeed ? draft.checked : {}, totalItems);
        setSelectedAnswer(restoredAnswers[resumeIndex] ?? null);
        setCurrentQuestion(resumeIndex < totalItems ? resumeIndex : Math.max(0, totalItems - 1));
        hasProgress.current = true;
      } finally {
        if (!cancelled) setDraftHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [previewMode, setId, setData, sectionId, progressKey]);

  // push ขึ้นเซิร์ฟเวอร์หลังบันทึกในเครื่อง (debounce 5 วิ + flush ตอนออกจากหน้า)
  useEffect(() => {
    if (!draftHydrated) return;
    // ส่งข้อสอบแล้ว = จบรอบ ห้าม push draft ใหม่กลับไป
    if (isFinished) return;
    if (previewMode || isNaN(setId) || !setData || answers.length === 0) return;
    if (progressScope.current !== progressKey) return;
    // สถานะว่าง (ข้อ 0 ไม่มีคำตอบ ไม่มีเฉลย) ไม่ต้อง push — กันแท็บใหม่ลบ draft เดิมทิ้ง
    if (currentQuestion === 0 && Object.keys(checkedSlots).length === 0
      && answers.every((value) => value === null)) return;
    draftPusher.current?.push(
      { index: currentQuestion, answers, checked: checkedSlots },
      loadChoiceSeed(sectionId, setId),
    );
  }, [draftHydrated, isFinished, answers, checkedSlots, currentQuestion, previewMode, setId, sectionId, setData, progressKey]);

  // ข้อที่จำไว้ยาวเกินจำนวนข้อจริง (เนื้อหาชุดถูกแก้) → ถอยมาข้อสุดท้าย
  useEffect(() => {
    if (!setData || mainSlots.length === 0) return;
    setCurrentQuestion((index) => (index < mainSlots.length ? index : mainSlots.length - 1));
  }, [setData, mainSlots.length]);

  // เข้าชุดครั้งแรก (ยังไม่มีความคืบหน้าในเครื่อง) = ยังไม่ได้อ่านเนื้อหาอธิบายของชุด
  // → **พาไปหน้า /explain ของชุดนั้นเลย** (ไม่ใช่ overlay ทับหน้าสอบ และไม่ใช่คิว
  // ทีละเรื่องที่ปิดอันหนึ่งแล้วขึ้นอันถัดไป)
  // การ **refresh** ไม่เด้งแล้ว เพราะความคืบหน้าถูกบันทึกไว้ → อยู่ข้อเดิมเสมอ
  // เรื่องถัด ๆ ไปก็ไม่เด้งเอง — เปิดซ้ำได้ทุกเรื่องผ่านปุ่ม "โหมดทบทวน"
  useEffect(() => {
    if (!setData || !explainsLoaded) return;
    // โหมดพรีวิวของแอดมินต้องเห็นหน้าสอบจริง — ห้ามเด้งออก
    if (previewMode) return;
    // รอให้รู้ก่อนว่ามี draft ในฐานข้อมูลไหม — ถ้ามีคือ "ทำค้างไว้" ไม่ต้องเด้งไป /explain
    if (!draftHydrated) return;
    if (hasProgress.current) return;
    const topics = topicsWithExplain(topicRuns, topicExplains);
    if (topics.length === 0) return;
    if (wasSetExplainRead(sectionId, setId)) {
      // เพิ่งอ่านจากหน้า /explain แล้ว — อยู่หน้าสอบต่อ ไม่เด้งกลับ
      clearSetExplainRead(sectionId, setId);
      saveTestProgress(sectionId, setId, 0);
      return;
    }
    // เก็บตำแหน่งไม่ได้ = กลับมาจาก /explain จะเด้งซ้ำไม่จบ → ไม่เด้ง (กันลูป)
    if (!saveTestProgress(sectionId, setId, 0)) return;
    router.replace(`/tests/${sectionId}/${setId}/explain`);
  }, [explainsLoaded, setData, topicExplains, topicRuns, sectionId, setId, router, previewMode, draftHydrated]);

  // หน้าผลสอบยังอยู่ route เดียวกับหน้าทำข้อสอบ → metadata ของ layout ยังบอก "(กำลังสอบ)"
  // เปลี่ยน title เองเมื่อผู้เรียนส่งคำตอบแล้ว และคืนค่าเดิมเมื่อออกจากหน้า
  useEffect(() => {
    if (!isFinished) return;
    const previousTitle = document.title;
    document.title = setData?.name ? `${setData.name} — ผลการสอบ` : 'ผลการสอบ';
    return () => {
      document.title = previousTitle;
    };
  }, [isFinished, setData?.name]);

  useEffect(() => {
    if (!showTestExplain) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowTestExplain(false);
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [showTestExplain]);

  const setSelectorProps = {
    availableSets,
    currentSetId: setId,
  };

  // PostHog tracking
  const posthog = usePostHog();
  const testStartedAtRef = useRef<number>(0);
  // ข้อที่ผู้เรียนเปิดเห็นแล้วในรอบนี้ — กัน question_viewed ยิงซ้ำเมื่อย้อนกลับมาข้อเดิม
  const viewedSlotsRef = useRef<Set<string>>(new Set());
  // Marks when the learner arrived on the current question — used by
  // `question_answered` so we can see which questions people stare at (or rush).
  const questionEnteredAtRef = useRef<number>(Date.now());
  useEffect(() => {
    questionEnteredAtRef.current = Date.now();
  }, [currentQuestion]);

  // ── Analytics state ────────────────────────────────────────────────
  // attempt_key = รหัสรอบของชุดนี้ (ตัวเดียวกับที่ AI Tutor ใช้) → ใช้เป็นกุญแจ
  // ให้ event ของรอบเดียวกัน join กันได้ และ dedupe test_started ไม่ให้นับซ้ำ
  // เมื่อผู้ใช้ refresh หน้าเดิม (เดิม 1,836 starts / 722 submits = เพี้ยน)
  const attemptKeyForAnalytics = useCallback(
    () => attemptKey || getOrCreateAttemptKey(attemptKeyStorageKey(sectionId, setId)),
    [attemptKey, sectionId, setId],
  );
  // ส่งข้อสอบสำเร็จแล้วหรือยัง — ใช้ตัดสินว่า leaving = "ทำไม่จบ" หรือ "จบแล้ว"
  const submittedRef = useRef(false);
  // กันยิง test_abandoned ซ้ำ (pagehide + unmount เกิดพร้อมกันได้)
  const abandonSentRef = useRef(false);
  // ค่าล่าสุดสำหรับอ่านตอน unmount โดยไม่ต้องผูก dependency ใหม่ทุกข้อ
  const answersRef = useRef<(string | null)[]>([]);
  answersRef.current = answers;
  const currentQuestionRef = useRef(0);
  currentQuestionRef.current = currentQuestion;
  // จำนวนครั้งที่กดเล่นเสียงต่อข้อ — play_index ใช้ดูว่าต้องฟังซ้ำกี่ครั้ง
  const audioPlaysRef = useRef<Record<number, number>>({});

  // ปุ่ม "โหมดทบทวน" — ใช้ร่วมกันทุก skill (Form & Meaning / Tap & Select /
  // Listening / Focus on Meaning / Focus on Form) แล้ว capture ก่อนเปิด overlay
  const openReviewMode = useCallback(() => {
    // โหมด preview ของแอดมินเปิดหน้าจอเดียวกันนี้ — ไม่ใช่การใช้งานของผู้เรียน
    // ถ้านับรวมจะทำให้ตัวเลข review_mode_opened เพี้ยน
    if (!previewMode) {
      posthog?.capture('review_mode_opened', {
        section_id: sectionId,
        test_set_id: setId,
        attempt_key: attemptKeyForAnalytics(),
      });
    }
    setShowTestExplain(true);
  }, [posthog, sectionId, setId, previewMode, attemptKeyForAnalytics]);

  const fetchSet = useCallback(async () => {
    // สลับชุดเร็ว ๆ response ของชุดเก่าจะกลับมาทีหลังแล้วทับของชุดใหม่
    const { signal, isCurrent } = setRequestGuard.begin();
    try {
      // เนื้อหา explain รายเรื่องโหลดคู่กับตัวชุดไปเลย เพื่อให้รู้ก่อนข้อแรกว่ามีเรื่อง
      // อะไรให้เด้ง — ถ้าโหลดไม่ได้ก็เข้าสอบต่อได้ (แค่ไม่มีหน้า intro ของเรื่อง)
      const [res, explainsRes] = await Promise.all([
        apiFetch(`/api/test-sets/${setId}${previewMode ? '?preview=1' : ''}`, { signal }),
        apiFetch(`/api/test-sets/${setId}/explains${previewMode ? '?preview=1' : ''}`, { signal }).catch(() => null),
      ]);
      const data = await res.json();
      // รอบนี้ถูกยกเลิกไปแล้ว (มีการสลับชุดหรือ unmount) — ห้ามแตะ state
      if (!isCurrent()) return;
      try {
        const explainsData = explainsRes ? await explainsRes.json() : null;
        setTopicExplains(explainsData?.success && explainsData.data ? explainsData.data : {});
      } catch {
        setTopicExplains({});
      }
      if (data.success) {
        // Keep the authored test-set order so teaching groups remain inserted
        // between the intended exam questions.
        const finalQuestions: RawQuestion[] = data.data.questions;
        setSetData({ ...data.data, questions: finalQuestions });
        // คืนคำตอบ/สถานะเฉลยที่ค้างไว้ของชุดนี้ (refresh แล้วต้องไม่กลับไปเริ่มใหม่ทั้งชุด)
        // โหมดพรีวิวของแอดมินไม่ใช้ค่าที่จำไว้ — เนื้อหาอาจต่างจากรอบของผู้เรียน
        // ลำดับตัวเลือกของรอบที่บันทึกไว้ — ต้องรู้ก่อนคืนคำตอบ (ดู loadChoiceSeed)
        const seedExisted = loadChoiceSeed(sectionId, setId) !== null;
        setChoiceShuffleSeed(ensureChoiceSeed(sectionId, setId));
        const totalItems = countTestSetItems(finalQuestions);
        const restoredProgress = previewMode ? null : loadTestProgressState(sectionId, setId);
        // คำตอบ/เฉลยที่จำไว้ผูกกับลำดับตัวเลือกของรอบนั้น — ถ้าไม่มี seed ของรอบนั้น
        // (ข้อมูลจากโค้ดรุ่นก่อน) ลำดับที่เห็นตอนนี้เป็นคนละชุด จึงคืนแค่ตำแหน่งข้อ
        const restorable = restoredProgress !== null && seedExisted;
        const restoredAnswers: (string | null)[] = Array(totalItems).fill(null);
        if (restorable) {
          restoredProgress.answers.forEach((value, index) => {
            if (index < restoredAnswers.length && value !== null) restoredAnswers[index] = value;
          });
        }
        setAnswers(restoredAnswers);
        setCheckedSlots(restorable ? restoredProgress.checked : {});
        const resumeIndex = firstUncheckedIndex(
          restoredProgress?.index ?? 0,
          restorable ? restoredProgress.checked : {},
          totalItems,
        );
        setSelectedAnswer(restorable && restoredProgress ? restoredProgress.answers[resumeIndex] ?? null : null);
        if (restorable && restoredProgress && resumeIndex !== restoredProgress.index) {
          setCurrentQuestion(resumeIndex);
        }
      } else {
        setNotFound(true);
      }
    } catch (err) {
      // ถูกยกเลิกเองไม่ใช่ข้อผิดพลาด — ห้ามเด้งหน้า notFound
      if (isAbortError(err)) return;
      if (!isCurrent()) return;
      setNotFound(true);
    } finally {
      if (isCurrent()) {
        setExplainsLoaded(true);
        setLoading(false);
      }
    }
  }, [sectionId, setId, previewMode, setRequestGuard]);

  // ยกเลิก request ที่ค้างอยู่ตอนออกจากหน้า
  useEffect(() => () => setRequestGuard.abort(), [setRequestGuard]);

  useEffect(() => {
    if (status === 'unauthenticated') {
      // ไม่เตะออกเงียบ ๆ ไปหน้า /tests — ไปหน้า /login พร้อม callbackUrl
      // กลับมาที่ชุดข้อสอบที่ตั้งใจเข้าหลังล็อกอินเสร็จ
      router.push(`/login?callbackUrl=${encodeURIComponent(pathname)}`);
      return;
    }
    if (status === 'authenticated' && !isNaN(setId)) {
      fetchSet();
    }
  }, [status, setId, sectionId, pathname, router, fetchSet]);

  // AI Tutor flag — ถามเซิร์ฟเวอร์หลังล็อกอิน (fail-closed: ผิดพลาด = ไม่เห็น panel)
  useEffect(() => {
    if (status !== 'authenticated') return;
    apiFetch('/api/tests/ai-tutor-access')
      .then((res) => (res.ok ? res.json() : { enabled: false }))
      .then((data: { enabled?: boolean } | null) => setAiTutorEnabled(Boolean(data?.enabled)))
      .catch(() => undefined);
  }, [status]);

  // รหัสรอบการทำข้อสอบ (AI Tutor) — อ่านจาก sessionStorage ของชุดนี้
  useEffect(() => {
    setAttemptKey(getOrCreateAttemptKey(attemptKeyStorageKey(sectionId, setId)));
  }, [sectionId, setId]);

  /**
   * ออกจากการทำข้อสอบ (กด ✕ / ออกจากข้อสอบ / เปลี่ยนชุด / ปิดแท็บ) → รีเซ็ตประวัติการคุยกับ AI
   *
   * - หมุนรหัสรอบ → ครั้งหน้าที่กลับมาเข้าชุดเดิม แชท AI เริ่มใหม่ (ไม่เห็นบทสนทนาของรอบก่อน)
   * - เก็บถังบทสนทนาของรอบนี้บนเซิร์ฟเวอร์ (ไม่ลบ ไม่คืนโควตา)
   */
  useEndAiTutorAttempt({ sectionId, setId, attemptKey });

  // Track test_started when questions are loaded
  useEffect(() => {
    if (setData && posthog && testStartedAtRef.current === 0) {
      // หน้านี้แสดง "ผลสอบ" ที่กู้คืนจาก sessionStorage ไม่ใช่การเริ่มรอบใหม่
      // เดิมนับเป็น test_started → อัตราทำจนจบต่ำกว่าความจริง (form-meaning เสีย ~40%)
      // เช็กแบบ synchronous ก่อน เพราะ setIsFinished ใน effect ก่อนหน้ายังไม่ทัน re-render
      if (!previewMode && !isNaN(setId) && loadFinishedTest(sectionId, setId)) return;
      testStartedAtRef.current = Date.now();
      const attemptKeyValue = attemptKeyForAnalytics();
      // dedupe ต่อ "รอบการใช้งาน" ไม่ใช่ต่อแท็บ: sessionStorage แยกทุกแท็บ →
      // เปิดชุดเดิม 3 แท็บก็นับ 3 ครั้ง. session id ของ PostHog ใช้ร่วมทุกแท็บ
      // และเปลี่ยนเองเมื่อ idle 30 นาที จึงเป็นตัวแบ่งรอบที่ถูกต้อง
      const sessionId = posthog.get_session_id() || '';
      const markerKey = `cefr:posthog:test-started:${sectionId}-${setId}`;
      try {
        if (sessionId && window.localStorage.getItem(markerKey) === sessionId) return;
        if (sessionId) window.localStorage.setItem(markerKey, sessionId);
      } catch {
        // localStorage ใช้ไม่ได้ — ยอมนับซ้ำดีกว่าปล่อย event หาย
      }
      const levels = setData.questions.map(q => q.cefrLevel).filter(Boolean);
      const levelCounts: Record<string, number> = {};
      levels.forEach(l => { levelCounts[l] = (levelCounts[l] || 0) + 1; });
      const targetLevel = Object.entries(levelCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
      posthog.capture('test_started', {
        section_id: sectionId,
        test_set_id: setId,
        test_type: sectionId,
        target_level: targetLevel,
        attempt_key: attemptKeyValue,
        total_questions: mainSlots.length || setData.questions.length,
      });
    }
  }, [setData, posthog, sectionId, setId, attemptKeyForAnalytics, mainSlots.length, previewMode]);

  // test_abandoned — ออกจากหน้าโดยยังไม่ส่งข้อสอบ
  // ไม่มี event นี้ = มองไม่เห็นว่าคนหลุดตอนข้อไหน (เดิมรู้แค่ starts vs submits)
  // ค่าที่เปลี่ยนระหว่างรอบ (รหัสรอบ, จำนวนข้อ) อ่านผ่าน ref — ถ้าผูกเป็น dependency
  // cleanup ของ effect จะยิง "เลิกทำ" ทุกครั้งที่ค่าเปลี่ยน เช่นกด "ทำอีกครั้ง" (รหัสรอบใหม่)
  // เดิมได้ event ปลอม ~0 วินาที/ตอบ 0 ข้อ ตามด้วย test_started ทันที (~190 ครั้งใน 3 สัปดาห์)
  const abandonContextRef = useRef({ attemptKey: attemptKeyForAnalytics, total: mainSlots.length });
  abandonContextRef.current = { attemptKey: attemptKeyForAnalytics, total: mainSlots.length };
  useEffect(() => {
    if (!posthog) return;
    const fireAbandoned = (unload: boolean) => {
      if (submittedRef.current || abandonSentRef.current) return;
      if (testStartedAtRef.current === 0) return;
      abandonSentRef.current = true;
      let answeredCount = answersRef.current.filter((a) => a !== null && a !== '').length;
      // form-meaning เก็บคำตอบใน sessionStorage ของตัวเอง (ไม่ได้ผ่าน state ของหน้านี้)
      // ถ้าไม่ดึงมาตรงนี้ event จะรายงานว่าตอบ 0 ช่องทั้งที่กรอกไปแล้ว
      if (sectionId === 'form-meaning') {
        answeredCount = Object.values(loadBlankAnswers(sectionId, setId)).filter(
          (value) => value.trim().length > 0,
        ).length;
      }
      const total = abandonContextRef.current.total;
      const properties = {
        section_id: sectionId,
        test_set_id: setId,
        attempt_key: abandonContextRef.current.attemptKey(),
        answered_count: answeredCount,
        total_questions: total,
        time_spent_seconds: Math.floor((Date.now() - testStartedAtRef.current) / 1000),
        last_question_position: currentQuestionRef.current + 1,
      };
      // ตอนหน้าเพจถูกทิ้ง: PostHog ลงทะเบียน pagehide ไว้ตั้งแต่ init → flush
      // ของมันทำงาน "ก่อน" listener นี้ event ที่เพิ่งเข้าคิวจึงค้างและหายไป
      // บังคับส่งทันทีด้วย sendBeacon ซึ่งเบราว์เซอร์ยังส่งต่อให้แม้หน้าปิดแล้ว
      if (unload) {
        posthog.capture('test_abandoned', properties, {
          send_instantly: true,
          transport: 'sendBeacon',
        });
      } else {
        posthog.capture('test_abandoned', properties);
      }
    };
    // pagehide = ปิดแท็บ/ออกจากหน้า/เข้า bfcache (ส่งแบบ unload)
    const onPageHide = () => fireAbandoned(true);
    window.addEventListener('pagehide', onPageHide);
    // unmount ตอนเปลี่ยนหน้าในแอป (SPA) — หน้ายังไม่ถูกทิ้ง ส่งแบบปกติได้
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      fireAbandoned(false);
    };
  }, [posthog, sectionId, setId]);

  // question_viewed — ข้อที่ผู้เรียนเปิดเห็นจริง
  // ไม่มี event นี้ = รู้แค่ว่าหลุดที่พาร์ท แต่ไม่รู้ว่าติดข้อไหน (สิ่งที่ต้องการที่สุด)
  // dedupe ต่อ (attempt_key, slot) → ย้อนกลับมาข้อเดิมไม่นับซ้ำ และรีเซ็ตเองเมื่อ "ทำอีกครั้ง"
  useEffect(() => {
    if (!posthog || !setData || testStartedAtRef.current === 0) return;
    const slot = mainSlots[currentQuestion];
    if (!slot) return;
    const attemptKeyValue = attemptKeyForAnalytics();
    const marker = `${attemptKeyValue}:${currentQuestion}`;
    if (viewedSlotsRef.current.has(marker)) return;
    viewedSlotsRef.current.add(marker);
    const question = setData.questions[slot.questionIndex];
    posthog.capture('question_viewed', {
      section_id: sectionId,
      test_set_id: setId,
      attempt_key: attemptKeyValue,
      slot_index: currentQuestion,
      slot_kind: slot.kind,
      cefr_level: question?.cefrLevel ?? null,
      total_slots: mainSlots.length,
      answered_before: (answersRef.current[currentQuestion] ?? null) !== null,
      // หน้านี้กู้ความคืบหน้ามาแสดง = ผู้เรียนกลับมาทำต่อ ไม่ได้เริ่มใหม่
      resumed: hasProgress.current,
    });
  }, [
    currentQuestion,
    setData,
    posthog,
    sectionId,
    setId,
    mainSlots,
    attemptKeyForAnalytics,
  ]);

  const getQuestionChoices = useCallback((question: RawQuestion, salt: string): ShuffledChoiceOption[] => createQuestionChoiceOptions(
    [
      { key: 'A', value: question.optionA },
      { key: 'B', value: question.optionB },
      { key: 'C', value: question.optionC },
      { key: 'D', value: question.optionD },
    ],
    `${choiceShuffleSeed}-${question.id}-${salt}`,
    true
  ), [choiceShuffleSeed]);

  const toStoredAnswer = useCallback((question: RawQuestion, slot: TestSetSlot, answer: string): string => {
    if (slot.kind === 'tap') {
      const item = question.tapExercise?.items[slot.itemIndex];
      if (!item) return answer;
      const { answerKeys } = shuffleTapExerciseChoices(item, `${choiceShuffleSeed}-${question.id}-tap-${slot.itemIndex}`);
      return getOriginalTapChoiceAnswer(answer, answerKeys);
    }
    if (slot.kind === 'question') {
      return getOriginalChoiceAnswer(answer, getQuestionChoices(question, `question-${slot.questionIndex}`));
    }
    return answer;
  }, [choiceShuffleSeed, getQuestionChoices]);

  /**
   * ข้อความตัวเลือกที่ผู้เรียนเห็นแล้วกด — ส่งให้ AI แทนป้าย A/B เพราะหน้าจอสลับตัวเลือก
   * ตาม seed ทำให้ป้ายบนจอไม่ตรงกับป้ายในฐานข้อมูล (เคยตอบผิดว่า “คุณเลือก B”
   * ทั้งที่ผู้เรียนกด A)
   */
  const toDisplayedTapText = useCallback((question: RawQuestion, slot: TestSetSlot, answer: string): string | undefined => {
    if (slot.kind !== 'tap' || (answer !== 'A' && answer !== 'B')) return undefined;
    const item = question.tapExercise?.items[slot.itemIndex];
    if (!item) return undefined;
    const { item: displayItem } = shuffleTapExerciseChoices(item, `${choiceShuffleSeed}-${question.id}-tap-${slot.itemIndex}`);
    return answer === 'A' ? displayItem.choiceA : displayItem.choiceB;
  }, [choiceShuffleSeed]);

  // ─── Answer + navigation handlers ────────────────────────────────

  const tapStateKey = useCallback((slotIndex: number) => `${setId}-main-${slotIndex}`, [setId]);

  /** slot นี้ผู้เรียนเปิดเฉลยแล้วหรือยัง (Tap ใช้ผลจาก AI เป็นตัวบอก) */
  const isSlotChecked = useCallback((slotIndex: number, slot: TestSetSlot | undefined): boolean => {
    if (slot?.kind === 'tap') return tapReasonResults[tapStateKey(slotIndex)] !== undefined;
    return checkedSlots[slotIndex] !== undefined;
  }, [checkedSlots, tapReasonResults, tapStateKey]);

  const clearSlotCheck = useCallback((slotIndex: number) => {
    setCheckedSlots(current => { const next = { ...current }; delete next[slotIndex]; return next; });
    setCheckErrors(current => { const next = { ...current }; delete next[slotIndex]; return next; });
  }, []);

  /**
   * ตรวจคำตอบของ slot ที่ไม่ใช่ Tap (Tap ใช้ checkTapReason เพราะต้องการ AI ด้วย)
   * คืนป้ายเฉลยแบบต้นฉบับจากเซิร์ฟเวอร์ แล้วแปลงเป็นป้ายที่ผู้เรียนเห็นบนจอ
   */
  const checkSlotAnswer = useCallback(async () => {
    if (!setData || selectedAnswer === null || submitting) return;
    const slotIndex = currentQuestion;
    const slot = mainSlots[slotIndex];
    if (!slot || slot.kind === 'tap' || checkingSlot[slotIndex]) return;
    const question = setData.questions[slot.questionIndex];
    setCheckingSlot(current => ({ ...current, [slotIndex]: true }));
    setCheckErrors(current => { const next = { ...current }; delete next[slotIndex]; return next; });
    try {
      const response = await fetch('/api/tests/check-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          testSetId: setId,
          questionId: question.id,
          ...(slot.kind === 'article' ? { blankId: slot.blankId } : {}),
          selectedAnswer: toStoredAnswer(question, slot, selectedAnswer),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const body = await response.json();
      if (!response.ok || !body.success) throw new Error(body.error || 'ตรวจคำตอบไม่สำเร็จ กรุณาลองอีกครั้ง');
      const result: AnswerCheck = {
        isCorrect: Boolean(body.data.isCorrect),
        correctKey: typeof body.data.correctKey === 'string' ? body.data.correctKey : null,
        correctText: typeof body.data.correctText === 'string' ? body.data.correctText : null,
        explanation: typeof body.data.explanation === 'string' ? body.data.explanation : null,
        answerProof: typeof body.data.answerProof === 'string' ? body.data.answerProof : null,
        aiTutorReady: typeof body.data.aiTutorReady === 'boolean' ? body.data.aiTutorReady : null,
      };
      setCheckedSlots(current => ({ ...current, [slotIndex]: result }));
      // Question-level analytics: which exact question the learner got wrong,
      // how long they spent, and in which skill. Without this a funnel only
      // says "someone left" — not where.
      if (!previewMode) {
        posthog?.capture('question_answered', {
          section_id: sectionId,
          test_set_id: setId,
          question_id: question.id,
          slot_index: slotIndex,
          slot_kind: slot.kind,
          question_position: slotIndex + 1,
          total_questions: mainSlots.length,
          is_correct: result.isCorrect,
          time_on_question_seconds: Math.round(
            (Date.now() - questionEnteredAtRef.current) / 1000
          ),
          attempt_key: attemptKeyForAnalytics(),
          ...(slot.kind === 'article' ? { blank_id: slot.blankId } : {}),
        });
      }
    } catch (error) {
      setCheckErrors(current => ({ ...current, [slotIndex]: error instanceof Error ? error.message : 'ตรวจคำตอบไม่สำเร็จ กรุณาลองอีกครั้ง' }));
    } finally {
      setCheckingSlot(current => ({ ...current, [slotIndex]: false }));
    }
  }, [checkingSlot, currentQuestion, mainSlots, selectedAnswer, setData, setId, submitting, toStoredAnswer, posthog, previewMode, sectionId, attemptKeyForAnalytics]);

  const handleAnswer = (answer: string) => {
    if (!setData) return;
    const slot = mainSlots[currentQuestion];
    // เปลี่ยนคำตอบได้ตราบใดที่ยังไม่ได้กดตรวจ — หลังตรวจแล้วการ์ดจะ disable ปุ่มตัวเลือก
    if (isSlotChecked(currentQuestion, slot)) return;
    if (selectedAnswer === answer) return;
    const next = [...answers];
    next[currentQuestion] = answer;
    setAnswers(next);
    setSelectedAnswer(answer);
    // คำตอบใหม่ = ผลตรวจของคำตอบเดิมใช้ไม่ได้แล้ว (กันเฉลย/feedback ค้างจากข้อเก่า)
    if (slot?.kind === 'tap') clearTapFeedback(tapStateKey(currentQuestion));
    else clearSlotCheck(currentQuestion);
  };

  const clearTapFeedback = (key: string) => {
    tapRequestVersions.current[key] = (tapRequestVersions.current[key] ?? 0) + 1;
    setTapReasonResults(current => { const next = { ...current }; delete next[key]; return next; });
    setTapReasonErrors(current => { const next = { ...current }; delete next[key]; return next; });
    setTapChecking(current => ({ ...current, [key]: false }));
  };

  const checkTapReason = async () => {
    if (!setData || selectedAnswer === null) return;
    const slotIndex = currentQuestion;
    const slot = mainSlots[slotIndex];
    if (slot?.kind !== 'tap') return;
    const key = tapStateKey(slotIndex);
    if (tapChecking[key]) return;
    // เหตุผลว่างได้: ผู้เรียนกดตรวจโดยไม่พิมพ์ → ส่ง '' ให้เซิร์ฟเวอร์ prefill คำขออธิบายเฉลย
    // (เซิร์ฟเวอร์จะเปลี่ยนเป็นวลีสำเร็จรูปก่อนเรียก AI — ดู tap-reason route)
    const reason = (tapReasons[key] ?? '').trim();
    if (reason.length > MAX_TAP_REASON_LENGTH) return;
    const question = setData.questions[slot.questionIndex];
    const version = (tapRequestVersions.current[key] ?? 0) + 1;
    tapRequestVersions.current[key] = version;
    setTapChecking(current => ({ ...current, [key]: true }));
    setTapReasonErrors(current => { const next = { ...current }; delete next[key]; return next; });
    try {
      const response = await fetch('/api/tests/tap-reason', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          testSetId: setId, questionId: question.id, itemIndex: slot.itemIndex,
          selectedAnswer: toStoredAnswer(question, slot, selectedAnswer),
          selectedText: toDisplayedTapText(question, slot, selectedAnswer), reason,
        }),
        signal: AbortSignal.timeout(30_000),
      });
      const body = await response.json();
      if (!response.ok || !body.success) throw new Error(body.error || 'ตรวจเหตุผลไม่สำเร็จ กรุณาลองอีกครั้ง');
      if (typeof body.data?.isCorrect !== 'boolean') throw new Error('ผลตรวจไม่สมบูรณ์ กรุณาลองอีกครั้ง');
      const result: TapReasonResult = {
        isCorrect: body.data.isCorrect,
        ai: body.data.ai === null ? null : tapAiFeedbackSchema.parse(body.data.ai),
        message: typeof body.data.message === 'string' ? body.data.message : undefined,
      };
      if (tapRequestVersions.current[key] === version) {
        setTapReasonResults(current => ({ ...current, [key]: result }));
        if (!previewMode) {
          posthog?.capture('question_answered', {
            section_id: sectionId,
            test_set_id: setId,
            question_id: question.id,
            slot_index: slotIndex,
            slot_kind: 'tap',
            item_index: slot.itemIndex,
            question_position: slotIndex + 1,
            total_questions: mainSlots.length,
            is_correct: result.isCorrect,
            time_on_question_seconds: Math.round(
              (Date.now() - questionEnteredAtRef.current) / 1000
            ),
            attempt_key: attemptKeyForAnalytics(),
          });
        }
      }
    } catch (error) {
      if (tapRequestVersions.current[key] === version) setTapReasonErrors(current => ({
        ...current, [key]: error instanceof Error && error.name !== 'TimeoutError' ? error.message : 'ตรวจเหตุผลใช้เวลานาน กรุณาลองอีกครั้ง',
      }));
    } finally {
      if (tapRequestVersions.current[key] === version) setTapChecking(current => ({ ...current, [key]: false }));
    }
  };

  const handleFreeTextAnswer = (answer: string) => {
    setSelectedAnswer(answer);
    setAnswers(previous => previous.map((value, index) => index === currentQuestion ? answer : value));
  };

  const handleResetAnswer = (index: number) => {
    const newAnswers = [...answers];
    newAnswers[index] = null;
    setAnswers(newAnswers);
    setSelectedAnswer(null);
    const key = tapStateKey(index);
    clearTapFeedback(key);
    clearSlotCheck(index);
    setTapReasons(current => ({ ...current, [key]: '' }));
  };

  // ANSWER HIDING: ข้างหน้าได้ก็ต่อเมื่อข้อปัจจุบันผ่านการตรวจแล้ว — ทั้งปุ่มล่าง
  // (ไม่มีปุ่ม "ข้อต่อไป" ก่อนตรวจ) และการคลิกเลขข้อใน sidebar
  const handleQuestionSelect = (index: number) => {
    if (index > currentQuestion && !isSlotChecked(currentQuestion, mainSlots[currentQuestion])) return;
    setCurrentQuestion(index);
    setSelectedAnswer(answers[index]);
    if (answers[index] !== null && !audioPlayedMap[index]) {
      setAudioPlayedMap(prev => ({ ...prev, [index]: true }));
    }
  };

  const handlePrevious = () => {
    if (currentQuestion > 0) {
      const prev = currentQuestion - 1;
      setCurrentQuestion(prev);
      setSelectedAnswer(answers[prev]);
      if (answers[prev] !== null && !audioPlayedMap[prev]) {
        setAudioPlayedMap(map => ({ ...map, [prev]: true }));
      }
    }
  };

  const handleNext = () => {
    if (!setData) return;
    if (!isSlotChecked(currentQuestion, mainSlots[currentQuestion])) return;
    if (currentQuestion < mainSlots.length - 1) {
      const next = currentQuestion + 1;
      setCurrentQuestion(next);
      setSelectedAnswer(answers[next]);
      if (answers[next] !== null && !audioPlayedMap[next]) {
        setAudioPlayedMap(prev => ({ ...prev, [next]: true }));
      }
    }
  };

  const executeSubmit = async () => {
    if (!setData || submitting) return; // Guard: prevent double submit
    setSubmitting(true);
    setShowSubmitConfirm(false);
    try {
      const res = await apiFetch('/api/tests/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          testTypeId: sectionId,
          testSetId: setId,
          preview: previewMode,
          startedAt: testStartedAt,
          answers: buildTestSubmissionAnswers(setData.questions, mainSlots, answers, toStoredAnswer),
          // ส่งเหตุผลที่พิมพ์ไปเก็บด้วย — server เก็บเฉพาะที่มีข้อความจริง (รอ admin ให้คะแนน)
          // ข้อเดียวกันมีหลายข้อย่อยได้ → ต้องรวมเป็น record เดียวต่อ questionId ไม่ให้ทับกัน
          tapReasons: groupTapReasonsByQuestion(
            mainSlots.map((_, slotIndex) => ({
              slotIndex,
              reason: tapReasons[tapStateKey(slotIndex)] ?? '',
            })),
            mainSlots,
            setData.questions
          ),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setScore(data.data.correctAnswers);
        setScoredTotal(data.data.totalQuestions ?? setData.questions.length);
        setResults(data.data.results ?? []);
        setAttemptId(data.data.attemptId ?? null);
        setIsFinished(true);
        // ส่งสำเร็จ → ต่อไปไม่ใช่ "ทำไม่จบ" แล้ว (test_abandoned จะไม่ยิง)
        submittedRef.current = true;
        // ปิด draft ทุกทางหลังส่งสำเร็จ: หยุด pusher + ล้างแถว draft ในฐานข้อมูล
        // ไม่งั้น timer debounce ที่ค้างอยู่จะเขียนสถานะ "ส่งแล้ว" กลับขึ้นไปเป็น draft ใหม่
        // → เปิดแท็บใหม่ทีหลังจะเจอชุดที่ส่งไปแล้วและกู้คืนกลับมาทำซ้ำ
        draftPusher.current?.cancel();
        draftPusher.current = null;
        void clearTestDraft(sectionId, setId);
        // ส่งข้อสอบแล้ว = จบรอบการทำข้อสอบ → รีเซ็ตประวัติการคุยกับ AI
        // (หมุนรหัสรอบใหม่ → ครั้งหน้าที่กลับมาทำชุดนี้อีกครั้งจะได้แชทใหม่
        //  ข้อความเก่ายังอยู่ใน DB เพื่อวิเคราะห์ แต่ถูกเก็บถังเป็นรอบที่จบแล้ว)
        setAttemptKey(endAiTutorAttempt({
          storageKey: attemptKeyStorageKey(sectionId, setId),
          attemptKey,
        }));
        // Track test_submitted
        if (posthog && testStartedAtRef.current > 0) {
          const totalQuestions = data.data.totalQuestions ?? mainSlots.length;
          const wrongIds = (data.data.results ?? [])
            .filter((r: { isCorrect: boolean }) => !r.isCorrect)
            .map((r: { questionId: number }) => r.questionId);
          const scorePct = Math.round((data.data.correctAnswers / totalQuestions) * 100);
          const answeredCount = answers.filter((a) => a !== null).length;
          posthog.capture('test_submitted', {
            section_id: sectionId,
            test_set_id: setId,
            attempt_id: data.data.attemptId ?? null,
            attempt_key: attemptKeyForAnalytics(),
            score: data.data.correctAnswers,
            total_questions: totalQuestions,
            answered_count: answeredCount,
            unanswered_count: Math.max(0, totalQuestions - answeredCount),
            time_spent_seconds: Math.floor((Date.now() - testStartedAtRef.current) / 1000),
            wrong_question_ids: wrongIds,
            score_percentage: scorePct,
            cefr_level: estimateCefrLevel(scorePct),
          });
          apiFetch('/api/progress')
            .then(r => r.json())
            .then(progress => {
              if (progress.success && progress.data?.overall?.averageScore != null) {
                posthog.people.set({ cefr_level: estimateCefrLevel(progress.data.overall.averageScore) });
              }
            })
            .catch(() => {});
        }
      }
    } catch (err) {
      // ความล้มเหลวตอนส่งที่ผู้ใช้เห็นเป็น toast — เก็บด้วยเพื่อให้เห็นว่ามีคนเจอบ่อยแค่ไหน
      if (posthog) {
        posthog.capture('test_submit_failed', {
          section_id: sectionId,
          test_set_id: setId,
          attempt_key: attemptKeyForAnalytics(),
          http_status: err instanceof ApiError ? err.status : null,
          error_kind:
            err instanceof ApiError
              ? err.status === 401
                ? 'unauthorized'
                : err.status === 429
                  ? 'rate_limit'
                  : 'api_error'
              : 'network',
        });
      }
      if (err instanceof ApiError && err.status === 401) {
        toast.error('กรุณาเข้าสู่ระบบใหม่');
        return;
      }
      if (err instanceof ApiError && err.status === 429) {
        const secs = err.message.split(':')[1] || '60';
        toast.error(`ระบบทำงานช้า กรุณารอ ${secs} วินาทีแล้วลองใหม่`);
      } else {
        toast.error('เกิดข้อผิดพลาด กรุณาลองใหม่');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Submit entry point:
  // - has unanswered questions → confirm modal first (unless force, e.g. timer)
  // - otherwise submit immediately
  const handleSubmit = async (force = false) => {
    if (!setData || submitting) return;

    const unanswered = answers.filter((a) => a === null).length;

    if (!force && unanswered > 0) {
      setUnansweredCount(unanswered);
      setShowSubmitConfirm(true);
      return;
    }
    executeSubmit();
  };

  const handleTimeUp = () => {
    void handleSubmit(true);
  };

  // ─── Render guards ────────────────────────────────────────────────

  if (maintenanceBlocked) return <Spinner />; // กำลัง redirect ไปหน้า maintenance
  if (loading || status === 'loading' || !explainsLoaded) return <Spinner />;

  if (submitting && !isFinished) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100">
        <LoadingSpinner />
      </div>
    );
  }

  if (notFound || !setData) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <p className="text-slate-500 text-lg font-medium">Test set not found.</p>
        <Link href={`/tests/${sectionId}`} className="mt-4 inline-block text-primary-600 hover:underline">
          ← Back to sets
        </Link>
      </div>
    );
  }

  const currentSetIndex = availableSets.findIndex((s) => s.id === setId);

  // รายการเฉลยรายข้อสำหรับหน้า result (Figma 75:70717) — ข้ามคำตอบที่เข้ารหัสเป็น
  // JSON (Tap & Select / ช่องเติมคำในบทความ) เพราะรูปแบบ chip แสดงคำตอบสั้น ๆ ไม่ได้
  const reviewItems = results
    .filter((result) => !result.userAnswer.trim().startsWith('{'))
    .map((result, rowIndex) => {
      const question = setData.questions.find((item) => item.id === result.questionId);
      if (!question) return null;
      return {
        index: rowIndex + 1,
        questionText: question.questionText,
        userAnswer: getChoiceOptionText(question, result.userAnswer),
        correctAnswer: getChoiceOptionText(question, result.correctAnswer),
        isCorrect: result.isCorrect,
        topic: question.grammarTopic ?? null,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  // สรุปหัวข้อที่ควรทบทวนจาก "ทุกข้อ" (รวม cloze/tap ที่ review list แสดงไม่ได้)
  const wrongTopics = [...new Set(
    results
      .filter((result) => !result.isCorrect)
      .map((result) => setData.questions.find((q) => q.id === result.questionId)?.grammarTopic?.trim())
      .filter((topic): topic is string => Boolean(topic)),
  )];
  const wrongIndices = results
    .map((result, index) => (!result.isCorrect ? index + 1 : null))
    .filter((index): index is number => index !== null);

  // ยกเลิกข้อสอบกลางทาง = ทิ้งความคืบหน้ารอบนี้ (dialog บอกผู้เรียนไว้แล้วว่าจะไม่บันทึก)
  // ล้างทั้งในเครื่องและใน DB กันกลับมาเจอข้อเก่า — ครั้งหน้าเริ่มข้อ 1 ใหม่
  const handleExit = () => {
    draftPusher.current?.cancel();
    void clearTestDraft(sectionId, setId);
    clearTestProgress(sectionId, setId);
    clearFinishedTest(sectionId, setId);
    // ยกเลิก = จบรอบนี้ → ครั้งหน้าเข้าชุดเดิมต้องนับ start ใหม่
    try {
      window.localStorage.removeItem(`cefr:posthog:test-started:${sectionId}-${setId}`);
    } catch {
      // ไม่มีอะไรต้องทำ
    }
    router.push('/tests');
  };

  const handleRestartTest = () => {
    const restartedAt = new Date().toISOString();
    clearFinishedTest(sectionId, setId);
    setTestStartedAt(restartedAt);
    // รอบใหม่ = ลำดับตัวเลือกชุดใหม่ (คำตอบที่จำไว้ของรอบก่อนใช้ไม่ได้แล้ว)
    setChoiceShuffleSeed(rotateChoiceSeed(sectionId, setId));
    setScore(0);
    setScoredTotal(null);
    setAnswers(Array(mainSlots.length).fill(null));
    setSelectedAnswer(null);
    setCurrentQuestion(0);
    // ทำชุดใหม่ = คำตอบที่จำไว้ของชุดนี้ต้องหายด้วย ไม่งั้น refresh แล้วโผล่กลับมา
    clearBlankAnswers(sectionId, setId);
    setAttemptId(null);
    // ทำชุดใหม่ = รอบใหม่ของ AI Tutor (บทสนทนาเก่าไม่โผล่ในรอบนี้ + เก็บถังรอบเดิม)
    const nextAttemptKey = endAiTutorAttempt({
      storageKey: attemptKeyStorageKey(sectionId, setId),
      attemptKey,
    });
    setAttemptKey(nextAttemptKey);
    // รอบใหม่ = เริ่มนับ start ใหม่ (marker ต่อ session ต้องถูกเคลียร์ ไม่งั้น
    // "ทำอีกครั้ง" จะไม่ถูกนับเป็นอีกรอบ) และให้ test_abandoned ทำงานได้อีก
    submittedRef.current = false;
    abandonSentRef.current = false;
    testStartedAtRef.current = Date.now();
    try {
      window.localStorage.removeItem(`cefr:posthog:test-started:${sectionId}-${setId}`);
    } catch {
      // ไม่มีอะไรต้องทำ
    }
    posthog?.capture('test_started', {
      section_id: sectionId,
      test_set_id: setId,
      test_type: sectionId,
      attempt_key: nextAttemptKey,
      total_questions: mainSlots.length,
      retake: true,
    });
    setFormMeaningTotalBlanks(0);
    setAudioPlayedMap({});
    setIsFinished(false);
    Object.keys(tapRequestVersions.current).forEach(key => { tapRequestVersions.current[key] += 1; });
    setTapReasons({});
    setTapReasonResults({});
    setTapReasonErrors({});
    setTapChecking({});
    setCheckedSlots({});
    setCheckingSlot({});
    setCheckErrors({});
  };

  // form-meaning uses its own special renderer when all entries are articles.
  // Mixed Tap & Select sets use the common per-slot test flow below.
  if (sectionId === 'form-meaning' && !setData.questions.some(q => q.tapExercise?.items.length)) {
    if (isFinished) {
      return (
        <TestResults
          score={score}
          totalQuestions={formMeaningTotalBlanks}
          attemptId={attemptId}
          onRestart={handleRestartTest}
          sectionIcon={(SECTION_HEADER[sectionId] ?? SECTION_HEADER['focus-form']).icon}
          sectionColor={(SECTION_HEADER[sectionId] ?? SECTION_HEADER['focus-form']).color}
          headerTitle={setData.name}
          durationMinutes={setData.duration ?? undefined}
          setNumber={currentSetIndex >= 0 ? currentSetIndex + 1 : 1}
          sectionId={sectionId}
          setId={setId}
        />
      );
    }
    return (
      <>
      <FormMeaningQuiz
        questions={setData.questions}
        reviewAction={testExplain ? { label: 'โหมดทบทวน', onClick: openReviewMode } : undefined}
        sectionId={sectionId}
        setId={setId}
        setName={setData.name}
        availableSets={availableSets}
        onFinish={(s, total) => { submittedRef.current = true; setScore(s); setFormMeaningTotalBlanks(total); setIsFinished(true); }}
        onAttemptId={(id) => setAttemptId(id)}
        onSubmitted={() => { submittedRef.current = true; }}
        attemptKey={attemptKeyForAnalytics()}
      />
      <TestExplainOverlay explain={testExplain} open={showTestExplain} sectionId={sectionId} onClose={() => setShowTestExplain(false)} />
      </>
    );
  }

  if (isFinished) {
    return (
      <TestResults
        score={score}
        totalQuestions={scoredTotal ?? mainSlots.length}
        attemptId={attemptId}
        onRestart={handleRestartTest}
        sectionIcon={(SECTION_HEADER[sectionId] ?? SECTION_HEADER['focus-form']).icon}
        sectionColor={(SECTION_HEADER[sectionId] ?? SECTION_HEADER['focus-form']).color}
        headerTitle={setData.name}
        durationMinutes={setData.duration ?? undefined}
        setNumber={currentSetIndex >= 0 ? currentSetIndex + 1 : 1}
        sectionId={sectionId}
        setId={setId}
        reviewItems={reviewItems}
        wrongTopics={wrongTopics}
        wrongIndices={wrongIndices}
      />
    );
  }

  // Layout positions are virtual item slots. Tap & Select groups expand to
  // one slot per item, so navigation and answer progress stay item-granular.
  const activeSlotIndex = currentQuestion;
  const activeSlot: TestSetSlot | undefined = mainSlots[activeSlotIndex];
  const question = setData.questions[activeSlot?.questionIndex ?? 0];
  if (!question || !activeSlot) return <Spinner />;
  const tapItem = activeSlot.kind === 'tap' ? question.tapExercise?.items[activeSlot.itemIndex] : undefined;
  const tapDisplay = tapItem && activeSlot.kind === 'tap'
    ? shuffleTapExerciseChoices(tapItem, `${choiceShuffleSeed}-${question.id}-tap-${activeSlot.itemIndex}`)
    : null;
  const questionChoices = activeSlot.kind === 'question'
    ? getQuestionChoices(question, `question-${activeSlot.questionIndex}`)
    : [];
  const displayedCorrectAnswer = getDisplayedChoiceAnswer(question.correctAnswer ?? null, questionChoices);
  const articleBlank = activeSlot.kind === 'article' ? question.article?.blanks.find(blank => blank.id === activeSlot.blankId) : undefined;

  const layoutTotal = mainSlots.length;
  const layoutCurrent = currentQuestion;
  const layoutAnswers = answers;
  // แถบความคืบหน้านับเฉพาะ slot ที่ผ่าน "ตรวจคำตอบ" แล้ว — เลือกคำตอบอย่างเดียว
  // ยังข้ามไปข้อถัดไปไม่ได้ (handleNext/handleQuestionSelect บล็อกไว้) ตัวเลขนี้
  // จึงเดินเร็วกว่าที่ผู้เรียนข้ามหน้าได้จริง ส่วน `answers` ยังเป็นตัวที่ส่ง
  // ตอน submit จึงไม่แตะ
  const layoutCheckedCount = mainSlots.reduce(
    (count, slot, index) => (isSlotChecked(index, slot) ? count + 1 : count),
    0,
  );

  // ─── ANSWER HIDING: ปุ่มหลัก + เฉลยของ slot ปัจจุบัน ───────────────
  // ข้อที่ผู้เรียนตอบแล้วต้องกด "ตรวจคำตอบ" ก่อนจึงจะข้างหน้าได้ (handleNext /
  // handleQuestionSelect บล็อกไว้) ส่วนข้อที่ยังไม่ตอบข้ามได้เหมือนเดิม
  // เฉลยของข้อเลือกมาจาก check-answer (payload ไม่มีเฉลย) — โหมดพรีวิวของแอดมิน
  // ยังเห็นเฉลยจาก payload ได้เหมือนเดิม
  const activeCheck = checkedSlots[activeSlotIndex];
  const activeTapResult = activeSlot.kind === 'tap' ? tapReasonResults[tapStateKey(activeSlotIndex)] : undefined;
  const activeChecked = activeSlot.kind === 'tap' ? activeTapResult !== undefined : activeCheck !== undefined;
  const activeCheckBusy = activeSlot.kind === 'tap'
    ? Boolean(tapChecking[tapStateKey(activeSlotIndex)])
    : Boolean(checkingSlot[activeSlotIndex]);
  const activeCheckError = activeSlot.kind === 'tap'
    ? tapReasonErrors[tapStateKey(activeSlotIndex)]
    : checkErrors[activeSlotIndex];
  const activeAnswered = Boolean((answers[activeSlotIndex] ?? '').toString().trim());
  const isLastSlot = activeSlotIndex >= layoutTotal - 1;
  /** เฉลยที่ส่งเข้าการ์ด — null คือยังไม่ตรวจ การ์ดจะไม่เฉลยให้เห็น */
  const revealedCorrectKey = activeSlot.kind === 'tap'
    ? displayedCorrectAnswer
    : activeChecked && !previewMode
      ? getDisplayedChoiceAnswer(activeCheck?.correctKey ?? null, questionChoices)
      : previewMode ? displayedCorrectAnswer : null;
  const revealedExplanation = activeSlot.kind === 'tap'
    ? null
    : activeChecked ? activeCheck?.explanation ?? null : previewMode ? question.explanation ?? null : null;

  const primaryAction = {
    // ปุ่มล่างปุ่มเดียว: เลือกคำตอบ → กดตรวจ → เฉลย → ข้างหน้า
    // "ข้อต่อไป" ไม่มีให้เห็นก่อนตรวจ และปุ่ม disabled ตอนยังไม่ได้เลือกคำตอบ
    label: !activeChecked ? 'ตรวจคำตอบ' : isLastSlot ? 'ส่งคำตอบ' : 'ข้อต่อไป',
    disabled: !activeChecked ? !activeAnswered || activeCheckBusy || submitting : activeCheckBusy || submitting,
    onClick: () => {
      if (!activeChecked) {
        if (activeSlot.kind === 'tap') void checkTapReason();
        else void checkSlotAnswer();
        return;
      }
      if (isLastSlot) { void handleSubmit(); return; }
      handleNext();
    },
  };

  // Shared modals — hoisted so every section branch renders them.
  const modalsFragment = (
    <>
      <ConfirmModal
        isOpen={showSubmitConfirm}
        title="ยังทำข้อสอบไม่ครบ"
        description={`มีคำถามที่ยังไม่ได้ตอบอีก ${unansweredCount} ข้อ ต้องการส่งคำตอบเลยหรือไม่?`}
        confirmLabel="ส่งคำตอบ"
        cancelLabel="ทำต่อ"
        type="warning"
        onConfirm={() => handleSubmit(true)}
        onCancel={() => setShowSubmitConfirm(false)}
      />
    </>
  );

  // ─── Mixed form-meaning blank slot ────────────────────────────────
  if (articleBlank && activeSlot?.kind === 'article') {
    const articleText = question.article?.text ?? '';
    const readableText = question.article?.blanks.reduce(
      (text, blank) => text.replaceAll(`{{${blank.id}}}`, '_____'),
      articleText
    ) ?? articleText;
    return (
      <TestLayout
        notice={previewNotice}
        title={setData.name}
        {...setSelectorProps}
        durationMinutes={setData.duration ?? undefined}
        totalQuestions={layoutTotal}
        currentQuestion={layoutCurrent}
        answers={layoutAnswers}
        checkedCount={layoutCheckedCount}
        onQuestionSelect={handleQuestionSelect}
        onPrevious={handlePrevious}
        onNext={handleNext}
        onSubmit={() => handleSubmit()}
        onTimeUp={handleTimeUp}
        currentQuestionId={question.id}
        onResetAnswer={handleResetAnswer}
        onExit={handleExit}
        primaryAction={primaryAction}
      >
        <div className="space-y-5 rounded-2xl border border-slate-100 bg-white p-6 shadow-sm md:p-8">
          <h2 className="text-xl font-bold text-slate-800">{question.article?.title || question.questionText}</h2>
          <p className="whitespace-pre-line text-base leading-8 text-slate-700">{readableText}</p>
          <label className="block text-sm font-semibold text-slate-700">
            ข้อ {activeSlot.blankId}: เติมคำตอบ
            <input
              value={selectedAnswer ?? ''}
              onChange={event => handleFreeTextAnswer(event.target.value)}
              disabled={submitting || activeChecked}
              className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 text-base focus:border-blue-400 focus:outline-none"
              placeholder={articleBlank.hint || 'พิมพ์คำตอบ'}
            />
          </label>
          {/* ช่องกรอกคำไม่มีการ์ดสีถูก/ผิดเหมือนข้อเลือก จึงต้องบอกผลตรวจเอง */}
          {activeCheckError && <p role="alert" className="text-sm font-medium text-red-600">{activeCheckError}</p>}
          {activeChecked && activeCheck && (
            <p role="status" className="text-sm font-medium text-emerald-700">
              {activeCheck.isCorrect ? 'ถูกต้อง' : `ยังไม่ถูก — คำตอบคือ “${activeCheck.correctText}”`}
            </p>
          )}
        </div>
        {modalsFragment}
      </TestLayout>
    );
  }

  // ─── Tap & Select item ───────────────────────────────────────────
  if (tapItem) {
    const key = tapStateKey(activeSlotIndex);
    const reason = tapReasons[key] ?? '';
    const result = tapReasonResults[key];
    const checking = tapChecking[key] ?? false;
    const continueAfterFeedback = () => layoutCurrent < layoutTotal - 1 ? handleNext() : void handleSubmit();
    // เฉลยสำหรับโหมดพรีวิวของแอดมินเท่านั้น — ของผู้เรียนมาจาก checkTapReason
    const slotItem = activeSlot && activeSlot.kind === 'tap' ? question.tapExercise?.items[activeSlot.itemIndex] : undefined;
    const correctChoice = tapCorrectChoice(slotItem);
    const storedChoice = selectedAnswer === null ? null : toStoredAnswer(question, activeSlot!, selectedAnswer);
    const choiceIsCorrect = storedChoice !== null && correctChoice !== null ? storedChoice === correctChoice : null;
    return (
      <>
        <TestLayout
          notice={previewNotice}
          title={setData.name}
          {...setSelectorProps}
          durationMinutes={setData.duration ?? undefined}
          totalQuestions={layoutTotal}
          currentQuestion={layoutCurrent}
          answers={layoutAnswers}
          checkedCount={layoutCheckedCount}
          onQuestionSelect={handleQuestionSelect}
          onPrevious={handlePrevious}
          onNext={handleNext}
          onSubmit={() => handleSubmit()}
          onTimeUp={handleTimeUp}
          currentQuestionId={question.id}
          onResetAnswer={handleResetAnswer}
          onExit={handleExit}
          primaryAction={{
            ...primaryAction,
            label: checking && primaryAction.label === 'ตรวจคำตอบ' ? 'กำลังตรวจ…' : primaryAction.label,
          }}
          reviewAction={testExplain ? { label: 'โหมดทบทวน', onClick: openReviewMode } : undefined}
        >
          <TestTapSelectCard
            key={`${question.id}-${activeSlot.kind === 'tap' ? activeSlot.itemIndex : ''}`}
            title={question.tapExercise?.title ?? question.questionText}
            hint={question.tapExercise?.hint}
            reviewAvailable={Boolean(testExplain)}
            item={tapDisplay?.item ?? tapItem!}
            itemIndex={activeSlot.kind === 'tap' ? activeSlot.itemIndex : 0}
            selectedAnswer={selectedAnswer}
            onAnswer={handleAnswer}
            // เฉลยคำตอบมาจากผลตรวจ (หรือ payload ในโหมดพรีวิว) — ไม่เฉลยทันทีที่เลือก
            answerIsCorrect={previewMode ? choiceIsCorrect : result?.isCorrect ?? null}
            note={reason}
            onNoteChange={value => { clearTapFeedback(key); setTapReasons(current => ({ ...current, [key]: value })); }}
            feedback={result}
            checking={checking}
            error={tapReasonErrors[key]}
            onSkipFeedback={tapReasonErrors[key] ? continueAfterFeedback : undefined}
            disabled={submitting}
          />
          {modalsFragment}
        </TestLayout>
        <TestExplainOverlay explain={testExplain} open={showTestExplain} sectionId={sectionId} onClose={() => setShowTestExplain(false)} />
      </>
    );
  }

  // ─── Listening ───────────────────────────────────────────────────
  if (sectionId === 'listening') {
    return (
      <>
      <TestLayout
        notice={previewNotice}
        title={setData.name}
        {...setSelectorProps}
        durationMinutes={setData.duration ?? undefined}
        totalQuestions={layoutTotal}
        currentQuestion={layoutCurrent}
        answers={layoutAnswers}
        checkedCount={layoutCheckedCount}
        onQuestionSelect={handleQuestionSelect}
        onPrevious={handlePrevious}
        onNext={handleNext}
        onSubmit={() => handleSubmit()}
        onTimeUp={handleTimeUp}
        currentQuestionId={question.id}
        sectionIcon={Headphones}
        sectionColor="from-orange-500 to-amber-500"
        sectionLabel="Listening"
        onResetAnswer={handleResetAnswer}
        onExit={handleExit}
        primaryAction={primaryAction}
        reviewAction={testExplain ? { label: 'โหมดทบทวน', onClick: openReviewMode } : undefined}
      >
        <ListeningAudioPlayer
          key={question.id}
          scrollToExplanationOnReveal
          audioUrl={question.audioUrl ?? undefined}
          transcript={question.transcript ?? question.questionText}
          questionText={question.questionText}
          options={questionChoices}
          selectedAnswer={selectedAnswer}
          // เฉลยมาหลังกด "ตรวจคำตอบ" เท่านั้น
          // การ์ดนี้เปิด transcript ทันทีที่ selectedAnswer ไม่เป็น null (เพราะ
          // transcript คือที่มาของคำตอบ) จึงต้องกันด้วย hideFeedback จนกว่าจะ
          // ตรวจ — ไม่งั้นคลิกคำตอบปุ๊บเห็นบทสนทนาและขึ้นสีแดง "ผิด"
          // ทั้งที่ยังไม่ได้ตรวจ และเลือกคำตอบอื่นไม่ได้อีก
          // โหมดพรีวิวของแอดมินดูเฉลยทันที ไม่ต้องกัน
          hideFeedback={!activeChecked && !previewMode}
          correctAnswer={revealedCorrectKey}
          explanation={revealedExplanation ?? (revealedCorrectKey ? 'See transcript above.' : null)}
          onAudioStart={() => {
            if (!posthog || previewMode) return;
            const playIndex = (audioPlaysRef.current[question.id] ?? 0) + 1;
            audioPlaysRef.current[question.id] = playIndex;
            posthog.capture('audio_played', {
              section_id: sectionId,
              test_set_id: setId,
              question_id: question.id,
              play_index: playIndex,
              attempt_key: attemptKeyForAnalytics(),
              cefr_level: question.cefrLevel ?? null,
            });
          }}
          onAudioPlayed={() => {
            setAudioPlayedMap(prev => ({ ...prev, [currentQuestion]: true }));
            if (!posthog || previewMode) return;
            posthog.capture('audio_completed', {
              section_id: sectionId,
              test_set_id: setId,
              question_id: question.id,
              play_index: audioPlaysRef.current[question.id] ?? 1,
              attempt_key: attemptKeyForAnalytics(),
            });
          }}
          onAnswerSelect={handleAnswer}
          disabled={submitting}
        />
        {activeCheckError && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{activeCheckError}</p>}
        {modalsFragment}
      </TestLayout>
      <TestExplainOverlay explain={testExplain} open={showTestExplain} sectionId={sectionId} onClose={() => setShowTestExplain(false)} />
      </>
    );
  }

  // ─── Focus Meaning ────────────────────────────────────────────────
  if (sectionId === 'focus-meaning') {
    return (
      <>
      <TestLayout
        notice={previewNotice}
        title={setData.name}
        {...setSelectorProps}
        durationMinutes={setData.duration ?? undefined}
        totalQuestions={layoutTotal}
        currentQuestion={layoutCurrent}
        answers={layoutAnswers}
        checkedCount={layoutCheckedCount}
        onQuestionSelect={handleQuestionSelect}
        onPrevious={handlePrevious}
        onNext={handleNext}
        onSubmit={() => handleSubmit()}
        onTimeUp={handleTimeUp}
        currentQuestionId={question.id}
        sectionIcon={BookOpen}
        sectionColor="from-emerald-500 to-teal-500"
        onResetAnswer={handleResetAnswer}
        onExit={handleExit}
        primaryAction={primaryAction}
        reviewAction={testExplain ? { label: 'โหมดทบทวน', onClick: openReviewMode } : undefined}
      >
      <FocusFormQuestionCard
          key={question.id}
          scrollToExplanationOnReveal
          questionText={question.questionText}
          options={questionChoices}
          selectedAnswer={selectedAnswer}
          // เฉลยมาหลังกด "ตรวจคำตอบ" เท่านั้น
          correctAnswer={revealedCorrectKey}
          explanation={revealedExplanation}
          conversation={question.conversation ?? null}
          onAnswerSelect={handleAnswer}
          disabled={submitting}
          accent="emerald"
        />
        {activeCheckError && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{activeCheckError}</p>}
        {modalsFragment}
      </TestLayout>
      <TestExplainOverlay explain={testExplain} open={showTestExplain} sectionId={sectionId} onClose={() => setShowTestExplain(false)} />
      </>
    );
  }

  // ─── Focus Form (default MCQ) ─────────────────────────────────────
  const options: Option[] = questionChoices;
  // หลังส่งคำตอบเสร็จ (ผลจากเซิร์ฟเวอร์) หรือโหมดพรีวิว → ใช้เฉลยได้เลย
  // ระหว่างทำข้อสอบ เฉลยมาจาก check-answer หลังผู้เรียนกด "ตรวจคำตอบ" เท่านั้น
  const correctAnswer = revealedCorrectKey ?? results[currentQuestion]?.correctAnswer ?? null;
  const explanation = revealedExplanation ?? results[currentQuestion]?.explanation ?? null;

  return (
    <>
    <TestLayout
      notice={previewNotice}
      title={setData.name}
      {...setSelectorProps}
      durationMinutes={setData.duration ?? undefined}
      totalQuestions={layoutTotal}
      currentQuestion={layoutCurrent}
      answers={layoutAnswers}
      checkedCount={layoutCheckedCount}
      onQuestionSelect={handleQuestionSelect}
      onPrevious={handlePrevious}
      onNext={handleNext}
      onSubmit={() => handleSubmit()}
      onTimeUp={handleTimeUp}
      currentQuestionId={question.id}
      onResetAnswer={handleResetAnswer}
      onExit={handleExit}
      primaryAction={primaryAction}
      reviewAction={testExplain ? { label: 'โหมดทบทวน', onClick: openReviewMode } : undefined}
    >
      <FocusFormQuestionCard
        key={question.id}
        scrollToExplanationOnReveal
        questionText={question.questionText}
        options={options}
        selectedAnswer={selectedAnswer}
        correctAnswer={correctAnswer}
        explanation={explanation}
        conversation={question.conversation ?? null}
        onAnswerSelect={handleAnswer}
        disabled={submitting}
        aiTutor={aiTutorEnabled}
        questionId={question.id}
        answerProof={activeCheck?.answerProof ?? null}
        aiTutorReady={activeCheck?.aiTutorReady ?? null}
        attemptKey={attemptKey}
        sectionId={sectionId}
        testSetId={setId}
      />
      {activeCheckError && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{activeCheckError}</p>}
      {modalsFragment}
    </TestLayout>
    <TestExplainOverlay explain={testExplain} open={showTestExplain} sectionId={sectionId} onClose={() => setShowTestExplain(false)} />
    </>
  );
}

