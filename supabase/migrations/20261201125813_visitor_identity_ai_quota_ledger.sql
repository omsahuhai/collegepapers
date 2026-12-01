-- ============================================================================
-- Migration: 20261201125813_visitor_identity_ai_quota_ledger.sql
-- Domain: Visitor Identity, AI Daily Quota, Usage Ledger, and Provider Budget
-- Implements: Task 7.1c (Phase 7) — Server-authoritative quota & guest-to-login schema
-- Notes:
--   - Shared visitor_identities table also serves future Phase U1 analytics
--     (Phase U1 will add analytics-specific columns/tables referencing this table).
--   - Daily dates use Asia/Kolkata per docs/database-v2/ARCHITECTURE.md.
-- Rollback notes:
--   1. DROP FUNCTION IF EXISTS public.get_remaining_quota(uuid, integer);
--   2. DROP FUNCTION IF EXISTS public.link_guest_identity_to_account(uuid, uuid);
--   3. DROP FUNCTION IF EXISTS public.reconcile_ai_usage(uuid, integer, integer, public.ai_request_status, text);
--   4. DROP FUNCTION IF EXISTS public.reserve_ai_quota(uuid, integer, integer, integer);
--   5. DROP FUNCTION IF EXISTS public.get_or_create_visitor_identity(uuid, text);
--   6. DROP TABLE IF EXISTS public.ai_provider_budget_daily;
--   7. DROP TABLE IF EXISTS public.ai_usage_ledger;
--   8. DROP TABLE IF EXISTS public.ai_quota_daily;
--   9. DROP TABLE IF EXISTS public.visitor_identities;
--  10. DROP TYPE IF EXISTS public.ai_request_status;
-- ============================================================================

-- 1. AI Request Lifecycle Enum
CREATE TYPE public.ai_request_status AS ENUM (
  'reserved',
  'completed',
  'failed',
  'cancelled'
);

-- 2. Shared Visitor Identity Registry (AI Quota + future Phase U1 analytics)
--    Phase U1 will add analytics-specific columns/tables referencing visitor_identities(id).
CREATE TABLE public.visitor_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- FK to future accounts table, added in the auth-integration task
  linked_account_id uuid NULL,
  -- Salted IP hash computed by app layer (salt lives in env var; never store raw IP)
  ip_hash text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

-- Partial index for future lookup "find this account's identities" (excludes unlinked guest rows)
CREATE INDEX idx_visitor_identities_linked_account
  ON public.visitor_identities (linked_account_id)
  WHERE linked_account_id IS NOT NULL;

ALTER TABLE public.visitor_identities ENABLE ROW LEVEL SECURITY;

-- 3. Per-Identity Daily Token Quota (Reserve-Then-Reconcile)
CREATE TABLE public.ai_quota_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_identity_id uuid NOT NULL REFERENCES public.visitor_identities(id) ON DELETE CASCADE,
  quota_date date NOT NULL,
  limit_tokens integer NOT NULL CHECK (limit_tokens > 0),
  tokens_reserved integer NOT NULL DEFAULT 0 CHECK (tokens_reserved >= 0),
  tokens_used integer NOT NULL DEFAULT 0 CHECK (tokens_used >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_quota_daily_identity_date_unique UNIQUE (visitor_identity_id, quota_date),
  -- Enforces reserve-before-use ordering at the DB level: reconciled usage can never exceed what was reserved
  CONSTRAINT ai_quota_daily_used_le_reserved CHECK (tokens_used <= tokens_reserved)
);

CREATE TRIGGER trg_ai_quota_daily_updated_at
  BEFORE UPDATE ON public.ai_quota_daily
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.ai_quota_daily ENABLE ROW LEVEL SECURITY;

