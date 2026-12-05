-- ============================================================================
-- Migration: 20261204100244_admin_worker_health_rpc.sql
-- Domain: Super-Admin Worker Heartbeat, Net HTTP Dispatch & Vault Presence (Task 8.6)
-- Security Context:
--   Service-role-only inspection RPC exposing non-sensitive worker heartbeat
--   metadata from cron.job, cron.job_run_details, net._http_response,
--   vault.secrets (existence by name only), and public.paper_processing_jobs.
--   Requires SECURITY DEFINER solely because service_role lacks USAGE/SELECT
--   on the cron schema/tables; locked down with SET search_path = '' and zero
--   dynamic SQL, returning no secret material, headers, or HTTP bodies.
-- Rollback notes:
--   DROP FUNCTION IF EXISTS public.admin_worker_health();
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_worker_health()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cron_job jsonb;
  v_cron_runs jsonb;
  v_http_responses jsonb;
  v_vault_secrets jsonb;
  v_queue_stats jsonb;
BEGIN
  SELECT pg_catalog.jsonb_build_object(
    'jobid', j.jobid,
    'jobname', j.jobname,
    'schedule', j.schedule,
    'active', j.active
  )
  INTO v_cron_job
  FROM cron.job j
  WHERE j.jobname = 'ai_paper_worker_tick'
  LIMIT 1;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'runid', t.runid,
        'status', t.status,
        'start_time', t.start_time,
        'end_time', t.end_time,
        'return_message', t.return_message_preview
      )
      ORDER BY t.start_time DESC NULLS LAST, t.runid DESC
    ),
    '[]'::jsonb
  )
  INTO v_cron_runs
  FROM (
    SELECT
      r.runid,
      r.status,
      r.start_time,
      r.end_time,
      pg_catalog.left(COALESCE(r.return_message, ''), 200) AS return_message_preview
    FROM cron.job_run_details r
    INNER JOIN cron.job j ON j.jobid = r.jobid
    WHERE j.jobname = 'ai_paper_worker_tick'
    ORDER BY r.start_time DESC NULLS LAST, r.runid DESC
    LIMIT 20
  ) t;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', h.id,
        'status_code', h.status_code,
        'timed_out', h.timed_out,
        'created', h.created
      )
      ORDER BY h.created DESC NULLS LAST, h.id DESC
    ),
    '[]'::jsonb
  )
  INTO v_http_responses
  FROM (
    SELECT r.id, r.status_code, r.timed_out, r.created
    FROM net._http_response r
    ORDER BY r.created DESC NULLS LAST, r.id DESC
    LIMIT 20
  ) h;

  SELECT pg_catalog.jsonb_build_object(
    'ai_worker_secret', EXISTS (
      SELECT 1 FROM vault.secrets s WHERE s.name = 'ai_worker_secret'
    ),
    'vercel_protection_bypass', EXISTS (
      SELECT 1 FROM vault.secrets s WHERE s.name = 'vercel_protection_bypass'
    )
  )
  INTO v_vault_secrets;

  SELECT pg_catalog.jsonb_build_object(
    'pending_count', pg_catalog.count(*) FILTER (
      WHERE j.status = 'pending'::public.paper_processing_status
    ),
    'processing_count', pg_catalog.count(*) FILTER (
      WHERE j.status = 'processing'::public.paper_processing_status
    ),
    'dead_letter_count', pg_catalog.count(*) FILTER (
      WHERE j.status = 'dead_letter'::public.paper_processing_status
    ),
    'failed_count', pg_catalog.count(*) FILTER (
      WHERE j.status = 'failed'::public.paper_processing_status
    ),
    'oldest_pending_at', pg_catalog.min(j.created_at) FILTER (
      WHERE j.status = 'pending'::public.paper_processing_status
    ),
    'oldest_pending_age_seconds', GREATEST(
      0::bigint,
      pg_catalog.floor(
        EXTRACT(
          epoch FROM (
            pg_catalog.now() - pg_catalog.min(j.created_at) FILTER (
              WHERE j.status = 'pending'::public.paper_processing_status
            )
          )
        )
      )::bigint
    ),
    'oldest_due_pending_age_seconds', GREATEST(
      0::bigint,
      pg_catalog.floor(
        EXTRACT(
          epoch FROM (
            pg_catalog.now() - pg_catalog.min(j.scheduled_at) FILTER (
              WHERE j.status = 'pending'::public.paper_processing_status
                AND j.scheduled_at <= pg_catalog.now()
            )
          )
        )
      )::bigint
    ),
    'expired_processing_count', pg_catalog.count(*) FILTER (
      WHERE j.status = 'processing'::public.paper_processing_status
        AND j.lease_expires_at IS NOT NULL
        AND j.lease_expires_at < pg_catalog.now()
    )
  )
  INTO v_queue_stats
  FROM public.paper_processing_jobs j;

  RETURN pg_catalog.jsonb_build_object(
    'checked_at', pg_catalog.now(),
    'cron_job', v_cron_job,
    'cron_runs', v_cron_runs,
    'http_responses', v_http_responses,
    'vault_secrets', v_vault_secrets,
    'queue_stats', v_queue_stats
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_worker_health() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_worker_health() TO service_role;
