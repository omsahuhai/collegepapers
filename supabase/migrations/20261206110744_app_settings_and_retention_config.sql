-- ============================================================================
-- Task 9.2 — app_settings table + dynamic retention_days for partition sweep
-- Targets dev Supabase ONLY (inwwoxirmmmhtjpdeflm).
-- ============================================================================

-- 1. Service-role-only key-value app_settings table
CREATE TABLE public.app_settings (
  key text PRIMARY KEY CHECK (pg_catalog.char_length(pg_catalog.btrim(key)) BETWEEN 1 AND 128),
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.app_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.app_settings TO service_role;

CREATE TRIGGER trg_app_settings_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Seed current analytics retention window (21 days)
INSERT INTO public.app_settings (key, value)
VALUES ('retention_days', '21')
ON CONFLICT (key) DO NOTHING;

-- 3. Update Task 9.1 retention-sweep function to read retention_days from app_settings
--    with safe fallback to 21 when absent (or non-integer), keeping >= 14 day safety margin.
CREATE OR REPLACE FUNCTION public.drop_expired_analytics_partitions(
  p_retention_days integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_retention_days integer;
  v_setting_raw text;
  v_today_ist date;
  v_cutoff_date date;
  v_rec record;
  v_missing_dates date[];
  v_dropped jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
BEGIN
  IF p_retention_days IS NOT NULL THEN
    v_retention_days := p_retention_days;
  ELSE
    SELECT s.value
      INTO v_setting_raw
    FROM public.app_settings s
    WHERE s.key = 'retention_days'
    LIMIT 1;

    IF v_setting_raw IS NOT NULL
       AND pg_catalog.char_length(pg_catalog.btrim(v_setting_raw)) BETWEEN 1 AND 5
       AND pg_catalog.btrim(v_setting_raw) ~ '^[0-9]+$' THEN
      v_retention_days := pg_catalog.btrim(v_setting_raw)::integer;
    ELSE
      v_retention_days := 21;
    END IF;
  END IF;

  -- Safety margin: refuse unreasonably low retention windows (< 14 days)
  IF v_retention_days IS NULL OR v_retention_days < 14 THEN
    RAISE EXCEPTION 'p_retention_days must be >= 14 for retention safety margin';
  END IF;

  v_today_ist := (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_cutoff_date := v_today_ist - v_retention_days;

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
    'retention_days', v_retention_days,
    'dropped', v_dropped,
    'skipped', v_skipped
  );
END;
$$;

REVOKE ALL ON FUNCTION public.drop_expired_analytics_partitions(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.drop_expired_analytics_partitions(integer) TO service_role;

-- 4. Update pg_cron retention sweep to invoke drop_expired_analytics_partitions() without hardcoded 21
SELECT cron.schedule(
  'analytics_partition_retention_sweep',
  '15 19 * * *',
  $$SELECT public.drop_expired_analytics_partitions();$$
);
