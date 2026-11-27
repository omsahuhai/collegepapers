-- ============================================================================
-- Migration: 20261127062800_harden_baseline_invariants.sql
-- Domain: Database Invariants Hardening & Schema Hygiene
-- Context: Hardening patch authored per Task 1.4 post-baseline review
-- Implements:
--   1. Truly append-only audit_logs (FK drop, mutation triggers, revoke service_role mutations)
--   2. Paper state transition re-validation (rejects private student categories and external visibility on internal exams upon UPDATE)
--   3. Program consistency guard on offering_scheme_adoptions
--   4. Partial unique index for global admin roles where institution_id IS NULL
--   5. Strict date boundary check (valid_until > valid_from) on institution_relationships
--   6. Streamlined visibility resolver (removes redundant autonomy branch covered by D4 adoption history)
--   7. Extension schema relocation to extensions and default privileges lockdown
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. audit_logs truly append-only
-- ----------------------------------------------------------------------------
-- Remove FK constraints so row deletions in referenced tables (e.g. auth.users, institutions)
-- do not mutate historical audit log rows via ON DELETE SET NULL.
ALTER TABLE public.audit_logs 
  DROP CONSTRAINT IF EXISTS audit_logs_actor_user_id_fkey;

ALTER TABLE public.audit_logs 
  DROP CONSTRAINT IF EXISTS audit_logs_institution_id_fkey;

-- Immutable triggers preventing UPDATE, DELETE, and TRUNCATE even for privileged roles
CREATE OR REPLACE FUNCTION public.trg_fn_audit_logs_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: % not allowed', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_no_update_delete ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_no_update_delete
BEFORE UPDATE OR DELETE ON public.audit_logs
FOR EACH ROW EXECUTE FUNCTION public.trg_fn_audit_logs_immutable();

DROP TRIGGER IF EXISTS trg_audit_logs_no_truncate ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_no_truncate
BEFORE TRUNCATE ON public.audit_logs
FOR EACH STATEMENT EXECUTE FUNCTION public.trg_fn_audit_logs_immutable();

-- Revoke mutation privileges from service_role
REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM service_role;


-- ----------------------------------------------------------------------------
-- 2. Re-validate on change in papers (extended guard)
-- ----------------------------------------------------------------------------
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

    -- Re-validate existing associations on UPDATE
    IF TG_OP = 'UPDATE' THEN
      -- Reject if paper has any 'private' student category row
      IF EXISTS (
        SELECT 1 FROM public.paper_student_categories psc
        WHERE psc.paper_id = NEW.id AND psc.student_category = 'private'
      ) THEN
        RAISE EXCEPTION 'Category Invariant Violation: Cannot set or keep internal_exams for a paper with Private student categories (paper %)', NEW.id;
      END IF;

      -- Reject if paper has any visibility record outside conducting institution
      IF EXISTS (
        SELECT 1 FROM public.paper_institution_visibility piv
        WHERE piv.paper_id = NEW.id AND piv.institution_id <> NEW.conducting_institution_id
      ) THEN
        RAISE EXCEPTION 'D1a Invariant Violation: Cannot set or keep internal_exams for a paper with external visibility records (paper %)', NEW.id;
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


-- ----------------------------------------------------------------------------
-- 3. Program consistency guard on offering_scheme_adoptions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_fn_offering_scheme_adoptions_program_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_offering_program uuid;
  v_scheme_program uuid;
BEGIN
  SELECT academic_program_id INTO v_offering_program
  FROM public.institution_course_offerings
  WHERE id = NEW.institution_course_offering_id;

  SELECT academic_program_id INTO v_scheme_program
  FROM public.academic_schemes
  WHERE id = NEW.academic_scheme_id;

  IF v_offering_program IS DISTINCT FROM v_scheme_program THEN
    RAISE EXCEPTION 'Academic Program Mismatch: Offering program (%) does not match scheme program (%)', v_offering_program, v_scheme_program;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_offering_scheme_adoptions_program_guard ON public.offering_scheme_adoptions;
CREATE TRIGGER trg_offering_scheme_adoptions_program_guard
BEFORE INSERT OR UPDATE OF institution_course_offering_id, academic_scheme_id
ON public.offering_scheme_adoptions
FOR EACH ROW EXECUTE FUNCTION public.trg_fn_offering_scheme_adoptions_program_guard();


-- ----------------------------------------------------------------------------
-- 4. admin_roles: partial unique index for global roles (institution_id IS NULL)
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_roles_global_unique 
ON public.admin_roles (user_id, role) 
WHERE institution_id IS NULL;


-- ----------------------------------------------------------------------------
-- 5. institution_relationships: strict date boundary check (valid_until > valid_from)
-- ----------------------------------------------------------------------------
ALTER TABLE public.institution_relationships 
  DROP CONSTRAINT IF EXISTS institution_relationships_dates;

ALTER TABLE public.institution_relationships 
  ADD CONSTRAINT institution_relationships_dates 
  CHECK (valid_until IS NULL OR valid_until > valid_from);


-- ----------------------------------------------------------------------------
-- 6. Visibility resolver: streamlined without redundant autonomy branch
-- ----------------------------------------------------------------------------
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
      )
  );
$$;

COMMENT ON FUNCTION public.is_paper_visible_to_institution(uuid, uuid, public.student_category_code)
IS 'Server-only visibility resolver. Enforces D1/D1a internal exam isolation, manual exclusion veto, and curriculum matching via offering scheme adoptions (direct and historical).';


-- ----------------------------------------------------------------------------
-- 7. Hygiene: extension relocation and default privileges lockdown
-- ----------------------------------------------------------------------------
-- Relocate btree_gist extension from public to extensions schema
ALTER EXTENSION btree_gist SET SCHEMA extensions;

-- Lock down default privileges for future objects created in schema public
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
