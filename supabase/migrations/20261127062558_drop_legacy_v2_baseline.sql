-- Migration: 20261126000050_drop_legacy_v2_baseline.sql
-- Description: Drop legacy v2 baseline schema (20 tables, functions, and enums)
-- Context: Clean baseline replacement approved via Task 1.1 / Task 1.2 (ADR-01 through ADR-08).
-- Safety: Dev database confirmed to contain 0 rows across all 20 tables.

-- 1. Drop legacy functions / triggers
DROP FUNCTION IF EXISTS public.validate_paper_academic_consistency() CASCADE;
DROP FUNCTION IF EXISTS public.is_paper_visible_to_institution(uuid, uuid, public.student_category_code) CASCADE;
DROP FUNCTION IF EXISTS public.is_paper_visible_to_institution CASCADE;
DROP FUNCTION IF EXISTS public.set_updated_at() CASCADE;

-- 2. Drop 20 legacy tables in dependency-safe order (children first)
DROP TABLE IF EXISTS public.audit_logs CASCADE;
DROP TABLE IF EXISTS public.bookmarks CASCADE;
DROP TABLE IF EXISTS public.paper_questions CASCADE;
DROP TABLE IF EXISTS public.paper_processing_jobs CASCADE;
DROP TABLE IF EXISTS public.paper_intelligence CASCADE;
DROP TABLE IF EXISTS public.paper_student_categories CASCADE;
DROP TABLE IF EXISTS public.paper_institution_visibility CASCADE;
DROP TABLE IF EXISTS public.papers CASCADE;
DROP TABLE IF EXISTS public.assessment_types CASCADE;
DROP TABLE IF EXISTS public.examination_categories CASCADE;
DROP TABLE IF EXISTS public.examination_schemes CASCADE;
DROP TABLE IF EXISTS public.course_subjects CASCADE;
DROP TABLE IF EXISTS public.semesters CASCADE;
DROP TABLE IF EXISTS public.institution_course_offerings CASCADE;
DROP TABLE IF EXISTS public.academic_schemes CASCADE;
DROP TABLE IF EXISTS public.academic_programs CASCADE;
DROP TABLE IF EXISTS public.institution_relationships CASCADE;
DROP TABLE IF EXISTS public.admin_roles CASCADE;
DROP TABLE IF EXISTS public.profiles CASCADE;
DROP TABLE IF EXISTS public.institutions CASCADE;

-- 3. Drop legacy custom types / enums
DROP TYPE IF EXISTS public.institution_type CASCADE;
DROP TYPE IF EXISTS public.institution_relationship_type CASCADE;
DROP TYPE IF EXISTS public.offering_role CASCADE;
DROP TYPE IF EXISTS public.examination_category_code CASCADE;
DROP TYPE IF EXISTS public.student_category_code CASCADE;
DROP TYPE IF EXISTS public.visibility_source CASCADE;
DROP TYPE IF EXISTS public.visibility_decision CASCADE;
DROP TYPE IF EXISTS public.paper_processing_status CASCADE;
