-- Keep the original foreign keys and numeric semester URLs. The period key
-- belongs to the scheme and is independent of the editable display label.
ALTER TABLE public.semesters
  ADD COLUMN period_kind text NOT NULL DEFAULT 'semester',
  ADD CONSTRAINT semesters_period_kind_valid CHECK (
    period_kind IN ('semester', 'annual_part', 'coursework')
  ),
  ADD COLUMN period_key text GENERATED ALWAYS AS (
    CASE period_kind
      WHEN 'semester' THEN semester_number::text
      WHEN 'annual_part' THEN 'part-' || semester_number::text
      WHEN 'coursework' THEN 'coursework-' || semester_number::text
    END
  ) STORED NOT NULL,
  ADD CONSTRAINT semesters_scheme_period_key_unique UNIQUE (academic_scheme_id, period_key);

CREATE FUNCTION private.guard_academic_period_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.academic_scheme_id IS DISTINCT FROM OLD.academic_scheme_id
     OR NEW.period_kind IS DISTINCT FROM OLD.period_kind
     OR NEW.semester_number IS DISTINCT FROM OLD.semester_number THEN
    RAISE EXCEPTION 'The academic period identity is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_academic_period_identity() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_academic_period_identity
BEFORE UPDATE OF academic_scheme_id, period_kind, semester_number ON public.semesters
FOR EACH ROW EXECUTE FUNCTION private.guard_academic_period_identity();
