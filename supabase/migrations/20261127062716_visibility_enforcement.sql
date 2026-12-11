-- ============================================================================
-- Migration: 20261126000500_visibility_enforcement.sql
-- Domain: Paper Visibility Overrides, Database Invariant Guards, and Visibility Resolver
-- Implements: ADR-01 (Internal Isolation), ADR-02 (D1a Hard Guarantee), ADR-04 (Historical Scheme Discovery), ADR-08 (Autonomy Succession)
-- ============================================================================

-- 1. Administrative Visibility Overrides Table
CREATE TABLE public.paper_institution_visibility (
  paper_id uuid NOT NULL REFERENCES public.papers(id) ON DELETE CASCADE,
  institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
  source public.visibility_source NOT NULL,
  decision public.visibility_decision NOT NULL,
  reason text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (paper_id, institution_id, source)
);

CREATE INDEX idx_paper_visibility_institution ON public.paper_institution_visibility(institution_id);
CREATE INDEX idx_paper_visibility_paper ON public.paper_institution_visibility(paper_id);

CREATE TRIGGER trg_paper_institution_visibility_updated_at
BEFORE UPDATE ON public.paper_institution_visibility
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.paper_institution_visibility ENABLE ROW LEVEL SECURITY;


-- 2. D1a Database-Enforced Guard: Blocks any cross-institution override on internal papers (ADR-02)
CREATE OR REPLACE FUNCTION public.trg_fn_d1a_paper_visibility_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_category_code public.examination_category_code;
  v_conducting_inst uuid;
BEGIN
  SELECT ec.category_code, p.conducting_institution_id
    INTO v_category_code, v_conducting_inst
  FROM public.papers p
  JOIN public.examination_categories ec ON ec.id = p.examination_category_id
  WHERE p.id = NEW.paper_id;

  IF v_category_code = 'internal_exams' AND NEW.institution_id <> v_conducting_inst THEN
    RAISE EXCEPTION 'D1a Invariant Violation: Internal examination papers cannot have visibility records outside their conducting institution (paper %, target %)', NEW.paper_id, NEW.institution_id;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_d1a_paper_visibility_guard
BEFORE INSERT OR UPDATE ON public.paper_institution_visibility
FOR EACH ROW EXECUTE FUNCTION public.trg_fn_d1a_paper_visibility_guard();


-- 3. Internal Assessment & Local Subject Ownership Guard on Papers (ADR-01, ADR-02, ADR-07)
CREATE OR REPLACE FUNCTION public.trg_fn_papers_internal_assessment_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_category_code public.examination_category_code;
  v_assessment_inst uuid;
  v_local_offering_inst uuid;
BEGIN
  SELECT ec.category_code INTO v_category_code
  FROM public.examination_categories ec
  WHERE ec.id = NEW.examination_category_id;

  IF v_category_code = 'internal_exams' THEN
    IF NEW.assessment_type_id IS NULL THEN
      RAISE EXCEPTION 'D1 Invariant Violation: Internal examination papers require an assessment type';
    END IF;

    SELECT at.institution_id INTO v_assessment_inst
    FROM public.assessment_types at
    WHERE at.id = NEW.assessment_type_id;

    IF v_assessment_inst IS DISTINCT FROM NEW.conducting_institution_id THEN
      RAISE EXCEPTION 'D1a Invariant Violation: Paper assessment type must belong to the conducting institution';
    END IF;

    IF NEW.offering_local_subject_id IS NOT NULL THEN
      SELECT o.institution_id INTO v_local_offering_inst
      FROM public.offering_local_subjects ols
      JOIN public.institution_course_offerings o ON o.id = ols.institution_course_offering_id
      WHERE ols.id = NEW.offering_local_subject_id;

      IF v_local_offering_inst IS DISTINCT FROM NEW.conducting_institution_id THEN
        RAISE EXCEPTION 'D1a Invariant Violation: Offering local subject must belong to the conducting institution';
      END IF;
    END IF;
  ELSE
    -- Semester exams cannot be assigned to an internal assessment type
    IF NEW.assessment_type_id IS NOT NULL THEN
      RAISE EXCEPTION 'Semester examination papers cannot have an assessment type';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_papers_internal_assessment_guard
BEFORE INSERT OR UPDATE OF examination_category_id, assessment_type_id, conducting_institution_id, offering_local_subject_id
ON public.papers
FOR EACH ROW EXECUTE FUNCTION public.trg_fn_papers_internal_assessment_guard();


-- 4. Cross-Table Academic Consistency Guard on Papers (ADR-03, ADR-07)
CREATE OR REPLACE FUNCTION public.validate_paper_academic_consistency()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_scheme_program uuid;
  v_semester_scheme uuid;
  v_subject_scheme uuid;
  v_subject_semester uuid;
  v_local_semester uuid;
