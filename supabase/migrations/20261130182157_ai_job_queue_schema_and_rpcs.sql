-- ============================================================================
-- Migration: 20261130182157_ai_job_queue_schema_and_rpcs.sql
-- Domain: AI Job Queue Schema Hardening, Lease/Claim Indexes, and Worker RPCs
-- Implements: Task 7.1 (Migration B) — Phase 7 AI Queue Foundation
-- Rollback notes:
--   1. DROP FUNCTION IF EXISTS public.cancel_paper_processing_jobs(uuid, text);
--   2. DROP FUNCTION IF EXISTS public.fail_paper_processing_job(uuid, uuid, text, boolean, integer);
--   3. DROP FUNCTION IF EXISTS public.complete_paper_processing_job(uuid, uuid, text, jsonb, jsonb, jsonb, text, text, text, text, jsonb);
--   4. DROP FUNCTION IF EXISTS public.claim_next_paper_processing_job(uuid, integer);
--   5. DROP FUNCTION IF EXISTS public.enqueue_paper_processing_job(uuid, boolean);
--   6. DROP INDEX IF EXISTS public.idx_paper_processing_jobs_claim_active;
--   7. DROP INDEX IF EXISTS public.idx_paper_processing_jobs_active_paper;
--   8. ALTER TABLE public.paper_intelligence DROP COLUMN IF EXISTS source_checksum;
--   9. ALTER TABLE public.paper_processing_jobs
--        DROP CONSTRAINT IF EXISTS paper_processing_jobs_source_checksum_check,
--        DROP CONSTRAINT IF EXISTS paper_processing_jobs_max_attempts_check,
--        DROP COLUMN IF EXISTS source_checksum,
--        DROP COLUMN IF EXISTS max_attempts,
--        DROP COLUMN IF EXISTS worker_run_id,
--        DROP COLUMN IF EXISTS lease_expires_at;
-- ============================================================================

-- 1. Extend paper_processing_jobs with lease, attempt-cap, and checksum columns
ALTER TABLE public.paper_processing_jobs
  ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS worker_run_id uuid,
  ADD COLUMN IF NOT EXISTS max_attempts smallint NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS source_checksum text;

ALTER TABLE public.paper_processing_jobs
  DROP CONSTRAINT IF EXISTS paper_processing_jobs_max_attempts_check;
ALTER TABLE public.paper_processing_jobs
  ADD CONSTRAINT paper_processing_jobs_max_attempts_check
  CHECK (max_attempts > 0);

ALTER TABLE public.paper_processing_jobs
  DROP CONSTRAINT IF EXISTS paper_processing_jobs_source_checksum_check;
ALTER TABLE public.paper_processing_jobs
  ADD CONSTRAINT paper_processing_jobs_source_checksum_check
  CHECK (source_checksum IS NULL OR source_checksum ~ '^[a-f0-9]{64}$');

-- 2. Extend paper_intelligence with source_checksum so re-publish skips re-extraction only when checksum matches papers.checksum_sha256
ALTER TABLE public.paper_intelligence
  ADD COLUMN IF NOT EXISTS source_checksum text;

ALTER TABLE public.paper_intelligence
  DROP CONSTRAINT IF EXISTS paper_intelligence_source_checksum_check;
ALTER TABLE public.paper_intelligence
  ADD CONSTRAINT paper_intelligence_source_checksum_check
  CHECK (source_checksum IS NULL OR source_checksum ~ '^[a-f0-9]{64}$');

-- 3. Partial unique index: enforces at most one active (pending/processing) job per paper_id
CREATE UNIQUE INDEX IF NOT EXISTS idx_paper_processing_jobs_active_paper
  ON public.paper_processing_jobs (paper_id)
  WHERE status IN ('pending', 'processing');

-- 4. Partial claim index: speeds up claiming due pending jobs and reclaiming expired processing leases without indexing terminal rows
CREATE INDEX IF NOT EXISTS idx_paper_processing_jobs_claim_active
  ON public.paper_processing_jobs (status, scheduled_at, lease_expires_at, created_at)
  WHERE status IN ('pending', 'processing');