-- 4. Auditable Per-Request AI Usage Ledger
CREATE TABLE public.ai_usage_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_identity_id uuid NOT NULL REFERENCES public.visitor_identities(id) ON DELETE CASCADE,
  quota_daily_id uuid NOT NULL REFERENCES public.ai_quota_daily(id) ON DELETE CASCADE,
  status public.ai_request_status NOT NULL DEFAULT 'reserved',
  tokens_reserved integer NOT NULL CHECK (tokens_reserved > 0),
  input_tokens integer NULL CHECK (input_tokens IS NULL OR input_tokens >= 0),
  output_tokens integer NULL CHECK (output_tokens IS NULL OR output_tokens >= 0),
  error_message text NULL CHECK (error_message IS NULL OR pg_catalog.char_length(error_message) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL
);

-- Supports per-visitor usage history lookups
CREATE INDEX idx_ai_usage_ledger_identity_created
  ON public.ai_usage_ledger (visitor_identity_id, created_at);

-- Partial index for sweeping stale/abandoned reservations in a future cleanup job
CREATE INDEX idx_ai_usage_ledger_reserved_status
  ON public.ai_usage_ledger (status, created_at)
  WHERE status = 'reserved';

ALTER TABLE public.ai_usage_ledger ENABLE ROW LEVEL SECURITY;

