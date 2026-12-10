import { pgTable, serial, text, timestamp, varchar, integer, boolean, numeric, primaryKey, index, jsonb, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// ============================================================
// Auth Tables (NextAuth compatible) — unchanged
// ============================================================

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name'),
  email: text('email').notNull().unique(),
  emailVerified: timestamp('email_verified', { mode: 'date' }),
  image: text('image'),
  isAdmin: boolean('is_admin').default(false).notNull(),
  // Taster role: can browse the site even while maintenance mode is ON
  // (beta tester). Does NOT grant admin access.
  isTaster: boolean('is_taster').default(false).notNull(),
  // AI Tutor (Figma 580:27829) — สิทธิ์เห็นฟีเจอร์ AI Tutor เฉพาะบัญชี
  // (master switch + rollout ที่ src/lib/ai-tutor.ts)
  aiTutorAccess: boolean('ai_tutor_access').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  emailIdx: index('users_email_idx').on(table.email),
}));

export const accounts = pgTable('accounts', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  provider: text('provider').notNull(),
  providerAccountId: text('provider_account_id').notNull(),
  refresh_token: text('refresh_token'),
  access_token: text('access_token'),
  expires_at: integer('expires_at'),
  token_type: text('token_type'),
  scope: text('scope'),
  id_token: text('id_token'),
  session_state: text('session_state'),
}, (table) => ({
  compositePk: primaryKey({ columns: [table.provider, table.providerAccountId] }),
  userIdIdx: index('accounts_user_id_idx').on(table.userId),
}));

export const sessions = pgTable('sessions', {
  sessionToken: text('session_token').notNull().primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expires: timestamp('expires', { mode: 'date' }).notNull(),
}, (table) => ({
  userIdIdx: index('sessions_user_id_idx').on(table.userId),
}));

export const verificationTokens = pgTable('verification_tokens', {
  identifier: text('identifier').notNull(),
  token: text('token').notNull(),
  expires: timestamp('expires', { mode: 'date' }).notNull(),
}, (table) => ({
  compositePk: primaryKey({ columns: [table.identifier, table.token] }),
}));

// ============================================================
// Application Tables
// ============================================================

// Test types: PK is now the string identifier (e.g. 'focus-form')
export const testTypes = pgTable('test_types', {
  id: varchar('id', { length: 50 }).primaryKey(),  // 'focus-form' | 'focus-meaning' | 'form-meaning' | 'listening'
  name: varchar('name', { length: 100 }).notNull(),
  description: text('description'),
  icon: varchar('icon', { length: 50 }),
  color: varchar('color', { length: 50 }),
  duration: integer('duration'),
  questionCount: integer('question_count'),
  active: varchar('active', { length: 5 }).default('true').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
});