-- 5a. enqueue_paper_processing_job: idempotently queues a published paper unless active job or completed checksum match exists
CREATE OR REPLACE FUNCTION public.enqueue_paper_processing_job(
  p_paper_id uuid,
  p_force boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_paper record;
  v_active_job record;
  v_intel record;
  v_new_job_id uuid;
BEGIN
  IF p_paper_id IS NULL THEN
    RAISE EXCEPTION 'p_paper_id is required';
  END IF;

  SELECT id, is_published, checksum_sha256, storage_path
    INTO v_paper
  FROM public.papers
  WHERE id = p_paper_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Paper % not found', p_paper_id;
  END IF;

  IF NOT v_paper.is_published THEN
    RAISE EXCEPTION 'Cannot enqueue unpublished paper %', p_paper_id;
  END IF;

  IF v_paper.checksum_sha256 IS NULL OR v_paper.storage_path LIKE 'incoming/%' THEN
    RAISE EXCEPTION 'Cannot enqueue unfinalized paper %', p_paper_id;
  END IF;

  SELECT id, status
    INTO v_active_job
  FROM public.paper_processing_jobs
  WHERE paper_id = p_paper_id
    AND status IN ('pending'::public.paper_processing_status, 'processing'::public.paper_processing_status)
  LIMIT 1;

  IF FOUND THEN
    RETURN pg_catalog.jsonb_build_object(
      'enqueued', false,
      'job_id', v_active_job.id,
      'status', 'already_active',
      'job_status', v_active_job.status::text
    );
  END IF;

  IF NOT COALESCE(p_force, false) THEN
    SELECT id, status, source_checksum
      INTO v_intel
    FROM public.paper_intelligence
    WHERE paper_id = p_paper_id
    LIMIT 1;

    IF FOUND
       AND v_intel.status = 'completed'::public.paper_processing_status
       AND v_intel.source_checksum IS NOT DISTINCT FROM v_paper.checksum_sha256 THEN
      RETURN pg_catalog.jsonb_build_object(
        'enqueued', false,
        'job_id', NULL,
        'status', 'already_completed',
        'paper_intelligence_id', v_intel.id
      );
    END IF;
  END IF;

  INSERT INTO public.paper_processing_jobs (
    paper_id,
    status,
    scheduled_at,
    source_checksum
  )
  VALUES (
    p_paper_id,
    'pending'::public.paper_processing_status,
    pg_catalog.now(),
    v_paper.checksum_sha256
  )
  ON CONFLICT (paper_id) WHERE status IN ('pending', 'processing')
  DO NOTHING
  RETURNING id INTO v_new_job_id;

  IF v_new_job_id IS NULL THEN
    SELECT id, status
      INTO v_active_job
    FROM public.paper_processing_jobs
    WHERE paper_id = p_paper_id
      AND status IN ('pending'::public.paper_processing_status, 'processing'::public.paper_processing_status)
    LIMIT 1;

    RETURN pg_catalog.jsonb_build_object(
      'enqueued', false,
      'job_id', v_active_job.id,
      'status', 'already_active',
      'job_status', v_active_job.status::text
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'enqueued', true,
    'job_id', v_new_job_id,
    'status', 'pending'
  );
END;
$$;

-- 5b. claim_next_paper_processing_job: safely claims 1 due/expired job via FOR UPDATE SKIP LOCKED and moves exhausted jobs to dead_letter
CREATE OR REPLACE FUNCTION public.claim_next_paper_processing_job(
  p_worker_run_id uuid,
  p_lease_seconds integer DEFAULT 360
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_job public.paper_processing_jobs%ROWTYPE;
  v_claimed public.paper_processing_jobs%ROWTYPE;
  v_paper record;
  v_err text;
BEGIN
  IF p_worker_run_id IS NULL THEN
    RAISE EXCEPTION 'p_worker_run_id is required';
  END IF;

  IF p_lease_seconds IS NULL OR p_lease_seconds < 1 OR p_lease_seconds > 3600 THEN
    RAISE EXCEPTION 'p_lease_seconds must be between 1 and 3600';
  END IF;

  LOOP
    SELECT j.*
      INTO v_job
    FROM public.paper_processing_jobs j
    WHERE (
      j.status = 'pending'::public.paper_processing_status
      AND j.scheduled_at <= pg_catalog.now()
    )
    OR (
      j.status = 'processing'::public.paper_processing_status
      AND j.lease_expires_at IS NOT NULL
      AND j.lease_expires_at < pg_catalog.now()
    )
    ORDER BY j.scheduled_at ASC, j.created_at ASC
    FOR UPDATE OF j SKIP LOCKED
    LIMIT 1;

    EXIT WHEN NOT FOUND;

    IF v_job.attempt_count >= v_job.max_attempts THEN
      v_err := pg_catalog.left(
        COALESCE(NULLIF(pg_catalog.btrim(v_job.error_message), ''), 'Max attempts exhausted after lease expiry'),
        1000
      );

      UPDATE public.paper_processing_jobs
      SET status = 'dead_letter'::public.paper_processing_status,
          finished_at = pg_catalog.now(),
          lease_expires_at = NULL,
          worker_run_id = NULL,
          error_message = v_err
      WHERE id = v_job.id;

      INSERT INTO public.paper_intelligence (
        paper_id,
        status,
        error_message,
        processed_at
      )
      VALUES (
        v_job.paper_id,
        'failed'::public.paper_processing_status,
        v_err,
        pg_catalog.now()
      )
      ON CONFLICT (paper_id) DO UPDATE SET
        status = 'failed'::public.paper_processing_status,
        error_message = EXCLUDED.error_message,
        processed_at = EXCLUDED.processed_at;

      CONTINUE;
    END IF;

    SELECT id, is_published, storage_bucket, storage_path, checksum_sha256, file_size_bytes
      INTO v_paper
    FROM public.papers
    WHERE id = v_job.paper_id;

    IF NOT FOUND OR NOT v_paper.is_published THEN
      UPDATE public.paper_processing_jobs
      SET status = 'cancelled'::public.paper_processing_status,
          finished_at = pg_catalog.now(),
          lease_expires_at = NULL,
          worker_run_id = NULL,
          error_message = 'Paper unpublished or missing before claim'
      WHERE id = v_job.id;

      CONTINUE;
    END IF;

    UPDATE public.paper_processing_jobs
    SET status = 'processing'::public.paper_processing_status,
        attempt_count = v_job.attempt_count + 1,
        started_at = pg_catalog.now(),
        lease_expires_at = pg_catalog.now() + pg_catalog.make_interval(secs => p_lease_seconds),
        worker_run_id = p_worker_run_id,
        error_message = NULL
    WHERE id = v_job.id
    RETURNING * INTO v_claimed;

    RETURN pg_catalog.jsonb_build_object(
      'job_id', v_claimed.id,
      'paper_id', v_claimed.paper_id,
      'status', v_claimed.status::text,
      'attempt_count', v_claimed.attempt_count,
      'max_attempts', v_claimed.max_attempts,
      'worker_run_id', v_claimed.worker_run_id,
      'lease_expires_at', v_claimed.lease_expires_at,
      'source_checksum', COALESCE(v_claimed.source_checksum, v_paper.checksum_sha256),
      'storage_bucket', v_paper.storage_bucket,
      'storage_path', v_paper.storage_path,
      'checksum_sha256', v_paper.checksum_sha256,
      'file_size_bytes', v_paper.file_size_bytes
    );
  END LOOP;

  RETURN NULL;
END;
$$;

-- 5c. complete_paper_processing_job: atomically verifies active worker lease, upserts paper_intelligence, replaces paper_questions, and completes job
CREATE OR REPLACE FUNCTION public.complete_paper_processing_job(
  p_job_id uuid,
  p_worker_run_id uuid,
  p_extracted_text text,
  p_summary jsonb,
  p_syllabus_weightage jsonb,
  p_topic_frequency jsonb,
  p_model_provider text,
  p_model_name text,
  p_prompt_version text,
  p_source_checksum text DEFAULT NULL,
  p_questions jsonb DEFAULT '[]'::jsonb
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
BEGIN
  IF p_job_id IS NULL OR p_worker_run_id IS NULL THEN
    RAISE EXCEPTION 'p_job_id and p_worker_run_id are required';
  END IF;

  IF p_questions IS NOT NULL AND pg_catalog.jsonb_typeof(p_questions) <> 'array' THEN
    RAISE EXCEPTION 'p_questions must be a JSON array';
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
    error_message,
    processed_at
  )
  VALUES (
    v_job.paper_id,
    'completed'::public.paper_processing_status,
    p_extracted_text,
    p_summary,
    p_syllabus_weightage,
    p_topic_frequency,
    p_model_provider,
    p_model_name,
    p_prompt_version,
    COALESCE(p_source_checksum, v_job.source_checksum),
    NULL,
    pg_catalog.now()
  )
  ON CONFLICT (paper_id) DO UPDATE SET
    status = 'completed'::public.paper_processing_status,
    extracted_text = EXCLUDED.extracted_text,
    summary = EXCLUDED.summary,
    syllabus_weightage = EXCLUDED.syllabus_weightage,
    topic_frequency = EXCLUDED.topic_frequency,
    model_provider = EXCLUDED.model_provider,
    model_name = EXCLUDED.model_name,
    prompt_version = EXCLUDED.prompt_version,
    source_checksum = EXCLUDED.source_checksum,
    error_message = NULL,
    processed_at = pg_catalog.now()
  RETURNING id INTO v_intel_id;

  DELETE FROM public.paper_questions
  WHERE paper_intelligence_id = v_intel_id;

  INSERT INTO public.paper_questions (
    paper_intelligence_id,
    question_number,
    question_text,
    normalized_text,
    marks,
    section_label,
    unit_reference,
    topic_tags,
    display_order,
    metadata
  )
  SELECT
    v_intel_id,
    NULLIF(pg_catalog.btrim(q->>'question_number'), ''),
    q->>'question_text',
    NULLIF(pg_catalog.btrim(q->>'normalized_text'), ''),
    CASE
      WHEN q->>'marks' IS NULL OR pg_catalog.btrim(q->>'marks') = '' THEN NULL
      ELSE (q->>'marks')::numeric(6,2)
    END,
    NULLIF(pg_catalog.btrim(q->>'section_label'), ''),
    NULLIF(pg_catalog.btrim(q->>'unit_reference'), ''),
    COALESCE(
      ARRAY(
        SELECT pg_catalog.jsonb_array_elements_text(
          CASE
            WHEN pg_catalog.jsonb_typeof(q->'topic_tags') = 'array' THEN q->'topic_tags'
            ELSE '[]'::jsonb
          END
        )
      ),
      '{}'::text[]
    ),
    COALESCE(NULLIF((q->>'display_order')::integer, 0), ord::integer),
    COALESCE(
      CASE
        WHEN pg_catalog.jsonb_typeof(q->'metadata') = 'object' THEN q->'metadata'
        ELSE '{}'::jsonb
      END,
      '{}'::jsonb
    )
  FROM pg_catalog.jsonb_array_elements(COALESCE(p_questions, '[]'::jsonb)) WITH ORDINALITY AS t(q, ord);

  GET DIAGNOSTICS v_question_count = ROW_COUNT;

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

-- 5d. fail_paper_processing_job: reschedules transient errors with backoff or moves permanent/exhausted jobs to dead_letter and marks paper_intelligence failed
CREATE OR REPLACE FUNCTION public.fail_paper_processing_job(
  p_job_id uuid,
  p_worker_run_id uuid,
  p_error_message text,
  p_is_permanent boolean DEFAULT false,
  p_backoff_seconds integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_job public.paper_processing_jobs%ROWTYPE;
  v_err text;
  v_terminal boolean;
  v_delay integer;
BEGIN
  IF p_job_id IS NULL OR p_worker_run_id IS NULL THEN
    RAISE EXCEPTION 'p_job_id and p_worker_run_id are required';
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

  v_err := pg_catalog.left(
    COALESCE(NULLIF(pg_catalog.btrim(p_error_message), ''), 'Unknown processing error'),
    1000
  );

  v_terminal := COALESCE(p_is_permanent, false) OR (v_job.attempt_count >= v_job.max_attempts);

  IF v_terminal THEN
    UPDATE public.paper_processing_jobs
    SET status = 'dead_letter'::public.paper_processing_status,
        finished_at = pg_catalog.now(),
        lease_expires_at = NULL,
        error_message = v_err
    WHERE id = p_job_id;

    INSERT INTO public.paper_intelligence (
      paper_id,
      status,
      error_message,
      processed_at
    )
    VALUES (
      v_job.paper_id,
      'failed'::public.paper_processing_status,
      v_err,
      pg_catalog.now()
    )
    ON CONFLICT (paper_id) DO UPDATE SET
      status = 'failed'::public.paper_processing_status,
      error_message = EXCLUDED.error_message,
      processed_at = EXCLUDED.processed_at;

    RETURN pg_catalog.jsonb_build_object(
      'job_id', p_job_id,
      'status', 'dead_letter',
      'terminal', true,
      'attempt_count', v_job.attempt_count,
      'max_attempts', v_job.max_attempts
    );
  END IF;

  v_delay := COALESCE(
    p_backoff_seconds,
    pg_catalog.least(
      3600,
      (60 * pg_catalog.power(2::double precision, pg_catalog.greatest(0, v_job.attempt_count - 1)::double precision))::integer
    )
  );
  v_delay := pg_catalog.greatest(1, v_delay);

  UPDATE public.paper_processing_jobs
  SET status = 'pending'::public.paper_processing_status,
      scheduled_at = pg_catalog.now() + pg_catalog.make_interval(secs => v_delay),
      lease_expires_at = NULL,
      worker_run_id = NULL,
      error_message = v_err
  WHERE id = p_job_id;

  RETURN pg_catalog.jsonb_build_object(
    'job_id', p_job_id,
    'status', 'pending',
    'terminal', false,
    'attempt_count', v_job.attempt_count,
    'max_attempts', v_job.max_attempts,
    'retry_delay_seconds', v_delay
  );
END;
$$;

-- 5e. cancel_paper_processing_jobs: cancels active pending/processing jobs when a paper is unpublished
CREATE OR REPLACE FUNCTION public.cancel_paper_processing_jobs(
  p_paper_id uuid,
  p_reason text DEFAULT 'Cancelled'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_count integer := 0;
  v_reason text;
BEGIN
  IF p_paper_id IS NULL THEN
    RAISE EXCEPTION 'p_paper_id is required';
  END IF;

  v_reason := pg_catalog.left(
    COALESCE(NULLIF(pg_catalog.btrim(p_reason), ''), 'Cancelled'),
    500
  );

  UPDATE public.paper_processing_jobs
  SET status = 'cancelled'::public.paper_processing_status,
      finished_at = pg_catalog.now(),
      lease_expires_at = NULL,
      worker_run_id = NULL,
      error_message = v_reason
  WHERE paper_id = p_paper_id
    AND status IN ('pending'::public.paper_processing_status, 'processing'::public.paper_processing_status);

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN pg_catalog.jsonb_build_object(
    'paper_id', p_paper_id,
    'cancelled_count', v_count
  );
END;
$$;

-- 6. Strict privilege lockdown: service_role only (zero PUBLIC, anon, or authenticated execution)
REVOKE ALL ON FUNCTION public.enqueue_paper_processing_job(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_paper_processing_job(uuid, boolean) TO service_role;

REVOKE ALL ON FUNCTION public.claim_next_paper_processing_job(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_next_paper_processing_job(uuid, integer) TO service_role;

REVOKE ALL ON FUNCTION public.complete_paper_processing_job(uuid, uuid, text, jsonb, jsonb, jsonb, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_paper_processing_job(uuid, uuid, text, jsonb, jsonb, jsonb, text, text, text, text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.fail_paper_processing_job(uuid, uuid, text, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_paper_processing_job(uuid, uuid, text, boolean, integer) TO service_role;

REVOKE ALL ON FUNCTION public.cancel_paper_processing_jobs(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_paper_processing_jobs(uuid, text) TO service_role;