-- 5. Global Daily Provider Token Budget Across All Identities
CREATE TABLE public.ai_provider_budget_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  budget_date date NOT NULL UNIQUE,
  tokens_used integer NOT NULL DEFAULT 0 CHECK (tokens_used >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_ai_provider_budget_daily_updated_at
  BEFORE UPDATE ON public.ai_provider_budget_daily
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.ai_provider_budget_daily ENABLE ROW LEVEL SECURITY;

-- Lock down table privileges: server-only (zero anon/authenticated grants, zero RLS policies)
REVOKE ALL ON TABLE public.visitor_identities FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ai_quota_daily FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ai_usage_ledger FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ai_provider_budget_daily FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.visitor_identities TO service_role;
GRANT ALL ON TABLE public.ai_quota_daily TO service_role;
GRANT ALL ON TABLE public.ai_usage_ledger TO service_role;
GRANT ALL ON TABLE public.ai_provider_budget_daily TO service_role;

-- 6a. get_or_create_visitor_identity: resolves or creates a visitor identity row and refreshes last_seen_at
CREATE OR REPLACE FUNCTION public.get_or_create_visitor_identity(
  p_identity_id uuid DEFAULT NULL,
  p_ip_hash text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_clean_ip_hash text;
BEGIN
  v_clean_ip_hash := NULLIF(pg_catalog.btrim(p_ip_hash), '');

  IF p_identity_id IS NOT NULL THEN
    UPDATE public.visitor_identities
    SET last_seen_at = pg_catalog.now(),
        ip_hash = COALESCE(v_clean_ip_hash, ip_hash)
    WHERE id = p_identity_id
    RETURNING id INTO v_id;

    IF FOUND THEN
      RETURN v_id;
    END IF;
  END IF;

  INSERT INTO public.visitor_identities (ip_hash)
  VALUES (v_clean_ip_hash)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- 6b. reserve_ai_quota: atomically reserves estimated tokens on ai_quota_daily, logs ledger row, and bumps global budget
CREATE OR REPLACE FUNCTION public.reserve_ai_quota(
  p_visitor_identity_id uuid,
  p_estimated_tokens integer,
  p_daily_limit integer,
  p_global_daily_limit integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_today date;
  v_quota record;
  v_budget record;
  v_ledger_id uuid;
BEGIN
  IF p_visitor_identity_id IS NULL THEN
    RAISE EXCEPTION 'p_visitor_identity_id is required';
  END IF;

  IF p_estimated_tokens IS NULL OR p_estimated_tokens <= 0 THEN
    RAISE EXCEPTION 'p_estimated_tokens must be a positive integer';
  END IF;

  IF p_daily_limit IS NULL OR p_daily_limit <= 0 THEN
    RAISE EXCEPTION 'p_daily_limit must be a positive integer';
  END IF;

  IF p_global_daily_limit IS NOT NULL AND p_global_daily_limit <= 0 THEN
    RAISE EXCEPTION 'p_global_daily_limit must be a positive integer when provided';
  END IF;

  v_today := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;

  -- Ensure today's quota row exists for this identity
  INSERT INTO public.ai_quota_daily (visitor_identity_id, quota_date, limit_tokens)
  VALUES (p_visitor_identity_id, v_today, p_daily_limit)
  ON CONFLICT (visitor_identity_id, quota_date) DO NOTHING;

  -- Atomic row-level reservation check (serializes concurrent requests for same identity)
  UPDATE public.ai_quota_daily
  SET tokens_reserved = tokens_reserved + p_estimated_tokens
  WHERE visitor_identity_id = p_visitor_identity_id
    AND quota_date = v_today
    AND tokens_reserved + p_estimated_tokens <= limit_tokens
  RETURNING id, limit_tokens, tokens_reserved, tokens_used
  INTO v_quota;

  IF NOT FOUND THEN
    SELECT id, limit_tokens, tokens_reserved, tokens_used
      INTO v_quota
    FROM public.ai_quota_daily
    WHERE visitor_identity_id = p_visitor_identity_id
      AND quota_date = v_today;

    RETURN pg_catalog.jsonb_build_object(
      'reserved', false,
      'status', 'quota_exceeded',
      'quota_date', v_today,
      'limit_tokens', v_quota.limit_tokens,
      'tokens_reserved', v_quota.tokens_reserved,
      'tokens_used', v_quota.tokens_used,
      'remaining_tokens', GREATEST(0, v_quota.limit_tokens - v_quota.tokens_reserved)
    );
  END IF;

  -- Ensure today's global provider budget row exists and bump atomically (with optional pre-check)
  INSERT INTO public.ai_provider_budget_daily (budget_date, tokens_used)
  VALUES (v_today, 0)
  ON CONFLICT (budget_date) DO NOTHING;

  UPDATE public.ai_provider_budget_daily
  SET tokens_used = tokens_used + p_estimated_tokens
  WHERE budget_date = v_today
    AND (p_global_daily_limit IS NULL OR tokens_used + p_estimated_tokens <= p_global_daily_limit)
  RETURNING id, tokens_used
  INTO v_budget;

  IF NOT FOUND THEN
    -- Compensate per-visitor reservation so zero partial reservation remains on global budget rejection
    UPDATE public.ai_quota_daily
    SET tokens_reserved = tokens_reserved - p_estimated_tokens
    WHERE id = v_quota.id;

    SELECT tokens_used
      INTO v_budget
    FROM public.ai_provider_budget_daily
    WHERE budget_date = v_today;

    RETURN pg_catalog.jsonb_build_object(
      'reserved', false,
      'status', 'global_budget_exceeded',
      'quota_date', v_today,
      'global_daily_limit', p_global_daily_limit,
      'global_tokens_used', v_budget.tokens_used
    );
  END IF;

  INSERT INTO public.ai_usage_ledger (
    visitor_identity_id,
    quota_daily_id,
    status,
    tokens_reserved
  )
  VALUES (
    p_visitor_identity_id,
    v_quota.id,
    'reserved'::public.ai_request_status,
    p_estimated_tokens
  )
  RETURNING id INTO v_ledger_id;

  RETURN pg_catalog.jsonb_build_object(
    'reserved', true,
    'status', 'reserved',
    'ledger_id', v_ledger_id,
    'quota_daily_id', v_quota.id,
    'quota_date', v_today,
    'limit_tokens', v_quota.limit_tokens,
    'tokens_reserved', v_quota.tokens_reserved,
    'tokens_used', v_quota.tokens_used,
    'remaining_tokens', GREATEST(0, v_quota.limit_tokens - v_quota.tokens_reserved)
  );
END;
$$;

-- 6c. reconcile_ai_usage: idempotently settles reserved request to actual tokens, refunds excess reservation, and trues up global budget
CREATE OR REPLACE FUNCTION public.reconcile_ai_usage(
  p_ledger_id uuid,
  p_input_tokens integer,
  p_output_tokens integer,
  p_status public.ai_request_status,
  p_error_message text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_ledger public.ai_usage_ledger%ROWTYPE;
  v_quota public.ai_quota_daily%ROWTYPE;
  v_input integer;
  v_output integer;
  v_actual integer;
  v_quota_charge integer;
  v_reserved_delta integer;
  v_budget_delta integer;
  v_err text;
BEGIN
  IF p_ledger_id IS NULL THEN
    RAISE EXCEPTION 'p_ledger_id is required';
  END IF;

  IF p_status IS NULL OR p_status = 'reserved'::public.ai_request_status THEN
    RAISE EXCEPTION 'p_status must be a terminal status (completed, failed, cancelled)';
  END IF;

  IF (p_input_tokens IS NOT NULL AND p_input_tokens < 0)
     OR (p_output_tokens IS NOT NULL AND p_output_tokens < 0) THEN
    RAISE EXCEPTION 'Token counts cannot be negative';
  END IF;

  -- Lock ledger row to guarantee idempotency across concurrent/duplicate reconcile calls
  SELECT *
    INTO v_ledger
  FROM public.ai_usage_ledger
  WHERE id = p_ledger_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ledger row % not found', p_ledger_id;
  END IF;

  IF v_ledger.status <> 'reserved'::public.ai_request_status THEN
    RETURN pg_catalog.jsonb_build_object(
      'reconciled', false,
      'status', 'already_reconciled',
      'ledger_id', p_ledger_id,
      'ledger_status', v_ledger.status::text
    );
  END IF;

  -- For failed/cancelled calls with NULL token metadata, assume 0 consumed tokens; otherwise sum provided counts
  IF p_status = 'completed'::public.ai_request_status THEN
    v_input := COALESCE(p_input_tokens, 0);
    v_output := COALESCE(p_output_tokens, 0);
    v_actual := v_input + v_output;
  ELSE
    v_input := p_input_tokens;
    v_output := p_output_tokens;
    v_actual := COALESCE(p_input_tokens, 0) + COALESCE(p_output_tokens, 0);
  END IF;

  v_err := pg_catalog.left(NULLIF(pg_catalog.btrim(p_error_message), ''), 500);

  -- Cap per-identity quota charge at this request's reserved amount to preserve CHECK (tokens_used <= tokens_reserved)
  v_quota_charge := LEAST(v_actual, v_ledger.tokens_reserved);
  v_reserved_delta := v_quota_charge - v_ledger.tokens_reserved; -- <= 0; refunds unused reserved tokens

  UPDATE public.ai_usage_ledger
  SET status = p_status,
      input_tokens = v_input,
      output_tokens = v_output,
      error_message = v_err,
      completed_at = pg_catalog.now()
  WHERE id = p_ledger_id;

  UPDATE public.ai_quota_daily
  SET tokens_used = tokens_used + v_quota_charge,
      tokens_reserved = tokens_reserved + v_reserved_delta
  WHERE id = v_ledger.quota_daily_id
  RETURNING * INTO v_quota;

  -- True-up global provider budget on the same quota_date row bumped at reservation time
  v_budget_delta := v_actual - v_ledger.tokens_reserved;
  IF v_budget_delta <> 0 THEN
    INSERT INTO public.ai_provider_budget_daily (budget_date, tokens_used)
    VALUES (v_quota.quota_date, GREATEST(0, v_budget_delta))
    ON CONFLICT (budget_date) DO UPDATE
      SET tokens_used = GREATEST(0, public.ai_provider_budget_daily.tokens_used + v_budget_delta);
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'reconciled', true,
    'status', p_status::text,
    'ledger_id', p_ledger_id,
    'actual_tokens', v_actual,
    'quota_charged_tokens', v_quota_charge,
    'capped_to_reserved', (v_actual > v_ledger.tokens_reserved),
    'tokens_reserved', v_quota.tokens_reserved,
    'tokens_used', v_quota.tokens_used,
    'remaining_tokens', GREATEST(0, v_quota.limit_tokens - v_quota.tokens_reserved)
  );
END;
$$;

-- 6d. link_guest_identity_to_account: attaches linked_account_id without altering existing quota or ledger rows
CREATE OR REPLACE FUNCTION public.link_guest_identity_to_account(
  p_visitor_identity_id uuid,
  p_account_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_ident public.visitor_identities%ROWTYPE;
BEGIN
  IF p_visitor_identity_id IS NULL OR p_account_id IS NULL THEN
    RAISE EXCEPTION 'p_visitor_identity_id and p_account_id are required';
  END IF;

  SELECT *
    INTO v_ident
  FROM public.visitor_identities
  WHERE id = p_visitor_identity_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Visitor identity % not found', p_visitor_identity_id;
  END IF;

  -- Reject re-linking to a different account to prevent cross-account hijacking of shared-device identities
  IF v_ident.linked_account_id IS NOT NULL AND v_ident.linked_account_id <> p_account_id THEN
    RAISE EXCEPTION 'Visitor identity % is already linked to a different account', p_visitor_identity_id;
  END IF;

  IF v_ident.linked_account_id = p_account_id THEN
    UPDATE public.visitor_identities
    SET last_seen_at = pg_catalog.now()
    WHERE id = p_visitor_identity_id;

    RETURN pg_catalog.jsonb_build_object(
      'linked', true,
      'status', 'already_linked',
      'visitor_identity_id', p_visitor_identity_id,
      'linked_account_id', p_account_id
    );
  END IF;

  -- Deliberately touch NO ai_quota_daily or ai_usage_ledger rows: today's used tokens continue to apply
  -- seamlessly once this identity is recognized as belonging to p_account_id (no reset or duplication).
  UPDATE public.visitor_identities
  SET linked_account_id = p_account_id,
      last_seen_at = pg_catalog.now()
  WHERE id = p_visitor_identity_id;

  RETURN pg_catalog.jsonb_build_object(
    'linked', true,
    'status', 'linked',
    'visitor_identity_id', p_visitor_identity_id,
    'linked_account_id', p_account_id
  );
END;
$$;

-- 6e. get_remaining_quota: returns today's quota allowance and remaining tokens (initializing today's row if absent)
CREATE OR REPLACE FUNCTION public.get_remaining_quota(
  p_visitor_identity_id uuid,
  p_daily_limit integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_today date;
  v_row public.ai_quota_daily%ROWTYPE;
BEGIN
  IF p_visitor_identity_id IS NULL THEN
    RAISE EXCEPTION 'p_visitor_identity_id is required';
  END IF;

  IF p_daily_limit IS NULL OR p_daily_limit <= 0 THEN
    RAISE EXCEPTION 'p_daily_limit must be a positive integer';
  END IF;

  v_today := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;

  INSERT INTO public.ai_quota_daily (visitor_identity_id, quota_date, limit_tokens)
  VALUES (p_visitor_identity_id, v_today, p_daily_limit)
  ON CONFLICT (visitor_identity_id, quota_date) DO NOTHING;

  SELECT *
    INTO v_row
  FROM public.ai_quota_daily
  WHERE visitor_identity_id = p_visitor_identity_id
    AND quota_date = v_today;

  RETURN pg_catalog.jsonb_build_object(
    'visitor_identity_id', p_visitor_identity_id,
    'quota_date', v_today,
    'limit_tokens', v_row.limit_tokens,
    'tokens_reserved', v_row.tokens_reserved,
    'tokens_used', v_row.tokens_used,
    'remaining_tokens', GREATEST(0, v_row.limit_tokens - v_row.tokens_reserved)
  );
END;
$$;

-- Strict function execution lockdown: service_role only
REVOKE ALL ON FUNCTION public.get_or_create_visitor_identity(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_visitor_identity(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.reserve_ai_quota(uuid, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_ai_quota(uuid, integer, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.reconcile_ai_usage(uuid, integer, integer, public.ai_request_status, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_ai_usage(uuid, integer, integer, public.ai_request_status, text) TO service_role;

REVOKE ALL ON FUNCTION public.link_guest_identity_to_account(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_guest_identity_to_account(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.get_remaining_quota(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_remaining_quota(uuid, integer) TO service_role;
