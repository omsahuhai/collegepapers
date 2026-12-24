-- PostgreSQL requires a commit before new enum values can be used.
ALTER TYPE public.examination_category_code ADD VALUE 'annual_exam';
ALTER TYPE public.examination_category_code ADD VALUE 'coursework_exam';
