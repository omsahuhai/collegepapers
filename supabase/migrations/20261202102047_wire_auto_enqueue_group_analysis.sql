-- Task 7.2c Part A: Automatically enqueue an idempotent group_analysis job
-- right after complete_paper_processing_job resolves a paper's comparison group.

CREATE OR REPLACE FUNCTION public.complete_paper_processing_job(
  p_job_id uuid,
  p_worker_run_id uuid,
  p_extracted_text text DEFAULT NULL::text,
  p_summary jsonb DEFAULT '{}'::jsonb,
  p_syllabus_weightage jsonb DEFAULT '{}'::jsonb,
  p_topic_frequency jsonb DEFAULT '{}'::jsonb,
  p_model_provider text DEFAULT NULL::text,
  p_model_name text DEFAULT NULL::text,
  p_prompt_version text DEFAULT NULL::text,
  p_source_checksum text DEFAULT NULL::text,
  p_questions jsonb DEFAULT '[]'::jsonb,
  p_schema_version integer DEFAULT 1,
  p_document_quality jsonb DEFAULT NULL::jsonb
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  v_group_enqueue jsonb := NULL;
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

    -- Task 7.2c: automatically enqueue idempotent group_analysis recompute when a group resolves
    IF v_comparison_group_id IS NOT NULL THEN
      v_group_enqueue := public.enqueue_group_analysis_job(v_comparison_group_id, false);
    END IF;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'completed', true,
    'job_id', p_job_id,
    'paper_intelligence_id', v_intel_id,
    'questions_inserted', v_question_count,
    'comparison_group_id', v_comparison_group_id,
    'group_analysis_enqueue', v_group_enqueue
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_paper_processing_job(uuid, uuid, text, jsonb, jsonb, jsonb, text, text, text, text, jsonb, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_paper_processing_job(uuid, uuid, text, jsonb, jsonb, jsonb, text, text, text, text, jsonb, integer, jsonb) TO service_role;
