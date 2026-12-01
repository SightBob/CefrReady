import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/db';
import { questions } from '@/db/schema';
import { auth } from '@/lib/auth';
import { isAiTutorEnabled } from '@/lib/ai-tutor';
import { verifyAnswerProof, AiTutorProofError } from '@/lib/ai-tutor/proof';
import { rateLimit } from '@/lib/rate-limit';
import { checkUserRateLimit, validateOrigin } from '@/lib/api-security';
import {
  buildProviderMessages,
  getThreadFeedback,
  getThreadMessages,
  insertAssistantMessage,
  markUserMessageFailed,
  markUserMessageOk,
} from '@/lib/ai-tutor/messages';
import {
  countSystemDailyQuestions,
  getDailyQuotaSnapshot,
  getQuotaSnapshot,
  reserveQuestion,
} from '@/lib/ai-tutor/quota';
import { getAiTutorConfig } from '@/lib/ai-tutor/config';
import { AiTutorProviderError, streamAiTutorReply } from '@/lib/ai-tutor/provider';
import { trimToLastCompleteSentence } from '@/lib/ai-tutor/trim';
import { buildQuestionContext, type AiTutorQuestionContext } from '@/lib/ai-tutor/prompt';
import { ATTEMPT_KEY_PATTERN, isValidAttemptKey } from '@/lib/ai-tutor/attempt-key';
import {
  AI_TUTOR_CHAT_RATE_LIMIT_MESSAGE,
  AI_TUTOR_NO_ACCESS_MESSAGE,
  AI_TUTOR_UNAVAILABLE_MESSAGE,
  aiTutorLearnerErrorMessage,
  localizedRateLimitError,
  warnWithSummary,
} from '@/lib/ai-tutor/errors';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * เวลาสูงสุดของฟังก์ชัน (วินาที) — ค่าคงที่เพราะ Next.js อ่านจาก **build output**
 * ด้วย static analysis ของ route module (ดูเอกสาร nextjs.org route-segment-config)
 * → ค่าที่คำนวณจาก env จะถูกตรึงตอน build และอาจไม่ตรงกับตอนรันจริง
 *
 * ค่านี้ต้องตรงกับ AI_TUTOR_ROUTE_MAX_DURATION_S ใน src/lib/ai-tutor/limits.ts
 * (มีเทสยืนยัน — แก้ค่าหนึ่งแล้วลืมอีกค่า = เทสต้องล้ม)
 * และเพดาน timeout ที่ตั้งได้คำนวณจากค่านี้ (หลัก + สำรอง + เผื่อ 15 วิ)
 */
export const maxDuration = 75;

const bodySchema = z.object({
  questionId: z.number().int().positive(),
  message: z.string().trim().min(1).max(500),
  /** proof จาก /api/tests/check-answer — ยืนยันว่าผู้เรียนตอบข้อนี้แล้ว */
  proof: z.string().trim().min(1).max(2000),
  /** รหัสรอบการทำข้อสอบ — แยกบทสนทนาต่อรอบ (ดู src/lib/ai-tutor/attempt-key.ts) */
  attemptKey: z.string().trim().min(8).max(64).regex(ATTEMPT_KEY_PATTERN),
}).strict();

/** รหัสรอบจาก query string — ต้องผ่านรูปแบบเสมอ (ผิด = 400) */
function readAttemptKey(value: string | null): string | null {
  if (!value) return null;
  return isValidAttemptKey(value) ? value : null;
}

/**
 * จำกัดจำนวนคำถามต่อนาที (10/นาที/คน) — กันยิงรวดจนเผาโควตารายวันและเผาเงินค่าโมเดล
 * (เพดานรายวันอยู่ที่ reserveQuestion + Redis ต่อวัน)
 */
const CHAT_MINUTE_LIMIT = { keySuffix: 'ai-tutor:chat', maxRequests: 10 } as const;

function jsonError(status: number, error: string, extra: Record<string, unknown> = {}) {
  return Response.json({ success: false, error, ...extra }, { status });
}

function sse(event: Record<string, unknown>): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/**
 * GET /api/ai-tutor?questionId=123
 * คืนเธรด (ไม่ archived) + โควตาคงเหลือ เพื่อให้กลับมาเปิดข้อเดิมในวันเดียวกัน
 * แล้วเห็นบทสนทนาเดิม (ไม่ต้องใช้ proof — เป็นข้อมูลของผู้เรียนเอง)
 */