// Questions: testTypeId references testTypes.id (varchar PK)
export const questions = pgTable('questions', {
  id: serial('id').primaryKey(),
  testTypeId: varchar('test_type_id', { length: 50 }).notNull().references(() => testTypes.id),
  questionText: text('question_text').notNull(),
  optionA: text('option_a'),
  optionB: text('option_b'),
  optionC: text('option_c'),
  optionD: text('option_d'),
  correctAnswer: varchar('correct_answer', { length: 1 }),
  explanation: text('explanation'),
  // Grammar topic label (e.g. "Present Perfect") — shown to users for further study
  grammarTopic: varchar('grammar_topic', { length: 200 }),
  // Grammar sub-topic label (e.g. "Present Perfect: ever/never") — finer detail under grammarTopic
  subTopicGrammar: varchar('sub_topic_grammar', { length: 200 }),

  // Structured data for complex question types
  conversation: jsonb('conversation'),  // focus-meaning: [{speaker, text}]
  audioUrl: text('audio_url'),          // listening: audio file URL
  transcript: text('transcript'),       // listening: audio transcript
  article: jsonb('article'),            // form-meaning: {title, text, blanks[]}
  tapExercise: jsonb('tap_exercise').$type<{
    title: string;
    hint?: string;
    items: { prompt: string; choiceA: string; choiceB: string; correct: 0 | 1 }[];
    // สถานะของกิจกรรม: 'draft' | 'review' | 'published' | 'hidden' — ไม่ระบุ = published
    // ผู้เรียนเห็นเฉพาะ published (ดู src/lib/tap-visibility.ts)
    status?: 'draft' | 'review' | 'published' | 'hidden';
  }>(), // Tap & Select teaching questions embedded in a test set

  cefrLevel: varchar('cefr_level', { length: 10 }).notNull(),
  difficulty: varchar('difficulty', { length: 20 }),
  active: varchar('active', { length: 5 }).default('true').notNull(),
  orderIndex: integer('order_index').default(0),
  isDemo: boolean('is_demo').default(false).notNull(),
  demoOrder: integer('demo_order'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  // เวลาที่โจทย์/เฉลยถูกแก้จนคำตอบเก่าตัดสินความถูกผิดด้วยเฉลยปัจจุบันไม่ได้
  // สถิติของแอดมินจึงนับเฉพาะคำตอบที่ส่งหลังเวลานี้ (NULL = ยังไม่เคยรีเซ็ต → นับทุกคำตอบ)
  // ใช้ผ่าน countableAnswerFilter() ใน src/lib/question-stats.ts — ไม่กระทบหน้าผู้เรียน
  statsCutoffAt: timestamp('stats_cutoff_at'),
}, (table) => ({
  testTypeIdx: index('questions_test_type_idx').on(table.testTypeId),
  demoIdx: index('questions_demo_idx').on(table.testTypeId, table.isDemo),
  cefrIdx: index('questions_cefr_idx').on(table.cefrLevel),
  activeIdx: index('questions_active_idx').on(table.active),
}));

// Test-side explanations are managed independently, keyed by grammar topic.
export const testExplains = pgTable('test_explains', {
  id: serial('id').primaryKey(),
  // หัวข้อหลัก (ตัวแรกของ grammar_topics) — คงไว้เพื่อความเข้ากันได้ + ใช้เรียงในหน้าแอดมิน
  grammarTopic: varchar('grammar_topic', { length: 200 }).notNull().unique(),
  // หัวข้อทั้งหมดที่เนื้อหานี้เชื่อมกับข้อสอบ (trim + dedupe, ตัวแรก = หัวข้อหลักตาม grammarTopic)
  // ข้อสอบที่ grammar_topic ตรงกับหัวข้อใดหัวข้อหนึ่งในนี้จะใช้เนื้อหานี้ได้ทั้งหมด
  grammarTopics: jsonb('grammar_topics').$type<string[]>().default([]).notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  intro: text('intro'),
  sections: jsonb('sections').$type<Array<{
    type?: 'rule' | 'detailedRule' | 'importantNote' | 'practice' | 'formulaBreakdown' | 'typeBreakdown' | 'patternBreakdown';
    /** Layout "Core Formula breakdown" — เทียบสูตรซ้าย/ขวาทีละเคส */
    formula?: {
      cases: Array<{
        label: string;
        example: string;
        left: { sentence: string; note: string };
        right: { sentence: string; note: string };
      }>;
    };
    /** Layout "Type Breakdown" — ป้าย Type → โครงสร้าง → ประโยคตัวอย่าง → บรรทัดสรุป */
    typeBreakdown?: {
      cases: Array<{
        label: string;
        /** สีพื้นของป้าย Type (hex) — ไม่ระบุ = เขียวมาตรฐานของดีไซน์ */
        color?: string;
        description: string;
        structure: string;
        example: string;
        note: string;
      }>;
    };
    /** 'draft' = ยังไม่เสร็จ ไม่แสดงให้ผู้เรียน (ไม่ระบุ = 'published') */
    visibility?: 'draft' | 'published';
    heading?: string;
    body?: string;
    chip?: string;
    description?: string;
    rows?: Array<{ left: string; right?: string }>;
    examples?: Array<{ en: string; th?: string; ok?: boolean }>;
    /**
     * Mini Quiz — ใช้ได้กับทุก type: type 'practice' = การ์ดแยก,
     * type อื่น = ฝังต่อจากเนื้อหาการ์ดนั้นในกล่องขาวเดียวกัน
     */
    practice?: { questions: Array<{ sentence: string; options: string[]; answerIndex: number; explanation?: string }> };
    /** หัวข้อของการ์ด Mini Quiz ที่ฝังมากับการ์ดเนื้อหา (ไม่ระบุ = หัวข้อมาตรฐาน) */
    quizHeading?: string;
    tip?: string;
  }>>().default([]).notNull(),
  tip: text('tip'),
  // Test sets ที่จะเปิด overlay เนื้อหานี้ให้ผู้เรียนดูอัตโนมัติเมื่อเริ่มทำชุด
  // [] = ไม่ผูกกับชุดใด (ใช้จาก grammarTopic อย่างเดียวเหมือนเดิม)
  testSetIds: jsonb('test_set_ids').$type<number[]>().default([]).notNull(),
  // สถานะเนื้อหา: 'draft' | 'review' | 'published' | 'hidden' — ผู้เรียนเห็นเฉพาะ 'published'
  // (แทน is_published เดิม: true → published, false → draft ดู drizzle/0042)
  status: varchar('status', { length: 20 }).default('draft').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  statusIdx: index('test_explains_status_idx').on(table.status),
}));

