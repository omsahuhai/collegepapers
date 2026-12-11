-- Keep administrative writes inside the role-checked server routes.
REVOKE INSERT, UPDATE, DELETE ON TABLE
  public.institutions, public.academic_programs, public.academic_schemes,
  public.scheme_subjects, public.institution_relationships, public.semesters,
  public.examination_categories, public.institution_course_offerings,
  public.assessment_types, public.offering_local_subjects,
  public.offering_scheme_adoptions, public.papers, public.paper_student_categories,
  public.paper_institution_visibility
FROM PUBLIC, anon, authenticated;
REVOKE SELECT ON public.audit_logs FROM PUBLIC, anon, authenticated;

-- Lock the consent row until commit, serializing event insertion with revocation.
CREATE OR REPLACE FUNCTION private.require_analytics_consent()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  consent public.visitor_consents%ROWTYPE;
BEGIN
  SELECT * INTO consent FROM public.visitor_consents
  WHERE visitor_identity_id = NEW.visitor_identity_id FOR SHARE;
  IF NOT FOUND OR consent.analytics_granted_at IS NULL OR
     (consent.analytics_revoked_at IS NOT NULL AND consent.analytics_revoked_at >= consent.analytics_granted_at) THEN
    RAISE EXCEPTION 'Analytics consent required' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.require_analytics_consent() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_analytics_events_require_consent
  BEFORE INSERT ON public.analytics_events
  FOR EACH ROW EXECUTE FUNCTION private.require_analytics_consent();