export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonError(401, 'กรุณาเข้าสู่ระบบก่อนใช้งาน AI Tutor');
  }
  if (!(await isAiTutorEnabled({ id: session.user.id }))) {
    return jsonError(403, AI_TUTOR_NO_ACCESS_MESSAGE);
  }

  const questionId = Number(new URL(request.url).searchParams.get('questionId'));
  if (!Number.isInteger(questionId) || questionId <= 0) {
    return jsonError(400, 'ไม่พบข้อคำถาม');
  }

  const attemptKey = readAttemptKey(new URL(request.url).searchParams.get('attemptKey'));
  if (!attemptKey) {
    return jsonError(400, 'ไม่พบรหัสรอบการทำข้อสอบ — กรุณารีเฟรชหน้าแล้วลองใหม่');
  }

  // โควตาที่ใช้จริง = ค่าจาก config (DB ทับ env) — ผู้ดูแลตั้งในหน้า admin ได้
  // (ถ้าอ่าน env ตรง ๆ ค่าที่ตั้งในหน้า admin จะไม่มีผล)
  const config = await getAiTutorConfig();

  try {
    const [thread, quota, questionQuota, feedback] = await Promise.all([
      getThreadMessages({ userId: session.user.id, questionId, attemptKey }),
      // ตัวเลขที่แสดงฝั่งผู้เรียน = เพดานรายวันของผู้เรียน (userDailyLimit)
      getDailyQuotaSnapshot({ userId: session.user.id, limit: config.userDailyLimit }),
      // เพดานต่อข้อ — ตัวที่บังคับจริงตอนถาม (questionQuota) ต้องแสดงให้ผู้เรียนเห็นด้วย
      // ไม่งั้นตัวเลขบนหัวแผง (รายวัน) ดูขัดกับข้อความ "โควตาข้อนี้หมด"
      getQuotaSnapshot({ userId: session.user.id, questionId, limit: config.questionQuota }),
      getThreadFeedback({ userId: session.user.id, questionId }),
    ]);

    return Response.json({
      success: true,
      messages: thread.map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        status: message.status,
        createdAt: message.createdAt.toISOString(),
        feedback: feedback[message.id] ?? null,
      })),
      quota,
      questionQuota,
    });
  } catch (error) {
    // ฐานข้อมูลล่ม/ยังไม่ได้รัน migration → บอกผู้เรียนว่าชั่วคราวใช้ไม่ได้ (ไม่ใช่ 500)
    warnWithSummary('ai-tutor] โหลดเธรดไม่สำเร็จ', error);
    return jsonError(503, AI_TUTOR_UNAVAILABLE_MESSAGE);
  }
}

/**
 * POST /api/ai-tutor — ถาม AI เกี่ยวกับข้อที่ผู้เรียนเพิ่งตอบไป
 *
 * ขั้นตอน (ทั้งหมดฝั่ง server):
 * 1. ล็อกอิน + ผ่าน feature flag (isAiTutorEnabled)
 * 2. ตรวจ proof — ผู้เรียนต้องกด "ตรวจคำตอบ" ของข้อนี้มาแล้ว
 * 3. เพดานซ่อน (Redis) ต่อผู้เรียน/วัน และรวมทั้งระบบ/วัน (kill switch)
 * 4. จองโควตา (นับ + insert แถว pending) ในทรานแซกชันที่ล็อก advisory
 * 5. ดึงโจทย์/ตัวเลือก/เฉลย/คำอธิบายจาก DB + ประวัติจาก DB เอง (ห้ามเชื่อ client)
 * 6. เรียกโมเดลแบบ stream → ส่ง delta ให้ client ทีละก้อน
 */
