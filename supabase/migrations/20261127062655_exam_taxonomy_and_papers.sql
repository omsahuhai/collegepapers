-- ============================================================================
-- Migration: 20261126000400_exam_taxonomy_and_papers.sql
-- Domain: Examination Categories, Assessment Types, Question Papers, and Student Eligibility
-- Implements: ADR-01 (conducting_institution_id), ADR-05 (Student Eligibility Invariant), ADR-07 (papers_subject_xor)
-- ============================================================================

-- 1. Examination Categories (Semester Exam vs Internal Exams)
CREATE TABLE public.examination_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_code public.examination_category_code NOT NULL UNIQUE,
  display_name text NOT NULL,
  description text,
  display_order smallint NOT NULL DEFAULT 1 CHECK (display_order > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT examination_categories_label CHECK (
    (category_code = 'semester_exam' AND display_name = 'Semester Exam') OR
    (category_code = 'internal_exams' AND display_name = 'Internal Exams')
  )
);

-- Seed the two canonical system examination categories
INSERT INTO public.examination_categories (category_code, display_name, display_order)
VALUES
  ('semester_exam', 'Semester Exam', 1),
  ('internal_exams', 'Internal Exams', 2);

ALTER TABLE public.examination_categories ENABLE ROW LEVEL SECURITY;


-- 2. Institution-Owned Assessment Types (ADR-01)
CREATE TABLE public.assessment_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  examination_category_id uuid NOT NULL REFERENCES public.examination_categories(id) ON DELETE RESTRICT,
  institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  display_order smallint NOT NULL DEFAULT 1 CHECK (display_order > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assessment_types_code_nonempty CHECK (length(trim(code)) > 0),
  CONSTRAINT assessment_types_name_nonempty CHECK (length(trim(name)) > 0),
  CONSTRAINT assessment_types_unique UNIQUE (examination_category_id, institution_id, code)
);

CREATE INDEX idx_assessment_types_category ON public.assessment_types(examination_category_id);
CREATE INDEX idx_assessment_types_institution ON public.assessment_types(institution_id);

ALTER TABLE public.assessment_types ENABLE ROW LEVEL SECURITY;


-- 3. Canonical Question Papers Table (ADR-01, ADR-07)
CREATE TABLE public.papers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conducting_institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
  examination_category_id uuid NOT NULL REFERENCES public.examination_categories(id) ON DELETE RESTRICT,
  assessment_type_id uuid REFERENCES public.assessment_types(id) ON DELETE RESTRICT,
  academic_program_id uuid NOT NULL REFERENCES public.academic_programs(id) ON DELETE RESTRICT,
  academic_scheme_id uuid NOT NULL REFERENCES public.academic_schemes(id) ON DELETE RESTRICT,
  semester_id uuid NOT NULL REFERENCES public.semesters(id) ON DELETE RESTRICT,
  scheme_subject_id uuid REFERENCES public.scheme_subjects(id) ON DELETE RESTRICT,
  offering_local_subject_id uuid REFERENCES public.offering_local_subjects(id) ON DELETE RESTRICT,
  examination_session text NOT NULL,
  examination_year smallint NOT NULL CHECK (examination_year BETWEEN 1900 AND 2200),
  title text,
  storage_bucket text NOT NULL DEFAULT 'papers',
  storage_path text NOT NULL,
  original_filename text,
  mime_type text NOT NULL DEFAULT 'application/pdf',
  file_size_bytes bigint CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  checksum_sha256 text CHECK (checksum_sha256 IS NULL OR checksum_sha256 ~ '^[a-f0-9]{64}$'),
  page_count smallint CHECK (page_count IS NULL OR page_count > 0),
  download_count bigint NOT NULL DEFAULT 0 CHECK (download_count >= 0),
  is_published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT papers_storage_unique UNIQUE (storage_bucket, storage_path),
  CONSTRAINT papers_subject_xor CHECK (
    (scheme_subject_id IS NOT NULL AND offering_local_subject_id IS NULL) OR
    (scheme_subject_id IS NULL AND offering_local_subject_id IS NOT NULL)
  ),
  CONSTRAINT papers_pdf_mime CHECK (mime_type = 'application/pdf'),
  CONSTRAINT papers_publication_timestamp CHECK (NOT is_published OR published_at IS NOT NULL)
);

CREATE INDEX idx_papers_conducting_inst ON public.papers(conducting_institution_id);
CREATE INDEX idx_papers_exam_category ON public.papers(examination_category_id);
CREATE INDEX idx_papers_assessment_type ON public.papers(assessment_type_id);
CREATE INDEX idx_papers_program ON public.papers(academic_program_id);
CREATE INDEX idx_papers_scheme ON public.papers(academic_scheme_id);
CREATE INDEX idx_papers_semester ON public.papers(semester_id);
CREATE INDEX idx_papers_scheme_subject ON public.papers(scheme_subject_id);
CREATE INDEX idx_papers_local_subject ON public.papers(offering_local_subject_id);
CREATE INDEX idx_papers_published ON public.papers(is_published);

CREATE TRIGGER trg_papers_updated_at
BEFORE UPDATE ON public.papers
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.papers ENABLE ROW LEVEL SECURITY;


-- 4. Paper Student Categories (Regular / Private Eligibility Whitelist)
CREATE TABLE public.paper_student_categories (
  paper_id uuid NOT NULL REFERENCES public.papers(id) ON DELETE CASCADE,
  student_category public.student_category_code NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (paper_id, student_category)
);

CREATE INDEX idx_paper_student_categories_category ON public.paper_student_categories(student_category, paper_id);

ALTER TABLE public.paper_student_categories ENABLE ROW LEVEL SECURITY;


-- 5. Student Category Invariant Trigger (ADR-05)
-- Rejects ('private') for internal examination papers at the database engine level
CREATE OR REPLACE FUNCTION public.trg_fn_paper_student_category_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_category_code public.examination_category_code;
BEGIN
  SELECT ec.category_code INTO v_category_code
  FROM public.papers p
  JOIN public.examination_categories ec ON ec.id = p.examination_category_id
  WHERE p.id = NEW.paper_id;

  IF v_category_code = 'internal_exams' AND NEW.student_category = 'private' THEN
    RAISE EXCEPTION 'Category Invariant Violation: Internal examination papers cannot have Private student eligibility (paper %)', NEW.paper_id;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_paper_student_category_guard
BEFORE INSERT OR UPDATE ON public.paper_student_categories
FOR EACH ROW EXECUTE FUNCTION public.trg_fn_paper_student_category_guard();
