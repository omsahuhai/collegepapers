-- Course classifications are independent of theory/practical delivery and
-- local ownership. Preserve existing free-form subject_type and credit values.
ALTER TABLE public.scheme_subjects
  ADD COLUMN course_category text,
  ADD CONSTRAINT scheme_subjects_course_category_valid CHECK (
    course_category IN ('DSC','DSE','GE','AEC','SEC','VAC','IAPC','RESEARCH')
  );

ALTER TABLE public.offering_local_subjects
  ADD COLUMN course_category text,
  ADD CONSTRAINT offering_local_subjects_course_category_valid CHECK (
    course_category IN ('DSC','DSE','GE','AEC','SEC','VAC','IAPC','RESEARCH')
  );

-- Only explicit category labels are evidence. A subject code, title or credit
-- value is insufficient to infer a course category.
UPDATE public.scheme_subjects
SET course_category = upper(btrim(subject_type))
WHERE upper(btrim(subject_type)) IN ('DSC','DSE','GE','AEC','SEC','VAC','IAPC','RESEARCH');

UPDATE public.offering_local_subjects
SET course_category = upper(btrim(subject_type))
WHERE upper(btrim(subject_type)) IN ('DSC','DSE','GE','AEC','SEC','VAC','IAPC','RESEARCH');
