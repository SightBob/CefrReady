"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
import TestLayout from "@/components/TestLayout";
import ConfirmModal from "@/components/ConfirmModal";
import { DictionaryDisabledContext } from "@/components/SelectableText";
import { apiFetch } from "@/lib/api-fetch";
import { usePostHog } from "@/lib/posthog";
import { readinessRoundLabel, type ReadinessForm } from "@/lib/readiness-check/forms";
import ReadinessResultView, { type ReadinessResult } from "./ReadinessResultView";

const ListeningAudioPlayer = dynamic(() => import("@/components/ListeningAudioPlayer"));
const FormMeaningFillCard = dynamic(() => import("@/components/FormMeaningFillCard"));
const FocusFormQuestionCard = dynamic(() => import("@/components/FocusFormQuestionCard"));

export interface ReadinessQuestion {
  id: number;
  testTypeId: string;
  questionText: string;
  optionA: string | null;
  optionB: string | null;
  optionC: string | null;
  optionD: string | null;
  audioUrl: string | null;
  transcript: string | null;
  conversation: Array<{ speaker: string; text: string }> | null;
  // correctAnswer ถูกตัดออกที่เซิร์ฟเวอร์แล้ว (sanitizeQuestionForClient) — คง type ไว้ให้ตรงกับการ์ด
  article: { title: string; text: string; blanks: Array<{ id: number; correctAnswer: string; hint?: string }> } | null;
}

const storageKey = (form: ReadinessForm) => `readiness-check:${form}`;

