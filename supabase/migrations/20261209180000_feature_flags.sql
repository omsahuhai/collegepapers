-- Seed per-project feature flags without overwriting administrator settings.
INSERT INTO public.app_settings (key, value)
VALUES
  ('feature_flag.previous_year_papers', 'true'),
  ('feature_flag.ai_paper_intelligence', 'true'),
  ('feature_flag.pass_strategy', 'true'),
  ('feature_flag.ai_student_assistant', 'false'),
  ('feature_flag.experimental_features', 'false')
ON CONFLICT (key) DO NOTHING;

-- Only the trusted server may invoke this operation. The role check and audit
-- insertion occur in the same transaction as the setting change.
CREATE FUNCTION public.set_feature_flag(p_actor_id uuid, p_key text, p_enabled boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_previous text;
BEGIN
  IF p_actor_id IS NULL OR p_enabled IS NULL OR p_key IS NULL OR p_key NOT IN (
    'previous_year_papers', 'ai_paper_intelligence', 'pass_strategy',
    'ai_student_assistant', 'experimental_features'
  ) THEN
    RAISE EXCEPTION 'Invalid feature flag request' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.admin_roles
  WHERE user_id = p_actor_id AND role = 'super_admin'
    AND institution_id IS NULL AND is_active = true
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Administrative privileges required' USING ERRCODE = 'P0403';
  END IF;

  SELECT value INTO v_previous FROM public.app_settings
  WHERE key = 'feature_flag.' || p_key FOR UPDATE;
  IF NOT FOUND OR v_previous NOT IN ('true', 'false') THEN
    RAISE EXCEPTION 'Feature flag unavailable' USING ERRCODE = 'P0001';
  END IF;

  IF v_previous <> p_enabled::text THEN
    UPDATE public.app_settings SET value = p_enabled::text
    WHERE key = 'feature_flag.' || p_key;
    INSERT INTO public.audit_logs (actor_user_id, action, entity_type, before_data, after_data)
    VALUES (
      p_actor_id, 'feature_flag_updated', 'app_settings',
      pg_catalog.jsonb_build_object('key', p_key, 'enabled', v_previous::boolean),
      pg_catalog.jsonb_build_object('key', p_key, 'enabled', p_enabled)
    );
  END IF;
  RETURN p_enabled;
END;
$$;

REVOKE ALL ON FUNCTION public.set_feature_flag(uuid, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_feature_flag(uuid, text, boolean) TO service_role;
