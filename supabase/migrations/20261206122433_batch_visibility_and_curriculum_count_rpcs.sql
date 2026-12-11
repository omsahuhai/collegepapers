-- ============================================================================
-- Task 10.2 — Set-based batch visibility RPC + SQL GROUP BY curriculum counts
-- Targets dev Supabase ONLY (inwwoxirmmmhtjpdeflm).
-- ============================================================================

-- 1. Set-based counterpart to public.is_paper_visible_to_institution(uuid, uuid, student_category_code).
--    Preserves 100% of D1, D1a, D4, D5, manual exclude veto, manual include, and offering adoption rules
--    in a single SQL round-trip instead of N+1 per-paper RPC calls.
CREATE OR REPLACE FUNCTION public.filter_visible_papers_for_institution(
  p_paper_ids uuid[],
  p_institution_id uuid,
  p_student_category public.student_category_code
)
RETURNS TABLE (paper_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id AS paper_id
  FROM public.papers p
  JOIN public.examination_categories ec ON ec.id = p.examination_category_id
  JOIN public.institutions target ON target.id = p_institution_id AND target.is_active
  WHERE p.id = ANY(COALESCE(p_paper_ids, ARRAY[]::uuid[]))
    AND p.is_published

    -- 1. Student Category Whitelist Match
    AND EXISTS (
      SELECT 1
      FROM public.paper_student_categories psc
      WHERE psc.paper_id = p.id
        AND psc.student_category = p_student_category
    )

    -- 2. Hard Category Rule: Private students never access internal exams
    AND NOT (ec.category_code = 'internal_exams' AND p_student_category = 'private')

    -- 3. D1 & D1a Hard Guard: Internal exams are visible ONLY to conducting institution
    AND NOT (ec.category_code = 'internal_exams' AND p.conducting_institution_id <> p_institution_id)

    -- 4. Manual Exclusion Veto: An explicit exclusion always denies access
    AND NOT EXISTS (
      SELECT 1
      FROM public.paper_institution_visibility v
      WHERE v.paper_id = p.id
        AND v.institution_id = p_institution_id
        AND v.source = 'manual'
        AND v.decision = 'exclude'
    )

    -- 5. Visibility Resolution: Either Manual Include OR Automatic Curriculum Match
    AND (
      -- 5A. Manual Inclusion Override (Valid for semester exams only due to D1a guard above)
      EXISTS (
        SELECT 1
        FROM public.paper_institution_visibility v
        WHERE v.paper_id = p.id
          AND v.institution_id = p_institution_id
          AND v.source = 'manual'
          AND v.decision = 'include'
      )

      -- 5B. Automatic Curriculum Matching (Direct or Historical Scheme Adoption per ADR-04 / D4)
      OR EXISTS (
        SELECT 1
        FROM public.institution_course_offerings o
        WHERE o.institution_id = p_institution_id
          AND o.is_active
          AND o.academic_program_id = p.academic_program_id
          AND EXISTS (
            SELECT 1
            FROM public.offering_scheme_adoptions osa
            WHERE osa.institution_course_offering_id = o.id
              AND osa.academic_scheme_id = p.academic_scheme_id
          )
      )
    );
$$;

REVOKE ALL ON FUNCTION public.filter_visible_papers_for_institution(uuid[], uuid, public.student_category_code) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.filter_visible_papers_for_institution(uuid[], uuid, public.student_category_code) TO service_role;

COMMENT ON FUNCTION public.filter_visible_papers_for_institution(uuid[], uuid, public.student_category_code)
IS 'Set-based server-only visibility filter matching is_paper_visible_to_institution across an array of paper IDs in one RPC.';

-- 2. SQL GROUP BY dependency counts for /admin/curriculum (eliminates whole-table JS transfers & 1,000-row cap)
CREATE OR REPLACE FUNCTION public.admin_curriculum_dependency_counts(
  p_institution_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'offeringsByProgram', COALESCE((
      SELECT pg_catalog.jsonb_object_agg(academic_program_id::text, cnt)
      FROM (
        SELECT academic_program_id, COUNT(*)::integer AS cnt
        FROM public.institution_course_offerings
        WHERE academic_program_id IS NOT NULL
        GROUP BY academic_program_id
      ) t
    ), '{}'::jsonb),
    'adoptionsByScheme', COALESCE((
      SELECT pg_catalog.jsonb_object_agg(academic_scheme_id::text, cnt)
      FROM (
        SELECT academic_scheme_id, COUNT(*)::integer AS cnt
        FROM public.offering_scheme_adoptions
        WHERE academic_scheme_id IS NOT NULL
        GROUP BY academic_scheme_id
      ) t
    ), '{}'::jsonb),
    'publishedByProgram', COALESCE((
      SELECT pg_catalog.jsonb_object_agg(academic_program_id::text, cnt)
      FROM (
        SELECT academic_program_id, COUNT(*)::integer AS cnt
        FROM public.papers
        WHERE is_published = true
          AND academic_program_id IS NOT NULL
          AND (p_institution_id IS NULL OR conducting_institution_id = p_institution_id)
        GROUP BY academic_program_id
      ) t
    ), '{}'::jsonb),
    'publishedByScheme', COALESCE((
      SELECT pg_catalog.jsonb_object_agg(academic_scheme_id::text, cnt)
      FROM (
        SELECT academic_scheme_id, COUNT(*)::integer AS cnt
        FROM public.papers
        WHERE is_published = true
          AND academic_scheme_id IS NOT NULL
          AND (p_institution_id IS NULL OR conducting_institution_id = p_institution_id)
        GROUP BY academic_scheme_id
      ) t
    ), '{}'::jsonb),
    'publishedBySchemeSubject', COALESCE((
      SELECT pg_catalog.jsonb_object_agg(scheme_subject_id::text, cnt)
      FROM (
        SELECT scheme_subject_id, COUNT(*)::integer AS cnt
        FROM public.papers
        WHERE is_published = true
          AND scheme_subject_id IS NOT NULL
          AND (p_institution_id IS NULL OR conducting_institution_id = p_institution_id)
        GROUP BY scheme_subject_id
      ) t
    ), '{}'::jsonb),
    'publishedByLocalSubject', COALESCE((
      SELECT pg_catalog.jsonb_object_agg(offering_local_subject_id::text, cnt)
      FROM (
        SELECT offering_local_subject_id, COUNT(*)::integer AS cnt
        FROM public.papers
        WHERE is_published = true
          AND offering_local_subject_id IS NOT NULL
          AND (p_institution_id IS NULL OR conducting_institution_id = p_institution_id)
        GROUP BY offering_local_subject_id
      ) t
    ), '{}'::jsonb),
    'publishedByAssessmentType', COALESCE((
      SELECT pg_catalog.jsonb_object_agg(assessment_type_id::text, cnt)
      FROM (
        SELECT assessment_type_id, COUNT(*)::integer AS cnt
        FROM public.papers
        WHERE is_published = true
          AND assessment_type_id IS NOT NULL
          AND (p_institution_id IS NULL OR conducting_institution_id = p_institution_id)
        GROUP BY assessment_type_id
      ) t
    ), '{}'::jsonb),
    'groupsByScheme', COALESCE((
      SELECT pg_catalog.jsonb_object_agg(academic_scheme_id::text, cnt)
      FROM (
        SELECT academic_scheme_id, COUNT(*)::integer AS cnt
        FROM public.paper_comparison_groups
        WHERE academic_scheme_id IS NOT NULL
          AND (p_institution_id IS NULL OR conducting_institution_id = p_institution_id)
        GROUP BY academic_scheme_id
      ) t
    ), '{}'::jsonb),
    'groupsBySchemeSubject', COALESCE((
      SELECT pg_catalog.jsonb_object_agg(scheme_subject_id::text, cnt)
      FROM (
        SELECT scheme_subject_id, COUNT(*)::integer AS cnt
        FROM public.paper_comparison_groups
        WHERE scheme_subject_id IS NOT NULL
          AND (p_institution_id IS NULL OR conducting_institution_id = p_institution_id)
        GROUP BY scheme_subject_id
      ) t
    ), '{}'::jsonb),
    'groupsByLocalSubject', COALESCE((
      SELECT pg_catalog.jsonb_object_agg(offering_local_subject_id::text, cnt)
      FROM (
        SELECT offering_local_subject_id, COUNT(*)::integer AS cnt
        FROM public.paper_comparison_groups
        WHERE offering_local_subject_id IS NOT NULL
          AND (p_institution_id IS NULL OR conducting_institution_id = p_institution_id)
        GROUP BY offering_local_subject_id
      ) t
    ), '{}'::jsonb),
    'groupsByAssessmentType', COALESCE((
      SELECT pg_catalog.jsonb_object_agg(assessment_type_id::text, cnt)
      FROM (
        SELECT assessment_type_id, COUNT(*)::integer AS cnt
        FROM public.paper_comparison_groups
        WHERE assessment_type_id IS NOT NULL
          AND (p_institution_id IS NULL OR conducting_institution_id = p_institution_id)
        GROUP BY assessment_type_id
      ) t
    ), '{}'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.admin_curriculum_dependency_counts(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_curriculum_dependency_counts(uuid) TO service_role;
