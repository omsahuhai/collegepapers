-- ============================================================================
-- Migration: 20261126000100_extensions_and_conventions.sql
-- Domain: Extensions, Shared Helpers, and Taxonomy Enums
-- Implements: Foundation for ADR-06 (btree_gist), ADR-08 (btree_gist), ADR-01, ADR-05
-- ============================================================================

-- 1. Cryptographic and indexing extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 2. Shared trigger helper for updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 3. Controlled domain enums
CREATE TYPE public.institution_type AS ENUM (
  'university',
  'affiliated_college',
  'autonomous_college'
);

CREATE TYPE public.institution_relationship_type AS ENUM (
  'affiliated_to',
  'constituent_of',
  'partner_of',
  'autonomous_successor_of'
);

CREATE TYPE public.examination_category_code AS ENUM (
  'semester_exam',
  'internal_exams'
);

CREATE TYPE public.student_category_code AS ENUM (
  'regular',
  'private'
);

CREATE TYPE public.visibility_source AS ENUM (
  'automatic',
  'manual'
);

CREATE TYPE public.visibility_decision AS ENUM (
  'include',
  'exclude'
);

CREATE TYPE public.paper_processing_status AS ENUM (
  'pending',
  'processing',
  'completed',
  'failed'
);
