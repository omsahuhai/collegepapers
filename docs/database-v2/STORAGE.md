# Storage Architecture & Conventions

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
2. **Finalize (`POST /api/upload/finalize`):** Downloads the uploaded bytes from `incoming/`, verifies `<= 50 MiB` and the `%PDF-` header, rewrites the PDF without the document Info dictionary and standard metadata streams, and verifies the rewritten page count and metadata structures. It checks hashes of the original and cleaned bytes against existing records, uploads the cleaned file without overwriting the canonical `question-papers/...` key, and records the cleaned bytes’ `file_size_bytes` and `checksum_sha256`. It retains the incoming original until the draft row is updated and then removes it on a best-effort basis. A cleanup failure leaves the draft unfinalized. If the storage write succeeds but the database update cannot be confirmed, the clean object is retained. A retry may reuse it only after verifying that its bytes match the newly cleaned PDF. A different object at that path is never overwritten. The admin upload client keeps the draft after a finalization failure or an uncertain response, and asks the admin to check it in Manage Papers. A Storage PUT failure before finalization triggers best-effort draft cleanup.
3. **Orphan Sweep (`POST /api/upload/sweep`, `super_admin` only):** Sweeps unreferenced `incoming/` objects past `older_than_minutes`. Review existing draft rows and their files in Manage Papers.
4. **Student Download (`GET /api/download`) & Admin Preview (`GET /api/admin/papers/[id]/pdf`):**
   - Student downloads run `public.is_paper_visible_to_institution` (`is_published = true`, institution scope, D1a, and student `category`) before minting a **60-second** signed URL (`302` redirect). The attachment filename is built by `buildPaperDownloadFilename()` (`lib/paper-download-filename.js`) as `<ExamOrAssessment>_<Subject>_<Year>_<Course>-<Semester>_<InstitutionCode>.pdf`, with a generic fallback.
   - Admin PDF preview checks `requireApiAdminSession()` and `canRoleManageInstitutionPaper` before minting a 60-second signed URL (works for both draft and published papers).
   - Never enable public bucket access or browser-side `service_role` operations.

PDF cleanup removes document properties and standard XMP metadata. It preserves page contents, text layers and links. It does not redact text, annotations or attachments. Previously finalized files remain unchanged until separately replaced and verified.
