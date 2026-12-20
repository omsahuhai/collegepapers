-- One-time production preparation. The fingerprint covers the 22 reviewed PDF identities
-- and academic/publication metadata. Keep identifiers and the PDF evidence private.
DO $backfill$
DECLARE
  reviewed_fingerprint constant text := '365eef8bfd363aa3b39a2fce252f306bed4708d1b632a98aec203666cfb4656a';
  actual_fingerprint text;
  paper_count integer;
BEGIN
  LOCK TABLE public.papers IN SHARE ROW EXCLUSIVE MODE;
  SELECT count(*), encode(sha256(convert_to(jsonb_agg(jsonb_build_array(
    id, checksum_sha256, storage_path, examination_session, examination_year,
    semester_id, is_published, conducting_institution_id, academic_scheme_id,
    academic_program_id, scheme_subject_id, offering_local_subject_id,
    examination_category_id, assessment_type_id, published_at, file_size_bytes
  ) ORDER BY id)::text, 'UTF8')), 'hex')
  INTO paper_count, actual_fingerprint FROM public.papers;
  IF paper_count <> 22 OR actual_fingerprint IS DISTINCT FROM reviewed_fingerprint THEN
    RAISE EXCEPTION 'Production paper inventory differs from the reviewed manifest';
  END IF;
  IF EXISTS (SELECT 1 FROM public.papers WHERE paper_variant IS NOT NULL AND paper_variant <> 'main') THEN
    RAISE EXCEPTION 'Production paper variants differ from the reviewed manifest';
  END IF;
  UPDATE public.papers SET paper_variant = 'main' WHERE paper_variant IS NULL;
  IF EXISTS (SELECT 1 FROM public.papers WHERE paper_variant IS DISTINCT FROM 'main') THEN
    RAISE EXCEPTION 'Production paper classification is incomplete';
  END IF;
END;
$backfill$;
