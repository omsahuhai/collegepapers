# CollegePapers — Session Handover Guide

> **V2 production binding:** Production deployments use
> `NEXT_PUBLIC_V2_SUPABASE_URL`, `NEXT_PUBLIC_V2_SUPABASE_PUBLISHABLE_KEY`,
> and the server-only `V2_SUPABASE_SECRET_KEY`. The production selector is
> `VERCEL_ENV=production` or `NEXT_PUBLIC_COLLEGEPAPERS_ENV=production`.
> Missing V2 values fail closed rather than falling
> back to other project credentials. Preview and local environments retain the
> existing Supabase variable names. Production worker authorization uses
> `V2_AI_WORKER_SECRET`; leave it unset while worker execution is paused.

> **Purpose:** Single authoritative handover reference for a fresh coding-agent or founder session picking up on branch `architecture/database-v2`.
> **Canonical Rules & Templates:** `.agents/Standard Preamble.md` and `.agents/Standard Report.md`.

---

## 1. Project Identity

| Attribute | Value / Rule |
|---|---|
| **Product** | **CollegePapers** (`collegepapers.site`) — Next.js App Router, Supabase (PostgreSQL, Storage and Auth), and Vercel. The V2 branch pins Next.js 16.5.1. Production remains on the V1 deployment. |
| **Git Repository** | `omsahuhai/collegepapers` |
| **Working Branch** | `architecture/database-v2` **ONLY** (small commits; no force-push; do **not** commit/push to `main`; do **not** merge PR #5) |
| **Development Supabase Ref** | `inwwoxirmmmhtjpdeflm` (`collegepapers-dev`) — verify via `npm run check:env` (`scripts/assert-dev-env.mjs`) before any DB command. **Dev is now a staging database holding real pilot data (`PRSU`, `SAGEMMC`, `BCA`, real published paper `38a5eb70-64ce-4095-b1d8-86018d24e210`). Never run destructive resets or legacy pre-Task-8.7 cleanup scripts.** |
| **Production Supabase Ref** | `osdqszlyyhetdnlargrn` — **NEVER TOUCHED** (no API, SQL, MCP, CLI link, credentials, or mutations) |
| **Vercel Deployment Scope** | **Vercel Previews only** (`architecture/database-v2` previews; never deploy to Vercel Production). `vercel.json` pins deployment region to `bom1` (Mumbai) to colocate with dev Supabase `ap-south-1`. |
| **Key Client & Server Boundary** | Public catalogue reads use `lib/supabase-public.js` (`anon`/publishable key under RLS). `lib/supabase.js` uses `SUPABASE_SECRET_KEY` / service role and must never reach client bundles. `.env` holds dev credentials and is gitignored (`.gitignore#L9-L10`). |
| **Main NPM Commands** | `npm run check:env`, `npm run check:clean`, `npm run export:catalogue`, `npm run extract:dryrun`, `npm run seed:volume`, `npm run admin:create`, `npm run test:env`, `npm run lint`, `npm run build` |
| **Root Client Telemetry** | The current V2 `app/layout.js` omits Vercel Analytics and Speed Insights. First-party `POST /api/analytics/events` client wiring and DPDP consent UI remain deferred. |

---

## 2. Founder Decisions & Ambiguity Resolutions

### Binding Founder Decisions (`D1`–`D8`, `D1a`)

- **D1 (Per-Institution Ownership of Internal Papers):** Every institution (`university`, `affiliated_college`, `autonomous_college`) owns its own `internal_exams` papers. Every row in `public.papers` records `conducting_institution_id`. An internal paper is visible **only** within its owning institution's own offerings — never shared up, down, or sideways between institutions. `public.assessment_types` (e.g., CIA I/II, Midterm) are owned per institution (`institution_id`) (`docs/architecture/02-adr-and-erd.md`, ADR-01).
- **D1a (Database-Enforced Isolation of Internal Papers):** Admin overrides in `public.paper_institution_visibility` may **never** push an `internal_exams` paper to a different institution. Enforced at the **PostgreSQL engine level** — not just application code — via `trg_d1a_paper_visibility_guard`, `trg_papers_internal_assessment_guard`, and a fail-safe check inside `public.is_paper_visible_to_institution` (`docs/architecture/02-adr-and-erd.md`, ADR-02).
- **D2 (Local-First Bookmarks — Staged):**
  - *Stage 1:* Keep bookmarks (`Saved PYQs`) local-first in `localStorage` under key `'saved_pyqs'` without requiring login, storing v2 navigation identifiers (`institution_code`, `offering_code`, `semester_number`, `subject_code`) plus graceful legacy migration via `GET /api/papers/by-id`.
  - *Stage 2 (Deferred):* Optional authenticated account sync backed by `public.bookmarks`.
- **D3 (Authority-Owned Schemes & Shared Subjects):** Course offerings (`institution_course_offerings`) adopt authority-owned `academic_schemes` across batch ranges via `offering_scheme_adoptions`. Subjects belong once to the shared scheme in `scheme_subjects` rather than being copied per college (`docs/architecture/02-adr-and-erd.md`, ADR-03).
- **D4 (Historical Scheme Visibility):** An institution sees papers from **any** academic scheme it has *ever* adopted (both direct historical rows in `offering_scheme_adoptions` and inherited pre-autonomy schemes via `autonomous_successor_of`), not only its currently active scheme, labelled by scheme/session with current-scheme papers ordered first (`docs/architecture/02-adr-and-erd.md`, ADR-04; `supabase/migrations/20261127062716_visibility_enforcement.sql`).
- **D5 (Self-Declared Student Eligibility — Regular / Private):** Student eligibility (`regular` vs `private`) is self-declared at request time (no mandatory login), and server endpoints enforce visibility relative to the declared category. `Internal Exams` are strictly `regular`-only; `trg_paper_student_category_guard` rejects `'private'` rows on internal papers at write time (`docs/architecture/02-adr-and-erd.md`, ADR-05).
- **D6:** *Not documented in checked-in repo files or recorded session transcripts (`backend-requirements.md` referenced in `docs/architecture/01-v2-gap-analysis.md#L8` is outside the repo). Verify with founder before assuming any D6 semantics.* (Acknowledged in `docs/FUTURE_WORK.md` §6 regarding Vercel Hobby commercial-use terms before revenue launch.)
- **D7 (`pg_cron` Worker — Implemented in Phase 7):** Asynchronous AI processing (`paper_processing_jobs`, `paper_intelligence`, `paper_questions`, `paper_comparison_groups`, `question_clusters`, `group_analytics`) runs via `pg_cron` (`*/5 * * * *`) + `pg_net` (`290000ms` timeout) + `supabase_vault` calling `private.trigger_ai_worker_call()` -> `POST /api/internal/ai/process-jobs`. Both `semester_exam` and `internal_exams` papers auto-enqueue on publish (`POST /api/papers/publish`) and cancel active jobs on unpublish (`POST /api/papers/unpublish`); `paper_intelligence.extracted_text` is never persisted (`NULL`).
- **D8 (Phase 7 AI Pipeline & Quota Rules):**
  - **Model & Worker Auth:** `GEMINI_AI_MODEL=gemini-3.5-flash-lite` and `AI_WORKER_SECRET` configured in `.env` and Vercel Preview (`architecture/database-v2`), with `ai_worker_secret` and `vercel_protection_bypass` stored in `supabase_vault`.
  - **Comparison Group Identity (`7.2b` / `7.2d`):** `paper_comparison_groups` ignores `examination_session` and groups by institution + exam category + program + scheme + semester + (`scheme_subject_id` XOR `offering_local_subject_id`) + (`assessment_type_id` for `internal_exams`, `NULL` for `semester_exam`), isolating `CIA I` vs `CIA II` while supporting local electives.
  - **Zero-AI Historian (`7.2c`):** `lib/ai/historian.js` makes zero Gemini/paid AI calls (deterministic text normalization + Jaccard `0.65` clustering + analytics). `paper_extraction` is claimed before `group_analysis`. On every recompute, `complete_group_analysis_job` clears `question_clusters` and inserts fresh clusters instead of appending.
  - **Read-Only Existing Modals vs Live Assistant (`7.4`) & Current Pause (`2026-12-09`):** `GET /api/ai/paper-analysis` and `POST /api/ai/pass-strategy` are zero-AI read-only routes for pre-computed data. On the student UI, `PaperRow.jsx` renders an `"AI"` button that currently opens `ExamIntelligenceModal.jsx` as a coming-soon notice (`"AI is coming soon!! Specially built for your college syllabus and papers"`) without fetching `/api/ai/paper-analysis` or exposing `PassTomorrowModal.jsx`. Additionally, all live Gemini calls (`lib/ai/extractor.js`, `lib/ai/assistant.js`, `POST /api/ai/assistant`, `POST /api/internal/ai/process-jobs` `paper_extraction`, `POST /api/papers/publish` auto-enqueue, and `paper_extraction` manual retries) are temporarily paused via `isAiPaused()` (`lib/ai/pause-state.js`, active whenever `AI_PROCESSING_ENABLED !== 'true'`) after upstream `503` high-demand errors (`0` output tokens); see `docs/FUTURE_WORK.md`.

### Resolved Architectural Ambiguities (`Ambiguity 1`–`3`)

- **Ambiguity 1 (Scheme Adoption Batch Ranges — ADR-06):** Option 1 adopted — strict non-overlapping `batch_start` / `batch_end` intervals per offering in `offering_scheme_adoptions`, enforced using generated `int4range` column `batch_range` and `btree_gist` exclusion constraint `offering_scheme_adoptions_no_overlap`.
- **Ambiguity 2 (Elective & Local Subjects — ADR-07):** Option 2 adopted ("Authority Base + Local Extension") — core shared subjects live in `scheme_subjects`, while colleges may register local electives under `offering_local_subjects`. `public.papers` references exactly one via check constraint `papers_subject_xor`.
- **Ambiguity 3 (Autonomy Transition History — ADR-08):** Option 3 adopted — `'autonomous_successor_of'` relationship type in `institution_relationships` with generated `daterange` (`valid_period`), strict date check (`valid_until IS NULL OR valid_until > valid_from`), and `btree_gist` exclusion constraint `institution_relationships_no_overlap`, preserving student access to past pre-autonomy university papers.
- **Additional Resolved Questions (Tasks 1.2 & 8.9):**
  1. Storage key prefix uses conducting/authority college/university code (`question-papers/{code}/{program-code}/{scheme-code}/semester-{n}/{subject-code}/...`).
  2. Primary offering display title uses `institution_course_offerings.display_name`.
  3. `institution_admin` may manage their own institution's `offering_local_subjects`, while `super_admin` manages shared `scheme_subjects`.
  4. **Scheme authorship is separate from offering a course (Task 8.9):** Creating an `academic_schemes` row with `authority_institution_id = university_id` only marks that university as the scheme author. A university or college shows a course/program and its papers on the student site **only** when it has an active row in `institution_course_offerings` (with adopted scheme).

---

## 3. Navigation Structure

### Part A — Student-Facing Funnel (`app/` & `lib/data/catalogue.js`)

Restored in Task `8.9` to match the live production site's exact multi-step layout, breadcrumbs, back button, and theme toggle:

   - **Home (`/`, `app/page.js`) & Levels 1–3 (`colleges`, `[institution]`, `[offering]`, `[semester]`):** Use `export const revalidate = 60` (`60s` ISR via `lib/supabase-public.js`), automatically invalidated via `revalidatePath` in `lib/admin/audit.js` on admin catalogue writes (`institutions`, `relationships`, `programs`, `schemes`, `semesters`, `scheme_subjects`, `offerings`, `adoptions`, `local_subjects`). Level 4 (`[subject]/page.js`), `/api/papers/list`, and `/api/download` remain `force-dynamic` to preserve live D1a/eligibility rules, while `PapersFilterBar.jsx` filters Exam Type & PYQ Year purely client-side (`history.pushState`) when `category` is unchanged.
1. **Home (`/`, `app/page.js`):**
   - Calls `listInstitutions()` (`supabasePublic` / `anon` under RLS).
   - Lists **top-level active institutions together**: both `university` and `autonomous_college` (`institution_type IN ('university', 'autonomous_college')`), since autonomous colleges have no parent university to go through.
   - `university` cards link to `/institutions/[institution]/colleges`.
   - `autonomous_college` cards link directly to `/institutions/[institution]`.
2. **University College & Campus Selector (`/institutions/[institution]/colleges`, `app/institutions/[institution]/colleges/page.js`):**
   - Calls `listAffiliatedColleges(code)` using time-bounded active affiliations (`institution_relationships` with `relationship_type = 'affiliated_to'`, `valid_from <= CURRENT_DATE`, and `valid_until IS NULL OR valid_until > CURRENT_DATE`).
   - Also checks whether the university conducts active direct on-campus `institution_course_offerings`; if so, renders a `"<University Name> (Teaching Departments / Campus)"` card linking directly to `/institutions/[institution]`. If a university only authors schemes for affiliated colleges and has zero active offerings of its own, that campus card is not shown.
   - Renders via `components/funnel/CollegeSelector.jsx`, or shows a clear empty state when zero active affiliated colleges and zero campus offerings exist.
3. **Institution Offerings Selector (`/institutions/[institution]`, `app/institutions/[institution]/page.js`):**
   - Calls `getInstitutionOfferingsOverview(code)` (`anon`/RLS, `React.cache`, no subjects fetched) and `resolveParentUniversityForInstitution(id)` in parallel (used for breadcrumb navigation back to the university's college list when coming through an affiliated college).
   - Renders `components/funnel/CourseSelector.jsx` showing only active `institution_course_offerings` owned by that institution, each linking to `/institutions/[institution]/[offering]`.
4. **Semester Selector (`/institutions/[institution]/[offering]`, `app/institutions/[institution]/[offering]/page.js`):**
   - Calls `getInstitutionOfferingSemesters(code, offeringCode)` (`React.cache`, scoped to that offering's semesters without fetching subjects) and renders `components/funnel/SemesterSelector.jsx`, each linking to `/institutions/[institution]/[offering]/[semester]`.
5. **Subject Selector (`/institutions/[institution]/[offering]/[semester]`, `app/institutions/[institution]/[offering]/[semester]/page.js`):**
   - Calls `getInstitutionOfferingSemesterSubjects(code, offeringCode, semesterNumber)` (`React.cache`) to list active `scheme_subjects` from adopted schemes and institution-specific `offering_local_subjects` for that semester via `components/funnel/SubjectSelector.jsx`, each linking to `/institutions/[institution]/[offering]/[semester]/[subject]`.
6. **Subject Paper Archive & Download (`/institutions/[institution]/[offering]/[semester]/[subject]`, `app/institutions/[institution]/[offering]/[semester]/[subject]/page.js`):**
   - The local SEP-01 implementation requires the Previous-year Papers flag for access to the subject archive and student paper APIs. AI Paper Intelligence controls the visibility of the existing student AI button and its read-only analysis API.
   - Resolves context via `getInstitutionOfferingSemesterSubjects(...)`, `listVisiblePapersForStudent(...)` (using batched `filter_visible_papers_for_institution` RPC), and `resolveParentUniversityForInstitution(...)` in parallel (`Promise.all`). `GET /api/papers/list` shares `listVisiblePapersForStudent`.
   - Renders `PaperArchive.jsx`, `PapersFilterBar.jsx` (`Category: regular|private`, `Exam Type`, `PYQ Year` — always kept mounted even when a category has `0` papers, showing an empty-category notice via `lib/paper-archive-state.js`), `PaperRow.jsx` (with `"AI"` button), `QuickPreviewModal.jsx`, and `ExamIntelligenceModal.jsx` (currently showing the AI coming-soon notice).
   - Downloads hit `GET /api/download?id=...&institution=...&category=...`, which re-runs `is_paper_visible_to_institution` before issuing a 60-second signed Storage URL (`302` redirect). Student filenames are formatted via `buildPaperDownloadFilename()` (`lib/paper-download-filename.js`) as `<Subject>_Sem-<Semester>_<ExamOrAssessment>_<Course>_<Year>.pdf` (e.g. `Data_Structure_Sem-2_Semester_Exam_BCA_2026.pdf`, `Cyber_Security_and_Cyber_Law_Sem-1_CIA-1_BCA_2026.pdf`) rather than the upload filename.
   - Bookmarks (`components/SavedPapersDrawer.jsx`) store local-first v2 identifiers in `localStorage` under `'saved_pyqs'` with legacy resolution via `GET /api/papers/by-id`.

New PDF uploads are rewritten during finalization to remove document properties and standard metadata streams. The finalized object’s hash and size describe the cleaned bytes. Previously finalized objects require separate cleanup. See `docs/database-v2/STORAGE.md` for failure handling and scope.

### Part B — Admin Panel (`app/admin/`, `lib/admin/`)

1. **Authentication, Cookies, Roles & Environment Safety (`Tasks 8.1`–`8.3`, `8.6`):**
   - Admins sign in at `/admin/login` (`POST /api/admin/auth/login`), which stores Supabase JWT tokens in `HttpOnly` cookies (`cp_admin_access_token` / `cp_admin_refresh_token` in `lib/admin/constants.js`) plus a 15-second HMAC-SHA256 verified session cache cookie (`cp_admin_session_cache`, `lib/admin/session-cache.js`). `middleware.js` and `lib/admin/session.js` trust that 15s cache (and in-memory Node LRU cache for Bearer tokens) instead of hitting Supabase Auth remotely on every click — revocations take effect in DB immediately and in active browser cookies within `<= 15s`. API routes use `requireApiAdminSession()` (`lib/admin/session.js`), which accepts both `Authorization: Bearer` headers and same-origin cookies (`verifyCookieCsrf`) and resolves active role from `public.admin_roles`.
   - Three roles exist: `super_admin` (`institution_id IS NULL`), `institution_admin` (scoped to one `institution_id`), and `paper_editor` (scoped to one `institution_id`). Soft-revoked accounts (`is_active = false`) lose access immediately via `private.has_role()` and `requireApiAdminSession()`.
   - New or password-reset admin accounts start with `must_change_password = true` and are locked to `/admin/change-password` until they rotate their temporary password.
   - `AdminShell` shows a persistent header badge resolved by `resolveAdminEnvironmentBadge()` (`DEVELOPMENT`, `PRODUCTION`, or `UNKNOWN`) without exposing the raw Supabase project ref in the UI.
2. **3-Section Top Navigation (`Task 8.9`, `ADMIN_NAV_ITEMS` in `lib/admin/constants.js`):**
   - **Dashboard (`/admin`):** Shows read-only KPIs, an Attention Queue, a read-only **User Analytics** subsection (`daily_interaction_rollups` + `daily_search_term_rollups` with server-side role scoping and `"No tracking data yet"` empty state), recent activity, and navigation cards linking to secondary admin screens.
   - **Edit (`/admin/edit/[[...path]]`, `AdminEditWorkspace.jsx`):** One guided workflow mirroring the student funnel (`Institution -> Offering -> Semester -> Subject -> Papers`). It reuses the same student selector components (`CollegeSelector`, `CourseSelector`, `SemesterSelector`, `SubjectSelector`), adds `"View as student"` links at each level, supports authoring global programs/schemes (`super_admin`) vs adopting existing schemes (`super_admin` / `institution_admin`), supports multiple offerings/batches per institution, and embeds `SinglePaperUploadWizard` and `PapersListManager` directly at the subject level.
   - **AI Management (`/admin/ai` & `/admin/papers/[id]/intelligence`):** Queue health counts, `dead_letter` job inspection and `super_admin`-only manual retry (`POST /api/admin/ai/jobs/retry`), comparison group analytics browser, global daily token budget view, and per-paper extracted question hierarchy tree.
3. **Secondary / Direct Routes (`ADMIN_SECONDARY_ROUTE_RULES` in `lib/admin/constants.js`):**
   - `/admin/institutions` (`super_admin`, `institution_admin`) — institution CRUD (`super_admin`-only writes), direct one-step logo upload/replace/remove + optional `1:1` square crop (`POST`/`DELETE /api/admin/institutions/logo`, `institution-logos` public Storage bucket capped at `51,200` bytes / `50 KiB` PNG/JPEG/WebP with zero compression), and time-bounded `institution_relationships`
   - `/admin/curriculum` (`super_admin`, `institution_admin`, read-only for `paper_editor`) — tabs for `Programs & Schemes`, `Offerings, Adoptions & Local Subjects`, and `Assessment Types` (dependency counts via `admin_curriculum_dependency_counts` SQL RPC)
   - `/admin/papers` (`super_admin`, `institution_admin`, `paper_editor`) — single upload wizard (`SinglePaperUploadWizard` with drag-and-drop `.pdf` selection via shared `uploadSinglePaperPipeline()`), search/filter console (`!inner` join on `paper_student_categories`, unclipped beyond 1,000 rows), eligibility & D1a visibility overrides, publish/unpublish *(bulk upload UI removed in Task `9.2`, deferred to `docs/FUTURE_WORK.md`)*
   - `/admin/analytics` (`super_admin`, `institution_admin`, `paper_editor`) — comparison group analytics UI
   - `/admin/audit` (`super_admin`, `institution_admin`, `paper_editor`; CSV export `/api/admin/audit/export` `super_admin` only) — redacted keyset-paginated audit viewer (`redactAuditPayload`)
   - `/admin/roles` (`super_admin` only) — admin provisioning, role updates, soft revoke/reactivate, temporary password reset
   - `/admin/feature-flags` (`super_admin` only, local SEP-01 implementation) — project-specific switches with server enforcement and audit history
   - `/admin/health` (`super_admin` only) — worker heartbeat, cron run history, net HTTP status, Vault secret presence (`public.admin_worker_health()`)
   - `/admin/account` (all active admin roles) — voluntary password change and `revoke_user_auth_sessions`
4. **Safe Delete vs Deactivate & Processed-Paper Delete (`Task 8.10`):**
   - **Deactivate / Reactivate:** Existing `is_active = false` deactivation stays unchanged. Every catalogue manager (`InstitutionsManager.jsx`, `ProgramsSchemesManager.jsx`, `OfferingsAdoptionsManager.jsx`, `AssessmentTypesManager.jsx`) includes a **"Show inactive"** checkbox and a **"Reactivate"** (`is_active = true`) button.
   - **Permanent Delete (`<SafeDeleteModal />`, `lib/admin/catalogue-delete.js`, `lib/admin/institution-guards.js#evaluateSafeCatalogueDelete`):** Distinct **Delete** button on all 9 catalogue entity types (`institutions`, `academic_programs`, `academic_schemes`, `semesters`, `scheme_subjects`, `institution_course_offerings`, `offering_scheme_adoptions`, `offering_local_subjects`, `assessment_types`). The server runs live dependency counts across every referencing table; if count `> 0`, it returns `409` listing the exact blocking counts. If count `=== 0`, the UI requires typing the item's exact name (`confirm_name`), sends query parameters on `DELETE` (no request body, avoiding proxy blocks on `DELETE`-with-body), hard-deletes the row, and logs a full `before_data` snapshot in `audit_logs`.
   - **Processed & Published Paper Delete (`app/api/papers/delete/route.js`, `lib/admin/paper-guards.js`):** Published or AI-processed papers can now be deleted with typed-name confirmation. `SafeDeleteModal` forwards `paper_id`, `confirm_name`, and `extraPayload` (`confirm=true`) as query parameters on `DELETE` (without a request body), and `parsePaperDeleteRequest()` accepts both query-string `DELETE` parameters and JSON bodies (`POST` / `DELETE`-with-body). Deleting a paper: (a) resolves its `comparison_group_id`, (b) deletes `paper_questions`, `paper_intelligence`, and `paper_processing_jobs`, (c) removes the PDF from Storage, (d) deletes the `papers` row and logs `before_data`, and (e) forces a comparison group recompute (`enqueue_group_analysis_job(..., true)`). `POST /api/papers/unpublish` also forces `enqueue_group_analysis_job(..., true)` whenever the unpublished paper has `paper_intelligence`.

---

> **Canonical Runbooks & Architecture Docs:**
> - Admin Panel, RBAC & Audit Reference: [docs/runbooks/admin-panel-reference.md](runbooks/admin-panel-reference.md)
> - Caching, Region Colocation & Performance: [docs/architecture/04-caching-and-performance.md](architecture/04-caching-and-performance.md)
> - Testing & Real-Data Staging Safety: [docs/runbooks/testing-and-real-data-safety.md](runbooks/testing-and-real-data-safety.md)

## 4. Canonical 38 Tables, View & Key Triggers

### All 38 Tables + 1 View in `public` (Exact Real Names)

**Important naming corrections (never substitute the legacy/misremembered names in parentheses):**
1. **`institution_relationships`** *(NOT `institution_affiliations`)*
2. **`offering_scheme_adoptions`** *(NOT `institution_scheme_adoptions`)*
3. **`paper_institution_visibility`** *(NOT `paper_visibility_overrides`)*

Complete alphabetical canonical list (38 tables in `public`, plus weekly `private.analytics_events_p_YYYYMMDD` child partitions in schema `private`):
1. `academic_programs`
2. `academic_schemes`
3. `admin_roles` *(extended in Task `8.2`: `id` uuid PK, `created_by`, `is_active`, `revoked_at`, `revoked_by`, `updated_at`, single row per `user_id`)*
4. `ai_provider_budget_daily` *(server-only, Phase 7.1c)*
5. `ai_quota_daily` *(server-only, Phase 7.1c)*
6. `ai_usage_ledger` *(server-only, Phase 7.1c)*
7. `analytics_events` *(server-only, Phase 9.1 — `RANGE`-partitioned weekly by `created_at` aligned to IST Mondays; columns `id`, `visitor_identity_id` FK -> `visitor_identities(id)`, `event_type` in `('page_view', 'click', 'search')`, `target_type` <= 64, `target_ref_id` loose UUID with NO FK so analytics never block catalogue deletes, `target_label` <= 160, `page_path` <= 500, `search_query` <= 300 scrubbed at both API & DB trigger, `created_at`; zero secondary indexes beyond PK `(id, created_at)`)*
8. `analytics_ingest_rate_limits` *(server-only, Phase 9.1 — per-visitor 1-minute counter)*
9. `analytics_partition_registry` *(server-only, Phase 9.1 — tracks partition date windows & `dropped_at`)*
10. `analytics_rollup_runs` *(server-only, Phase 9.1 — records daily IST rollup completion status & timestamp)*
11. `app_settings` *(server-only, Task `9.2` — `key` text PK, `value` text, `updated_at`; seeded with `retention_days = '21'`)*
12. `assessment_types`
13. `audit_logs` *(append-only)*
14. `bookmarks`
15. `daily_interaction_rollups` *(server-only, Phase 9.1 — permanent aggregate interaction counts; loose `target_ref_id` & `institution_id`)*
16. `daily_search_term_rollups` *(server-only, Phase 9.1 — permanent aggregate search terms; k-anonymity `< 3` distinct visitors folded into `'other'` bucket with reconciling total hits)*
17. `examination_categories` *(2 permanent seed rows: `'semester_exam'` → `'Semester Exam'`, `'internal_exams'` → `'Internal Exams'`)*
18. `group_analytics` *(server-only, Phase 7.2b)*
19. `institution_course_offerings`
20. `institution_relationships`
21. `institutions`
22. `marketing_leads` *(server-only, Phase 9.1 — empty schema; insert blocked by `trg_marketing_leads_consent_guard` unless active `marketing_third_party` consent exists)*
23. `offering_local_subjects`
24. `offering_scheme_adoptions`
25. `paper_comparison_groups` *(server-only, Phase 7.2b/7.2d)*
26. `paper_institution_visibility`
27. `paper_intelligence` *(server-only)*
28. `paper_processing_jobs` *(server-only)*
29. `paper_questions` *(server-only)*
30. `paper_student_categories`
31. `papers`
32. `profiles`
33. `question_clusters` *(server-only, Phase 7.2b)*
34. `scheme_subjects`
35. `semesters`
36. `user_profiles` *(server-only, Phase 9.1 — empty schema, no auth wiring; nullable `linked_account_id` + loose academic IDs so catalogue deletes are never blocked)*
37. `visitor_consents` *(server-only, Phase 9.1 — keyed by `visitor_identity_id`, with `analytics`, `ai_conversation_processing`, and `marketing_third_party` `granted_at`/`revoked_at` timestamps; automatically carried forward when `link_guest_identity_to_account` updates `visitor_identities.linked_account_id`)*
38. `visitor_identities` *(server-only, Phase 7.1c — reused by Phase 9.1 analytics & consent)*

View:
- `public.comparable_paper_questions` *(excludes container/stem parent rows with children for Historian & cross-year Assistant retrieval; server-only)*

### Key Triggers, Extensions, Vault, Cron & Security Functions (Verified on `inwwoxirmmmhtjpdeflm`, `tgenabled = 'O'`)

| Table | Trigger Name | Trigger Function | Enforced Invariant |
|---|---|---|---|
| `audit_logs` | **`trg_audit_logs_no_update_delete`** | `trg_fn_audit_logs_immutable()` | Blocks `UPDATE`/`DELETE` on `audit_logs` even for privileged roles (Rule #13) |
| `audit_logs` | **`trg_audit_logs_no_truncate`** | `trg_fn_audit_logs_immutable()` | Blocks `TRUNCATE` on `audit_logs` |
| `admin_roles` | `trg_admin_roles_last_super_admin_guard` | `trg_fn_admin_roles_last_super_admin_guard()` | Prevents deleting, demoting, or revoking the last active `super_admin` |
| `paper_institution_visibility` | `trg_d1a_paper_visibility_guard` | `trg_fn_d1a_paper_visibility_guard()` | Blocks cross-institution visibility overrides on `internal_exams` papers (D1a) |
| `papers` | `trg_papers_internal_assessment_guard` | `trg_fn_papers_internal_assessment_guard()` | Enforces `assessment_types.institution_id = conducting_institution_id`, local-subject ownership, and re-validates existing `private`/visibility rows on `UPDATE` (D1/D1a) |
| `papers` | `validate_paper_academic_consistency` | `validate_paper_academic_consistency()` | Validates programme ↔ scheme ↔ semester ↔ `scheme_subject`/`offering_local_subject` alignment |
| `paper_student_categories` | `trg_paper_student_category_guard` | `trg_fn_paper_student_category_guard()` | Rejects `'private'` category entries on `internal_exams` papers (D5) |
| `offering_scheme_adoptions` | `trg_offering_scheme_adoptions_program_guard` | `trg_fn_offering_scheme_adoptions_program_guard()` | Ensures adopted scheme belongs to the offering's `academic_program_id` |
| `paper_questions` | `trg_paper_questions_parent_guard` | `trg_fn_paper_questions_parent_guard()` | Enforces `parent_question_id` belongs to the same `paper_intelligence_id` |
| `paper_comparison_groups` | `trg_paper_comparison_groups_assessment_type_guard` | `trg_fn_paper_comparison_groups_assessment_type_guard()` | Enforces `internal_exams` requires `assessment_type_id` belonging to `conducting_institution_id`; `semester_exam` requires `NULL` |
| `analytics_events` | `trg_analytics_events_scrub_pii` | `trg_fn_analytics_events_scrub_pii()` | Two-layer DB backstop: strips control chars, truncates field lengths, and calls `private.scrub_analytics_search_query` to redact email/phone strings from `search_query` |
| `marketing_leads` | `trg_marketing_leads_consent_guard` | `trg_fn_marketing_leads_consent_guard()` | Blocks inserts/updates unless `visitor_consents` has `marketing_third_party_granted_at IS NOT NULL` and `marketing_third_party_revoked_at IS NULL` |
| *Updated-at tables (22)* | `trg_*_updated_at` | `set_updated_at()` | Maintains `updated_at` across baseline tables, AI tables, `admin_roles`, and Phase 9.1 tables |

Core SQL security, Phase 7/8/9 RPCs, API ingest & `pg_cron`:
- `public.is_paper_visible_to_institution(p_paper_id uuid, p_institution_id uuid, p_student_category public.student_category_code)` (`SECURITY DEFINER`, `SET search_path = ''`)
- `private.has_role(p_role text, p_institution_id uuid DEFAULT NULL)` (`SECURITY DEFINER`, `SET search_path = ''`, requires `is_active = true`; used by RLS policies)
- `private.trigger_ai_worker_call()` (`SECURITY DEFINER`, `postgres`-only; reads Vault `ai_worker_secret` + `vercel_protection_bypass` and dispatches `net.http_post` with `290000ms` timeout when runnable jobs exist)
- `service_role`-only Queue & Historian RPCs (`7.1`–`7.2c`): `enqueue_paper_processing_job`, `enqueue_group_analysis_job`, `claim_next_paper_processing_job`, `complete_paper_processing_job` (auto-enqueues `group_analysis`), `complete_group_analysis_job`, `fail_paper_processing_job`, `release_paper_processing_job_no_penalty`, `cancel_paper_processing_jobs`, `get_or_create_comparison_group`, `resolve_paper_comparison_group`
- `service_role`-only Quota & Identity RPCs (`7.1c`): `get_or_create_visitor_identity`, `reserve_ai_quota`, `reconcile_ai_usage`, `link_guest_identity_to_account`, `get_remaining_quota`
- `service_role`-only Admin RPCs (`8.2`, `8.6`): `revoke_user_auth_sessions`, `admin_worker_health`
- `service_role`-only Analytics & Privacy RPCs (`9.1`): `check_analytics_ingest_rate`, `create_analytics_partition_for_date`, `ensure_analytics_weekly_partitions`, `run_daily_analytics_rollup`, `drop_expired_analytics_partitions`, `purge_visitor_data`
- Analytics Write Route (`9.1`, no page wiring yet): `POST /api/analytics/events` (`app/api/analytics/events/route.js`, `lib/analytics/guards.js`, `lib/analytics/ingest.js`) accepts batches up to `50` events (`page_view`, `click`, `search`), reuses `visitor_identities` (`cp_visitor_id`), enforces `120`/minute sanity cap, and applies Layer 1 email/phone PII scrubbing and length truncation before insert.
- Installed extensions & active `pg_cron` schedules: `pg_cron`, `pg_net`, `supabase_vault`; `ai_paper_worker_tick` (`*/5 * * * *`), `prune_cron_job_run_details` (`0 3 * * *`), `analytics_daily_rollup_and_partitions` (`45 18 * * *` — ensures upcoming weekly partitions and runs `run_daily_analytics_rollup` for yesterday IST), and `analytics_partition_retention_sweep` (`15 19 * * *` — calls `drop_expired_analytics_partitions()`, reading `retention_days` from `public.app_settings` with fallback `21`, dropping weekly partitions only if `end_date` is past the window and every day in that week has a completed post-day IST rollup).

---

## 5. Standing Rules & Operational Guardrails

1. **Rule #13 — `audit_logs` Permanent Persistence:** `public.audit_logs` is append-only (`trg_audit_logs_no_update_delete` / `trg_audit_logs_no_truncate`). `TEST_`-generated `audit_logs` rows are harmless permanent residue and **MUST NEVER** be deleted during any cleanup, ever, by any means (see `.agents/Standard Report.md#L13`).
2. **Never Disable Triggers:** **Never** execute `ALTER TABLE ... DISABLE TRIGGER` (or superuser `session_replication_role` bypasses) on `audit_logs` or any protected invariant table.
3. **Real-Data Staging & Snapshot Guard (`Task 8.7` — Replaces Pre-Pilot Zero-Row Rule):** Dev (`inwwoxirmmmhtjpdeflm`) now holds real pilot data (`PRSU`, `SAGEMMC`, `BCA`, real paper `38a5eb70-...`, storage PDF). Every DB/server test script runs `assertSafeToRunTests()` before starting (aborting if any non-`TEST_` AI job is `pending` or `processing`), captures `captureRealDataSnapshot()`, and asserts `assertRealDataUnchanged()` at exit (`scripts/lib/real-data-guards.mjs`). Verify cleanliness with `npm run check:clean` (`scripts/check-dev-cleanliness.mjs`, which checks zero leftover `TEST_` fixtures across all snapshot tables, storage, and auth users, plus `examination_categories = 2` and `audit_logs` trigger integrity). **Never** run legacy pre-`8.7` destructive test scripts against dev.
4. **Synthetic Data Discipline:** Zero real academic data (universities, colleges, programmes, subjects, schemes, papers, PDFs) may be invented or seeded. All test entities must use `TEST_`-prefixed names (`test-*` codes where lowercase regex constraints apply), created via `/api/admin/*` API routes wherever possible, and deleted cleanly afterward using `scripts/lib/safe-test-cleanup.mjs` (plus synthetic `visitor_identities`, Storage objects, and `test_*` auth users).
5. **Pilot Backup, Onboarding & Offline Extraction Tooling (`Tasks 8.7` & `8.7b`):**
   - **Backup/Export:** Supabase Free Tier does not provide downloadable dashboard backups. Use `npm run export:catalogue -- --with-files` (`scripts/export-catalogue.mjs`, `docs/EXPORT_FORMAT.md`) to save JSON across 19 FK-ordered tables plus `papers` Storage PDFs into gitignored `backups/`.
   - **Pilot Onboarding:** Follow `docs/PILOT_ONBOARDING.md` (Dry-run PDFs -> Institutions -> Programs & Schemes -> Offerings & Adoptions -> Single-paper guided upload of canary papers -> Wait for worker -> Remaining single-paper uploads).
   - **Offline Extraction Dry-Run:** Put real sample PDFs only in gitignored `local-samples/` and run `npm run extract:dryrun -- local-samples/<file>.pdf [--no-gemini]` (`scripts/extract-dryrun.mjs`), writing outputs to gitignored `backups/dryrun/`. `evaluateLocalTextUsability` (`lib/ai/extractor.js#L545`) strips URLs and repeated watermarks (such as `"collegepapers.site"`) before deciding between `local_text` and `pdf_multimodal_fallback` so phone-scan PDFs are never misclassified as having usable text.
6. **Evidence Rule & Approval Checks:** Every factual claim requires raw observed evidence (file path + line range, actual SQL output, exact HTTP status/body). Run `npm run check:env` before DB/server actions, confirm dev ref `inwwoxirmmmhtjpdeflm`, and stay strictly within each task's Approval Level (`L1`–`L5`).

---

## 6. Completed Phases & Task IDs

Authoritative task-by-task log lives in [`docs/PROGRESS.md`](file:///Users/omsahu/Created/Code/AI/collegepapers/docs/PROGRESS.md).

- **Phase 0 — Audit, Baseline & Environment Safety (`0.1`–`0.6`):**
  `0.1` (Repo & UI contract audit), `0.2` (Prod schema read-only baseline), `0.3` (Preview check & production baseline screenshots), `0.4` (Env audit), `0.5` (Legacy 20-table dev catalog), `0.6` (`scripts/assert-dev-env.mjs`, `jsconfig.json`, build fix).
- **Phase 1 — Architecture & Database Replacement Baseline (`1.0`–`1.7`):**
  `1.0` (Gap analysis: `docs/architecture/01-v2-gap-analysis.md`), `1.1` (ADRs 01–08 & Target ERD: `docs/architecture/02-adr-and-erd.md`), `1.2` (Replacement migration series 1–8 + dry-run), `1.3` (Drop legacy 20 tables + apply 9 baseline migrations to dev), `1.4` & `1.5` (Hardening patch `20261127072425_harden_baseline_invariants.sql` + 7 invariant probes), `1.6` (`.gitignore` tracking fix & `docs/PROGRESS.md`), `1.7` (Relabel historical snapshot & track `.agents/Standard Preamble.md`).
  *(Note: Invariant/constraint hardening from Phase 2 was incorporated directly into Tasks `1.2`–`1.5`, so there are no separate Phase 2 task IDs in `docs/PROGRESS.md`.)*
- **Phase 3 — Authorization Model & RLS (`3.1`, `3.1b`, `3.2`, `3.3`):**
  `3.1` (`20261128145223_role_model_and_rls_policies.sql`, `private.has_role`, 48 dry-run checks), `3.1b` (`semesters` policy test), `3.2` (Apply RLS migration to dev, verify zero exposure on AI tables), `3.3` (Post-apply RLS functional spot-check).
- **Phase 4 — Storage, Upload Pipeline, Publish & Visibility APIs (`4.0`, `4.1`, `4.1b`, `4.2`, `4.2b`):**
  `4.0` (`papers` bucket audit), `4.1` (`/api/upload/intent`, `/api/upload/finalize`, `/api/upload/sweep`, repaired `/api/download`), `4.1b` (Real Supabase JWT auth only — removed header fallback, 51MB size limit test, denial consistency), `4.2` (`/api/papers/publish`, `/api/papers/unpublish`, `/api/papers/visibility` with D1a guard, `/api/papers/admin/list`), `4.2b` (Raw `audit_logs` content & admin-list scoping verification).
- **Phase 5 — Public Anon Catalogue & Admin CRUD APIs (`5.1`, `5.1b`, `5.2`, `5.2b`):**
  `5.1` (`lib/supabase-public.js`, `lib/data/catalogue.js`, `GET /api/papers/list`), `5.1b` (Local subject resolution & `examination_category` raw filter evidence), `5.2` (`/api/admin/{institutions,programs,schemes,offerings,scheme-adoptions,assessment-types,subjects,relationships}` + `lib/admin-auth.js`), `5.2b` (`audit_logs` trigger integrity verification & Rule #13 codification, raw 403/400/409 denial outputs).
- **Phase 6 — Student Funnel Wiring (`6.1`, `6.1b`, `6.1c`, `6.2`, `6.2b`, `6.3`, `6.3a`):**
  `6.1` (Home & institution route data swap), `6.1b` (University-to-college selection route `/institutions/[institution]/colleges` & campus offerings), `6.1c` (Direct visual inspection of 6 college-selection pairs), `6.2` (Subject paper-listing route & `/api/download` UI wiring), `6.2b` (Re-verify real cleanliness across all 21 canonical tables), `6.3` (Saved PYQs local-first v2 wiring), `6.3a` (`docs/HANDOVER.md`).
- **Phase 7 — AI Pipeline, Historian & Student Assistant (`7.0`–`7.5`, plus `F1`) — DONE:**
  `7.0` (`docs/architecture/03-ai-pipeline-design.md` audit & design), `7.1` (AI job queue schema & RPCs), `7.1c` (Visitor identity, AI quota & usage ledger schema), `7.2` (Richer question schema, hybrid `lib/ai/extractor.js`, `POST /api/internal/ai/process-jobs`), `7.3` (`pg_cron`/`pg_net`/Vault setup, no-penalty release RPC, publish/unpublish enqueue/cancel hooks), `7.3b` (Missing-parent prompt + validator safety net), `7.2b` (Generalized queue + comparison groups/clusters/analytics schema), `7.2d` (Broaden comparison group identity for local subjects & internal-exam assessment types), `7.2c` (Zero-AI `lib/ai/historian.js` clustering/analytics & auto-enqueue), `F1` (`docs/FUTURE_WORK.md` deferred-items register), `7.4` (Read-only `paper-analysis`/`pass-strategy`/modals + `POST /api/ai/assistant` & `lib/ai/assistant.js`), `7.5` (Full end-to-end live Vercel Preview verification & Phase 7 closeout).
- **Phase 8 — Admin Panel, Pilot Readiness & Safe Operations (`8.1`–`8.10`) — DONE:**
  `8.1` (Admin cookie/JWT auth foundation & protected `/admin/*` shell), `8.2` (`admin_roles` soft revocation, last-`super_admin` DB trigger guard, `/admin/roles`), `8.3` (Cookie-CSRF bridge across `/api/admin|papers|upload/*`, forced `must_change_password` flow, `/admin/institutions`), `8.3b` (`scripts/lib/safe-test-cleanup.mjs` + `/admin/curriculum` programs, schemes, semesters, subjects, offerings, adoptions, local subjects & assessment types), `8.4` (`SinglePaperUploadWizard`, `BulkPaperUploadWizard`, `PapersListManager`, multi-facet `/api/papers/admin/list`), `8.5` (`/admin/ai`, `/admin/papers/[id]/intelligence`, `/admin/analytics`, manual `dead_letter` retry), `8.6` (`Dashboard`, redacted keyset `/admin/audit` + CSV export, `admin_worker_health()` + `/admin/health`, `/admin/account` + session revocation), `8.7` (`real-data-guards.mjs`, `export:catalogue`, `EXPORT_FORMAT.md`, `PILOT_ONBOARDING.md`), `8.7b` (`evaluateLocalTextUsability` scanned-PDF URL/watermark guard & offline `extract:dryrun`), `8.9` (Student 4-step drill-down parity fix, `authorship !== offering` bugfix & paper visibility alignment, Admin 3-nav redesign with guided `/admin/edit/[[...path]]`), `8.10` (Distinct Safe Delete with `0`-dependency blocker + typed-name confirm + `before_data` audit, `"Show inactive"` + `"Reactivate"`, processed/published paper delete + unpublish forced group recompute; query-string `DELETE` fix in `SafeDeleteModal` & institution heading/selection fix in `OfferingsAdoptionsManager`).
- **Phase 9 — Analytics, Consent & Privacy Foundation (`9.1`–`9.2` — Schema & Dashboard Viewer Done; Client Wiring Deferred):**
  `9.1` (`20261206064739_analytics_consent_marketing_schema.sql`: weekly partitioned `analytics_events` in `private` schema, `POST /api/analytics/events` batch ≤ 50 & `120`/min rate limit, two-layer email/phone PII scrub, daily IST rollups with `< 3` visitor `'other'` suppression, pure-SQL `pg_cron` retention drop verifying complete rollups, `visitor_consents` keyed by `visitor_identity_id`, consent-guarded `marketing_leads`, empty `user_profiles`, and `purge_visitor_data`), `9.2` (`20261206110744_app_settings_and_retention_config.sql`: `app_settings` table with `retention_days = 21` read dynamically by `drop_expired_analytics_partitions()`, read-only role-scoped Dashboard `"User Analytics"` subsection backed by `daily_interaction_rollups` + `daily_search_term_rollups`, and removal of bulk upload UI).
- **Phase 10 — Performance, Region Colocation & Caching (`10.1`–`10.3`, plus `5222d8d` — DONE):**
  `10.1` (`9672063`: reusable synthetic-volume seed/teardown script `scripts/seed-synthetic-volume.mjs` and Phase 10 investigation), `10.2` (`88a7c9a` + `4134b05`: `vercel.json` `bom1` colocation, `20261206122433_batch_visibility_and_curriculum_count_rpcs.sql` with `filter_visible_papers_for_institution` and `admin_curriculum_dependency_counts`, `React.cache` narrowed catalogue loaders in `lib/data/catalogue.js`, and `!inner` `>1000`-row `student_category` filter fix in `lib/admin/papers-service.js`), `10.3` (`a162e00`: `15s` HMAC `cp_admin_session_cache` + Node LRU in `lib/admin/session-cache.js` / `edge-auth.js` / `session.js`, `60s` ISR + `revalidatePath` on student catalogue routes, `PapersFilterBar.jsx` `history.pushState` client filtering, `SubjectArchiveSkeleton` + `AdminSectionSkeleton`, lazy `@google/genai`/`unpdf` imports), and `5222d8d` (added `@vercel/speed-insights` `<SpeedInsights />` to `app/layout.js`). *(See [docs/architecture/04-caching-and-performance.md](architecture/04-caching-and-performance.md).)*

---

## 7. Open Items & Pending Decisions

**V2-only scope (2026-12-10).** The founder requested security hardening for the existing V2 branch and database with V1 data excluded. Keep the V1 code, records and archives as rollback evidence. The V1 migration rehearsal remains historical. Any production release still requires separate approval.

**V2 database secured (SEP-03).** The security and feature flag migrations are live on V2 staging as hosted versions `20261210120318` and `20261210120339`. All seven published papers, seven files and their paper checksum fingerprint remained intact. The five flag defaults and browser/service role boundaries were verified. See the [verification report](runbooks/v2-security-verification-report.md) for migration-ledger mapping before any future CLI push.

**V1 migration rehearsal (SEP-02, 2026-12-10).** Signed-in V1 inventory found ten published rows, three matching paper objects, seven missing paths, and no Auth users or identities. The actual V1 archive restored all eight application tables locally. The three backed-up PDFs matched live Storage and all seven institutional bucket objects were recovered and checksummed. A disposable V2 rehearsal preserved the paper IDs and hashes and passed seven checks, including local student visibility. Missing-path dispositions, managed-service recovery and production target selection remain open. See the [rehearsal report](runbooks/v1-migration-rehearsal-report.md).

**Production/development separation (SEP-01, 2026-12-09).** The [cutover runbook](runbooks/production-development-cutover.md) ties the V1 tag and verified restore to the Vercel and DNS inventory. The checked-in V2 history includes a destructive migration for an empty prototype. Never replay it over populated V1 or V2 staging. See SEP-02 for backup evidence and SEP-03 for the current V2 database and dependency verification.

**Feature flags.** The staging database has the five verified defaults. The local `/admin/feature-flags` controls require a global `super_admin`, and each changed value has an atomic audit record. Defaults enable Previous-year Papers, AI Paper Intelligence, and Pass Strategy, and disable AI Student Assistant and Experimental Features. The current student AI placeholder, Pass Strategy API and Gemini pause remain in place. The admin controls await hosted runtime verification. See the [admin panel reference](runbooks/admin-panel-reference.md).

Authoritative running register of all deferred/open items lives in [`docs/FUTURE_WORK.md`](file:///Users/omsahu/Created/Code/AI/collegepapers/docs/FUTURE_WORK.md). **Maintenance rule:** append newly deferred items to `docs/FUTURE_WORK.md` at the end of every task rather than leaving them in chat transcripts.

Summary of key open categories:
1. **Frontend / UX (`docs/FUTURE_WORK.md` §1 & §8):** Student `"Ask AI"` Assistant chat UI (API exists in `7.4`, no frontend widget yet), side-by-side PDF viewer and question-editing UI on `/admin/papers/[id]/intelligence`, `/admin/papers?published=unpublished` query filter & `15 MiB` AI PDF warning alignment, and 60 untracked Task `0.3` baseline PNGs (`docs/baseline/ui/*.png`). Note: automated DevTools browser testing (`DevToolsActivePort`) has been unavailable in the sandbox since `8.1`, so visual checks rely on Preview inspection by the founder.
2. **AI Pipeline & Quota Calibration (`docs/FUTURE_WORK.md` §3–4):** Extraction prompt tuning (`lib/ai/extractor.js`) after reviewing real `backups/dryrun/*.json` outputs from `local-samples/`, Jaccard `0.65` & label/acronym normalization against real PYQs, manual backfill/re-extract endpoint for `completed`/unqueued papers (`POST /api/admin/ai/jobs/retry` covers `dead_letter`/`failed`), calibrating guest `300`-token limit vs `~1,026` real tokens per Assistant call, optimistic concurrency on `complete_group_analysis_job` before enabling parallel workers (`ai_paper_worker_tick` currently processes 1 job every 5 minutes), and stale `'reserved'` `ai_usage_ledger` sweeper.
3. **Phase 9 Client/UI Wiring & User Auth (`docs/FUTURE_WORK.md` §4–5):** Client event buffering/flushing to `POST /api/analytics/events`, undecided `@vercel/analytics` + `@vercel/speed-insights` (`app/layout.js`) policy alongside DPDP consent (`visitor_consents`) and legal review, `user_profiles`/student login (`visitor_identities.linked_account_id`, `300 -> 900` mid-day bump, `D2 Stage 2` bookmark sync), and user-facing `purge_visitor_data` deletion flow.
4. **Infrastructure & Production Cutover (`docs/FUTURE_WORK.md` §6 & §8):** Legacy `osdqszlyyhetdnlargrn` backup/migration/rollback (`docs/database-v2/SCHEMA_REVIEW.md`), production Vault/worker URL setup, Vercel Hobby commercial terms (`D6`), Supabase free-tier auto-pause, custom SMTP vs temporary passwords, institutional copyright sign-off, and staging integration verification for the seven legacy scripts repaired in Task `11.2a` (see [testing and real-data safety runbook](runbooks/testing-and-real-data-safety.md)).

**Phase 11 and Phase 12 planning:** The founder's working checklist from the earlier planning chat remains relevant. Phase 11 has open security fixes, a session-revocation decision, staging verification of the seven repaired tests, a unified institution and eligibility scenario suite, failure audit-log coverage, and a production environment checklist. Phase 12 covers Preview end-to-end verification, a production cutover and rollback runbook with restore rehearsal, and the production database choice. The founder approves each task individually. Production cutover execution is L5 and human-only. The proposed Phase 11 task numbers 11.4–11.7 were subsequently reused for different completed fixes in `PROGRESS.md`; preserve those entries and identify the planned work by description until the founder agrees on numbering. See `FUTURE_WORK.md` for the recorded status and limits.

**Original Task 11.4 remediation:** The forward migration restricts direct browser-role writes to server-managed catalogue tables and audit reads and adds a transactional analytics consent check. SEP-03 applied the SQL and verified those grants and the active trigger on V2 staging. Analytics ingestion requires an existing active consent. Cookie cache hits no longer extend the in-memory trust window. Student AI responses omit group aggregates and clusters until source visibility can be verified; peer question evidence remains visibility-filtered. Quota settlement failures return an unconfirmed status. Prompt instructions do not guarantee semantic compliance, the provider budget uses estimates, and the visitor quota is scoped to the visitor identity. Live application behavior requires separate verification.

---

## 8. Known Sharp Edges

1. **Manual `exclude` Can Lock Out a Paper's Own Institution:**
   - Inside `public.is_paper_visible_to_institution` (`supabase/migrations/20261127072425_harden_baseline_invariants.sql#L213-L221`), Step 4 (`Manual Exclusion Veto`) runs unconditionally *before* Step 5 (`Manual Include OR Automatic Curriculum Match`). There is no exception exempting `conducting_institution_id`, so a manual `exclude` row targeting `papers.conducting_institution_id` hides the paper even from its own owning institution.
2. **Student Category Is Self-Declared, Not Identity-Verified:**
   - `student_category` (`regular` vs `private`) comes from unauthenticated visitor input (`?category=` query param / `PapersFilterBar` dropdown) and is passed to `is_paper_visible_to_institution`, `/api/download`, and `/api/ai/*`. The backend prevents `private` declarations from accessing `internal_exams`, but does **not** verify against university enrollment rosters whether a visitor selecting `regular` is actually a regular student (by design under Decision D5).
3. **Live Production Runs Old Schema & Old Code Until Cutover:**
   - `https://collegepapers.site` continues serving the legacy application against untouched production Supabase `osdqszlyyhetdnlargrn` until Phase 10 cutover. Never equate live production queries/URLs with `architecture/database-v2` behavior, and never direct dev scripts or keys at `osdqszlyyhetdnlargrn`.
4. **Assistant Guest `300`-Token Cap & Sequential `pg_cron` Assumptions:**
   - Because `estimateAssistantTokens` bounds per-request reservations to `[40, 240]` tokens to fit the `300`-token guest daily limit while actual Gemini calls average `~1,026` tokens, `reconcile_ai_usage` caps per-guest charges at `tokens_reserved` (`capped_to_reserved = true`, effectively ~1 question/day) while `ai_provider_budget_daily` tracks full actual spend.
   - `complete_group_analysis_job` clears `paper_comparison_groups.needs_recompute = false` unconditionally; this is safe while `pg_cron` dispatches 1 job sequentially every 5 minutes, but needs optimistic concurrency checks before enabling parallel workers.
5. **Upload `50 MiB` Limit vs AI `15 MiB` / `40`-Page Limit:**
   - Storage upload (`lib/papers-storage.js`) accepts PDFs up to `50 MiB`, while AI extraction (`lib/ai/extractor.js`) rejects PDFs above `15 MiB` (`MAX_AI_PDF_BYTES`), `40` pages (`MAX_AI_PDF_PAGES`), or `80,000` characters (`MAX_AI_TEXT_CHARS`). Large PDFs will publish successfully for students, while AI extraction will fail (`failed`/`dead_letter`).
6. **Bottom-Up Deletion Order Required (`Task 8.10`):**
   - Catalogue **Delete** is intentionally blocked (`409`) whenever live dependencies exist. To remove a mistakenly added course offering or scheme, delete leaf dependencies first in order: `papers` -> `offering_scheme_adoptions` & `offering_local_subjects` -> `institution_course_offerings` -> `semesters`/`scheme_subjects` -> `academic_schemes` -> `academic_programs` -> `institutions`. Also remember not to delete shared schemes/programs still used by other active colleges.
7. **Pure-SQL Partition Retention Window (`app_settings.retention_days`, Default `21`, `Task 9.1` / `9.2`):**
   - Because `analytics_partition_retention_sweep` is a pure-SQL `pg_cron` job running inside PostgreSQL, Next.js/Vercel `.env` variables are not readable by `pg_cron`. As of Task `9.2`, `drop_expired_analytics_partitions()` reads `retention_days` from `public.app_settings` (seeded to `'21'`, with safe fallback to `21` if absent and a hard minimum safety margin of `14` days), and still refuses to drop any weekly partition until every IST day in `[start_date, end_date]` has a completed post-day rollup in `analytics_rollup_runs`.
