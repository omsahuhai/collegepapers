-- Serialize finalization by cleaned PDF hash while preserving existing paper UUIDs,
-- historical rows, and the application's upload recovery contract.
CREATE FUNCTION public.finalize_paper_variant(
  p_paper_id uuid,
  p_incoming_path text,
  p_canonical_path text,
  p_paper_variant text,
  p_checksum_sha256 text,
  p_file_size_bytes bigint
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  finalized public.papers;
BEGIN
  IF p_paper_variant NOT IN ('main', 'atkt') OR p_paper_variant IS NULL
     OR p_checksum_sha256 IS NULL OR p_checksum_sha256 !~ '^[a-f0-9]{64}$'
     OR p_file_size_bytes IS NULL OR p_file_size_bytes <= 0
     OR p_incoming_path IS NULL OR p_incoming_path NOT LIKE 'incoming/%'
     OR p_canonical_path IS NULL OR p_canonical_path NOT LIKE 'question-papers/%' THEN
    RAISE EXCEPTION 'Invalid finalization details' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_checksum_sha256, 0));

  IF EXISTS (
    SELECT 1 FROM public.papers
    WHERE checksum_sha256 = p_checksum_sha256 AND id <> p_paper_id
  ) THEN
    RETURN jsonb_build_object('status', 'duplicate');
  END IF;

  UPDATE public.papers
  SET storage_path = p_canonical_path,
      checksum_sha256 = p_checksum_sha256,
      file_size_bytes = p_file_size_bytes,
      mime_type = 'application/pdf',
      updated_at = now()
  WHERE id = p_paper_id
    AND storage_bucket = 'papers'
    AND storage_path = p_incoming_path
    AND NOT is_published
    AND paper_variant = p_paper_variant
  RETURNING * INTO finalized;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'conflict');
  END IF;

  RETURN jsonb_build_object('status', 'ok', 'paper', to_jsonb(finalized));
END;
$$;
REVOKE ALL ON FUNCTION public.finalize_paper_variant(uuid, text, text, text, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_paper_variant(uuid, text, text, text, text, bigint) TO service_role;
COMMENT ON FUNCTION public.finalize_paper_variant(uuid, text, text, text, text, bigint)
IS 'Atomic service-role finalization after clean PDF storage; serializes competing finalizations of identical bytes.';
