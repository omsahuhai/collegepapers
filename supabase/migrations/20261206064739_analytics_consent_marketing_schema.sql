-- ============================================================================
-- Task 9.1 — Analytics, Consent & Marketing-Lead Schema (Phase 9)
-- Targets dev Supabase ONLY (inwwoxirmmmhtjpdeflm).
-- ============================================================================

-- 1. Helper: Two-layer DB backstop text scrubber for search_query
-- Mirrors app-layer regex scrubbing so direct/bypassed inserts cannot leak email or phone PII.
CREATE OR REPLACE FUNCTION private.scrub_analytics_search_query(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_clean text;
BEGIN
  IF p_raw IS NULL THEN
    RETURN NULL;
  END IF;

  -- Strip ASCII control chars & trim
  v_clean := pg_catalog.btrim(pg_catalog.regexp_replace(p_raw, E'[\\x00-\\x1F\\x7F]+', ' ', 'g'));
  IF v_clean = '' THEN
    RETURN NULL;
  END IF;

  -- Scrub email-like patterns
  v_clean := pg_catalog.regexp_replace(
    v_clean,
    '[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}',
    '[REDACTED_EMAIL]',
    'g'
  );

  -- Scrub phone-like patterns (contiguous 10-15 digits, international + prefixed, parenthesized or dash/dot separated, or 5+5)
  -- Leaves 4-digit years (e.g. 2024 2025) and short course codes (CS 101) untouched.
  v_clean := pg_catalog.regexp_replace(
    v_clean,
    '\+(?:[0-9][[:space:]().\-]*){9,14}[0-9]|\([0-9]{2,5}\)[[:space:].\-]*[0-9]{3,5}[[:space:].\-]*[0-9]{3,6}|[0-9]{3,5}[-.][0-9]{3,5}(?:[-.][0-9]{2,5})+|[0-9]{5}[[:space:]][0-9]{5}|[0-9]{10,15}',
    '[REDACTED_PHONE]',
    'g'
  );

  RETURN pg_catalog.left(pg_catalog.btrim(v_clean), 300);
END;
$$;

-- 2. Raw partitioned analytics_events table (weekly RANGE partitions by created_at)
-- Zero secondary indexes beyond partitioning + PK (id, created_at):
-- weekly partitions are bounded in size and dropped wholly after rollup, avoiding index write overhead.
CREATE TABLE public.analytics_events (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  visitor_identity_id uuid NOT NULL REFERENCES public.visitor_identities(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('page_view', 'click', 'search')),
  target_type text NULL CHECK (target_type IS NULL OR pg_catalog.char_length(target_type) <= 64),
  target_ref_id uuid NULL, -- Loose reference (no FK): analytics must NEVER block catalogue/paper deletes
  target_label text NULL CHECK (target_label IS NULL OR pg_catalog.char_length(target_label) <= 160),
  page_path text NOT NULL CHECK (pg_catalog.char_length(page_path) BETWEEN 1 AND 500),
  search_query text NULL CHECK (search_query IS NULL OR pg_catalog.char_length(search_query) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.analytics_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.analytics_events TO service_role;

-- Trigger backstop on analytics_events (PG 17 propagates row triggers automatically to all partitions)
CREATE OR REPLACE FUNCTION public.trg_fn_analytics_events_scrub_pii()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.target_type IS NOT NULL THEN
    NEW.target_type := NULLIF(
      pg_catalog.left(
        pg_catalog.btrim(pg_catalog.regexp_replace(NEW.target_type, E'[\\x00-\\x1F\\x7F]+', ' ', 'g')),
        64
      ),
      ''
    );
  END IF;

  IF NEW.target_label IS NOT NULL THEN
    NEW.target_label := NULLIF(
      pg_catalog.left(
        pg_catalog.btrim(pg_catalog.regexp_replace(NEW.target_label, E'[\\x00-\\x1F\\x7F]+', ' ', 'g')),
        160
      ),
      ''
    );
  END IF;

  IF NEW.page_path IS NOT NULL THEN
    NEW.page_path := pg_catalog.left(
      pg_catalog.btrim(pg_catalog.regexp_replace(NEW.page_path, E'[\\x00-\\x1F\\x7F]+', ' ', 'g')),
      500
    );
  END IF;

  IF NEW.search_query IS NOT NULL THEN
    NEW.search_query := private.scrub_analytics_search_query(NEW.search_query);
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_analytics_events_scrub_pii
  BEFORE INSERT OR UPDATE ON public.analytics_events
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_analytics_events_scrub_pii();

-- 3. Lightweight per-visitor-per-minute ingest rate counter (avoids secondary indexes on analytics_events)
CREATE TABLE public.analytics_ingest_rate_limits (
  visitor_identity_id uuid PRIMARY KEY REFERENCES public.visitor_identities(id) ON DELETE CASCADE,
  window_minute timestamptz NOT NULL,
  event_count integer NOT NULL DEFAULT 0 CHECK (event_count >= 0)
);

ALTER TABLE public.analytics_ingest_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.analytics_ingest_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.analytics_ingest_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.check_analytics_ingest_rate(
  p_visitor_identity_id uuid,
  p_batch_count integer,
  p_max_per_minute integer DEFAULT 120
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_bucket timestamptz;
  v_row public.analytics_ingest_rate_limits%ROWTYPE;
  v_next_count integer;
BEGIN
  IF p_visitor_identity_id IS NULL OR p_batch_count IS NULL OR p_batch_count <= 0 THEN
    RAISE EXCEPTION 'visitor_identity_id and positive batch_count are required';
  END IF;
  IF p_max_per_minute IS NULL OR p_max_per_minute <= 0 THEN
    RAISE EXCEPTION 'p_max_per_minute must be positive';
  END IF;

  v_bucket := pg_catalog.date_trunc('minute', pg_catalog.now());

  INSERT INTO public.analytics_ingest_rate_limits (visitor_identity_id, window_minute, event_count)
  VALUES (p_visitor_identity_id, v_bucket, 0)
  ON CONFLICT (visitor_identity_id) DO NOTHING;

  SELECT *
    INTO v_row
  FROM public.analytics_ingest_rate_limits
  WHERE visitor_identity_id = p_visitor_identity_id
  FOR UPDATE;

  IF v_row.window_minute <> v_bucket THEN
    v_next_count := p_batch_count;
  ELSE
    v_next_count := v_row.event_count + p_batch_count;
  END IF;

  IF v_next_count > p_max_per_minute THEN
    RETURN pg_catalog.jsonb_build_object(
      'allowed', false,
      'current_count', v_row.event_count,
      'attempted_count', v_next_count,
      'max_per_minute', p_max_per_minute
    );
  END IF;

  UPDATE public.analytics_ingest_rate_limits
  SET window_minute = v_bucket,
      event_count = v_next_count
  WHERE visitor_identity_id = p_visitor_identity_id;

  RETURN pg_catalog.jsonb_build_object(
    'allowed', true,
    'current_count', v_next_count,
    'max_per_minute', p_max_per_minute
  );
END;
$$;

-- 4. Partition registry + Daily rollup state + Permanent aggregate rollup tables
CREATE TABLE public.analytics_partition_registry (
  partition_name text PRIMARY KEY,
  schema_name text NOT NULL DEFAULT 'private',
  start_date date NOT NULL,
  end_date date NOT NULL,
  range_start timestamptz NOT NULL,
  range_end timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  dropped_at timestamptz NULL,
  CONSTRAINT analytics_partition_registry_dates_check CHECK (end_date >= start_date AND range_end > range_start)
);

ALTER TABLE public.analytics_partition_registry ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.analytics_partition_registry FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.analytics_partition_registry TO service_role;

CREATE TABLE public.analytics_rollup_runs (
  rollup_date date PRIMARY KEY,
  status text NOT NULL CHECK (status IN ('completed', 'failed')),
  interaction_event_count integer NOT NULL DEFAULT 0 CHECK (interaction_event_count >= 0),
  search_event_count integer NOT NULL DEFAULT 0 CHECK (search_event_count >= 0),
  suppressed_search_terms integer NOT NULL DEFAULT 0 CHECK (suppressed_search_terms >= 0),
  rolled_up_at timestamptz NOT NULL DEFAULT now(),
  error_message text NULL
);

ALTER TABLE public.analytics_rollup_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.analytics_rollup_runs FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.analytics_rollup_runs TO service_role;

CREATE TABLE public.daily_interaction_rollups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rollup_date date NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('page_view', 'click', 'search')),
  target_type text NULL,
  target_ref_id uuid NULL, -- Loose reference (no FK)
  target_label text NULL,
  institution_id uuid NULL, -- Loose reference (no FK)
  hit_count integer NOT NULL CHECK (hit_count >= 0),
  distinct_visitor_count integer NOT NULL CHECK (distinct_visitor_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_interaction_rollups_dim_unique
    UNIQUE NULLS NOT DISTINCT (rollup_date, event_type, target_type, target_ref_id, target_label, institution_id)
);

ALTER TABLE public.daily_interaction_rollups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.daily_interaction_rollups FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.daily_interaction_rollups TO service_role;

CREATE TRIGGER trg_daily_interaction_rollups_updated_at
  BEFORE UPDATE ON public.daily_interaction_rollups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.daily_search_term_rollups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rollup_date date NOT NULL,
  normalized_term text NOT NULL CHECK (pg_catalog.char_length(normalized_term) BETWEEN 1 AND 300),
  hit_count integer NOT NULL CHECK (hit_count >= 0),
  distinct_visitor_count integer NOT NULL CHECK (distinct_visitor_count >= 0),
  is_suppressed_bucket boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_search_term_rollups_date_term_unique UNIQUE (rollup_date, normalized_term)
);

ALTER TABLE public.daily_search_term_rollups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.daily_search_term_rollups FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.daily_search_term_rollups TO service_role;

CREATE TRIGGER trg_daily_search_term_rollups_updated_at
  BEFORE UPDATE ON public.daily_search_term_rollups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Weekly partition creator (child tables placed in non-API-exposed private schema)
CREATE OR REPLACE FUNCTION public.create_analytics_partition_for_date(p_date date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_week_start date;
  v_week_end date;
  v_range_start timestamptz;
  v_range_end timestamptz;
  v_part_name text;
  v_exists boolean;
BEGIN
  IF p_date IS NULL THEN
    RAISE EXCEPTION 'p_date is required';
  END IF;

  -- Align weekly partitions strictly to Asia/Kolkata calendar weeks (Monday 00:00 IST .. Sunday 24:00 IST)
  v_week_start := p_date - ((EXTRACT(ISODOW FROM p_date)::integer) - 1);
  v_week_end := v_week_start + 6;
  v_range_start := (v_week_start::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_range_end := ((v_week_end + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_part_name := 'analytics_events_p_' || pg_catalog.to_char(v_week_start, 'YYYYMMDD');

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'private'
      AND c.relname = v_part_name
  ) INTO v_exists;

  IF NOT v_exists THEN
    EXECUTE pg_catalog.format(
      'CREATE TABLE private.%I PARTITION OF public.analytics_events FOR VALUES FROM (%L) TO (%L)',
      v_part_name,
      v_range_start,
      v_range_end
    );
  END IF;

  INSERT INTO public.analytics_partition_registry (
    partition_name,
    schema_name,
    start_date,
    end_date,
    range_start,
    range_end,
    dropped_at
  )
  VALUES (
    v_part_name,
    'private',
    v_week_start,
    v_week_end,
    v_range_start,
    v_range_end,
    NULL
  )
  ON CONFLICT (partition_name) DO UPDATE
    SET dropped_at = NULL,
        start_date = EXCLUDED.start_date,
        end_date = EXCLUDED.end_date,
        range_start = EXCLUDED.range_start,
        range_end = EXCLUDED.range_end;

  RETURN pg_catalog.jsonb_build_object(
    'partition_name', v_part_name,
    'created', NOT v_exists,
    'start_date', v_week_start,
    'end_date', v_week_end
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ensure_analytics_weekly_partitions(
  p_weeks_back integer DEFAULT 1,
  p_weeks_ahead integer DEFAULT 4
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_today date;
  v_offset integer;
  v_res jsonb;
  v_list jsonb := '[]'::jsonb;
BEGIN
  v_today := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
  FOR v_offset IN -GREATEST(0, p_weeks_back) .. GREATEST(0, p_weeks_ahead) LOOP
    v_res := public.create_analytics_partition_for_date(v_today + (v_offset * 7));
    v_list := v_list || pg_catalog.jsonb_build_array(v_res);
  END LOOP;
  RETURN v_list;
END;
$$;

-- 6. Daily Rollup Runner (pure SQL, idempotent per Asia/Kolkata date, k-anonymity < 3 suppression)
CREATE OR REPLACE FUNCTION public.run_daily_analytics_rollup(
  p_target_date date DEFAULT ((pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date - 1)
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_start_ts timestamptz;
  v_end_ts timestamptz;
  v_interaction_hits integer := 0;
  v_interaction_rows integer := 0;
  v_search_hits integer := 0;
  v_search_rows integer := 0;
  v_suppressed_terms integer := 0;
BEGIN
  IF p_target_date IS NULL THEN
    RAISE EXCEPTION 'p_target_date is required';
  END IF;

  v_start_ts := (p_target_date::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_end_ts := ((p_target_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');

  DELETE FROM public.daily_interaction_rollups WHERE rollup_date = p_target_date;
  DELETE FROM public.daily_search_term_rollups WHERE rollup_date = p_target_date;

  -- Roll up interactions with loose institution resolution (never blocks if target is deleted)
  WITH day_events AS (
    SELECT
      e.visitor_identity_id,
      e.event_type,
      e.target_type,
      e.target_ref_id,
      e.target_label,
      COALESCE(
        CASE WHEN e.target_type = 'institution' THEN e.target_ref_id END,
        (SELECT p.conducting_institution_id FROM public.papers p WHERE e.target_type = 'paper' AND p.id = e.target_ref_id LIMIT 1),
        (SELECT o.institution_id FROM public.institution_course_offerings o WHERE e.target_type = 'offering' AND o.id = e.target_ref_id LIMIT 1),
        (SELECT i.id FROM public.institutions i
         WHERE e.page_path ~ '^/institutions/[a-z0-9_-]+'
           AND i.code = pg_catalog.substring(e.page_path, '^/institutions/([a-z0-9_-]+)')
         LIMIT 1)
      ) AS institution_id
    FROM public.analytics_events e
    WHERE e.created_at >= v_start_ts
      AND e.created_at < v_end_ts
  ),
  inserted AS (
    INSERT INTO public.daily_interaction_rollups (
      rollup_date,
      event_type,
      target_type,
      target_ref_id,
      target_label,
      institution_id,
      hit_count,
      distinct_visitor_count
    )
    SELECT
      p_target_date,
      d.event_type,
      d.target_type,
      d.target_ref_id,
      d.target_label,
      d.institution_id,
      COUNT(*)::integer,
      COUNT(DISTINCT d.visitor_identity_id)::integer
    FROM day_events d
    GROUP BY d.event_type, d.target_type, d.target_ref_id, d.target_label, d.institution_id
    RETURNING hit_count
  )
  SELECT COUNT(*)::integer, COALESCE(SUM(hit_count), 0)::integer
    INTO v_interaction_rows, v_interaction_hits
  FROM inserted;

  -- Roll up search terms with k-anonymity threshold: distinct_visitor_count < 3 -> 'other'
  WITH raw_search AS (
    SELECT
      e.visitor_identity_id,
      pg_catalog.left(
        pg_catalog.regexp_replace(pg_catalog.lower(pg_catalog.btrim(e.search_query)), '[[:space:]]+', ' ', 'g'),
        300
      ) AS norm_term
    FROM public.analytics_events e
    WHERE e.created_at >= v_start_ts
      AND e.created_at < v_end_ts
      AND e.event_type = 'search'
      AND e.search_query IS NOT NULL
      AND pg_catalog.btrim(e.search_query) <> ''
  ),
  term_counts AS (
    SELECT
      norm_term,
      COUNT(*)::integer AS hit_count,
      COUNT(DISTINCT visitor_identity_id)::integer AS distinct_visitors
    FROM raw_search
    GROUP BY norm_term
  ),
  classified AS (
    SELECT
      rs.visitor_identity_id,
      rs.norm_term,
      (tc.distinct_visitors < 3 OR tc.norm_term = 'other') AS is_suppressed
    FROM raw_search rs
    JOIN term_counts tc ON tc.norm_term = rs.norm_term
  ),
  exposed_ins AS (
    INSERT INTO public.daily_search_term_rollups (
      rollup_date,
      normalized_term,
      hit_count,
      distinct_visitor_count,
      is_suppressed_bucket
    )
    SELECT
      p_target_date,
      tc.norm_term,
      tc.hit_count,
      tc.distinct_visitors,
      false
    FROM term_counts tc
    WHERE tc.distinct_visitors >= 3 AND tc.norm_term <> 'other'
    RETURNING hit_count
  ),
  suppressed_ins AS (
    INSERT INTO public.daily_search_term_rollups (
      rollup_date,
      normalized_term,
      hit_count,
      distinct_visitor_count,
      is_suppressed_bucket
    )
    SELECT
      p_target_date,
      'other',
      COUNT(*)::integer,
      COUNT(DISTINCT c.visitor_identity_id)::integer,
      true
    FROM classified c
    WHERE c.is_suppressed = true
    HAVING COUNT(*) > 0
    RETURNING hit_count
  )
  SELECT
    (SELECT COUNT(*) FROM exposed_ins)::integer + (SELECT COUNT(*) FROM suppressed_ins)::integer,
    COALESCE((SELECT SUM(hit_count) FROM exposed_ins), 0)::integer
      + COALESCE((SELECT SUM(hit_count) FROM suppressed_ins), 0)::integer,
    (SELECT COUNT(DISTINCT norm_term) FROM classified WHERE is_suppressed = true)::integer
  INTO v_search_rows, v_search_hits, v_suppressed_terms;

  INSERT INTO public.analytics_rollup_runs (
    rollup_date,
    status,
    interaction_event_count,
    search_event_count,
    suppressed_search_terms,
    rolled_up_at,
    error_message
  )
  VALUES (
    p_target_date,
    'completed',
    v_interaction_hits,
    v_search_hits,
    v_suppressed_terms,
    pg_catalog.now(),
    NULL
  )
  ON CONFLICT (rollup_date) DO UPDATE
    SET status = 'completed',
        interaction_event_count = EXCLUDED.interaction_event_count,
        search_event_count = EXCLUDED.search_event_count,
        suppressed_search_terms = EXCLUDED.suppressed_search_terms,
        rolled_up_at = EXCLUDED.rolled_up_at,
        error_message = NULL;

  RETURN pg_catalog.jsonb_build_object(
    'rollup_date', p_target_date,
    'status', 'completed',
    'interaction_rows', v_interaction_rows,
    'interaction_total_hits', v_interaction_hits,
    'search_term_rows', v_search_rows,
    'search_total_hits', v_search_hits,
    'suppressed_term_count', v_suppressed_terms
  );
END;
$$;

-- 7. Safe partition retention drop (~3 weeks / 21 days default, strictly verifies complete daily rollups)
CREATE OR REPLACE FUNCTION public.drop_expired_analytics_partitions(
  p_retention_days integer DEFAULT 21
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_today_ist date;
  v_cutoff_date date;
  v_rec record;
  v_missing_dates date[];
  v_dropped jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
BEGIN
  -- Safety margin: refuse unreasonably low retention windows (< 14 days)
  IF p_retention_days IS NULL OR p_retention_days < 14 THEN
    RAISE EXCEPTION 'p_retention_days must be >= 14 for retention safety margin';
  END IF;

  v_today_ist := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_cutoff_date := v_today_ist - p_retention_days;

  FOR v_rec IN
    SELECT r.*
    FROM public.analytics_partition_registry r
    WHERE r.dropped_at IS NULL
      AND r.end_date < v_cutoff_date
    ORDER BY r.start_date ASC
  LOOP
    -- Every calendar day in [start_date, end_date] must have a COMPLETED rollup executed AFTER that day ended in IST
    SELECT pg_catalog.array_agg(d ORDER BY d)
      INTO v_missing_dates
    FROM pg_catalog.generate_series(v_rec.start_date, v_rec.end_date, interval '1 day') AS gs(d)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.analytics_rollup_runs rr
      WHERE rr.rollup_date = gs.d::date
        AND rr.status = 'completed'
        AND rr.rolled_up_at >= ((gs.d::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
    );

    IF v_missing_dates IS NOT NULL AND pg_catalog.array_length(v_missing_dates, 1) > 0 THEN
      v_skipped := v_skipped || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'partition_name', v_rec.partition_name,
          'reason', 'missing_or_incomplete_rollups',
          'missing_dates', v_missing_dates
        )
      );
    ELSE
      EXECUTE pg_catalog.format('DROP TABLE IF EXISTS %I.%I', v_rec.schema_name, v_rec.partition_name);

      UPDATE public.analytics_partition_registry
      SET dropped_at = pg_catalog.now()
      WHERE partition_name = v_rec.partition_name;

      v_dropped := v_dropped || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'partition_name', v_rec.partition_name,
          'start_date', v_rec.start_date,
          'end_date', v_rec.end_date
        )
      );
    END IF;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'cutoff_date', v_cutoff_date,
    'retention_days', p_retention_days,
    'dropped', v_dropped,
    'skipped', v_skipped
  );
END;
$$;

-- 8. Consent Registry keyed by visitor_identity_id (carries forward via link_guest_identity_to_account automatically)
CREATE TABLE public.visitor_consents (
  visitor_identity_id uuid PRIMARY KEY REFERENCES public.visitor_identities(id) ON DELETE CASCADE,
  analytics_granted_at timestamptz NULL,
  analytics_revoked_at timestamptz NULL,
  ai_conversation_processing_granted_at timestamptz NULL,
  ai_conversation_processing_revoked_at timestamptz NULL,
  marketing_third_party_granted_at timestamptz NULL,
  marketing_third_party_revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.visitor_consents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.visitor_consents FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.visitor_consents TO service_role;

CREATE TRIGGER trg_visitor_consents_updated_at
  BEFORE UPDATE ON public.visitor_consents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. Marketing Leads (schema only, insert blocked unless active marketing_third_party consent exists)
CREATE TABLE public.marketing_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_identity_id uuid NOT NULL REFERENCES public.visitor_identities(id) ON DELETE CASCADE,
  full_name text NULL CHECK (full_name IS NULL OR pg_catalog.char_length(full_name) <= 160),
  email text NULL CHECK (email IS NULL OR pg_catalog.char_length(email) <= 254),
  phone text NULL CHECK (phone IS NULL OR pg_catalog.char_length(phone) <= 32),
  source_context text NULL CHECK (source_context IS NULL OR pg_catalog.char_length(source_context) <= 160),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.marketing_leads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.marketing_leads FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.marketing_leads TO service_role;

CREATE TRIGGER trg_marketing_leads_updated_at
  BEFORE UPDATE ON public.marketing_leads
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.trg_fn_marketing_leads_consent_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_consent public.visitor_consents%ROWTYPE;
BEGIN
  SELECT *
    INTO v_consent
  FROM public.visitor_consents vc
  WHERE vc.visitor_identity_id = NEW.visitor_identity_id;

  IF NOT FOUND
     OR v_consent.marketing_third_party_granted_at IS NULL
     OR v_consent.marketing_third_party_revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Consent Invariant Violation: marketing_leads requires active marketing_third_party consent (granted_at set, revoked_at null) for visitor %', NEW.visitor_identity_id;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_marketing_leads_consent_guard
  BEFORE INSERT OR UPDATE OF visitor_identity_id ON public.marketing_leads
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_marketing_leads_consent_guard();

-- 10. Future User Profiles (schema only, zero FKs to catalogue tables, no auth wiring yet)
CREATE TABLE public.user_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  linked_account_id uuid NULL, -- Same unlinked-yet pattern as visitor_identities.linked_account_id
  full_name text NULL CHECK (full_name IS NULL OR pg_catalog.char_length(full_name) <= 160),
  email text NULL CHECK (email IS NULL OR pg_catalog.char_length(email) <= 254),
  phone text NULL CHECK (phone IS NULL OR pg_catalog.char_length(phone) <= 32),
  institution_id uuid NULL, -- Loose reference (no FK) to avoid blocking catalogue deletes
  academic_program_id uuid NULL, -- Loose reference (no FK)
  semester_number integer NULL CHECK (semester_number IS NULL OR semester_number > 0),
  student_category public.student_category_code NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_user_profiles_linked_account
  ON public.user_profiles (linked_account_id)
  WHERE linked_account_id IS NOT NULL;

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_profiles FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_profiles TO service_role;

CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 11. Data Deletion Request RPC (service_role only, not wired to UI yet)
CREATE OR REPLACE FUNCTION public.purge_visitor_data(p_visitor_identity_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_deleted_events integer := 0;
  v_deleted_consents integer := 0;
  v_deleted_leads integer := 0;
  v_nulled_identities integer := 0;
BEGIN
  IF p_visitor_identity_id IS NULL THEN
    RAISE EXCEPTION 'p_visitor_identity_id is required';
  END IF;

  DELETE FROM public.analytics_events WHERE visitor_identity_id = p_visitor_identity_id;
  GET DIAGNOSTICS v_deleted_events = ROW_COUNT;

  DELETE FROM public.analytics_ingest_rate_limits WHERE visitor_identity_id = p_visitor_identity_id;

  DELETE FROM public.marketing_leads WHERE visitor_identity_id = p_visitor_identity_id;
  GET DIAGNOSTICS v_deleted_leads = ROW_COUNT;

  DELETE FROM public.visitor_consents WHERE visitor_identity_id = p_visitor_identity_id;
  GET DIAGNOSTICS v_deleted_consents = ROW_COUNT;

  UPDATE public.visitor_identities
  SET ip_hash = NULL,
      linked_account_id = NULL
  WHERE id = p_visitor_identity_id;
  GET DIAGNOSTICS v_nulled_identities = ROW_COUNT;

  RETURN pg_catalog.jsonb_build_object(
    'visitor_identity_id', p_visitor_identity_id,
    'deleted_events', v_deleted_events,
    'deleted_consents', v_deleted_consents,
    'deleted_leads', v_deleted_leads,
    'nulled_identities', v_nulled_identities
  );
END;
$$;

-- 12. Strict function privilege lockdown (service_role only)
REVOKE ALL ON FUNCTION public.check_analytics_ingest_rate(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_analytics_ingest_rate(uuid, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.create_analytics_partition_for_date(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_analytics_partition_for_date(date) TO service_role;

REVOKE ALL ON FUNCTION public.ensure_analytics_weekly_partitions(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_analytics_weekly_partitions(integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.run_daily_analytics_rollup(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_daily_analytics_rollup(date) TO service_role;

REVOKE ALL ON FUNCTION public.drop_expired_analytics_partitions(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.drop_expired_analytics_partitions(integer) TO service_role;

REVOKE ALL ON FUNCTION public.purge_visitor_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_visitor_data(uuid) TO service_role;

-- 13. Provision initial weekly partitions (last week, current week, +4 upcoming weeks)
SELECT public.ensure_analytics_weekly_partitions(1, 4);

-- 14. Pure-SQL pg_cron schedules (IST 00:15 partition/rollup, IST 00:45 retention drop)
SELECT cron.schedule(
  'analytics_daily_rollup_and_partitions',
  '45 18 * * *',
  $$SELECT public.ensure_analytics_weekly_partitions(0, 4); SELECT public.run_daily_analytics_rollup(((pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date - 1));$$
);

SELECT cron.schedule(
  'analytics_partition_retention_sweep',
  '15 19 * * *',
  $$SELECT public.drop_expired_analytics_partitions(21);$$
);
