ALTER TABLE public.examination_categories
  DROP CONSTRAINT examination_categories_label,
  ADD CONSTRAINT examination_categories_label CHECK (
    (category_code = 'semester_exam' AND display_name = 'Semester Exam') OR
    (category_code = 'internal_exams' AND display_name = 'Internal Exams') OR
    (category_code = 'annual_exam' AND display_name = 'Annual Exam') OR
    (category_code = 'coursework_exam' AND display_name = 'Coursework Exam')
  );

INSERT INTO public.examination_categories (category_code, display_name, display_order)
VALUES ('annual_exam', 'Annual Exam', 3), ('coursework_exam', 'Coursework Exam', 4);

-- Internal exams retain their existing institution and assessment-type guards.
-- An external examination must match the academic period of the paper.
CREATE FUNCTION private.guard_paper_exam_period()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  exam_code public.examination_category_code;
  kind text;
BEGIN
  SELECT category_code INTO STRICT exam_code
    FROM public.examination_categories WHERE id = NEW.examination_category_id;
  IF exam_code = 'internal_exams' THEN
    RETURN NEW;
  END IF;

  SELECT period_kind INTO STRICT kind FROM public.semesters WHERE id = NEW.semester_id;
  IF exam_code IS DISTINCT FROM (CASE kind
    WHEN 'semester' THEN 'semester_exam'::public.examination_category_code
    WHEN 'annual_part' THEN 'annual_exam'::public.examination_category_code
    WHEN 'coursework' THEN 'coursework_exam'::public.examination_category_code
  END) THEN
    RAISE EXCEPTION 'Examination category does not match the academic period' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_paper_exam_period() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_papers_exam_period
BEFORE INSERT OR UPDATE OF examination_category_id, semester_id ON public.papers
FOR EACH ROW EXECUTE FUNCTION private.guard_paper_exam_period();
