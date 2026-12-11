-- ============================================================================
-- Migration: 20261128103000_role_model_and_rls_policies.sql
-- Domain: Authorization Model & Row Level Security (RLS) Policies
-- Implements: Task 3.1 — Role helper function and RLS policies across all 21 tables
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Helper function in non-exposed private schema
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.has_role(p_role text, p_institution_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_roles
    WHERE user_id = auth.uid()
      AND role = p_role
      AND (
        p_institution_id IS NULL
        OR institution_id = p_institution_id
        OR institution_id IS NULL
      )
  );
$$;

REVOKE ALL ON FUNCTION private.has_role(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.has_role(text, uuid) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Data API Grants (Prerequisite for RLS Evaluation)
-- ----------------------------------------------------------------------------

-- Global catalogue tables
GRANT SELECT, INSERT, UPDATE ON TABLE public.institutions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.institution_relationships TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.academic_programs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.academic_schemes TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.semesters TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.scheme_subjects TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.examination_categories TO authenticated;

GRANT SELECT ON TABLE public.institutions TO anon;
GRANT SELECT ON TABLE public.institution_relationships TO anon;
GRANT SELECT ON TABLE public.academic_programs TO anon;
GRANT SELECT ON TABLE public.academic_schemes TO anon;
GRANT SELECT ON TABLE public.semesters TO anon;
GRANT SELECT ON TABLE public.scheme_subjects TO anon;
GRANT SELECT ON TABLE public.examination_categories TO anon;

-- Institution-scoped catalogue tables
GRANT SELECT, INSERT, UPDATE ON TABLE public.institution_course_offerings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.offering_scheme_adoptions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.offering_local_subjects TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.assessment_types TO authenticated;

GRANT SELECT ON TABLE public.institution_course_offerings TO anon;
GRANT SELECT ON TABLE public.offering_scheme_adoptions TO anon;
GRANT SELECT ON TABLE public.offering_local_subjects TO anon;
GRANT SELECT ON TABLE public.assessment_types TO anon;

-- Operational tables
GRANT SELECT, INSERT, UPDATE ON TABLE public.papers TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.paper_student_categories TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.paper_institution_visibility TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_roles TO authenticated;
GRANT SELECT ON TABLE public.audit_logs TO authenticated;

-- (paper_intelligence, paper_questions, paper_processing_jobs receive NO grants for anon or authenticated)

-- ----------------------------------------------------------------------------
-- 3. Group 2: Public Catalogue Policies
-- ----------------------------------------------------------------------------

-- institutions
CREATE POLICY institutions_select ON public.institutions
  FOR SELECT TO anon, authenticated
  USING (is_active);

CREATE POLICY institutions_insert ON public.institutions
  FOR INSERT TO authenticated
  WITH CHECK (private.has_role('super_admin'));

CREATE POLICY institutions_update ON public.institutions
  FOR UPDATE TO authenticated
  USING (private.has_role('super_admin'))
  WITH CHECK (private.has_role('super_admin'));

-- institution_relationships
CREATE POLICY institution_relationships_select ON public.institution_relationships
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY institution_relationships_insert ON public.institution_relationships
  FOR INSERT TO authenticated
  WITH CHECK (private.has_role('super_admin'));

CREATE POLICY institution_relationships_update ON public.institution_relationships
  FOR UPDATE TO authenticated
  USING (private.has_role('super_admin'))
  WITH CHECK (private.has_role('super_admin'));

-- academic_programs
CREATE POLICY academic_programs_select ON public.academic_programs
  FOR SELECT TO anon, authenticated
  USING (is_active);

CREATE POLICY academic_programs_insert ON public.academic_programs
  FOR INSERT TO authenticated
  WITH CHECK (private.has_role('super_admin'));

CREATE POLICY academic_programs_update ON public.academic_programs
  FOR UPDATE TO authenticated
  USING (private.has_role('super_admin'))
  WITH CHECK (private.has_role('super_admin'));

-- academic_schemes
CREATE POLICY academic_schemes_select ON public.academic_schemes
  FOR SELECT TO anon, authenticated
  USING (is_active);

CREATE POLICY academic_schemes_insert ON public.academic_schemes
  FOR INSERT TO authenticated
  WITH CHECK (private.has_role('super_admin'));

CREATE POLICY academic_schemes_update ON public.academic_schemes
  FOR UPDATE TO authenticated
  USING (private.has_role('super_admin'))
  WITH CHECK (private.has_role('super_admin'));

-- semesters
CREATE POLICY semesters_select ON public.semesters
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY semesters_insert ON public.semesters
  FOR INSERT TO authenticated
  WITH CHECK (private.has_role('super_admin'));

CREATE POLICY semesters_update ON public.semesters
  FOR UPDATE TO authenticated
  USING (private.has_role('super_admin'))
  WITH CHECK (private.has_role('super_admin'));

-- scheme_subjects
CREATE POLICY scheme_subjects_select ON public.scheme_subjects
  FOR SELECT TO anon, authenticated
  USING (is_active);

CREATE POLICY scheme_subjects_insert ON public.scheme_subjects
  FOR INSERT TO authenticated
  WITH CHECK (private.has_role('super_admin'));

CREATE POLICY scheme_subjects_update ON public.scheme_subjects
  FOR UPDATE TO authenticated
  USING (private.has_role('super_admin'))
  WITH CHECK (private.has_role('super_admin'));

-- examination_categories
CREATE POLICY examination_categories_select ON public.examination_categories
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY examination_categories_insert ON public.examination_categories
  FOR INSERT TO authenticated
  WITH CHECK (private.has_role('super_admin'));

CREATE POLICY examination_categories_update ON public.examination_categories
  FOR UPDATE TO authenticated
  USING (private.has_role('super_admin'))
  WITH CHECK (private.has_role('super_admin'));

-- institution_course_offerings
CREATE POLICY institution_course_offerings_select ON public.institution_course_offerings
  FOR SELECT TO anon, authenticated
  USING (is_active);

CREATE POLICY institution_course_offerings_insert ON public.institution_course_offerings
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role('super_admin')
    OR private.has_role('institution_admin', institution_id)
  );

