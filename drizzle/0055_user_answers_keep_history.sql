-- Keep per-question answer history when a question is deleted.
--
-- Why: user_answers is an append-only history log. It must outlive the
-- questions it references. The old ON DELETE CASCADE FK on question_id meant
-- that deleting/importing questions silently erased the answer rows of every
-- past attempt while the test_attempts row stayed behind — that is how ~9k
-- completed attempts ended up with no per-item rows (2026-06..08).
--
-- Referential validity is enforced in the submit route (it rejects question
-- ids that do not exist before writing), so no FK is needed here.
--
-- Note: the production table accumulated duplicate FK constraints over time
-- (drizzle `_fk` + legacy `_fkey`). Drop both question_id FKs, and drop the
-- duplicate legacy attempt_id FK while keeping a single CASCADE FK so that
-- deleting an attempt still removes its own answers.

ALTER TABLE "user_answers" DROP CONSTRAINT IF EXISTS "user_answers_question_id_fkey";
ALTER TABLE "user_answers" DROP CONSTRAINT IF EXISTS "user_answers_question_id_questions_id_fk";

ALTER TABLE "user_answers" DROP CONSTRAINT IF EXISTS "user_answers_attempt_id_fkey";
