-- ============================================================================
-- Migration: 20261201131533_richer_question_schema_and_complete_rpc.sql
-- Domain: Richer AI Paper Intelligence & Hierarchical Question Schema (Task 7.2 Part A)
-- Purpose:
--   1. Add schema_version and document_quality to paper_intelligence.
--   2. Add parent_question_id (with self/same-paper guards), or_group_id,
--      question_type, confidence, extra_data, and partial indexes to paper_questions.
--   3. Update complete_paper_processing_job for two-pass parent resolution and
--      guarantee raw full-page extracted_text is never persisted (stored as NULL).
-- Rollback notes:
--   1. Restore previous 11-arg complete_paper_processing_job signature/body.
--   2. DROP TRIGGER IF EXISTS trg_paper_questions_parent_guard ON public.paper_questions;
--   3. DROP FUNCTION IF EXISTS public.trg_fn_paper_questions_parent_guard();
--   4. DROP INDEX IF EXISTS public.idx_paper_questions_or_group;
--   5. DROP INDEX IF EXISTS public.idx_paper_questions_parent;
--   6. ALTER TABLE public.paper_questions DROP COLUMN IF EXISTS extra_data, confidence, question_type, or_group_id, parent_question_id;
--   7. ALTER TABLE public.paper_intelligence DROP COLUMN IF EXISTS document_quality, schema_version;
-- ============================================================================

-- 1. Document-level versioning and quality assessment on paper_intelligence
ALTER TABLE public.paper_intelligence
  ADD COLUMN IF NOT EXISTS schema_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS document_quality jsonb NULL;

ALTER TABLE public.paper_intelligence
  DROP CONSTRAINT IF EXISTS paper_intelligence_schema_version_check;
ALTER TABLE public.paper_intelligence
  ADD CONSTRAINT paper_intelligence_schema_version_check
  CHECK (schema_version >= 1);

ALTER TABLE public.paper_intelligence
  DROP CONSTRAINT IF EXISTS paper_intelligence_document_quality_object;
ALTER TABLE public.paper_intelligence
  ADD CONSTRAINT paper_intelligence_document_quality_object
  CHECK (document_quality IS NULL OR pg_catalog.jsonb_typeof(document_quality) = 'object');

-- 2. Hierarchical sub-questions, OR-groups, confidence, and flexible per-question extras on paper_questions
ALTER TABLE public.paper_questions
  ADD COLUMN IF NOT EXISTS parent_question_id uuid NULL REFERENCES public.paper_questions(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS or_group_id uuid NULL,
  ADD COLUMN IF NOT EXISTS question_type text NULL,
  ADD COLUMN IF NOT EXISTS confidence numeric NULL,
  ADD COLUMN IF NOT EXISTS extra_data jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.paper_questions
  DROP CONSTRAINT IF EXISTS paper_questions_no_self_parent;
ALTER TABLE public.paper_questions
  ADD CONSTRAINT paper_questions_no_self_parent
  CHECK (parent_question_id IS NULL OR parent_question_id <> id);

ALTER TABLE public.paper_questions
  DROP CONSTRAINT IF EXISTS paper_questions_confidence_range;
ALTER TABLE public.paper_questions
  ADD CONSTRAINT paper_questions_confidence_range
  CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1));

ALTER TABLE public.paper_questions
  DROP CONSTRAINT IF EXISTS paper_questions_extra_data_object;
ALTER TABLE public.paper_questions
  ADD CONSTRAINT paper_questions_extra_data_object
  CHECK (pg_catalog.jsonb_typeof(extra_data) = 'object');

-- Trigger guard enforcing parent_question_id belongs to the exact same paper_intelligence_id (zero extra index storage)
CREATE OR REPLACE FUNCTION public.trg_fn_paper_questions_parent_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_parent_intel_id uuid;
BEGIN
  IF NEW.parent_question_id IS NOT NULL THEN
    IF NEW.parent_question_id = NEW.id THEN
      RAISE EXCEPTION 'Question % cannot reference itself as parent_question_id', NEW.id;
    END IF;

    SELECT paper_intelligence_id
      INTO v_parent_intel_id
    FROM public.paper_questions
    WHERE id = NEW.parent_question_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Parent question % not found', NEW.parent_question_id;
    END IF;

    IF v_parent_intel_id IS DISTINCT FROM NEW.paper_intelligence_id THEN
      RAISE EXCEPTION 'Parent question % belongs to a different paper_intelligence_id (%) than child (%)',
        NEW.parent_question_id, v_parent_intel_id, NEW.paper_intelligence_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_fn_paper_questions_parent_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_paper_questions_parent_guard ON public.paper_questions;
CREATE TRIGGER trg_paper_questions_parent_guard
  BEFORE INSERT OR UPDATE OF parent_question_id, paper_intelligence_id
  ON public.paper_questions
  FOR EACH ROW
  WHEN (NEW.parent_question_id IS NOT NULL)
  EXECUTE FUNCTION public.trg_fn_paper_questions_parent_guard();

