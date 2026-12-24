-- Preserve the original scheme behind /offering/3/subject even after a
-- later adoption becomes current. Only a proven single-scheme offering
-- can be pinned automatically. Do not guess for an ambiguous archive.
ALTER TABLE public.offering_scheme_adoptions
  ADD COLUMN uses_legacy_routes boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.offering_scheme_adoptions
    GROUP BY institution_course_offering_id
    HAVING count(DISTINCT academic_scheme_id) > 1
  ) THEN
    RAISE EXCEPTION 'Review existing multi-scheme offerings before assigning legacy routes';
  END IF;
END;
$$;

-- A scheme may have several non-overlapping admission windows. Pin just
-- one adoption for that scheme, leaving all admission windows untouched.
WITH legacy AS (
  SELECT DISTINCT ON (institution_course_offering_id) id
  FROM public.offering_scheme_adoptions
  ORDER BY institution_course_offering_id, batch_start, id
)
UPDATE public.offering_scheme_adoptions AS adoption
SET uses_legacy_routes = true
FROM legacy
WHERE adoption.id = legacy.id;

CREATE UNIQUE INDEX offering_scheme_adoptions_one_legacy_route
  ON public.offering_scheme_adoptions (institution_course_offering_id)
  WHERE uses_legacy_routes;