CREATE POLICY institution_course_offerings_update ON public.institution_course_offerings
  FOR UPDATE TO authenticated
  USING (
    private.has_role('super_admin')
    OR private.has_role('institution_admin', institution_id)
  )
  WITH CHECK (
    private.has_role('super_admin')
    OR private.has_role('institution_admin', institution_id)
  );

-- offering_scheme_adoptions
CREATE POLICY offering_scheme_adoptions_select ON public.offering_scheme_adoptions
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY offering_scheme_adoptions_insert ON public.offering_scheme_adoptions
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role('super_admin')
    OR EXISTS (
      SELECT 1 FROM public.institution_course_offerings ico
      WHERE ico.id = offering_scheme_adoptions.institution_course_offering_id
        AND private.has_role('institution_admin', ico.institution_id)
    )
  );

CREATE POLICY offering_scheme_adoptions_update ON public.offering_scheme_adoptions
  FOR UPDATE TO authenticated
  USING (
    private.has_role('super_admin')
    OR EXISTS (
      SELECT 1 FROM public.institution_course_offerings ico
      WHERE ico.id = offering_scheme_adoptions.institution_course_offering_id
        AND private.has_role('institution_admin', ico.institution_id)
    )
  )
  WITH CHECK (
    private.has_role('super_admin')
    OR EXISTS (
      SELECT 1 FROM public.institution_course_offerings ico
      WHERE ico.id = offering_scheme_adoptions.institution_course_offering_id
        AND private.has_role('institution_admin', ico.institution_id)
    )
  );

-- offering_local_subjects
CREATE POLICY offering_local_subjects_select ON public.offering_local_subjects
  FOR SELECT TO anon, authenticated
  USING (is_active);

CREATE POLICY offering_local_subjects_insert ON public.offering_local_subjects
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role('super_admin')
    OR EXISTS (
      SELECT 1 FROM public.institution_course_offerings ico
      WHERE ico.id = offering_local_subjects.institution_course_offering_id
        AND private.has_role('institution_admin', ico.institution_id)
    )
  );

CREATE POLICY offering_local_subjects_update ON public.offering_local_subjects
  FOR UPDATE TO authenticated
  USING (
    private.has_role('super_admin')
    OR EXISTS (
      SELECT 1 FROM public.institution_course_offerings ico
      WHERE ico.id = offering_local_subjects.institution_course_offering_id
        AND private.has_role('institution_admin', ico.institution_id)
    )
  )
  WITH CHECK (
    private.has_role('super_admin')
    OR EXISTS (
      SELECT 1 FROM public.institution_course_offerings ico
      WHERE ico.id = offering_local_subjects.institution_course_offering_id
        AND private.has_role('institution_admin', ico.institution_id)
    )
  );

-- assessment_types
CREATE POLICY assessment_types_select ON public.assessment_types
  FOR SELECT TO anon, authenticated
  USING (is_active);

CREATE POLICY assessment_types_insert ON public.assessment_types
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role('super_admin')
    OR private.has_role('institution_admin', institution_id)
  );

CREATE POLICY assessment_types_update ON public.assessment_types
  FOR UPDATE TO authenticated
  USING (
    private.has_role('super_admin')
    OR private.has_role('institution_admin', institution_id)
  )
  WITH CHECK (
    private.has_role('super_admin')
    OR private.has_role('institution_admin', institution_id)
  );

-- ----------------------------------------------------------------------------
-- 4. Group 3: Self-owned Tables Policies
-- ----------------------------------------------------------------------------

-- profiles
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id);

