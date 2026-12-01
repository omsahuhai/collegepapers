-- ============================================================================
-- Migration: 20261201142500_ai_job_no_penalty_release_rpc.sql
-- Domain: No-Penalty Job Release RPC for Operational Config Failures (Task 7.3 Bug Fix 1)
-- Purpose:
--   When AI worker configuration (GEMINI_API_KEY or GEMINI_AI_MODEL) is missing,
--   release the claimed job back to 'pending' without consuming attempt_count,
--   without adding scheduled_at backoff, and without marking paper_intelligence failed.
-- Rollback notes:
--   DROP FUNCTION IF EXISTS public.release_paper_processing_job_no_penalty(uuid, uuid, text);
-- ============================================================================

CREATE OR REPLACE FUNCTION public.release_paper_processing_job_no_penalty(
  p_job_id uuid,
  p_worker_run_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_job public.paper_processing_jobs%ROWTYPE;
  v_next_attempt smallint;
  v_reason text;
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

  -- Undo the claim-time attempt_count + 1 increment so operational config issues
  -- never consume a paper's retry budget or push it toward dead_letter.
  v_next_attempt := GREATEST(0, v_job.attempt_count - 1)::smallint;
  v_reason := NULLIF(pg_catalog.left(pg_catalog.btrim(p_reason), 1000), '');

  UPDATE public.paper_processing_jobs
  SET status = 'pending'::public.paper_processing_status,
      attempt_count = v_next_attempt,
      lease_expires_at = NULL,
      worker_run_id = NULL,
      error_message = v_reason
  WHERE id = p_job_id;

  RETURN pg_catalog.jsonb_build_object(
    'released', true,
    'job_id', p_job_id,
    'status', 'pending',
    'attempt_count', v_next_attempt,
    'penalty_applied', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.release_paper_processing_job_no_penalty(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_paper_processing_job_no_penalty(uuid, uuid, text) TO service_role;
