-- ============================================================================
-- Migration: 20261126000300_academic_structure.sql
-- Domain: Academic Programs, Schemes, Semesters, Offerings, Adoptions, and Subjects
-- Implements: ADR-03 (Shared Scheme Subjects), ADR-04 (Offering Adoptions), ADR-06 (Batch-Range Exclusion), ADR-07 (Local Electives)
-- ============================================================================

-- 1. Canonical Academic Programs (e.g. BCA, BBA, B.Sc)
CREATE TABLE public.academic_programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  award_name text,
  degree_level text,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT academic_programs_code_format CHECK (code = lower(code) AND code ~ '^[a-z0-9][a-z0-9_-]*$'),
  CONSTRAINT academic_programs_name_nonempty CHECK (length(trim(name)) > 0)
);

CREATE TRIGGER trg_academic_programs_updated_at
BEFORE UPDATE ON public.academic_programs
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.academic_programs ENABLE ROW LEVEL SECURITY;


-- 2. Authority-Governed Academic Schemes (ADR-03)
CREATE TABLE public.academic_schemes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  authority_institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
  academic_program_id uuid NOT NULL REFERENCES public.academic_programs(id) ON DELETE RESTRICT,
  effective_batch_start integer NOT NULL CHECK (effective_batch_start BETWEEN 1900 AND 2200),
  effective_batch_end integer CHECK (effective_batch_end IS NULL OR effective_batch_end >= effective_batch_start),
  is_active boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT academic_schemes_code_format CHECK (code = lower(code) AND code ~ '^[a-z0-9][a-z0-9_-]*$'),
  CONSTRAINT academic_schemes_name_nonempty CHECK (length(trim(name)) > 0)
);

CREATE INDEX idx_academic_schemes_authority ON public.academic_schemes(authority_institution_id);
CREATE INDEX idx_academic_schemes_program ON public.academic_schemes(academic_program_id);

CREATE TRIGGER trg_academic_schemes_updated_at
BEFORE UPDATE ON public.academic_schemes
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.academic_schemes ENABLE ROW LEVEL SECURITY;


-- 3. Semesters under an Academic Scheme
CREATE TABLE public.semesters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_scheme_id uuid NOT NULL REFERENCES public.academic_schemes(id) ON DELETE RESTRICT,
  semester_number smallint NOT NULL CHECK (semester_number > 0),
  name text NOT NULL,
  display_order smallint NOT NULL CHECK (display_order > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT semesters_scheme_number_unique UNIQUE (academic_scheme_id, semester_number),
  CONSTRAINT semesters_scheme_order_unique UNIQUE (academic_scheme_id, display_order)
);

CREATE INDEX idx_semesters_scheme ON public.semesters(academic_scheme_id);

ALTER TABLE public.semesters ENABLE ROW LEVEL SECURITY;


-- 4. Shared Authority-Owned Scheme Subjects (ADR-03 - Replaces copied course_subjects)
CREATE TABLE public.scheme_subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_scheme_id uuid NOT NULL REFERENCES public.academic_schemes(id) ON DELETE RESTRICT,
  semester_id uuid NOT NULL REFERENCES public.semesters(id) ON DELETE RESTRICT,
  subject_code text NOT NULL,
  subject_name text NOT NULL,
  subject_type text,
  credits numeric(5,2) CHECK (credits IS NULL OR credits >= 0),
  syllabus_unit_count smallint CHECK (syllabus_unit_count IS NULL OR syllabus_unit_count >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT scheme_subjects_code_nonempty CHECK (length(trim(subject_code)) > 0),
  CONSTRAINT scheme_subjects_name_nonempty CHECK (length(trim(subject_name)) > 0),
  CONSTRAINT scheme_subjects_unique UNIQUE (academic_scheme_id, semester_id, subject_code)
);

CREATE INDEX idx_scheme_subjects_scheme ON public.scheme_subjects(academic_scheme_id);
CREATE INDEX idx_scheme_subjects_semester ON public.scheme_subjects(semester_id);