export async function POST(request: Request) {
  const originError = validateOrigin(request);
  if (originError) return originError;

  const session = await auth();
  if (!session?.user?.id) {
    return jsonError(401, 'กรุณาเข้าสู่ระบบก่อนใช้งาน AI Tutor');
  }
  const userId = session.user.id;
  if (!(await isAiTutorEnabled({ id: userId }))) {
    return jsonError(403, AI_TUTOR_NO_ACCESS_MESSAGE);
  }

  // จำกัดต่อนาที (กันยิงรวดจนเผาโควตารายวัน/เงินค่าโมเดล) — ตัดก่อนแตะ DB
  const minuteLimited = await checkUserRateLimit(userId, CHAT_MINUTE_LIMIT);
  if (minuteLimited) {
    return localizedRateLimitError(minuteLimited, AI_TUTOR_CHAT_RATE_LIMIT_MESSAGE);
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path?.join('.') ?? '';
    const error = path.includes('message')
      ? 'คำถามยาวเกิน 500 ตัวอักษร'
      : path.includes('proof')
        ? 'ยังไม่ได้ส่งหลักฐานการตอบคำถาม — กรุณากด "ตรวจคำตอบ" ของข้อนี้ก่อนถาม AI'
        : path.includes('attemptKey')
          ? 'ไม่พบรหัสรอบการทำข้อสอบ — กรุณารีเฟรชหน้าแล้วลองใหม่'
          : 'คำขอไม่ถูกต้อง';
    return jsonError(400, error);
  }
  const { questionId, message, proof, attemptKey } = parsed.data;

  // ค่าโควตาทั้งหมด = config (DB ทับ env) — ผู้ดูแลตั้งในหน้า admin ได้
  const config = await getAiTutorConfig();

  let selectedAnswer = '';
  try {
    // คำตอบที่ผู้เรียนเลือกมาจาก proof ที่ลงชื่อไว้ฝั่ง server (ไม่รับจาก client โดยตรง)
    selectedAnswer = verifyAnswerProof({ proof, userId, questionId }).selectedAnswer;
  } catch (error) {
    if (error instanceof AiTutorProofError) {
      // ระบบยังตั้งค่าไม่ครบ → 503 + ข้อความกลางๆ (ไม่ใช่ 403 ที่ดูเหมือนผู้เรียนผิด)
      if (error.code === 'not_configured') {
        warnWithSummary(
          'ai-tutor] ยังไม่ได้ตั้ง AI_TUTOR_PROOF_SECRET — ใช้ AI Tutor ไม่ได้',
          new Error('AI_TUTOR_PROOF_SECRET is not set'),
        );
        return jsonError(503, AI_TUTOR_UNAVAILABLE_MESSAGE);
      }
      // proof ไม่ถูกต้อง / หมดอายุ → 403 + บอกให้กดตรวจคำตอบใหม่
      return jsonError(403, error.message);
    }
    return jsonError(403, 'ไม่สามารถตรวจสอบหลักฐานการตอบคำถามได้ กรุณากด "ตรวจคำตอบ" ใหม่');
  }

  // ─── โจทย์/เฉลย/คำอธิบาย + จองโควตา + ประวัติ: คิวรี DB ───
  // ครอบ try/catch: ถ้าฐานข้อมูลล่มหรือยังไม่ได้รัน migration → 503 ที่ผู้เรียนอ่านรู้เรื่อง
  // (ไม่ใช่ 500 ที่หน้าเว็บไม่รู้จะโชว์อะไร)
  let isCorrect: boolean | null = null;
  let reservation: Awaited<ReturnType<typeof reserveQuestion>>;
  let context: AiTutorQuestionContext;

  try {
    const rows = await db
      .select({
        questionText: questions.questionText,
        optionA: questions.optionA,
        optionB: questions.optionB,
        optionC: questions.optionC,
        optionD: questions.optionD,
        correctAnswer: questions.correctAnswer,
        explanation: questions.explanation,
        grammarTopic: questions.grammarTopic,
        cefrLevel: questions.cefrLevel,
      })
      .from(questions)
      .where(and(eq(questions.id, questionId), eq(questions.active, 'true')))
      .limit(1);
    const row = rows[0];

    if (!row) {
      return jsonError(404, 'ไม่พบข้อคำถาม');
    }

    context = buildQuestionContext(row);

    // ผู้เรียนตอบถูกไหม — เทียบคำตอบใน proof กับเฉลยที่ดึงจาก DB (ฝั่ง server ทั้งหมด)
    //
    // ⚠️ ต้องเทียบกับ `row.correctAnswer` (ค่าดิบใน DB) ไม่ใช่ `context.correctAnswerText`:
    // - ข้อเลือกตอบ: proof เก็บ "ป้าย" (A/B/C/D) และ DB เก็บป้ายเดียวกัน → เทียบกันได้
    // - เดิมเทียบป้ายกับ "ข้อความตัวเลือก" (เช่น "A" กับ "want") → isCorrect เป็น false
    //   ทุกครั้ง ข้อมูลตอบถูก/ผิดในหน้า admin และ CSV จึงใช้ไม่ได้
    // - ข้อเติมคำในบทความ (form-meaning) ไม่มีเฉลยในคอลัมน์นี้ → null = ไม่ทราบผล
    const correctAnswerRaw = row.correctAnswer?.trim() ?? '';
    isCorrect = correctAnswerRaw
      ? selectedAnswer.trim().toLocaleLowerCase() === correctAnswerRaw.toLocaleLowerCase()
      : null;

    // ─── เพดานต้นทุนรวมทั้งระบบ/วัน: เช็คด้วย SQL ก่อนจองโควตา ───
    // ทำไมต้องเช็คก่อนจอง: ถ้าเต็มเพดานแล้ว การจองก่อนจะทำให้ต้อง insert แถว pending
    // แล้ว update เป็น failed ตอนปฏิเสธ (เขียน 2 ครั้งเปล่า ๆ) → เช็คก่อนจองไม่มีแถวให้เสีย
    // และผู้เรียนไม่เสียโควตาด้วย
    //
    // Redis เป็นตัวนับเร็ว แต่ถ้า Upstash ล่มจะ fail-open (ปล่อยให้ยิงต่อ)
    // (src/lib/rate-limit.ts:43-47) → เพดานต้นทุนต้องมี SQL คุมไว้ด้วย
    //
    // เกณฑ์การเทียบ: **>=** → ปฏิเสธเมื่อ "จำนวนที่นับได้ >= เพดาน"
    //   → เพดานหมายถึง "เรียกโมเดลได้มากสุด cap ครั้ง/วัน" (ตรงกับ Redis maxRequests = cap)
    //   (ก่อนแก้: นับหลังจอง → แถว pending ของคำขอตัวเองถูกนับด้วย → เพดานจริงจะเป็น cap-1)
    // จำนวนที่นับ: แถว role='user' ที่สำเร็จ หรือค้างไม่เกิน 2 นาที (ของคำขออื่นที่กำลังวิ่งอยู่)
    //   **ไม่รวมแถวของคำขอนี้** เพราะเช็คก่อน insert → แถวของตัวเองยังไม่มี
    //   นับจาก "วันเวลาไทย" ด้วย bangkokDayStartUtc() ตัวเดียวกับเพดานรายวันของผู้เรียน
    //   (src/lib/ai-tutor/quota.ts:25 → ใช้ที่ quota.ts:154 และ quota.ts:201)
    //
    // ข้อจำกัด: การนับนี้ **ไม่อยู่ใต้ lock** → ถ้ามี K คำขอมาพร้อมกันตอนเพดานใกล้เต็ม
    // ทุกคำขออาจผ่านการเช็คพร้อมกัน → เกินเพดานได้มากสุด K-1 คำขอ (ในทางปฏิบัติไม่กี่คำขอ
    // เพราะมี rate limit ต่อนาที 10/คนอยู่แล้ว) — เป็นการ "เกินเล็กน้อยในทางปลอดภัย" ของเพดานต้นทุน
    const systemCap = config.systemDailyLimit;
    if (systemCap > 0) {
      let systemUsed: number;
      try {
        systemUsed = await countSystemDailyQuestions();
      } catch (error) {
        // นับไม่ได้ = ไม่รู้ว่าเกินเพดานไหม → fail-closed (เฉพาะ AI Tutor) ไม่ยิงโมเดล
        warnWithSummary('ai-tutor] นับโควตารวมทั้งระบบไม่สำเร็จ — ปิดชั่วคราว (fail-closed)', error);
        return jsonError(503, AI_TUTOR_UNAVAILABLE_MESSAGE);
      }
      if (systemUsed >= systemCap) {
        // ยังไม่ได้จองโควตา → ไม่ต้องคืนอะไร และผู้เรียนไม่เสียโควตา
        return jsonError(429, 'ขณะนี้ระบบถาม AI ได้เต็มโควตาของวันนี้แล้ว กรุณาลองใหม่พรุ่งนี้');
      }
    }

    // ─── จองโควตา (กัน race) ───
    // โควตานับต่อ (user, question) ต่อวัน — ไม่ผูกกับรอบ (attemptKey)
    // limit/dailyLimit มาจาก config (DB ทับ env) → ค่าที่ผู้ดูแลตั้งในหน้า admin มีผลจริง
    // เพดานรายวันบังคับด้วย SQL (ใน reserveQuestion) ไม่ใช่ Redis → Redis ล่มก็ยังคุมได้
    reservation = await reserveQuestion({
      userId,
      questionId,
      message,
      attemptKey,
      limit: config.questionQuota,
      dailyLimit: config.userDailyLimit,
    });
    if (!reservation.ok) {
      // โควตาของข้อนี้เต็ม → ไม่แตะตัวนับรายวันด้วย (ไม่งั้นผู้เรียนจะเสียโควตาวันนี้เปล่า ๆ)
      // ตัวเลขที่ส่งให้ client = เพดานรายวัน (เหมือนตอนแสดงผลปกติ) ส่วนข้อความบอกเป็นโควตาของข้อนี้
      const dailyQuota = await getDailyQuotaSnapshot({ userId, limit: config.userDailyLimit });
      if (reservation.reason === 'daily_quota') {
        return jsonError(429, 'คุณถาม AI วันนี้ครบโควตาทั้งหมดแล้ว ลองใช้คำถามพรุ่งนี้', {
          quota: dailyQuota,
        });
      }
      return jsonError(429, `โควตาคำถามของข้อนี้หมดแล้ว (${reservation.quota.used}/${reservation.quota.limit} ครั้งต่อวัน)`, {
        quota: dailyQuota,
        // ตัวเลขของข้อนี้ (ผู้เรียนเห็นว่าหมดแล้วกี่จากกี่)
        questionQuota: reservation.quota,
      });
    }
  } catch (error) {
    warnWithSummary('ai-tutor] เตรียมคำถามไม่สำเร็จ', error);
    return jsonError(503, AI_TUTOR_UNAVAILABLE_MESSAGE);
  }

  // ─── เพดานซ่อน: รวมทั้งระบบ/วัน (kill switch ฝั่ง Redis) ───
  // เพดานรายวันของผู้เรียนบังคับด้วย SQL ใน reserveQuestion() แล้ว (ไม่พึ่ง Redis)
  // เพดานรวมทั้งระบบเช็คด้วย SQL ไปแล้ว (ก่อนจองโควตา) ที่นี่เหลือชั้นที่สอง = Redis
  // (นับหลังจองโควตาสำเร็จแล้วเท่านั้น → request ที่ถูกปฏิเสธไม่กินโควตา
  //  ถ้าตัวนับเต็ม → คืนโควตาข้อนี้ด้วยการ mark failed เพื่อไม่ให้เสียสิทธิ์)
  const systemCap = config.systemDailyLimit;

  if (systemCap > 0) {
    const systemLimit = await rateLimit('system:ai-tutor:day', {
      windowMs: 86_400_000,
      maxRequests: systemCap,
    });
    if (systemLimit.limited) {
      await markUserMessageFailed({ messageId: reservation.messageId, selectedAnswer, isCorrect });
      return jsonError(429, 'ขณะนี้ระบบถาม AI ได้เต็มโควตาของวันนี้แล้ว กรุณาลองใหม่พรุ่งนี้');
    }
  }

  // ─── ประวัติจาก DB เอง (ห้ามเชื่อ client) — เฉพาะรอบนี้ ───
  let providerMessages: ReturnType<typeof buildProviderMessages>;
  try {
    const thread = await getThreadMessages({ userId, questionId, attemptKey });
    // กรองแถวที่เพิ่งจองโควตาใน request นี้ออก — reserveQuestion() insert แถว pending
    // ของคำถามเดียวกันไปแล้ว ถ้าไม่กรอง buildProviderMessages จะ push คำถามซ้ำ
    // (ครั้งจากแถว DB + ครั้งจาก learnerMessage) → โมเดลได้คำถามเดิม 2 บรรทัดทุกครั้ง
    const threadWithoutCurrent = thread.filter((row) => row.id !== reservation.messageId);
    providerMessages = buildProviderMessages({
      context,
      thread: threadWithoutCurrent,
      learnerMessage: message,
      extraInstructions: config.extraInstructions,
    });
  } catch (error) {
    await markUserMessageFailed({ messageId: reservation.messageId, selectedAnswer, isCorrect });
    warnWithSummary('ai-tutor] อ่านประวัติไม่สำเร็จ', error);
    return jsonError(503, AI_TUTOR_UNAVAILABLE_MESSAGE);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(sse(event)));
      };

      let answer = '';
      try {
        const result = await streamAiTutorReply({
          messages: providerMessages,
          cacheBoundaryIndex: 1,
          signal: request.signal,
          onDelta: (text) => {
            answer += text;
            send({ type: 'delta', text });
          },
        });

        // โมเดลตอบจบแต่ถูกตัด (finish_reason = length) → ตัดที่ประโยคสมบูรณ์สุดท้าย
        // แล้วใช้ฉบับที่ตัดแล้วทั้งใน DB และส่งกลับให้ client (ต้องเป็นฉบับเดียวกัน)
        let finalText = result.text;
        if (result.finishReason === 'length') {
          const trimmed = trimToLastCompleteSentence(result.text);
          finalText = trimmed.text;
          console.warn('[ai-tutor] คำตอบถูกตัด (finish_reason = length)', JSON.stringify({
            questionId,
            model: result.usage.model,
            outputTokens: result.usage.outputTokens,
            reasoningTokens: result.usage.reasoningTokens,
            trimmed: trimmed.trimmed,
            cutReason: trimmed.cutReason,
            removedChars: trimmed.removed.length,
          }));
        }

        await markUserMessageOk({
          messageId: reservation.messageId,
          latencyMs: result.usage.latencyMs,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          model: result.usage.model,
          selectedAnswer,
          isCorrect,
        });
        const assistantId = await insertAssistantMessage({
          userId,
          questionId,
          content: finalText,
          latencyMs: result.usage.latencyMs,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          model: result.usage.model,
          fallbackUsed: result.fallbackUsed,
          finishReason: result.finishReason,
          attemptKey,
        });

        const quota = await getDailyQuotaSnapshot({ userId, limit: config.userDailyLimit });
        send({
          type: 'done',
          messageId: assistantId,
          quota,
          // เพดานต่อข้อที่ใช้ไปแล้ว (รวมคำถามนี้) — ให้หัวแผงอัปเดตตรงกัน
          questionQuota: reservation.quota,
          /** ข้อความฉบับสุดท้าย (อาจถูกตัด) — client ต้องแสดงฉบับนี้ให้ตรงกับ DB */
          text: finalText,
          usage: {
            inputTokens: result.usage.inputTokens,
            outputTokens: result.usage.outputTokens,
            reasoningTokens: result.usage.reasoningTokens,
            model: result.usage.model,
            latencyMs: result.usage.latencyMs,
            ttftMs: result.ttftMs,
            finishReason: result.finishReason,
            fallbackUsed: result.fallbackUsed,
          },
        });
      } catch (error) {
        // log ฝั่ง server: status + ข้อความที่ผ่านการ redact (ไม่พิมพ์เนื้อหาข้อความผู้เรียน)
        warnWithSummary(
          `ai-tutor] เรียกโมเดลไม่สำเร็จ (${error instanceof AiTutorProviderError ? error.status : 'n/a'})`,
          error,
        );
        // ข้อความที่ส่งให้ผู้เรียน = ข้อความกลาง ๆ ตามประเภท (ไม่มีรายละเอียดจาก provider)
        const errorMessage = aiTutorLearnerErrorMessage(
          error instanceof AiTutorProviderError ? error.reason : null,
        );
        // ล้มเหลวก่อนมีเนื้อหา → คืนโควตา (failed ไม่ถูกนับ)
        if (!answer) {
          await markUserMessageFailed({ messageId: reservation.messageId, selectedAnswer, isCorrect });
        } else {
          await markUserMessageOk({
            messageId: reservation.messageId,
            latencyMs: 0,
            inputTokens: null,
            outputTokens: null,
            model: 'unknown',
            selectedAnswer,
            isCorrect,
          });
        }
        send({ type: 'error', error: errorMessage, canRetry: true });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