export type DbTestExplain = typeof testExplains.$inferSelect;
export type NewTestExplain = typeof testExplains.$inferInsert;

// ============================================================
// Test Set Tables (Section → Test Set → Questions)
// ============================================================

// Test sets: a named group of 20 questions within a section
export const testSets = pgTable('test_sets', {
  id: serial('id').primaryKey(),
  sectionId: varchar('section_id', { length: 50 }).notNull().references(() => testTypes.id),
  name: varchar('name', { length: 100 }).notNull(),
  description: text('description'),
  orderIndex: integer('order_index').default(0).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  sectionIdx: index('test_sets_section_idx').on(table.sectionId),
  orderIdx: index('test_sets_order_idx').on(table.sectionId, table.orderIndex),
}));

// Junction: links questions to test sets (1 question can be in multiple sets)
export const testSetQuestions = pgTable('test_set_questions', {
  id: serial('id').primaryKey(),
  testSetId: integer('test_set_id').notNull().references(() => testSets.id, { onDelete: 'cascade' }),
  questionId: integer('question_id').notNull().references(() => questions.id, { onDelete: 'cascade' }),
  orderIndex: integer('order_index').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  setIdx: index('tsq_set_idx').on(table.testSetId),
  // DB สร้างด้วย CREATE UNIQUE INDEX (scripts/migrate-test-sets.ts) — ประกาศตรงกัน
  uniqueSetQuestion: uniqueIndex('tsq_unique').on(table.testSetId, table.questionId),
  // Migration 0044 — orderIndex ต้องไม่ซ้ำภายในชุดเดียวกัน
  uniqueSetOrder: uniqueIndex('tsq_set_order_unique').on(table.testSetId, table.orderIndex),
}));

// Test attempts: score stored as string (percentage with 2 decimal places)
export const testAttempts = pgTable('test_attempts', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  testTypeId: varchar('test_type_id', { length: 50 }).notNull().references(() => testTypes.id),
  // testSetId is nullable — old attempts (random) have null; new set-based attempts have a value
  testSetId: integer('test_set_id').references(() => testSets.id, { onDelete: 'set null' }),
  score: varchar('score', { length: 10 }),
  totalQuestions: integer('total_questions'),
  correctAnswers: integer('correct_answers'),
  // ผลลัพธ์ Full Test ที่คำนวณตอนส่ง — ให้หน้าสถิติ (/progress) แสดงระดับ
  // เดียวกับหน้าผลสอบ (เดิมประมาณจากเปอร์เซ็นต์คำตอบคนละตาราง)
  normalizedScore: integer('normalized_score'),
  cefrLevel: varchar('cefr_level', { length: 8 }),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
  status: varchar('status', { length: 20 }).default('in_progress').notNull(),
  currentLevels: jsonb('current_levels').$type<Record<string, string>>().default({}),
  timeRemainingSeconds: integer('time_remaining_seconds'),
  lastActivityAt: timestamp('last_activity_at'),
  adaptivePath: jsonb('adaptive_path').$type<Array<{
    questionId: number;
    testTypeId: string;
    cefrLevel: string;
    difficulty: string | null;
    wasCorrect: boolean;
    selectedAnswer: string;
    orderIndex: number;
    reused?: boolean;
  }>>().default([]),
  // Draft ของชุดที่ยังไม่ส่ง (ดู src/lib/test-draft.ts) — NULL = ไม่มีรอบค้าง
  // เก็บ { index, answers[], checked{}, choiceSeed } ของ "รอบที่กำลังทำ"
  // ทำให้เปิดแท็บใหม่/เปลี่ยนเครื่องแล้วทำต่อได้ (เดิมอยู่แค่ sessionStorage)
  draftState: jsonb('draft_state').$type<{
    index: number;
    answers: (string | null)[];
    checked: Record<number, {
      isCorrect: boolean;
      correctKey: string | null;
      correctText: string | null;
      explanation: string | null;
      answerProof: string | null;
      aiTutorReady: boolean | null;
    }>;
    choiceSeed: string | null;
  }>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  userIdIdx: index('test_attempts_user_id_idx').on(table.userId),
  testTypeIdx: index('test_attempts_test_type_idx').on(table.testTypeId),
  testSetIdx: index('test_attempts_set_idx').on(table.testSetId),
}));