BEGIN
  -- Verify Scheme belongs to Programme
  SELECT s.academic_program_id INTO v_scheme_program
  FROM public.academic_schemes s WHERE s.id = NEW.academic_scheme_id;
  IF v_scheme_program IS DISTINCT FROM NEW.academic_program_id THEN
    RAISE EXCEPTION 'Paper academic scheme must belong to its academic programme';
  END IF;

  -- Verify Semester belongs to Scheme
  SELECT sem.academic_scheme_id INTO v_semester_scheme
  FROM public.semesters sem WHERE sem.id = NEW.semester_id;
  IF v_semester_scheme IS DISTINCT FROM NEW.academic_scheme_id THEN
    RAISE EXCEPTION 'Paper semester must belong to its academic scheme';
  END IF;

  -- Verify Scheme Subject if present
  IF NEW.scheme_subject_id IS NOT NULL THEN
    SELECT ss.academic_scheme_id, ss.semester_id
      INTO v_subject_scheme, v_subject_semester
    FROM public.scheme_subjects ss WHERE ss.id = NEW.scheme_subject_id;

    IF v_subject_scheme IS DISTINCT FROM NEW.academic_scheme_id OR v_subject_semester IS DISTINCT FROM NEW.semester_id THEN
      RAISE EXCEPTION 'Paper scheme subject must belong to the selected scheme and semester';
    END IF;
  END IF;

  -- Verify Local Subject if present
  IF NEW.offering_local_subject_id IS NOT NULL THEN
    SELECT ols.semester_id INTO v_local_semester
    FROM public.offering_local_subjects ols WHERE ols.id = NEW.offering_local_subject_id;

    IF v_local_semester IS DISTINCT FROM NEW.semester_id THEN
      RAISE EXCEPTION 'Paper offering local subject must belong to the selected semester';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_paper_academic_consistency
BEFORE INSERT OR UPDATE OF academic_program_id, academic_scheme_id, semester_id, scheme_subject_id, offering_local_subject_id
ON public.papers
FOR EACH ROW EXECUTE FUNCTION public.validate_paper_academic_consistency();


-- 5. Centralized Paper Visibility Resolver Function (ADR-01, ADR-02, ADR-04, ADR-08)
CREATE OR REPLACE FUNCTION public.is_paper_visible_to_institution(
  p_paper_id uuid,
  p_institution_id uuid,
  p_student_category public.student_category_code
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.papers p
    JOIN public.examination_categories ec ON ec.id = p.examination_category_id
    JOIN public.institutions target ON target.id = p_institution_id AND target.is_active
    WHERE p.id = p_paper_id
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

        -- 5B. Automatic Curriculum Matching (ADR-04 Batch-Range Adoptions & ADR-08 Autonomy Succession)
        OR EXISTS (
          SELECT 1
          FROM public.institution_course_offerings o
          WHERE o.institution_id = p_institution_id
            AND o.is_active
            AND o.academic_program_id = p.academic_program_id
            AND (
              -- Case 1: Direct Scheme Adoption (Current or Historical per D4)
              EXISTS (
                SELECT 1
                FROM public.offering_scheme_adoptions osa
                WHERE osa.institution_course_offering_id = o.id
                  AND osa.academic_scheme_id = p.academic_scheme_id
              )
              -- Case 2: Autonomy Succession (ADR-08): College is autonomous successor of paper's conducting authority
              OR EXISTS (
                SELECT 1
                FROM public.institution_relationships ir
                WHERE ir.child_institution_id = p_institution_id
                  AND ir.parent_institution_id = p.conducting_institution_id
                  AND ir.relationship_type = 'autonomous_successor_of'
                  AND EXISTS (
                    SELECT 1
                    FROM public.offering_scheme_adoptions osa
                    WHERE osa.institution_course_offering_id = o.id
                      AND osa.academic_scheme_id = p.academic_scheme_id
                  )
              )
            )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_paper_visible_to_institution(uuid, uuid, public.student_category_code) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_paper_visible_to_institution(uuid, uuid, public.student_category_code) TO service_role;

REVOKE ALL ON FUNCTION public.validate_paper_academic_consistency() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_fn_d1a_paper_visibility_guard() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_fn_papers_internal_assessment_guard() FROM public, anon, authenticated;

COMMENT ON FUNCTION public.is_paper_visible_to_institution(uuid, uuid, public.student_category_code)
IS 'Server-only visibility resolver. Enforces D1/D1a internal exam isolation, manual exclusion veto, and batch-range scheme adoption matching.';
