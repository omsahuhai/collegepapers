-- ============================================================================
-- Migration: 20261202094709_broaden_comparison_group_identity.sql
-- Domain: Broaden Comparison Group Identity (Local Subjects + Internal Assessment Types)
-- Implements: Task 7.2d (Phase 7)
-- Rollback notes:
--   1. Restore Task 7.2b 6-arg get_or_create_comparison_group, complete_paper_processing_job,
--      claim_next_paper_processing_job, and complete_group_analysis_job.
--   2. DROP FUNCTION IF EXISTS public.resolve_paper_comparison_group(uuid, uuid, uuid, uuid, uuid, uuid, uuid, uuid);
--   3. DROP TRIGGER IF EXISTS trg_paper_comparison_groups_assessment_type_guard ON public.paper_comparison_groups;
--   4. DROP FUNCTION IF EXISTS public.trg_fn_paper_comparison_groups_assessment_type_guard();
--   5. DROP INDEX IF EXISTS public.idx_paper_comparison_groups_identity_unique;
--   6. DROP INDEX IF EXISTS public.idx_paper_comparison_groups_assessment_type;
--   7. DROP INDEX IF EXISTS public.idx_paper_comparison_groups_local_subject;
--   8. ALTER TABLE public.paper_comparison_groups DROP CONSTRAINT IF EXISTS paper_comparison_groups_subject_xor;
--   9. ALTER TABLE public.paper_comparison_groups DROP COLUMN IF EXISTS assessment_type_id, DROP COLUMN IF EXISTS offering_local_subject_id;
--  10. Restore NOT NULL on paper_comparison_groups.scheme_subject_id and 6-column UNIQUE constraint.
-- ============================================================================

-- 1. Broaden paper_comparison_groups identity: scheme_subject_id XOR offering_local_subject_id, plus assessment_type_id
ALTER TABLE public.paper_comparison_groups
  ALTER COLUMN scheme_subject_id DROP NOT NULL;

ALTER TABLE public.paper_comparison_groups
  ADD COLUMN offering_local_subject_id uuid NULL REFERENCES public.offering_local_subjects(id) ON DELETE RESTRICT,
  ADD COLUMN assessment_type_id uuid NULL REFERENCES public.assessment_types(id) ON DELETE RESTRICT;

ALTER TABLE public.paper_comparison_groups
  DROP CONSTRAINT IF EXISTS paper_comparison_groups_subject_xor;
ALTER TABLE public.paper_comparison_groups
  ADD CONSTRAINT paper_comparison_groups_subject_xor CHECK (
    (scheme_subject_id IS NOT NULL AND offering_local_subject_id IS NULL) OR
    (scheme_subject_id IS NULL AND offering_local_subject_id IS NOT NULL)
  );

CREATE INDEX idx_paper_comparison_groups_local_subject
  ON public.paper_comparison_groups (offering_local_subject_id)
  WHERE offering_local_subject_id IS NOT NULL;

CREATE INDEX idx_paper_comparison_groups_assessment_type
  ON public.paper_comparison_groups (assessment_type_id)
  WHERE assessment_type_id IS NOT NULL;

-- Replace 6-column constraint with sentinel-coalesced expression unique index so NULLable
-- scheme_subject_id, offering_local_subject_id, and assessment_type_id collide deterministically
ALTER TABLE public.paper_comparison_groups
  DROP CONSTRAINT IF EXISTS paper_comparison_groups_identity_unique;

