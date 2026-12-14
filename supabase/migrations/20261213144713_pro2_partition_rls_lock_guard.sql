SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION public.create_analytics_partition_for_date(p_date date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '5s'
AS $$
DECLARE
  v_week_start date;
  v_week_end date;
  v_range_start timestamptz;
  v_range_end timestamptz;
  v_part_name text;
  v_exists boolean;
  v_rls_enabled boolean;
BEGIN
  IF p_date IS NULL THEN
    RAISE EXCEPTION 'p_date is required';
  END IF;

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

  -- A same-named relation is not sufficient: only the intended attached leaf
  -- may be altered or registered. An unexpected relation fails closed.
  SELECT c.relrowsecurity INTO v_rls_enabled
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_catalog.pg_inherits i ON i.inhrelid = c.oid
  WHERE n.nspname = 'private'
    AND c.relname = v_part_name
    AND c.relispartition
    AND c.relkind = 'r'
    AND i.inhparent = 'public.analytics_events'::pg_catalog.regclass;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Analytics partition % is not an attached private leaf', v_part_name;
  END IF;

  IF NOT v_rls_enabled THEN
    EXECUTE pg_catalog.format('ALTER TABLE private.%I ENABLE ROW LEVEL SECURITY', v_part_name);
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
