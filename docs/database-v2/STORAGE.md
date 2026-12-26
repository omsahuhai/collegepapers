# Storage Architecture & Conventions

## Public study materials

The model answer book for PRSU BCA Semester 3 Software Engineering, Dec-Jan 2026-27, A-2510, is a public PDF in `study-materials` under `prsu/bca/cbcs-2024/semester-3/casc-07/dec-jan-2026-27/a-2510-answer-book.pdf`. The exact paper ID in `lib/study-materials.mjs` links it to the Main exam card. The question paper uses the existing private download route. The answer book has its own public share URL and attachment link.

The Production `study-materials` bucket holds public PDFs with a 5 MiB limit per file. The four PRSU BCA Semester 3 Software Engineering files are under `prsu/bca/cbcs-2024/semester-3/casc-07/`. The archive links to the same public assets from Preview and Production. Update the subject mapping in `lib/study-materials.mjs` when publishing new resources. Keep these files outside the private paper upload and examination workflows.

## Main/ATKT branch contract (Development expand phase)

New uploads use `question-papers/{authority}/{program}/{scheme}/semester-{n}/{subject}/{exam-category}/{main|atkt}/{session}.pdf` or `{session}/{assessment}.pdf` for internal exams. The variant is required in the upload intent and retained by finalization; it participates in both destination and deterministic reservation ID. Same-variant academic duplicates (including existing older paths) and identical PDF bytes remain blocked. Atomic service-only finalization serializes commits for the same cleaned checksum. Existing objects retain their exact paths and UUIDs. Student downloads check publication and academic relevance without candidate categories, sign for 60 seconds, retain Main attachment filenames and suffix `_ATKT` for distinct ATKT papers. Legacy eligibility rows are written temporarily for rollback only. These rules apply to the feature candidate; earlier examples below describe historical storage keys and former eligibility.


> Production V2 Storage is in `inwwoxirmmmhtjpdeflm`. Development must use a separate project and bucket.

The `papers` bucket is private, PDF-only (`mime_type = 'application/pdf'`, `%PDF-` magic-byte verified), and capped at **50 MiB** (`52,428,800` bytes, `MAX_FILE_SIZE_BYTES` in `lib/papers-storage.js#L7`) per object.

> **AI Extraction Ceiling Note:** While Storage accepts PDFs up to `50 MiB`, the AI extractor (`lib/ai/extractor.js#L7-L9`) enforces a `15 MiB` (`MAX_AI_PDF_BYTES`), `40`-page (`MAX_AI_PDF_PAGES`), and `80,000`-character (`MAX_AI_TEXT_CHARS`) ceiling. Papers between `15 MiB` and `50 MiB` upload, publish, and download normally for students, while background AI extraction fails.

## Canonical Object Keys (`lib/papers-storage.js#L26-L52`)

- **Semester Exam:**
  `question-papers/{authority-code}/{program-code}/{scheme-code}/semester-{n}/{subject-code}/semester-exam/{session}.pdf`
- **Internal Exams (with `assessmentCode`):**
  `question-papers/{conducting-code}/{program-code}/{scheme-code}/semester-{n}/{subject-code}/internal-exams/{session}/{assessment-code}.pdf`
- **Draft Staging Prefix:**
  `incoming/{uuid}.pdf` (temporary upload target created by `POST /api/upload/intent` before finalization).

CBCS example (`buildCanonicalStoragePath`):
`question-papers/prsu/bca/cbcs/semester-1/cf-101/semester-exam/2026.pdf`

Shared university Semester Exam papers are stored once under the examination authority, not duplicated under each affiliated college. Internal assessment files (and local-elective papers) are stored under the conducting institution's code.

## Upload, Finalize, Sweep & Download Lifecycle

The intent endpoint rejects invalid declared file sizes when supplied. Finalization streams incoming and retry objects with a 50 MiB bound, and the AI worker streams with a 15 MiB bound. AI extraction checks page count before extracting text and stops at the text limit.

1. **Intent (`POST /api/upload/intent`):** Validates admin role (`super_admin`, or `institution_admin`/`paper_editor` for `conducting_institution_id`), academic hierarchy, and `examination_session` year inclusion; creates a draft `papers` row (`is_published = false`) with temporary `incoming/<uuid>.pdf` path and mints a signed upload URL.
2. **Finalize (`POST /api/upload/finalize`):** Downloads the uploaded bytes from `incoming/`, verifies `<= 50 MiB` and the `%PDF-` header, rewrites the PDF without the document Info dictionary and standard metadata streams, and verifies the rewritten page count and metadata structures. It checks hashes of the original and cleaned bytes against existing records, uploads the cleaned file without overwriting the canonical `question-papers/...` key, and records the cleaned bytes’ `file_size_bytes` and `checksum_sha256`. It retains the incoming original until the draft row is updated and then removes it on a best-effort basis. A cleanup failure leaves the draft unfinalized. If the storage write succeeds but the database update cannot be confirmed, the clean object is retained. A retry may reuse it only after verifying that its bytes match the newly cleaned PDF. A different object at that path is never overwritten. The admin upload client retains the paper ID after intent and can check its scoped lifecycle status before retrying finalization or publication. If the intent response is lost, it blocks a blind retry and directs the admin to the paper library. Before creating a draft, the intent endpoint checks the verified canonical destination and returns a specific no-write code for an existing paper. A database-confirmed duplicate insert uses the same code. Both permit the form to be corrected and resubmitted. Finalization repeats its collision checks for concurrent uploads. Eligibility and signed URL failures after insertion retain their existing ambiguous-recovery behavior. An interrupted Storage PUT retains the draft and its in-memory signed intent. The client checks finalization first, then retries the same signed upload only when the incoming object cannot be read. Expired signed intents require inspecting the draft before starting again.
   The bulk review check runs the same intent validation without creating a draft or signing an upload URL. New intents reserve the normalized canonical destination through the paper primary key and still stage bytes at a random incoming key. The academic identity lookup also covers papers created before this reservation scheme. For bulk recovery, the request ID is stored with the creating admin and resolved through the scoped upload-status route. The browser retains recovery identifiers for the tab session. Selected files and signed upload details stay in memory.