// Per-question answers: stored for review and analytics
//
// questionId has NO foreign key on purpose. user_answers is an append-only
// history log: it must survive the deletion of a question. With the old
// ON DELETE CASCADE FK, deleting/importing questions silently wiped the
// answer history for every past attempt (attempt rows stayed, answers vanished
// — that is how ~9k completed attempts ended up with no per-item rows in
// 2026-06..08). Referential validity is enforced in the submit route, which
// rejects question ids that do not exist before writing.
export const userAnswers = pgTable('user_answers', {
  id: serial('id').primaryKey(),
  attemptId: integer('attempt_id').notNull().references(() => testAttempts.id, { onDelete: 'cascade' }),
  questionId: integer('question_id').notNull(),
  selectedAnswer: text('selected_answer').notNull(),
  isCorrect: boolean('is_correct').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  attemptIdx: index('user_answers_attempt_idx').on(table.attemptId),
  questionIdx: index('user_answers_question_idx').on(table.questionId),
}));

// Tap & Select เหตุผลที่ผู้เรียนพิมพ์ต่อข้อย่อย (itemIndex ภายใน question) — เก็บเฉพาะที่พิมพ์จริง
// admin ตั้งคะแนนเก็บรายเหตุผลได้ (rewardPoints) ผ่านหน้า admin/tap-reasons
export const tapReasonSubmissions = pgTable('tap_reason_submissions', {
  id: serial('id').primaryKey(),
  attemptId: integer('attempt_id').notNull().references(() => testAttempts.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  questionId: integer('question_id').notNull().references(() => questions.id, { onDelete: 'cascade' }),
  itemIndex: integer('item_index').notNull(),
  reason: text('reason').notNull(),
  isCorrect: boolean('is_correct').notNull(),
  // คะแนนเก็บที่ admin กำหนด — null = ยังไม่ได้ตั้งคะแนน
  rewardPoints: integer('reward_points'),
  scoredAt: timestamp('scored_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  attemptItemIdx: unique('tap_reason_submission_unique').on(table.attemptId, table.questionId, table.itemIndex),
  userIdx: index('tap_reason_submissions_user_idx').on(table.userId),
  unscoredIdx: index('tap_reason_submissions_unscored_idx').on(table.rewardPoints, table.createdAt),
}));

// Test feedback: user rating + comment after completing a test attempt
export const testFeedback = pgTable('test_feedback', {
  id: serial('id').primaryKey(),
  attemptId: integer('attempt_id').notNull().references(() => testAttempts.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  rating: integer('rating').notNull(),
  comment: text('comment'),
  isFeatured: boolean('is_featured').default(false).notNull(),
  featuredAt: timestamp('featured_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  uniqueAttempt: unique('test_feedback_attempt_unique').on(table.attemptId),
  featuredIdx: index('test_feedback_featured_idx').on(table.isFeatured, table.featuredAt),
  userIdx: index('test_feedback_user_idx').on(table.userId),
}));

// ผลสอบ CEFR จริงของ มทส. ที่ผู้ใช้แจ้งเอง (ผ่าน/ไม่ผ่าน A2) — ใช้ปรับเส้นตัดโซนของชุดวัดความพร้อม
// (src/lib/readiness-check/forms.ts) · 1 แถวต่อผู้ใช้ แจ้งซ้ำ = เขียนทับค่าล่าสุด · migration 0057
export const readinessOutcomes = pgTable('readiness_outcomes', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  passed: boolean('passed').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  uniqueUser: unique('readiness_outcomes_user_unique').on(table.userId),
}));

