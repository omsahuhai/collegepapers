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

1. **Intent (`POST /api/upload/intent`):** Validates admin role (`super_admin`, or `institution_admin`/`paper_editor` for `conducting_institution_id`), academic hierarchy, and `examination_session` year inclusion; creates a draft `papers` row (`is_published = false`) with temporary `incoming/<uuid>.pdf` path and mints a signed upload URL.
2. **Finalize (`POST /api/upload/finalize`):** Downloads the uploaded bytes from `incoming/`, verifies `<= 50 MiB` and `%PDF-` header, computes and deduplicates `checksum_sha256` against existing papers, moves the file to its canonical `question-papers/...` key, and records `file_size_bytes` / `checksum_sha256`.
3. **Orphan Sweep (`POST /api/upload/sweep`, `super_admin` only):** Sweeps abandoned `incoming/` objects and unfinalized draft rows past `older_than_minutes`.
4. **Student Download (`GET /api/download`) & Admin Preview (`GET /api/admin/papers/[id]/pdf`):**
   - Student downloads run `public.is_paper_visible_to_institution` (`is_published = true`, institution scope, D1a, and student `category`) before minting a **60-second** signed URL (`302` redirect).
   - Admin PDF preview checks `requireApiAdminSession()` and `canRoleManageInstitutionPaper` before minting a 60-second signed URL (works for both draft and published papers).
   - Never enable public bucket access or browser-side `service_role` operations.
