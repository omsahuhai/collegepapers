-- Expand schema for Main / ATKT, retaining the legacy writer and RPCs during rollout.
-- Existing rows must be classified from verified paper evidence before activating new readers.
ALTER TABLE public.papers
  ADD COLUMN paper_variant text,
  ADD CONSTRAINT papers_paper_variant_valid CHECK (paper_variant IN ('main', 'atkt'));
COMMENT ON COLUMN public.papers.paper_variant IS
  'The paper issued for the examination: main or distinct atkt. Independent of visitor identity.';

-- Service-role-only, category-independent academic visibility. The legacy three-argument
-- overload stays intact until all deployments and clients use the new contract.
CREATE FUNCTION public.filter_visible_papers_for_institution(
  p_paper_ids uuid[],
  p_institution_id uuid
)
RETURNS TABLE (paper_id uuid)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT p.id AS paper_id
  FROM public.papers p
  JOIN public.examination_categories ec ON ec.id = p.examination_category_id
  JOIN public.institutions target ON target.id = p_institution_id AND target.is_active
  WHERE p.id = ANY(COALESCE(p_paper_ids, ARRAY[]::uuid[]))
    AND p.is_published
    AND p.paper_variant IS NOT NULL
    AND NOT (ec.category_code = 'internal_exams' AND p.conducting_institution_id <> p_institution_id)
    AND NOT EXISTS (
      SELECT 1
      FROM public.paper_institution_visibility v
      WHERE v.paper_id = p.id
        AND v.institution_id = p_institution_id
        AND v.source = 'manual'
        AND v.decision = 'exclude'
    )
    AND (
      EXISTS (
        SELECT 1
        FROM public.paper_institution_visibility v
        WHERE v.paper_id = p.id
          AND v.institution_id = p_institution_id
          AND v.source = 'manual'
          AND v.decision = 'include'
      )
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

CREATE FUNCTION public.is_paper_visible_to_institution(
  p_paper_id uuid,
  p_institution_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.filter_visible_papers_for_institution(ARRAY[p_paper_id], p_institution_id)
  );
$$;

REVOKE ALL ON FUNCTION public.filter_visible_papers_for_institution(uuid[], uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.filter_visible_papers_for_institution(uuid[], uuid) TO service_role;
REVOKE ALL ON FUNCTION public.is_paper_visible_to_institution(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_paper_visible_to_institution(uuid, uuid) TO service_role;

COMMENT ON FUNCTION public.filter_visible_papers_for_institution(uuid[], uuid)
IS 'Service-only published-paper relevance across institutions, independent of Main/ATKT.';
COMMENT ON FUNCTION public.is_paper_visible_to_institution(uuid, uuid)
IS 'Single-paper equivalent of the service-only batched academic visibility predicate.';