// User progress: averageScore is numeric(5,2) in Postgres — the pg driver
// returns it to JS as a string, which is why legacy code parseFloat()s it.
export const userProgress = pgTable('user_progress', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  testTypeId: varchar('test_type_id', { length: 50 }).notNull().references(() => testTypes.id),
  averageScore: numeric('average_score', { precision: 5, scale: 2 }),
  testsTaken: integer('tests_taken').default(0),
  lastAttemptAt: timestamp('last_attempt_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  userIdIdx: index('user_progress_user_id_idx').on(table.userId),
  testTypeIdx: index('user_progress_test_type_idx').on(table.testTypeId),
  // UNIQUE so the submit route can use ON CONFLICT for an atomic
  // read-modify-write of averageScore/testsTaken.
  uniqueUserTestType: uniqueIndex('user_progress_unique').on(table.userId, table.testTypeId),
}));

// ============================================================
// Articles (Grammar/Vocabulary Knowledge Base)
// ============================================================

export const articles = pgTable('articles', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  slug: varchar('slug', { length: 200 }).unique(),
  content: text('content').notNull().default(''),
  category: varchar('category', { length: 50 }),  // 'grammar' | 'vocabulary'
  section: varchar('section', { length: 50 }).default('must-know').notNull(), // 'must-know' | 'guide' | 'cefr'
  cefrLevel: varchar('cefr_level', { length: 10 }),
  tags: text('tags').array(),                       // e.g. ['subject-verb', 'present-tense']
  isPublished: boolean('is_published').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  slugIdx: index('articles_slug_idx').on(table.slug),
  categoryIdx: index('articles_category_idx').on(table.category),
  publishedIdx: index('articles_published_idx').on(table.isPublished),
}));

// Optional link: article ↔ question (for showing related article during review)
export const articleQuestions = pgTable('article_questions', {
  id: serial('id').primaryKey(),
  articleId: integer('article_id').notNull().references(() => articles.id, { onDelete: 'cascade' }),
  questionId: integer('question_id').notNull().references(() => questions.id, { onDelete: 'cascade' }),
}, (table) => ({
  articleIdx: index('aq_article_idx').on(table.articleId),
  questionIdx: index('aq_question_idx').on(table.questionId),
}));

// ============================================================
// Flashcards (User vocabulary cards created from reading)
// ============================================================

export const flashcards = pgTable('flashcards', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  term: text('term').notNull(),                        // คำศัพท์หรือวลีที่เลือก
  contextSentence: text('context_sentence'),           // ประโยคต้นฉบับที่เจอคำนั้น
  sourceType: varchar('source_type', { length: 20 }), // 'question' | 'article' | 'manual'
  sourceId: integer('source_id'),                     // questionId หรือ articleId (optional)
  userMeaning: text('user_meaning'),                  // คำแปลที่ผู้ใช้พิมพ์เอง
  dictData: jsonb('dict_data'),                       // raw data จาก Free Dictionary API
  status: varchar('status', { length: 20 }).default('new').notNull(), // 'new' | 'learning' | 'mastered'
  reviewCount: integer('review_count').default(0).notNull(),
  lastReviewedAt: timestamp('last_reviewed_at'),
  easeFactor: numeric('ease_factor', { precision: 3, scale: 2 }).default('2.5'), // SM-2 ease factor (min 1.3)
  reviewInterval: integer('review_interval').default(0).notNull(),    // days until next review
  nextReviewAt: timestamp('next_review_at'),                          // when card is due
  consecutiveCorrect: integer('consecutive_correct').default(0).notNull(), // correct streak
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  userIdx: index('flashcards_user_idx').on(table.userId),
  statusIdx: index('flashcards_status_idx').on(table.userId, table.status),
  termIdx: index('flashcards_term_idx').on(table.userId, table.term),
  dueIdx: index('flashcards_due_idx').on(table.userId, table.nextReviewAt),
}));

// ============================================================
// Vocabularies (Must-Know vocabulary list)
// ============================================================