export default function ReadinessCheckClient({
  form,
  round,
  questions,
  previousPct,
}: {
  form: ReadinessForm;
  /** รอบที่กำลังทำ (= จำนวนรอบที่เสร็จแล้ว + 1) */
  round: number;
  questions: ReadinessQuestion[];
  /** คะแนน % ของรอบก่อนหน้า (null = ทำครั้งแรก) */
  previousPct: number | null;
}) {
  const router = useRouter();
  const posthog = usePostHog();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ReadinessResult | null>(null);
  const [skipOpen, setSkipOpen] = useState(false);
  const startedAtRef = useRef(new Date().toISOString());

  // กู้คำตอบหลัง refresh (เครื่องเดิม/แท็บเดิม)
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey(form));
      if (saved) {
        const parsed = JSON.parse(saved) as { answers: Record<number, string>; index: number; startedAt: string };
        setAnswers(parsed.answers);
        setIndex(Math.min(parsed.index, questions.length - 1));
        startedAtRef.current = parsed.startedAt;
        posthog?.capture("readiness_resumed", { form, question_index: parsed.index });
      } else {
        posthog?.capture("readiness_started", { form, is_retest: previousPct != null });
      }
    } catch {
      // sessionStorage ใช้ไม่ได้ — เริ่มใหม่
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ยิงครั้งเดียวตอนเปิดหน้า
  }, [form, questions.length]);

  useEffect(() => {
    if (result) return;
    try {
      sessionStorage.setItem(storageKey(form), JSON.stringify({ answers, index, startedAt: startedAtRef.current }));
    } catch {
      // ไม่มีการกู้คำตอบ
    }
  }, [answers, index, form, result]);

  const question = questions[index];
  const answer = answers[question.id] ?? null;

  const mcqOptions = useMemo(
    () =>
      [
        { key: "A", value: question.optionA ?? "" },
        { key: "B", value: question.optionB ?? "" },
        { key: "C", value: question.optionC ?? "" },
        { key: "D", value: question.optionD ?? "" },
      ].filter((o) => o.value.trim() !== ""),
    [question],
  );

  const clozeAnswers = useMemo<Record<number, string>>(() => {
    if (question.testTypeId !== "form-meaning" || !answer) return {};
    try {
      return JSON.parse(answer) as Record<number, string>;
    } catch {
      return {};
    }
  }, [question, answer]);

  const setAnswer = (value: string) => setAnswers((prev) => ({ ...prev, [question.id]: value }));

  const submit = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await apiFetch("/api/tests/readiness/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          form,
          answers: Object.fromEntries(Object.entries(answers).filter(([, v]) => v.trim() !== "")),
          startedAt: startedAtRef.current,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || "บันทึกผลไม่สำเร็จ");
      sessionStorage.removeItem(storageKey(form));
      posthog?.capture("readiness_submitted", {
        form,
        percentage: json.data.percentage,
        zone: json.data.zone,
        correct: json.data.correct,
        total: json.data.total,
        answered: Object.values(answers).filter((v) => v.trim() !== "" && v !== "{}").length,
        question_count: questions.length,
        previous_percentage: previousPct,
        time_spent_seconds: Math.round((Date.now() - new Date(startedAtRef.current).getTime()) / 1000),
      });
      setResult(json.data);
      // ให้หน้าผลมี URL ของตัวเอง — รีเฟรชแล้วยังเห็นผลเดิม ไม่เด้งกลับไปเริ่มชุดใหม่
      window.history.replaceState(null, "", `/tests/readiness/result/${json.data.attemptId}`);
      window.scrollTo({ top: 0 });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกผลไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  };

  const goNext = () => {
    if (index < questions.length - 1) setIndex(index + 1);
    else void submit();
  };

  const handleNext = () => {
    if (!answer || answer === "{}") setSkipOpen(true);
    else goNext();
  };

  if (result) return <ReadinessResultView round={round} roundsDone={round} questionCount={questions.length} result={result} previousPct={previousPct} />;

  return (
    <>
      <TestLayout
        title="เช็กความพร้อม A2"
        totalQuestions={questions.length}
        currentQuestion={index}
        answers={questions.map((q) => (answers[q.id] && answers[q.id] !== "{}" ? "x" : null))}
        onNext={handleNext}
        onSubmit={handleNext}
        onQuestionSelect={(i) => setIndex(i)}
        onExit={() => {
          posthog?.capture("readiness_abandoned", { form, question_index: index });
          sessionStorage.removeItem(storageKey(form));
          router.push("/tests");
        }}
        currentQuestionId={question.id}
        availableSets={[{ id: 1, name: `เช็กความพร้อม A2 · ${readinessRoundLabel(round)}` }]}
        currentSetId={1}
        sectionIcon={ClipboardCheck}
        sectionColor="from-amber-400 to-yellow-500"
        sectionLabel="เช็กความพร้อม A2"
        hideVerbBank
      >
        {/* ปิดพจนานุกรม: กดคำในตัวเลือก = เลือกคำตอบ และไม่มีตัวช่วยที่สอบจริงไม่มี */}
        <DictionaryDisabledContext.Provider value={true}>
        <div key={question.id}>
          {(question.testTypeId === "focus-form" || question.testTypeId === "focus-meaning") && (
            <FocusFormQuestionCard
              questionText={question.questionText}
              options={mcqOptions}
              selectedAnswer={answer}
              correctAnswer={null}
              explanation={null}
              conversation={question.conversation}
              onAnswerSelect={setAnswer}
              disabled={submitting}
              accent={question.testTypeId === "focus-meaning" ? "emerald" : undefined}
            />
          )}
          {question.testTypeId === "listening" && (
            <ListeningAudioPlayer
              audioUrl={question.audioUrl ?? undefined}
              transcript={question.transcript ?? question.questionText}
              questionText={question.questionText}
              showTranscriptOnAnswer={false}
              hideFeedback
              options={mcqOptions}
              selectedAnswer={answer}
              correctAnswer={null}
              explanation={null}
              onAnswerSelect={setAnswer}
            />
          )}
          {question.testTypeId === "form-meaning" && question.article && (
            <FormMeaningFillCard
              article={question.article}
              answers={clozeAnswers}
              onInputChange={(blankId, value) => setAnswer(JSON.stringify({ ...clozeAnswers, [blankId]: value }))}
              revealed={false}
              correctAnswers={null}
              disabled={submitting}
            />
          )}
        </div>
        </DictionaryDisabledContext.Provider>
      </TestLayout>

      <ConfirmModal
        isOpen={skipOpen}
        title="ข้ามข้อนี้?"
        description="ข้อที่ไม่ตอบจะนับว่าผิด กลับมาตอบทีหลังได้จากแถบเลขข้อ"
        confirmLabel="ข้าม"
        cancelLabel="ทำต่อ"
        type="warning"
        onConfirm={() => {
          setSkipOpen(false);
          goNext();
        }}
        onCancel={() => setSkipOpen(false)}
        isLoading={submitting}
      />
    </>
  );
}