CREATE UNIQUE INDEX idx_paper_comparison_groups_identity_unique
  ON public.paper_comparison_groups (
    conducting_institution_id,
    examination_category_id,
    academic_program_id,
    academic_scheme_id,
    semester_id,
    COALESCE(scheme_subject_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(offering_local_subject_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(assessment_type_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

-- 2. Cross-table trigger enforcing assessment_type_id presence/absence & D1/D1a institution scope
CREATE OR REPLACE FUNCTION public.trg_fn_paper_comparison_groups_assessment_type_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_category_code public.examination_category_code;
  v_assessment_inst uuid;
  v_assessment_cat uuid;
BEGIN
  SELECT ec.category_code
    INTO v_category_code
  FROM public.examination_categories ec
  WHERE ec.id = NEW.examination_category_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown examination_category_id %', NEW.examination_category_id;
  END IF;

  IF v_category_code = 'internal_exams'::public.examination_category_code THEN
    IF NEW.assessment_type_id IS NULL THEN
      RAISE EXCEPTION 'Comparison Group Invariant Violation: Internal examination groups require assessment_type_id';
    END IF;

    SELECT at.institution_id, at.examination_category_id
      INTO v_assessment_inst, v_assessment_cat
    FROM public.assessment_types at
    WHERE at.id = NEW.assessment_type_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Unknown assessment_type_id %', NEW.assessment_type_id;
    END IF;

    IF v_assessment_inst IS DISTINCT FROM NEW.conducting_institution_id THEN
      RAISE EXCEPTION 'D1a Invariant Violation: Comparison group assessment_type_id (%) must belong to conducting_institution_id (%)',
        NEW.assessment_type_id, NEW.conducting_institution_id;
    END IF;

    IF v_assessment_cat IS DISTINCT FROM NEW.examination_category_id THEN
      RAISE EXCEPTION 'Comparison Group Invariant Violation: assessment_type_id (%) category (%) does not match group category (%)',
        NEW.assessment_type_id, v_assessment_cat, NEW.examination_category_id;
    END IF;
  ELSE
    IF NEW.assessment_type_id IS NOT NULL THEN
      RAISE EXCEPTION 'Comparison Group Invariant Violation: Semester examination groups cannot have assessment_type_id';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_fn_paper_comparison_groups_assessment_type_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_paper_comparison_groups_assessment_type_guard ON public.paper_comparison_groups;
CREATE TRIGGER trg_paper_comparison_groups_assessment_type_guard
  BEFORE INSERT OR UPDATE OF examination_category_id, assessment_type_id, conducting_institution_id
  ON public.paper_comparison_groups
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_paper_comparison_groups_assessment_type_guard();

-- 3. Update get_or_create_comparison_group (drop old 6-arg overload first)
DROP FUNCTION IF EXISTS public.get_or_create_comparison_group(uuid, uuid, uuid, uuid, uuid, uuid);

CREATE OR REPLACE FUNCTION public.get_or_create_comparison_group(
  p_conducting_institution_id uuid,
  p_examination_category_id uuid,
  p_academic_program_id uuid,
  p_academic_scheme_id uuid,
  p_semester_id uuid,
  p_scheme_subject_id uuid DEFAULT NULL,
  p_offering_local_subject_id uuid DEFAULT NULL,
  p_assessment_type_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_group_id uuid;
BEGIN
  IF p_conducting_institution_id IS NULL
     OR p_examination_category_id IS NULL
     OR p_academic_program_id IS NULL
     OR p_academic_scheme_id IS NULL
     OR p_semester_id IS NULL THEN
    RAISE EXCEPTION 'p_conducting_institution_id, p_examination_category_id, p_academic_program_id, p_academic_scheme_id, and p_semester_id are required';
  END IF;

  IF (p_scheme_subject_id IS NOT NULL AND p_offering_local_subject_id IS NOT NULL)
     OR (p_scheme_subject_id IS NULL AND p_offering_local_subject_id IS NULL) THEN
    RAISE EXCEPTION 'Exactly one of p_scheme_subject_id or p_offering_local_subject_id must be non-null';
  END IF;

  INSERT INTO public.paper_comparison_groups (
    conducting_institution_id,
    examination_category_id,
    academic_program_id,
    academic_scheme_id,
    semester_id,
    scheme_subject_id,
    offering_local_subject_id,
    assessment_type_id,
    needs_recompute
  )
  VALUES (
    p_conducting_institution_id,
    p_examination_category_id,
    p_academic_program_id,
    p_academic_scheme_id,
    p_semester_id,
    p_scheme_subject_id,
    p_offering_local_subject_id,
    p_assessment_type_id,
    true
  )
  ON CONFLICT (
    conducting_institution_id,
    examination_category_id,
    academic_program_id,
    academic_scheme_id,
    semester_id,
    (COALESCE(scheme_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    (COALESCE(offering_local_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    (COALESCE(assessment_type_id, '00000000-0000-0000-0000-000000000000'::uuid))
  )
  DO UPDATE SET
    needs_recompute = true
  RETURNING id INTO v_group_id;

  RETURN v_group_id;
END;
$$;

-- 4. Null-safe paper -> comparison group resolver helper (returns NULL on untagged internal papers or missing subject)
CREATE OR REPLACE FUNCTION public.resolve_paper_comparison_group(
  p_conducting_institution_id uuid,
  p_examination_category_id uuid,
  p_academic_program_id uuid,
  p_academic_scheme_id uuid,
  p_semester_id uuid,
  p_scheme_subject_id uuid,
  p_offering_local_subject_id uuid,
  p_assessment_type_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_category_code public.examination_category_code;
BEGIN
  IF p_conducting_institution_id IS NULL
     OR p_examination_category_id IS NULL
     OR p_academic_program_id IS NULL
     OR p_academic_scheme_id IS NULL
     OR p_semester_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF (p_scheme_subject_id IS NULL AND p_offering_local_subject_id IS NULL)
     OR (p_scheme_subject_id IS NOT NULL AND p_offering_local_subject_id IS NOT NULL) THEN
    RETURN NULL;
  END IF;

  SELECT ec.category_code
    INTO v_category_code
  FROM public.examination_categories ec
  WHERE ec.id = p_examination_category_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_category_code = 'internal_exams'::public.examination_category_code
     AND p_assessment_type_id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN public.get_or_create_comparison_group(
    p_conducting_institution_id,
    p_examination_category_id,
    p_academic_program_id,
    p_academic_scheme_id,
    p_semester_id,
    p_scheme_subject_id,
    p_offering_local_subject_id,
    CASE
      WHEN v_category_code = 'internal_exams'::public.examination_category_code
        THEN p_assessment_type_id
      ELSE NULL
    END
  );
END;
$$;

-- 5. Update complete_paper_processing_job to resolve scheme OR local subject + internal assessment_type_id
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
  v_paper public.papers%ROWTYPE;
  v_intel_id uuid;
  v_question_count integer := 0;
  v_item record;
  v_local_key text;
  v_parent_key text;
  v_inserted_id uuid;
  v_child_id uuid;
  v_parent_id uuid;
  v_key_map jsonb := '{}'::jsonb;
  v_comparison_group_id uuid := NULL;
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

  IF v_job.job_type <> 'paper_extraction'::public.ai_job_type OR v_job.paper_id IS NULL THEN
    RAISE EXCEPTION 'Job % is not a valid paper_extraction job', p_job_id;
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

  SELECT *
    INTO v_paper
  FROM public.papers
  WHERE id = v_job.paper_id;

  IF FOUND THEN
    v_comparison_group_id := public.resolve_paper_comparison_group(
      v_paper.conducting_institution_id,
      v_paper.examination_category_id,
      v_paper.academic_program_id,
      v_paper.academic_scheme_id,
      v_paper.semester_id,
      v_paper.scheme_subject_id,
      v_paper.offering_local_subject_id,
      v_paper.assessment_type_id
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'completed', true,
    'job_id', p_job_id,
    'paper_intelligence_id', v_intel_id,
    'questions_inserted', v_question_count,
    'comparison_group_id', v_comparison_group_id
  );
END;
$$;

-- 6. Update claim_next_paper_processing_job (group payload includes offering_local_subject_id & assessment_type_id)
--    and complete_group_analysis_job (NULL-safe IS NOT DISTINCT FROM boundary on broadened identity)
CREATE OR REPLACE FUNCTION public.claim_next_paper_processing_job(
  p_worker_run_id uuid,
  p_lease_seconds integer DEFAULT 360,
  p_job_type public.ai_job_type DEFAULT 'paper_extraction'::public.ai_job_type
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
  v_group record;
  v_err text;
BEGIN
  IF p_worker_run_id IS NULL THEN
    RAISE EXCEPTION 'p_worker_run_id is required';
  END IF;

  IF p_lease_seconds IS NULL OR p_lease_seconds < 1 OR p_lease_seconds > 3600 THEN
    RAISE EXCEPTION 'p_lease_seconds must be between 1 and 3600';
  END IF;

  IF p_job_type IS NULL THEN
    RAISE EXCEPTION 'p_job_type is required';
  END IF;

  LOOP
    SELECT j.*
      INTO v_job
    FROM public.paper_processing_jobs j
    WHERE j.job_type = p_job_type
      AND (
        (
          j.status = 'pending'::public.paper_processing_status
          AND j.scheduled_at <= pg_catalog.now()
        )
        OR (
          j.status = 'processing'::public.paper_processing_status
          AND j.lease_expires_at IS NOT NULL
          AND j.lease_expires_at < pg_catalog.now()
        )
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

      IF v_job.job_type = 'paper_extraction'::public.ai_job_type AND v_job.paper_id IS NOT NULL THEN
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
      END IF;

      CONTINUE;
    END IF;

    IF v_job.job_type = 'paper_extraction'::public.ai_job_type THEN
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
        'job_type', v_claimed.job_type::text,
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
    ELSE
      SELECT id, conducting_institution_id, examination_category_id, academic_program_id,
             academic_scheme_id, semester_id, scheme_subject_id,
             offering_local_subject_id, assessment_type_id, needs_recompute
        INTO v_group
      FROM public.paper_comparison_groups
      WHERE id = v_job.target_comparison_group_id;

      IF NOT FOUND THEN
        UPDATE public.paper_processing_jobs
        SET status = 'cancelled'::public.paper_processing_status,
            finished_at = pg_catalog.now(),
            lease_expires_at = NULL,
            worker_run_id = NULL,
            error_message = 'Comparison group missing before claim'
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
        'job_type', v_claimed.job_type::text,
        'target_comparison_group_id', v_claimed.target_comparison_group_id,
        'status', v_claimed.status::text,
        'attempt_count', v_claimed.attempt_count,
        'max_attempts', v_claimed.max_attempts,
        'worker_run_id', v_claimed.worker_run_id,
        'lease_expires_at', v_claimed.lease_expires_at,
        'conducting_institution_id', v_group.conducting_institution_id,
        'examination_category_id', v_group.examination_category_id,
        'academic_program_id', v_group.academic_program_id,
        'academic_scheme_id', v_group.academic_scheme_id,
        'semester_id', v_group.semester_id,
        'scheme_subject_id', v_group.scheme_subject_id,
        'offering_local_subject_id', v_group.offering_local_subject_id,
        'assessment_type_id', v_group.assessment_type_id,
        'needs_recompute', v_group.needs_recompute
      );
    END IF;
  END LOOP;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_group_analysis_job(
  p_job_id uuid,
  p_worker_run_id uuid,
  p_cluster_assignments jsonb DEFAULT '[]'::jsonb,
  p_analytics jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_job public.paper_processing_jobs%ROWTYPE;
  v_group public.paper_comparison_groups%ROWTYPE;
  v_item jsonb;
  v_cluster_id uuid;
  v_raw_cluster_id text;
  v_rep_text text;
  v_q_ids uuid[];
  v_expected_count integer;
  v_assigned_count integer;
  v_total_clustered integer := 0;
  v_clusters_saved integer := 0;
  v_kept_cluster_ids uuid[] := '{}'::uuid[];
  v_schema_version integer;
  v_topic_freq jsonb;
  v_marks_dist jsonb;
  v_year_trends jsonb;
  v_pattern_changes jsonb;
  v_analytics_id uuid;
BEGIN
  IF p_job_id IS NULL OR p_worker_run_id IS NULL THEN
    RAISE EXCEPTION 'p_job_id and p_worker_run_id are required';
  END IF;

  IF p_cluster_assignments IS NOT NULL AND pg_catalog.jsonb_typeof(p_cluster_assignments) <> 'array' THEN
    RAISE EXCEPTION 'p_cluster_assignments must be a JSON array';
  END IF;

  IF p_analytics IS NOT NULL AND pg_catalog.jsonb_typeof(p_analytics) <> 'object' THEN
    RAISE EXCEPTION 'p_analytics must be a JSON object';
  END IF;

  SELECT *
    INTO v_job
  FROM public.paper_processing_jobs
  WHERE id = p_job_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job % not found', p_job_id;
  END IF;

  IF v_job.job_type <> 'group_analysis'::public.ai_job_type OR v_job.target_comparison_group_id IS NULL THEN
    RAISE EXCEPTION 'Job % is not a valid group_analysis job', p_job_id;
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

  SELECT *
    INTO v_group
  FROM public.paper_comparison_groups
  WHERE id = v_job.target_comparison_group_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Comparison group % not found', v_job.target_comparison_group_id;
  END IF;

  UPDATE public.paper_questions pq
  SET question_cluster_id = NULL
  FROM public.question_clusters qc
  WHERE pq.question_cluster_id = qc.id
    AND qc.comparison_group_id = v_group.id;

  FOR v_item IN
    SELECT elem
    FROM pg_catalog.jsonb_array_elements(COALESCE(p_cluster_assignments, '[]'::jsonb)) AS elem
  LOOP
    IF pg_catalog.jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Each element in p_cluster_assignments must be a JSON object';
    END IF;

    IF v_item ? 'question_ids' AND v_item->'question_ids' IS NOT NULL
       AND pg_catalog.jsonb_typeof(v_item->'question_ids') <> 'array' THEN
      RAISE EXCEPTION 'question_ids in p_cluster_assignments must be a JSON array';
    END IF;

    v_raw_cluster_id := NULLIF(pg_catalog.btrim(v_item->>'cluster_id'), '');
    v_rep_text := COALESCE(
      NULLIF(pg_catalog.btrim(v_item->>'representative_question_text'), ''),
      NULLIF(pg_catalog.btrim(v_item->>'representative_text'), '')
    );

    IF v_raw_cluster_id IS NOT NULL THEN
      v_cluster_id := v_raw_cluster_id::uuid;
      UPDATE public.question_clusters
      SET representative_question_text = v_rep_text
      WHERE id = v_cluster_id
        AND comparison_group_id = v_group.id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Cluster % does not belong to comparison group %', v_cluster_id, v_group.id;
      END IF;
    ELSE
      INSERT INTO public.question_clusters (
        comparison_group_id,
        representative_question_text
      )
      VALUES (
        v_group.id,
        v_rep_text
      )
      RETURNING id INTO v_cluster_id;
    END IF;

    v_kept_cluster_ids := pg_catalog.array_append(v_kept_cluster_ids, v_cluster_id);
    v_clusters_saved := v_clusters_saved + 1;

    SELECT COALESCE(ARRAY(
      SELECT DISTINCT qid::uuid
      FROM pg_catalog.jsonb_array_elements_text(COALESCE(v_item->'question_ids', '[]'::jsonb)) AS qid
    ), '{}'::uuid[])
    INTO v_q_ids;

    v_expected_count := COALESCE(pg_catalog.array_length(v_q_ids, 1), 0);

    IF v_expected_count > 0 THEN
      -- Enforce comparable leaf-question rule + strict broadened group boundary (NULL-safe across scheme/local/assessment_type)
      UPDATE public.paper_questions pq
      SET question_cluster_id = v_cluster_id
      FROM public.comparable_paper_questions cpq
      JOIN public.paper_intelligence pi ON pi.id = cpq.paper_intelligence_id
      JOIN public.papers p ON p.id = pi.paper_id
      WHERE pq.id = cpq.id
        AND pq.id = ANY(v_q_ids)
        AND pq.question_cluster_id IS NULL
        AND p.conducting_institution_id = v_group.conducting_institution_id
        AND p.examination_category_id = v_group.examination_category_id
        AND p.academic_program_id = v_group.academic_program_id
        AND p.academic_scheme_id = v_group.academic_scheme_id
        AND p.semester_id = v_group.semester_id
        AND p.scheme_subject_id IS NOT DISTINCT FROM v_group.scheme_subject_id
        AND p.offering_local_subject_id IS NOT DISTINCT FROM v_group.offering_local_subject_id
        AND p.assessment_type_id IS NOT DISTINCT FROM v_group.assessment_type_id;

      GET DIAGNOSTICS v_assigned_count = ROW_COUNT;

      IF v_assigned_count <> v_expected_count THEN
        RAISE EXCEPTION 'Cluster assignment rejected: only % of % question_ids are eligible comparable questions in group %',
          v_assigned_count, v_expected_count, v_group.id;
      END IF;

      v_total_clustered := v_total_clustered + v_assigned_count;
    END IF;
  END LOOP;

  DELETE FROM public.question_clusters
  WHERE comparison_group_id = v_group.id
    AND NOT (id = ANY(v_kept_cluster_ids));

  v_schema_version := COALESCE(NULLIF((COALESCE(p_analytics, '{}'::jsonb)->>'schema_version')::integer, 0), 1);
  IF v_schema_version < 1 THEN
    RAISE EXCEPTION 'p_analytics.schema_version must be >= 1';
  END IF;

  v_topic_freq := COALESCE(NULLIF(p_analytics->'topic_frequency', 'null'::jsonb), '{}'::jsonb);
  v_marks_dist := COALESCE(NULLIF(p_analytics->'marks_distribution', 'null'::jsonb), '{}'::jsonb);
  v_year_trends := COALESCE(NULLIF(p_analytics->'year_trends', 'null'::jsonb), '{}'::jsonb);
  v_pattern_changes := COALESCE(NULLIF(p_analytics->'pattern_changes', 'null'::jsonb), '{}'::jsonb);

  IF pg_catalog.jsonb_typeof(v_topic_freq) <> 'object'
     OR pg_catalog.jsonb_typeof(v_marks_dist) <> 'object'
     OR pg_catalog.jsonb_typeof(v_year_trends) <> 'object'
     OR pg_catalog.jsonb_typeof(v_pattern_changes) <> 'object' THEN
    RAISE EXCEPTION 'p_analytics fields (topic_frequency, marks_distribution, year_trends, pattern_changes) must be JSON objects';
  END IF;

  INSERT INTO public.group_analytics (
    comparison_group_id,
    schema_version,
    topic_frequency,
    marks_distribution,
    year_trends,
    pattern_changes,
    computed_at
  )
  VALUES (
    v_group.id,
    v_schema_version,
    v_topic_freq,
    v_marks_dist,
    v_year_trends,
    v_pattern_changes,
    pg_catalog.now()
  )
  ON CONFLICT (comparison_group_id) DO UPDATE SET
    schema_version = EXCLUDED.schema_version,
    topic_frequency = EXCLUDED.topic_frequency,
    marks_distribution = EXCLUDED.marks_distribution,
    year_trends = EXCLUDED.year_trends,
    pattern_changes = EXCLUDED.pattern_changes,
    computed_at = EXCLUDED.computed_at
  RETURNING id INTO v_analytics_id;

  UPDATE public.paper_comparison_groups
  SET needs_recompute = false,
      last_computed_at = pg_catalog.now()
  WHERE id = v_group.id;

  UPDATE public.paper_processing_jobs
  SET status = 'completed'::public.paper_processing_status,
      finished_at = pg_catalog.now(),
      lease_expires_at = NULL,
      error_message = NULL
  WHERE id = p_job_id;

  RETURN pg_catalog.jsonb_build_object(
    'completed', true,
    'job_id', p_job_id,
    'comparison_group_id', v_group.id,
    'clusters_saved', v_clusters_saved,
    'questions_clustered', v_total_clustered,
    'analytics_id', v_analytics_id
  );
END;
$$;

-- 7. Strict privilege lockdown: service_role only across all new/updated RPCs
REVOKE ALL ON FUNCTION public.get_or_create_comparison_group(uuid, uuid, uuid, uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_comparison_group(uuid, uuid, uuid, uuid, uuid, uuid, uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.resolve_paper_comparison_group(uuid, uuid, uuid, uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_paper_comparison_group(uuid, uuid, uuid, uuid, uuid, uuid, uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.complete_paper_processing_job(uuid, uuid, text, jsonb, jsonb, jsonb, text, text, text, text, jsonb, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_paper_processing_job(uuid, uuid, text, jsonb, jsonb, jsonb, text, text, text, text, jsonb, integer, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.claim_next_paper_processing_job(uuid, integer, public.ai_job_type) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_next_paper_processing_job(uuid, integer, public.ai_job_type) TO service_role;

REVOKE ALL ON FUNCTION public.complete_group_analysis_job(uuid, uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_group_analysis_job(uuid, uuid, jsonb, jsonb) TO service_role;