CREATE POLICY profiles_insert ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- bookmarks
CREATE POLICY bookmarks_select ON public.bookmarks
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY bookmarks_insert ON public.bookmarks
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY bookmarks_delete ON public.bookmarks
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 5. Group 4: Operational Tables Policies
-- ----------------------------------------------------------------------------

-- papers
CREATE POLICY papers_select ON public.papers
  FOR SELECT TO authenticated
  USING (
    private.has_role('super_admin')
    OR private.has_role('institution_admin', conducting_institution_id)
    OR private.has_role('paper_editor', conducting_institution_id)
  );

CREATE POLICY papers_insert ON public.papers
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_role('super_admin')
    OR private.has_role('institution_admin', conducting_institution_id)
    OR private.has_role('paper_editor', conducting_institution_id)
  );

CREATE POLICY papers_update ON public.papers
  FOR UPDATE TO authenticated
  USING (
    private.has_role('super_admin')
    OR private.has_role('institution_admin', conducting_institution_id)
    OR private.has_role('paper_editor', conducting_institution_id)
  )
  WITH CHECK (
    private.has_role('super_admin')
    OR private.has_role('institution_admin', conducting_institution_id)
    OR private.has_role('paper_editor', conducting_institution_id)
  );

-- paper_student_categories
CREATE POLICY paper_student_categories_select ON public.paper_student_categories
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.papers p
      WHERE p.id = paper_student_categories.paper_id
        AND (
          private.has_role('super_admin')
          OR private.has_role('institution_admin', p.conducting_institution_id)
          OR private.has_role('paper_editor', p.conducting_institution_id)
        )
    )
  );

CREATE POLICY paper_student_categories_insert ON public.paper_student_categories
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.papers p
      WHERE p.id = paper_student_categories.paper_id
        AND (
          private.has_role('super_admin')
          OR private.has_role('institution_admin', p.conducting_institution_id)
          OR private.has_role('paper_editor', p.conducting_institution_id)
        )
    )
  );

CREATE POLICY paper_student_categories_update ON public.paper_student_categories
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.papers p
      WHERE p.id = paper_student_categories.paper_id
        AND (
          private.has_role('super_admin')
          OR private.has_role('institution_admin', p.conducting_institution_id)
          OR private.has_role('paper_editor', p.conducting_institution_id)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.papers p
      WHERE p.id = paper_student_categories.paper_id
        AND (
          private.has_role('super_admin')
          OR private.has_role('institution_admin', p.conducting_institution_id)
          OR private.has_role('paper_editor', p.conducting_institution_id)
        )
    )
  );

-- paper_institution_visibility
CREATE POLICY paper_institution_visibility_select ON public.paper_institution_visibility
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.papers p
      WHERE p.id = paper_institution_visibility.paper_id
        AND (
          private.has_role('super_admin')
          OR private.has_role('institution_admin', p.conducting_institution_id)
          OR private.has_role('paper_editor', p.conducting_institution_id)
        )
    )
  );

CREATE POLICY paper_institution_visibility_insert ON public.paper_institution_visibility
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.papers p
      WHERE p.id = paper_institution_visibility.paper_id
        AND (
          private.has_role('super_admin')
          OR private.has_role('institution_admin', p.conducting_institution_id)
          OR private.has_role('paper_editor', p.conducting_institution_id)
        )
    )
  );

CREATE POLICY paper_institution_visibility_update ON public.paper_institution_visibility
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.papers p
      WHERE p.id = paper_institution_visibility.paper_id
        AND (
          private.has_role('super_admin')
          OR private.has_role('institution_admin', p.conducting_institution_id)
          OR private.has_role('paper_editor', p.conducting_institution_id)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.papers p
      WHERE p.id = paper_institution_visibility.paper_id
        AND (
          private.has_role('super_admin')
          OR private.has_role('institution_admin', p.conducting_institution_id)
          OR private.has_role('paper_editor', p.conducting_institution_id)
        )
    )
  );

-- admin_roles
CREATE POLICY admin_roles_select ON public.admin_roles
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR private.has_role('super_admin')
  );

CREATE POLICY admin_roles_insert ON public.admin_roles
  FOR INSERT TO authenticated
  WITH CHECK (private.has_role('super_admin'));

CREATE POLICY admin_roles_update ON public.admin_roles
  FOR UPDATE TO authenticated
  USING (private.has_role('super_admin'))
  WITH CHECK (private.has_role('super_admin'));

CREATE POLICY admin_roles_delete ON public.admin_roles
  FOR DELETE TO authenticated
  USING (private.has_role('super_admin'));

-- audit_logs
CREATE POLICY audit_logs_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (private.has_role('super_admin'));

-- (No INSERT/UPDATE/DELETE policies for audit_logs; writes happen only via service_role)

-- ----------------------------------------------------------------------------
-- 6. Group 5: AI Operational Tables
-- (paper_intelligence, paper_questions, paper_processing_jobs)
-- Deliberately left with zero policies and zero grants to anon/authenticated.
-- ----------------------------------------------------------------------------
