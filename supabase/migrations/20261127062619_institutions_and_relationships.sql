-- ============================================================================
-- Migration: 20261126000200_institutions_and_relationships.sql
-- Domain: Institutions & Institutional Relationships
-- Implements: ADR-01 (Institution Registry), ADR-08 (Sequential Date-Range Affiliations & Autonomy Succession)
-- ============================================================================

-- 1. Primary Registry for all academic institutions
CREATE TABLE public.institutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  institution_type public.institution_type NOT NULL,
  short_name text,
  logo_url text,
  website_url text,
  address text,
  district text,
  state text NOT NULL DEFAULT 'Chhattisgarh',
  country_code char(2) NOT NULL DEFAULT 'IN',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT institutions_code_format CHECK (code = lower(code) AND code ~ '^[a-z0-9][a-z0-9_-]*$'),
  CONSTRAINT institutions_name_nonempty CHECK (length(trim(name)) > 0)
);

CREATE INDEX idx_institutions_type ON public.institutions(institution_type);
CREATE INDEX idx_institutions_location ON public.institutions(state, district);
CREATE INDEX idx_institutions_active ON public.institutions(is_active);

CREATE TRIGGER trg_institutions_updated_at
BEFORE UPDATE ON public.institutions
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;


-- 2. Time-bound Institutional Relationships with GIST Exclusion (ADR-08)
CREATE TABLE public.institution_relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
  child_institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
  relationship_type public.institution_relationship_type NOT NULL,
  valid_from date NOT NULL,
  valid_until date,
  valid_period daterange GENERATED ALWAYS AS (
    daterange(valid_from, coalesce(valid_until, 'infinity'::date), '[)')
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT institution_relationships_no_self CHECK (parent_institution_id <> child_institution_id),
  CONSTRAINT institution_relationships_dates CHECK (valid_until IS NULL OR valid_until >= valid_from),
  CONSTRAINT institution_relationships_no_overlap EXCLUDE USING gist (
    parent_institution_id WITH =,
    child_institution_id WITH =,
    relationship_type WITH =,
    valid_period WITH &&
  )
);

CREATE INDEX idx_institution_relationships_parent ON public.institution_relationships(parent_institution_id);
CREATE INDEX idx_institution_relationships_child ON public.institution_relationships(child_institution_id);
CREATE INDEX idx_institution_relationships_type ON public.institution_relationships(relationship_type);

ALTER TABLE public.institution_relationships ENABLE ROW LEVEL SECURITY;