-- Partial indexes: only index sub-questions and OR-alternative questions
CREATE INDEX IF NOT EXISTS idx_paper_questions_parent
  ON public.paper_questions (parent_question_id)
  WHERE parent_question_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_paper_questions_or_group
  ON public.paper_questions (or_group_id)
  WHERE or_group_id IS NOT NULL;

-- 3. Replace complete_paper_processing_job with two-pass parent resolution and richer fields
--    Note: extracted_text is always stored as NULL per founder decision (raw page text never persisted).
DROP FUNCTION IF EXISTS public.complete_paper_processing_job(uuid, uuid, text, jsonb, jsonb, jsonb, text, text, text, text, jsonb);

CREATE OR REPLACE FUNCTION public.complete_paper_processing_job(
  p_job_id uuid,
  p_worker_run_id uuid,
  p_extracted_text text DEFAULT NULL,
  p_summary jsonb DEFAULT '{}'::jsonb,
  p_syllabus_weightage jsonb DEFAULT '{}'::jsonb,
  p_topic_frequency jsonb DEFAULT '{}'::jsonb,
  p_model_provider text DEFAULT NULL,
  p_model_name text DEFAULT NULL,
  p_prompt_version text DEFAULT NULL,
  p_source_checksum text DEFAULT NULL,
  p_questions jsonb DEFAULT '[]'::jsonb,
  p_schema_version integer DEFAULT 1,
  p_document_quality jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_job public.paper_processing_jobs%ROWTYPE;
  v_intel_id uuid;
  v_question_count integer := 0;
  v_item record;
  v_local_key text;
  v_parent_key text;
  v_inserted_id uuid;
  v_child_id uuid;
  v_parent_id uuid;
  v_key_map jsonb := '{}'::jsonb;
BEGIN
  IF p_job_id IS NULL OR p_worker_run_id IS NULL THEN
    RAISE EXCEPTION 'p_job_id and p_worker_run_id are required';
  END IF;

  IF p_questions IS NOT NULL AND pg_catalog.jsonb_typeof(p_questions) <> 'array' THEN
    RAISE EXCEPTION 'p_questions must be a JSON array';
  END IF;

  IF p_schema_version IS NULL OR p_schema_version < 1 THEN
    RAISE EXCEPTION 'p_schema_version must be >= 1';
  END IF;

  IF p_document_quality IS NOT NULL AND pg_catalog.jsonb_typeof(p_document_quality) <> 'object' THEN
    RAISE EXCEPTION 'p_document_quality must be a JSON object when provided';
  END IF;

  SELECT *
    INTO v_job
  FROM public.paper_processing_jobs
  WHERE id = p_job_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job % not found', p_job_id;
  END IF;

  IF v_job.status <> 'processing'::public.paper_processing_status THEN
    RAISE EXCEPTION 'Job % is not in processing status (current: %)', p_job_id, v_job.status;
  END IF;

  IF v_job.worker_run_id IS DISTINCT FROM p_worker_run_id THEN
    RAISE EXCEPTION 'Worker run mismatch for job %', p_job_id;
  END IF;

  IF v_job.lease_expires_at IS NULL OR v_job.lease_expires_at < pg_catalog.now() THEN
    RAISE EXCEPTION 'Lease expired for job %', p_job_id;
  END IF;

  -- Persist structured intelligence only (extracted_text is intentionally forced NULL)
  INSERT INTO public.paper_intelligence (
    paper_id,
    status,
    extracted_text,
    summary,
    syllabus_weightage,
    topic_frequency,
    model_provider,
    model_name,
    prompt_version,
    source_checksum,
    schema_version,
    document_quality,
    error_message,
    processed_at
  )
  VALUES (
    v_job.paper_id,
    'completed'::public.paper_processing_status,
    NULL,
    p_summary,
    p_syllabus_weightage,
    p_topic_frequency,
    p_model_provider,
    p_model_name,
    p_prompt_version,
    COALESCE(p_source_checksum, v_job.source_checksum),
    p_schema_version,
    p_document_quality,
    NULL,
    pg_catalog.now()
  )
  ON CONFLICT (paper_id) DO UPDATE SET
    status = 'completed'::public.paper_processing_status,
    extracted_text = NULL,
    summary = EXCLUDED.summary,
    syllabus_weightage = EXCLUDED.syllabus_weightage,
    topic_frequency = EXCLUDED.topic_frequency,
    model_provider = EXCLUDED.model_provider,
    model_name = EXCLUDED.model_name,
    prompt_version = EXCLUDED.prompt_version,
    source_checksum = EXCLUDED.source_checksum,
    schema_version = EXCLUDED.schema_version,
    document_quality = EXCLUDED.document_quality,
    error_message = NULL,
    processed_at = pg_catalog.now()
  RETURNING id INTO v_intel_id;

  DELETE FROM public.paper_questions
  WHERE paper_intelligence_id = v_intel_id;

  -- Pass 1: Insert all questions with parent_question_id = NULL, recording local_key -> DB UUID
  FOR v_item IN
    SELECT t.q, t.ord
    FROM pg_catalog.jsonb_array_elements(COALESCE(p_questions, '[]'::jsonb)) WITH ORDINALITY AS t(q, ord)
  LOOP
    v_local_key := COALESCE(NULLIF(pg_catalog.btrim(v_item.q->>'local_key'), ''), v_item.ord::text);

    IF v_key_map ? v_local_key THEN
      RAISE EXCEPTION 'Duplicate question local_key % in p_questions', v_local_key;
    END IF;

    INSERT INTO public.paper_questions (
      paper_intelligence_id,
      parent_question_id,
      or_group_id,
      question_number,
      question_text,
      normalized_text,
      marks,
      section_label,
      unit_reference,
      topic_tags,
      display_order,
      question_type,
      confidence,
      extra_data,
      metadata
    )
    VALUES (
      v_intel_id,
      NULL,
      NULLIF(pg_catalog.btrim(v_item.q->>'or_group_id'), '')::uuid,
      NULLIF(pg_catalog.btrim(v_item.q->>'question_number'), ''),
      v_item.q->>'question_text',
      NULLIF(pg_catalog.btrim(v_item.q->>'normalized_text'), ''),
      CASE
        WHEN v_item.q->>'marks' IS NULL OR pg_catalog.btrim(v_item.q->>'marks') = '' THEN NULL
        ELSE (v_item.q->>'marks')::numeric(6,2)
      END,
      NULLIF(pg_catalog.btrim(v_item.q->>'section_label'), ''),
      NULLIF(pg_catalog.btrim(v_item.q->>'unit_reference'), ''),
      COALESCE(
        ARRAY(
          SELECT pg_catalog.jsonb_array_elements_text(
            CASE
              WHEN pg_catalog.jsonb_typeof(v_item.q->'topic_tags') = 'array' THEN v_item.q->'topic_tags'
              ELSE '[]'::jsonb
            END
          )
        ),
        '{}'::text[]
      ),
      COALESCE(NULLIF((v_item.q->>'display_order')::integer, 0), v_item.ord::integer),
      NULLIF(pg_catalog.btrim(v_item.q->>'question_type'), ''),
      CASE
        WHEN v_item.q->>'confidence' IS NULL OR pg_catalog.btrim(v_item.q->>'confidence') = '' THEN NULL
        ELSE (v_item.q->>'confidence')::numeric
      END,
      COALESCE(
        CASE
          WHEN pg_catalog.jsonb_typeof(v_item.q->'extra_data') = 'object' THEN v_item.q->'extra_data'
          ELSE '{}'::jsonb
        END,
        '{}'::jsonb
      ),
      COALESCE(
        CASE
          WHEN pg_catalog.jsonb_typeof(v_item.q->'metadata') = 'object' THEN v_item.q->'metadata'
          ELSE '{}'::jsonb
        END,
        '{}'::jsonb
      )
    )
    RETURNING id INTO v_inserted_id;

    v_key_map := v_key_map || pg_catalog.jsonb_build_object(v_local_key, v_inserted_id::text);
    v_question_count := v_question_count + 1;
  END LOOP;

  -- Pass 2: Resolve parent_local_key references now that every question row has a DB UUID
  FOR v_item IN
    SELECT t.q, t.ord
    FROM pg_catalog.jsonb_array_elements(COALESCE(p_questions, '[]'::jsonb)) WITH ORDINALITY AS t(q, ord)
  LOOP
    v_parent_key := NULLIF(pg_catalog.btrim(v_item.q->>'parent_local_key'), '');
    IF v_parent_key IS NOT NULL THEN
      v_local_key := COALESCE(NULLIF(pg_catalog.btrim(v_item.q->>'local_key'), ''), v_item.ord::text);

      IF NOT (v_key_map ? v_parent_key) THEN
        RAISE EXCEPTION 'Unknown parent_local_key % referenced by question %', v_parent_key, v_local_key;
      END IF;

      v_child_id := (v_key_map ->> v_local_key)::uuid;
      v_parent_id := (v_key_map ->> v_parent_key)::uuid;

      UPDATE public.paper_questions
      SET parent_question_id = v_parent_id
      WHERE id = v_child_id;
    END IF;
  END LOOP;

  UPDATE public.paper_processing_jobs
  SET status = 'completed'::public.paper_processing_status,
      finished_at = pg_catalog.now(),
      lease_expires_at = NULL,
      error_message = NULL
  WHERE id = p_job_id;

  RETURN pg_catalog.jsonb_build_object(
    'completed', true,
    'job_id', p_job_id,
    'paper_intelligence_id', v_intel_id,
    'questions_inserted', v_question_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_paper_processing_job(uuid, uuid, text, jsonb, jsonb, jsonb, text, text, text, text, jsonb, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_paper_processing_job(uuid, uuid, text, jsonb, jsonb, jsonb, text, text, text, text, jsonb, integer, jsonb) TO service_role;
