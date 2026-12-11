-- ============================================================================
-- Migration: 20261130182450_ai_job_queue_fix_backoff_expr.sql
-- Domain: Fix LEAST/GREATEST SQL expressions in fail_paper_processing_job
-- Purpose: In PostgreSQL, LEAST() and GREATEST() are built-in SQL expressions
--          rather than pg_catalog functions, so qualifying them with pg_catalog.
--          raises 42883 at runtime under SET search_path = ''.
-- Rollback notes: Re-apply previous fail_paper_processing_job definition.
-- ============================================================================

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
    LEAST(
      3600,
      (60 * pg_catalog.power(2::double precision, GREATEST(0, v_job.attempt_count - 1)::double precision))::integer
    )
  );
  v_delay := GREATEST(1, v_delay);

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

REVOKE ALL ON FUNCTION public.fail_paper_processing_job(uuid, uuid, text, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_paper_processing_job(uuid, uuid, text, boolean, integer) TO service_role;
