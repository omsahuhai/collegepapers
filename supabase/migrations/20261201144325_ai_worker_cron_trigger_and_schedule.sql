-- ============================================================================
-- Migration: 20261201144325_ai_worker_cron_trigger_and_schedule.sql
-- Domain: Vault-Backed Worker Dispatch Function & pg_cron Schedules (Task 7.3)
-- Security Context:
--   private.trigger_ai_worker_call() lives in the non-PostgREST-exposed private
--   schema, uses SECURITY DEFINER with SET search_path = '' and zero dynamic SQL,
--   and revokes EXECUTE from PUBLIC, anon, authenticated, and service_role.
--   Only the owning postgres role (used by pg_cron background jobs) can call it.
-- Rollback notes:
--   1. SELECT cron.unschedule('ai_paper_worker_tick');
--   2. SELECT cron.unschedule('prune_cron_job_run_details');
--   3. DROP FUNCTION IF EXISTS private.trigger_ai_worker_call();
-- ============================================================================

CREATE OR REPLACE FUNCTION private.trigger_ai_worker_call()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_has_runnable boolean;
  v_worker_secret text;
  v_bypass_secret text;
  v_request_id bigint;
BEGIN
  -- Skip idle Vercel invocations when no pending/expired jobs are due
  SELECT EXISTS (
    SELECT 1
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
  )
  INTO v_has_runnable;

  IF NOT v_has_runnable THEN
    RETURN NULL;
  END IF;

  SELECT decrypted_secret
    INTO v_worker_secret
  FROM vault.decrypted_secrets
  WHERE name = 'ai_worker_secret'
  LIMIT 1;

  IF v_worker_secret IS NULL OR pg_catalog.btrim(v_worker_secret) = '' THEN
    RAISE EXCEPTION 'Missing Vault secret: ai_worker_secret';
  END IF;

  SELECT decrypted_secret
    INTO v_bypass_secret
  FROM vault.decrypted_secrets
  WHERE name = 'vercel_protection_bypass'
  LIMIT 1;

  IF v_bypass_secret IS NULL OR pg_catalog.btrim(v_bypass_secret) = '' THEN
    RAISE EXCEPTION 'Missing Vault secret: vercel_protection_bypass';
  END IF;

  SELECT net.http_post(
    url := 'https://collegepapers-git-architecture-database-v2-omsahuhais-projects.vercel.app/api/internal/ai/process-jobs',
    body := '{"trigger":"pg_cron"}'::jsonb,
    params := '{}'::jsonb,
    headers := pg_catalog.jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || pg_catalog.btrim(v_worker_secret),
      'x-vercel-protection-bypass', pg_catalog.btrim(v_bypass_secret)
    ),
    timeout_milliseconds := 290000
  )
  INTO v_request_id;

  RETURN v_request_id;
END;
$$;

REVOKE ALL ON FUNCTION private.trigger_ai_worker_call() FROM PUBLIC, anon, authenticated, service_role;

SELECT cron.schedule(
  'ai_paper_worker_tick',
  '*/5 * * * *',
  $$SELECT private.trigger_ai_worker_call();$$
);

SELECT cron.schedule(
  'prune_cron_job_run_details',
  '0 3 * * *',
  $$DELETE FROM cron.job_run_details WHERE end_time < pg_catalog.now() - interval '7 days';$$
);
