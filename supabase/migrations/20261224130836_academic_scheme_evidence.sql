-- Existing scheme names and codes remain stable. An admission range, a policy
-- and a credit mechanism describe different facts about the same curriculum.
ALTER TABLE public.academic_schemes
  ADD COLUMN policy_framework text,
  ADD COLUMN credit_mechanism text,
  ADD COLUMN curriculum_framework text,
  ADD COLUMN normal_duration_years smallint,
  ADD COLUMN max_duration_years smallint,
  ADD COLUMN source_documents jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN verification_status text NOT NULL DEFAULT 'unverified',
  ADD CONSTRAINT academic_schemes_duration_valid CHECK (
    normal_duration_years > 0 AND max_duration_years > 0
    AND max_duration_years >= normal_duration_years
  ),
  ADD CONSTRAINT academic_schemes_source_documents_valid CHECK (
    jsonb_typeof(source_documents) = 'array'
    AND NOT jsonb_path_exists(source_documents, '$[*] ? (
      @.type() != "object" ||
      !exists(@.kind) || @.kind.type() != "string" || @.kind == "" ||
      !exists(@.reference) || @.reference.type() != "string" || @.reference == "" ||
      !exists(@.title) || @.title.type() != "string" || @.title == "" ||
      !exists(@.url) || @.url.type() != "string" || !(@.url like_regex "^https://[^ /]+")
    )')
  ),
  ADD CONSTRAINT academic_schemes_verification_valid CHECK (
    verification_status = 'unverified' OR
    (verification_status = 'verified' AND jsonb_array_length(source_documents) > 0)
  );

COMMENT ON COLUMN public.academic_schemes.source_documents IS
  'Public citations only. Each entry has kind, reference, title and HTTPS url. Multiple instruments may apply to one programme.';
