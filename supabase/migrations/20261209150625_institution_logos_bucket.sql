-- Public Storage bucket for institution logos (50 KiB = 51,200 bytes max; PNG/JPEG/WebP only).
-- Public reads work via bucket public = true (/storage/v1/object/public/institution-logos/...).
-- Zero anon/authenticated write policies on storage.objects; all uploads/deletes are server-only via SUPABASE_SECRET_KEY.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'institution-logos',
  'institution-logos',
  true,
  51200,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;