CREATE TRIGGER trg_scheme_subjects_updated_at
BEFORE UPDATE ON public.scheme_subjects
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.scheme_subjects ENABLE ROW LEVEL SECURITY;


-- 5. Teaching Offerings at Institutions
CREATE TABLE public.institution_course_offerings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
  academic_program_id uuid NOT NULL REFERENCES public.academic_programs(id) ON DELETE RESTRICT,
  awarding_institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
  examination_authority_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
  code text NOT NULL,
  display_name text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT offerings_code_format CHECK (code = lower(code) AND code ~ '^[a-z0-9][a-z0-9_-]*$'),
  CONSTRAINT offerings_institution_program_unique UNIQUE (institution_id, academic_program_id, code)
);

CREATE INDEX idx_offerings_institution ON public.institution_course_offerings(institution_id);
CREATE INDEX idx_offerings_program ON public.institution_course_offerings(academic_program_id);
CREATE INDEX idx_offerings_awarder ON public.institution_course_offerings(awarding_institution_id);
CREATE INDEX idx_offerings_exam_authority ON public.institution_course_offerings(examination_authority_id);
CREATE INDEX idx_offerings_active ON public.institution_course_offerings(is_active);

CREATE TRIGGER trg_offerings_updated_at
BEFORE UPDATE ON public.institution_course_offerings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.institution_course_offerings ENABLE ROW LEVEL SECURITY;


-- 6. Offering Scheme Adoptions with GIST Exclusion (ADR-04, ADR-06)
CREATE TABLE public.offering_scheme_adoptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_course_offering_id uuid NOT NULL REFERENCES public.institution_course_offerings(id) ON DELETE CASCADE,
  academic_scheme_id uuid NOT NULL REFERENCES public.academic_schemes(id) ON DELETE RESTRICT,
  batch_start integer NOT NULL CHECK (batch_start BETWEEN 1900 AND 2200),
  batch_end integer CHECK (batch_end IS NULL OR batch_end >= batch_start),
  batch_range int4range GENERATED ALWAYS AS (
    int4range(batch_start, coalesce(batch_end + 1, 2201), '[)')
  ) STORED,
  is_current boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT offering_scheme_adoptions_no_overlap EXCLUDE USING gist (
    institution_course_offering_id WITH =,
    batch_range WITH &&
  )
);

CREATE INDEX idx_offering_adoptions_offering ON public.offering_scheme_adoptions(institution_course_offering_id);
CREATE INDEX idx_offering_adoptions_scheme ON public.offering_scheme_adoptions(academic_scheme_id);

ALTER TABLE public.offering_scheme_adoptions ENABLE ROW LEVEL SECURITY;


-- 7. Offering Local Subjects / Electives (ADR-07)
CREATE TABLE public.offering_local_subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_course_offering_id uuid NOT NULL REFERENCES public.institution_course_offerings(id) ON DELETE CASCADE,
  semester_id uuid NOT NULL REFERENCES public.semesters(id) ON DELETE RESTRICT,
  subject_code text NOT NULL,
  subject_name text NOT NULL,
  subject_type text NOT NULL DEFAULT 'local_elective',
  credits numeric(5,2) CHECK (credits IS NULL OR credits >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT offering_local_subjects_code_nonempty CHECK (length(trim(subject_code)) > 0),
  CONSTRAINT offering_local_subjects_name_nonempty CHECK (length(trim(subject_name)) > 0),
  CONSTRAINT offering_local_subjects_unique UNIQUE (institution_course_offering_id, semester_id, subject_code)
);

CREATE INDEX idx_local_subjects_offering ON public.offering_local_subjects(institution_course_offering_id);
CREATE INDEX idx_local_subjects_semester ON public.offering_local_subjects(semester_id);

CREATE TRIGGER trg_offering_local_subjects_updated_at
BEFORE UPDATE ON public.offering_local_subjects
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.offering_local_subjects ENABLE ROW LEVEL SECURITY;
