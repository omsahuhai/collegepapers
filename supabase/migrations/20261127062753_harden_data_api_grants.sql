-- ============================================================================
-- Migration: 20261126000800_harden_data_api_grants.sql
-- Domain: PostgREST Data API Privilege Hardening
-- Implements: Section 5 of Requirements (Public Catalog vs Operational Data Hardening)
-- ============================================================================

-- 1. Reset all default grants on schema public for unauthenticated & authenticated roles
REVOKE ALL ON SCHEMA public FROM public, anon, authenticated;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- 2. Revoke all table privileges by default
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM public, anon, authenticated;

-- 3. Explicit SELECT-only grants on public discovery catalog tables
GRANT SELECT ON TABLE public.institutions TO anon, authenticated;
GRANT SELECT ON TABLE public.institution_relationships TO anon, authenticated;
GRANT SELECT ON TABLE public.academic_programs TO anon, authenticated;
GRANT SELECT ON TABLE public.academic_schemes TO anon, authenticated;
GRANT SELECT ON TABLE public.semesters TO anon, authenticated;
GRANT SELECT ON TABLE public.scheme_subjects TO anon, authenticated;
GRANT SELECT ON TABLE public.institution_course_offerings TO anon, authenticated;
GRANT SELECT ON TABLE public.offering_scheme_adoptions TO anon, authenticated;
GRANT SELECT ON TABLE public.offering_local_subjects TO anon, authenticated;
GRANT SELECT ON TABLE public.examination_categories TO anon, authenticated;
GRANT SELECT ON TABLE public.assessment_types TO anon, authenticated;

-- 4. User profile and personal bookmark grants for authenticated users
GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.bookmarks TO authenticated;

-- 5. Full access granted exclusively to service_role (backend server operations)
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;

-- 6. Sensitive operational tables receive ZERO grants for anon and authenticated:
--    - papers
--    - paper_student_categories
--    - paper_institution_visibility
--    - admin_roles
--    - audit_logs
--    - paper_intelligence
--    - paper_questions
--    - paper_processing_jobs