3. **Orphan Sweep (`POST /api/upload/sweep`, `super_admin` only):** Sweeps unreferenced `incoming/` objects past `older_than_minutes`. Review existing draft rows and their files in Manage Papers.
4. **Student Download (`GET /api/download`) & Admin Preview (`GET /api/admin/papers/[id]/pdf`):**
   - The local SEP-01 changes check the project’s Previous-year Papers flag before lookup and signing on the student download route. A signed link already issued retains its existing expiry. Admin preview continues to require administrative authorization.
   - Student downloads run `public.is_paper_visible_to_institution` (`is_published = true`, institution scope, D1a, and student `category`) before minting a **60-second** signed URL (`302` redirect). The attachment filename is built by `buildPaperDownloadFilename()` (`lib/paper-download-filename.js`) as `<Subject>_Sem-<Semester>_<ExamOrAssessment>_<Course>_<Year>.pdf`, with a generic fallback.
   - Admin PDF preview checks `requireApiAdminSession()` and `canRoleManageInstitutionPaper` before minting a 60-second signed URL (works for both draft and published papers).
   - Never enable public bucket access or browser-side `service_role` operations.

PDF cleanup removes document properties and standard XMP metadata. It preserves page contents, text layers and links. It does not redact text, annotations or attachments. Previously finalized files remain unchanged until separately replaced and verified.

---

## `institution-logos` Bucket (Public Reads, Server-Only Writes)

The `institution-logos` bucket (`supabase/migrations/20261209150625_institution_logos_bucket.sql`) stores institution logo images referenced by `public.institutions.logo_url`:

- **Visibility & Bucket Policy:** `public = true` so student pages (`app/page.js`, `components/SelectionCard.jsx`) load logos directly via `/storage/v1/object/public/institution-logos/...`, with **zero** `anon` or `authenticated` `storage.objects` write (`INSERT`/`UPDATE`/`DELETE`) policies. All writes and deletions are server-only via `SUPABASE_SECRET_KEY`.
- **Strict Format & Size Limits (`lib/admin/institution-logo-guards.js`):**
  - `MAX_INSTITUTION_LOGO_BYTES = 51200` (`50 KiB = 50 * 1024` bytes), enforced client-side, server-side, and at the Storage bucket (`file_size_limit = 51200`). Zero-byte files and files `> 51,200` bytes are rejected.
  - `ALLOWED_INSTITUTION_LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp']`, verified server-side via binary magic bytes (`detectInstitutionLogoFormat`, `validateInstitutionLogoBuffer`). SVG, HTML/JS polyglots, PDF, GIF, and mismatched declared MIME types are rejected (`400`).
  - **Zero Compression / No Unintended Modification:** Uncropped uploads send exact raw `File` bytes untouched. Optional `1:1` square crop (`LogoCropUploader.jsx`) crops geometrically on `<canvas>` at native pixel resolution (`1.0` quality, no downscaling) and rejects outputs `> 51,200` bytes without auto-compressing.
- **Canonical Object Key:** `<institution-code>/<uuid>.<ext>` (derived server-side from immutable `institutions.code`, `crypto.randomUUID()`, and magic-byte-verified extension).
- **Upload, Replace, Remove & Delete Cleanup Lifecycle (`lib/admin/institution-logo-storage.js`, `app/api/admin/institutions/logo/route.js`, `lib/admin/catalogue-delete.js`):**
  1. **Upload / Replace (`POST /api/admin/institutions/logo`):** Uploads the new unique object first, updates `institutions.logo_url`, rolls back (deletes) the newly uploaded object if the DB update fails, and best-effort deletes the prior managed object (only if `extractManagedLogoObjectPath` matches `${NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/institution-logos/...`) after DB success.
  2. **Remove (`DELETE /api/admin/institutions/logo?institution_id=<uuid>`):** Clears `institutions.logo_url = null` first, then best-effort deletes the prior managed object.
  3. **Institution Delete (`DELETE /api/admin/institutions`):** Best-effort removes any managed logo object after deleting the `institutions` DB row.