export const vocabularies = pgTable('vocabularies', {
  id: serial('id').primaryKey(),
  word: varchar('word', { length: 100 }).notNull(),
  phonetic: varchar('phonetic', { length: 100 }),
  partOfSpeech: varchar('part_of_speech', { length: 30 }),
  definition: text('definition').notNull(),
  example: text('example'),
  thaiMeaning: varchar('thai_meaning', { length: 200 }).notNull(),
  cefrLevel: varchar('cefr_level', { length: 5 }).notNull(), // A1-C2
  topic: varchar('topic', { length: 100 }),
  isPublished: boolean('is_published').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  wordIdx: index('vocabularies_word_idx').on(table.word),
  levelIdx: index('vocabularies_level_idx').on(table.cefrLevel),
  topicIdx: index('vocabularies_topic_idx').on(table.topic),
}));

export type DbVocabulary = typeof vocabularies.$inferSelect;
export type NewVocabulary = typeof vocabularies.$inferInsert;

// ============================================================
// Drizzle-inferred types (for DB layer use)
// ============================================================

export type AuthUser = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type DbQuestion = typeof questions.$inferSelect;
export type NewQuestion = typeof questions.$inferInsert;
export type DbTestType = typeof testTypes.$inferSelect;
export type NewTestType = typeof testTypes.$inferInsert;
export type DbUserProgress = typeof userProgress.$inferSelect;
export type NewUserProgress = typeof userProgress.$inferInsert;
export type DbTestAttempt = typeof testAttempts.$inferSelect;
export type NewTestAttempt = typeof testAttempts.$inferInsert;
export type DbUserAnswer = typeof userAnswers.$inferSelect;
export type NewUserAnswer = typeof userAnswers.$inferInsert;
export type DbTestSet = typeof testSets.$inferSelect;
export type NewTestSet = typeof testSets.$inferInsert;
export type DbTestSetQuestion = typeof testSetQuestions.$inferSelect;
export type NewTestSetQuestion = typeof testSetQuestions.$inferInsert;
export type DbArticle = typeof articles.$inferSelect;
export type NewArticle = typeof articles.$inferInsert;
export type DbArticleQuestion = typeof articleQuestions.$inferSelect;
export type NewArticleQuestion = typeof articleQuestions.$inferInsert;
export type DbFlashcard = typeof flashcards.$inferSelect;
export type NewFlashcard = typeof flashcards.$inferInsert;
export type DbTestFeedback = typeof testFeedback.$inferSelect;
export type NewTestFeedback = typeof testFeedback.$inferInsert;

// ============================================================
// Question Reports (User-submitted problem reports)
// ============================================================

export const questionReports = pgTable('question_reports', {
  id: serial('id').primaryKey(),
  questionId: integer('question_id').notNull().references(() => questions.id, { onDelete: 'cascade' }),
  userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
  issueType: varchar('issue_type', { length: 50 }).notNull(),
  // 'wrong_answer' | 'missing_option' | 'unclear_language' | 'audio_problem' | 'other'
  comment: text('comment'),
  status: varchar('status', { length: 20 }).default('pending').notNull(),
  // 'pending' | 'in_progress' | 'resolved'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  questionIdx: index('qr_question_idx').on(table.questionId),
  statusIdx: index('qr_status_idx').on(table.status),
  userQuestionUnique: unique('qr_user_question_unique').on(table.questionId, table.userId),
}))

export type DbQuestionReport = typeof questionReports.$inferSelect;
export type NewQuestionReport = typeof questionReports.$inferInsert;

// ============================================================
// Contact Messages
// ============================================================

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 100 }),
  email: varchar('email', { length: 255 }),
  subject: varchar('subject', { length: 200 }),
  message: text('message').notNull(),
  isRead: boolean('is_read').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  isReadIdx: index('contact_messages_is_read_idx').on(table.isRead),
  userIdx: index('contact_messages_user_idx').on(table.userId),
}));

export type DbContactMessage = typeof contactMessages.$inferSelect;
export type NewContactMessage = typeof contactMessages.$inferInsert;

// ============================================================
// Question Selection Logs (Adaptive test selection tracking)
// ============================================================

export const questionSelectionLogs = pgTable('question_selection_logs', {
  id: serial('id').primaryKey(),
  attemptId: integer('attempt_id').notNull().references(() => testAttempts.id, { onDelete: 'cascade' }),
  testTypeId: varchar('test_type_id', { length: 50 }).notNull(),
  questionId: integer('question_id').notNull().references(() => questions.id, { onDelete: 'cascade' }),
  targetLevel: varchar('target_level', { length: 10 }).notNull(),
  selectedLevel: varchar('selected_level', { length: 10 }).notNull(),
  mode: varchar('mode', { length: 20 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  attemptIdx: index('qsl_attempt_idx').on(table.attemptId),
  typeIdx: index('qsl_type_idx').on(table.testTypeId),
  modeIdx: index('qsl_mode_idx').on(table.mode),
  createdAtIdx: index('qsl_created_at_idx').on(table.createdAt),
}));

export type DbQuestionSelectionLog = typeof questionSelectionLogs.$inferSelect;
export type NewQuestionSelectionLog = typeof questionSelectionLogs.$inferInsert;

// ============================================================
// Verb Bank (คลังกริยา 3 ช่อง — sidebar ในหน้าสอบ)
// Figma node 2654:1249 · เดิมเป็นข้อมูลตัวอย่าง hardcode ใน TestLayout
// ============================================================

export const verbBanks = pgTable('verb_banks', {
  id: serial('id').primaryKey(),
  v1: varchar('v1', { length: 100 }).notNull(),
  v2: varchar('v2', { length: 100 }).notNull(),
  v3: varchar('v3', { length: 100 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
}, (table) => ({
  v1Idx: index('verb_banks_v1_idx').on(table.v1),
  tripleUniq: uniqueIndex('verb_banks_v1_v2_v3_uniq').on(table.v1, table.v2, table.v3),
}));

export type DbVerbBank = typeof verbBanks.$inferSelect;
export type NewVerbBank = typeof verbBanks.$inferInsert;

// ============================================================
// AI Usage Logs (การใช้ AI จาก OpenRouter — วัด token/request รายคน)
// บันทึกแบบ fire-and-forget หลังเรียก evaluateTapReason สำเร็จ
// ============================================================

export const aiUsageLogs = pgTable('ai_usage_logs', {
  id: serial('id').primaryKey(),
  userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
  // 'tap_reason' — ฟีเจอร์ที่เรียก AI (รองรับฟีเจอร์ใหม่ในอนาคต)
  feature: varchar('feature', { length: 50 }).notNull(),
  model: varchar('model', { length: 200 }).notNull(),
  promptTokens: integer('prompt_tokens').notNull(),
  completionTokens: integer('completion_tokens').notNull(),
  totalTokens: integer('total_tokens').notNull(),
  // 'ok' | 'error' — error ยังกิน token อาจเกิดขึ้นก่อน parse fail
  status: varchar('status', { length: 20 }).notNull(),
  errorStatus: integer('error_status'),
  latencyMs: integer('latency_ms'),
  // 'correct' | 'partial' | 'incorrect' | 'unclear' — เฉพาะกรณี status = ok
  understanding: varchar('understanding', { length: 20 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  userIdx: index('ai_usage_logs_user_idx').on(table.userId),
  createdAtIdx: index('ai_usage_logs_created_at_idx').on(table.createdAt),
  featureIdx: index('ai_usage_logs_feature_idx').on(table.feature),
}));

export type DbAiUsageLog = typeof aiUsageLogs.$inferSelect;
export type NewAiUsageLog = typeof aiUsageLogs.$inferInsert;

// ─── AI Tutor (Figma 580:27829) ─────────────────────────────────────────────
// บทสนทนากับโมเดลของผู้เรียน (โหมด AI ในหน้าทำข้อสอบ)
// เก็บเฉพาะข้อความที่ "เรียกโมเดลจริง" — เทิร์นแรกที่เป็นคำอธิบายเดิมจาก
// questions.explanation ไม่ได้เก็บ (ดึงสดจาก DB ทุกครั้ง ลด token และไม่หลอกตัวเอง)
export const aiTutorMessages = pgTable('ai_tutor_messages', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  // migration 0050: ข้อสอบถูกลบ → เก็บข้อความไว้ให้วิเคราะห์ (question_id = NULL) แทนที่จะถูก cascade ลบ
  questionId: integer('question_id').references(() => questions.id, { onDelete: 'set null' }),
  // 'user' = คำถามของผู้เรียน (1 แถว = 1 การเรียกโมเดล) · 'assistant' = คำตอบของโมเดล
  role: varchar('role', { length: 20 }).notNull(),
  content: text('content').default('').notNull(),
  // 'pending' = จองโควตาแล้วกำลังเรียกโมเดล · 'ok' = สำเร็จ · 'failed' = ล้มเหลว (คืนโควตา)
  status: varchar('status', { length: 20 }).default('pending').notNull(),
  archived: boolean('archived').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  latencyMs: integer('latency_ms'),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  model: varchar('model', { length: 200 }),
  // คำตอบที่ผู้เรียนเลือกในข้อนี้ (คำนวณจาก proof ที่ลงชื่อไว้ฝั่ง server — ไม่รับจาก client)
  selectedAnswer: text('selected_answer'),
  // ผู้เรียนตอบถูกไหม (เทียบกับเฉลยใน DB)
  isCorrect: boolean('is_correct'),
  // หมวดคำถาม — เตรียมคอลัมน์ไว้ ยังไม่จัดอัตโนมัติ
  category: text('category'),
  // ครั้งนี้สลับไปใช้โมเดลสำรองไหม
  fallbackUsed: boolean('fallback_used'),
  // finish_reason ของโมเดล (stop / length …) ใช้แยกคำตอบที่ถูกตัด
  finishReason: text('finish_reason'),
  // รหัสรอบการทำข้อสอบ — แยกบทสนทนาต่อรอบ (migration 0049)
  // null = แถวเก่าที่ยังไม่ได้ผูกกับรอบ (ไม่แสดงในเธรด)
  attemptKey: text('attempt_key'),
}, (table) => ({
  threadIdx: index('ai_tutor_messages_thread_idx').on(table.userId, table.questionId, table.createdAt),
  quotaIdx: index('ai_tutor_messages_quota_idx').on(table.userId, table.questionId, table.status),
  questionIdx: index('ai_tutor_messages_question_idx').on(table.questionId),
  attemptIdx: index('ai_tutor_messages_attempt_idx').on(table.userId, table.questionId, table.attemptKey, table.createdAt),
}));

export type DbAiTutorMessage = typeof aiTutorMessages.$inferSelect;
export type NewAiTutorMessage = typeof aiTutorMessages.$inferInsert;

// ─── AI Tutor feedback (👍/👎 ของผู้เรียน) ─────────────────────────────────
export const aiTutorFeedback = pgTable('ai_tutor_feedback', {
  id: serial('id').primaryKey(),
  messageId: integer('message_id').notNull().references(() => aiTutorMessages.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  // 'up' = 👍 · 'down' = 👎
  value: varchar('value', { length: 10 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  // หนึ่งคนกดได้หนึ่งครั้งต่อข้อความ
  uniqueFeedback: unique('ai_tutor_feedback_unique').on(table.messageId, table.userId),
  userIdx: index('ai_tutor_feedback_user_idx').on(table.userId),
}));

export type DbAiTutorFeedback = typeof aiTutorFeedback.$inferSelect;
export type NewAiTutorFeedback = typeof aiTutorFeedback.$inferInsert;

// ─── ค่าตั้ง AI Tutor ที่ผู้ดูแลแก้ได้จากหน้า admin ─────────────────────
// key/value (value เป็น jsonb) — ค่าในตารางนี้ทับค่า env (env = ค่าตั้งต้น)
export const aiTutorSettings = pgTable('ai_tutor_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedBy: text('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// บันทึกการเปลี่ยนค่าโดยผู้ดูแล (ก่อน/หลัง) เพื่อตรวจย้อนหลังได้
export const aiTutorAdminAudit = pgTable('ai_tutor_admin_audit', {
  id: serial('id').primaryKey(),
  actorUserId: text('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  action: varchar('action', { length: 50 }).notNull(),
  target: varchar('target', { length: 200 }),
  before: jsonb('before'),
  after: jsonb('after'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  createdIdx: index('ai_tutor_admin_audit_created_idx').on(table.createdAt),
  actorIdx: index('ai_tutor_admin_audit_actor_idx').on(table.actorUserId),
}));

export type DbAiTutorSetting = typeof aiTutorSettings.$inferSelect;
export type DbAiTutorAdminAudit = typeof aiTutorAdminAudit.$inferSelect;

