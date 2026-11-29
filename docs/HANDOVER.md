# CollegePapers — Session Handover Guide

> **Purpose:** Single authoritative handover reference for a fresh coding-agent or founder session picking up on branch `architecture/database-v2`.
> **Canonical Rules & Templates:** `.agents/Standard Preamble.md` and `.agents/Standard Report.md`.

---

## 1. Project Identity

| Attribute | Value / Rule |
|---|---|
| **Product** | **CollegePapers** (`collegepapers.site`) — Next.js 14 (`^14.2.3`, JavaScript, App Router) + Supabase (PostgreSQL + Storage + Auth) + Vercel PYQ platform |
| **Git Repository** | `omsahuhai/collegepapers` |
| **Working Branch** | `architecture/database-v2` **ONLY** (small commits; no force-push; do **not** commit/push to `main`; do **not** merge PR #5) |
| **Development Supabase Ref** | `inwwoxirmmmhtjpdeflm` (`collegepapers-dev`) — verify via `npm run check:env` (`scripts/assert-dev-env.mjs`) before any DB command |
| **Production Supabase Ref** | `osdqszlyyhetdnlargrn` — **NEVER TOUCHED** (no API, SQL, MCP, CLI link, credentials, or mutations) |
| **Vercel Deployment Scope** | **Vercel Previews only** (`architecture/database-v2` previews; never deploy to Vercel Production) |
| **Key Client & Server Boundary** | Public catalogue reads use `lib/supabase-public.js` (`anon`/publishable key under RLS). `lib/supabase.js` uses `SUPABASE_SECRET_KEY` / service role and must never reach client bundles. `.env` holds dev credentials and is gitignored (`.gitignore#L9-L10`). |

---

## 2. Founder Decisions & Ambiguity Resolutions

### Binding Founder Decisions (`D1`–`D7`, `D1a`)

- **D1 (Per-Institution Ownership of Internal Papers):** Every institution (`university`, `affiliated_college`, `autonomous_college`) owns its own `internal_exams` papers. Every row in `public.papers` records `conducting_institution_id`. An internal paper is visible **only** within its owning institution's own offerings — never shared up, down, or sideways between institutions. `public.assessment_types` (e.g., CIA I/II, Midterm) are owned per institution (`institution_id`) (`docs/architecture/02-adr-and-erd.md`, ADR-01).
- **D1a (Database-Enforced Isolation of Internal Papers):** Admin overrides in `public.paper_institution_visibility` may **never** push an `internal_exams` paper to a different institution. Enforced at the **PostgreSQL engine level** — not just application code — via `trg_d1a_paper_visibility_guard`, `trg_papers_internal_assessment_guard`, and a fail-safe check inside `public.is_paper_visible_to_institution` (`docs/architecture/02-adr-and-erd.md`, ADR-02).
- **D2 (Local-First Bookmarks — Staged):**
  - *Stage 1:* Keep bookmarks (`Saved PYQs`) local-first in `localStorage` under key `'saved_pyqs'` without requiring login, storing v2 navigation identifiers (`institution_code`, `offering_code`, `semester_number`, `subject_code`) plus graceful legacy migration via `GET /api/papers/by-id`.
  - *Stage 2 (Deferred):* Optional authenticated account sync backed by `public.bookmarks`.
- **D3 (Authority-Owned Schemes & Shared Subjects):** Course offerings (`institution_course_offerings`) adopt authority-owned `academic_schemes` across batch ranges via `offering_scheme_adoptions`. Subjects belong once to the shared scheme in `scheme_subjects` rather than being copied per college (`docs/architecture/02-adr-and-erd.md`, ADR-03).
- **D4 (Historical Scheme Visibility):** An institution sees papers from **any** academic scheme it has *ever* adopted (both direct historical rows in `offering_scheme_adoptions` and inherited pre-autonomy schemes via `autonomous_successor_of`), not only its currently active scheme, labelled by scheme/session with current-scheme papers ordered first (`docs/architecture/02-adr-and-erd.md`, ADR-04; `supabase/migrations/20261127062716_visibility_enforcement.sql`).
- **D5 (Self-Declared Student Eligibility — Regular / Private):** Student eligibility (`regular` vs `private`) is self-declared at request time (no mandatory login), and server endpoints enforce visibility relative to the declared category. `Internal Exams` are strictly `regular`-only; `trg_paper_student_category_guard` rejects `'private'` rows on internal papers at write time (`docs/architecture/02-adr-and-erd.md`, ADR-05).
- **D6:** *Not documented in checked-in repo files or recorded session transcripts (`backend-requirements.md` referenced in `docs/architecture/01-v2-gap-analysis.md#L8` is outside the repo). Verify with founder before assuming any D6 semantics.*
- **D7 (`pg_cron` Worker — Deferred to Phase 7):** Asynchronous AI processing (`paper_processing_jobs`, `paper_intelligence`, `paper_questions`) is designated to run via a `pg_cron` background worker model rather than synchronous route handlers. Prior audit (`Task 0.5`) observed `pg_cron` and `pg_net` available in `pg_available_extensions` on dev `inwwoxirmmmhtjpdeflm` (not yet installed in `pg_extension`).

### Resolved Architectural Ambiguities (`Ambiguity 1`–`3`)

- **Ambiguity 1 (Scheme Adoption Batch Ranges — ADR-06):** Option 1 adopted — strict non-overlapping `batch_start` / `batch_end` intervals per offering in `offering_scheme_adoptions`, enforced using generated `int4range` column `batch_range` and `btree_gist` exclusion constraint `offering_scheme_adoptions_no_overlap`.
- **Ambiguity 2 (Elective & Local Subjects — ADR-07):** Option 2 adopted ("Authority Base + Local Extension") — core shared subjects live in `scheme_subjects`, while colleges may register local electives under `offering_local_subjects`. `public.papers` references exactly one via check constraint `papers_subject_xor`.
- **Ambiguity 3 (Autonomy Transition History — ADR-08):** Option 3 adopted — `'autonomous_successor_of'` relationship type in `institution_relationships` with generated `daterange` (`valid_period`), strict date check (`valid_until IS NULL OR valid_until > valid_from`), and `btree_gist` exclusion constraint `institution_relationships_no_overlap`, preserving student access to past pre-autonomy university papers.
- **Additional Resolved Questions (Task 1.2):**
  1. Storage key prefix uses conducting/authority college/university code (`question-papers/{code}/{program-code}/{scheme-code}/semester-{n}/{subject-code}/...`).
  2. Primary offering display title uses `institution_course_offerings.display_name`.
  3. `institution_admin` may manage their own institution's `offering_local_subjects`, while `super_admin` manages shared `scheme_subjects`.

---

## 3. Navigation Structure

Wired student funnel across `app/` and `lib/data/catalogue.js`:

1. **Home (`/`, `app/page.js`):**
   - Calls `listInstitutions()` (`supabasePublic` / `anon` under RLS).
   - Lists **top-level active institutions together**: both `university` and `autonomous_college` (`institution_type IN ('university', 'autonomous_college')`), since autonomous colleges have no parent university to go through.
   - `university` cards link to `/institutions/[code]/colleges`.
   - `autonomous_college` cards link directly to `/institutions/[code]`.
2. **University College & Campus Selector (`/institutions/[institution]/colleges`, `app/institutions/[institution]/colleges/page.js`):**
   - Calls `listAffiliatedColleges(code)` using time-bounded active affiliations (`institution_relationships` with `relationship_type = 'affiliated_to'`, `valid_from <= CURRENT_DATE`, and `valid_until IS NULL OR valid_until > CURRENT_DATE`).
   - Also checks whether the university conducts direct on-campus `institution_course_offerings`; if so, renders a `"<University Name> (Teaching Departments / Campus)"` card linking directly to `/institutions/[university.code]`.
   - Renders via `components/funnel/CollegeSelector.jsx`, or shows a clear empty state when zero active affiliated colleges and zero campus offerings exist.
3. **Institution Offerings → Semester → Subject (`/institutions/[institution]`, `app/institutions/[institution]/page.js`):**
   - Calls `getInstitutionWithOfferings(code)` (`anon`/RLS) to resolve offerings, scheme adoptions, shared `scheme_subjects`, and `offering_local_subjects`, grouped by semester.
   - Each subject links to `/institutions/[institution]/[offering]/[semester]/[subject]`.
4. **Subject Paper Archive & Download (`/institutions/[institution]/[offering]/[semester]/[subject]`, `app/institutions/[institution]/[offering]/[semester]/[subject]/page.js`):**
   - Resolves context via `getInstitutionWithOfferings(code)` and queries `GET /api/papers/list` (`institution_id`, `offering_id`, `subject_id`, `student_category`).
   - Renders `PaperArchive.jsx`, `PapersFilterBar.jsx` (`Category: regular|private`, `Exam Type`, `PYQ Year`), `PaperRow.jsx`, and `QuickPreviewModal.jsx`.
   - Downloads hit `GET /api/download?id=...&institution=...&category=...`, which re-runs `is_paper_visible_to_institution` before issuing a 60-second signed Storage URL (`302` redirect).

---

## 4. Canonical 21 Tables & Key Triggers

### All 21 Tables in `public` (Exact Real Names)

**Important naming corrections (never substitute the legacy/misremembered names in parentheses):**
1. **`institution_relationships`** *(NOT `institution_affiliations`)*
2. **`offering_scheme_adoptions`** *(NOT `institution_scheme_adoptions`)*
3. **`paper_institution_visibility`** *(NOT `paper_visibility_overrides`)*

Complete alphabetical canonical list (21 tables):
1. `academic_programs`
2. `academic_schemes`
3. `admin_roles`
4. `assessment_types`
5. `audit_logs` *(append-only)*
6. `bookmarks`
7. `examination_categories` *(2 permanent seed rows: `'semester_exam'` → `'Semester Exam'`, `'internal_exams'` → `'Internal Exams'`)*
8. `institution_course_offerings`
9. `institution_relationships`
10. `institutions`
11. `offering_local_subjects`
12. `offering_scheme_adoptions`
13. `paper_institution_visibility`
14. `paper_intelligence`
15. `paper_processing_jobs`
16. `paper_questions`
17. `paper_student_categories`
18. `papers`
19. `profiles`
20. `scheme_subjects`
21. `semesters`

### Key Triggers & Security Functions (Verified in `pg_trigger` on `inwwoxirmmmhtjpdeflm`, all `tgenabled = 'O'`)

| Table | Trigger Name | Trigger Function | Enforced Invariant |
|---|---|---|---|
| `audit_logs` | **`trg_audit_logs_no_update_delete`** | `trg_fn_audit_logs_immutable()` | Blocks `UPDATE`/`DELETE` on `audit_logs` even for privileged roles (Rule #13) |
| `audit_logs` | **`trg_audit_logs_no_truncate`** | `trg_fn_audit_logs_immutable()` | Blocks `TRUNCATE` on `audit_logs` |
| `paper_institution_visibility` | `trg_d1a_paper_visibility_guard` | `trg_fn_d1a_paper_visibility_guard()` | Blocks cross-institution visibility overrides on `internal_exams` papers (D1a) |
| `papers` | `trg_papers_internal_assessment_guard` | `trg_fn_papers_internal_assessment_guard()` | Enforces `assessment_types.institution_id = conducting_institution_id`, local-subject ownership, and re-validates existing `private`/visibility rows on `UPDATE` (D1/D1a) |
| `papers` | `validate_paper_academic_consistency` | `validate_paper_academic_consistency()` | Validates programme ↔ scheme ↔ semester ↔ `scheme_subject`/`offering_local_subject` alignment |
| `paper_student_categories` | `trg_paper_student_category_guard` | `trg_fn_paper_student_category_guard()` | Rejects `'private'` category entries on `internal_exams` papers (D5) |
| `offering_scheme_adoptions` | `trg_offering_scheme_adoptions_program_guard` | `trg_fn_offering_scheme_adoptions_program_guard()` | Ensures adopted scheme belongs to the offering's `academic_program_id` |
| *Updated-at tables (11)* | `trg_*_updated_at` | `set_updated_at()` | Maintains `updated_at` on `academic_programs`, `academic_schemes`, `institution_course_offerings` (`trg_offerings_updated_at`), `institutions`, `offering_local_subjects`, `paper_institution_visibility`, `paper_intelligence`, `paper_processing_jobs`, `papers`, `profiles`, `scheme_subjects` |

Core SQL security helpers:
- `public.is_paper_visible_to_institution(p_paper_id uuid, p_institution_id uuid, p_student_category public.student_category_code)` (`SECURITY DEFINER`, `SET search_path = ''`)
- `private.has_role(p_role text, p_institution_id uuid DEFAULT NULL)` (`SECURITY DEFINER`, `SET search_path = ''`, used by RLS policies)

---

## 5. Standing Rules & Operational Guardrails

1. **Rule #13 — `audit_logs` Permanent Persistence:** `public.audit_logs` is append-only (`trg_audit_logs_no_update_delete` / `trg_audit_logs_no_truncate`). `TEST_`-generated `audit_logs` rows are harmless permanent residue and **MUST NEVER** be deleted during any cleanup, ever, by any means (see `.agents/Standard Report.md#L13`).
2. **Never Disable Triggers:** **Never** execute `ALTER TABLE ... DISABLE TRIGGER` (or superuser `session_replication_role` bypasses) on `audit_logs` or any protected invariant table.
3. **Verify Cleanup Against All 21 Real Tables:** Every database teardown must run a `UNION ALL` / catalog check across **all 21 canonical table names** listed in Section 4 (without substituting aliases), confirm operational tables are at `0` rows, `examination_categories` = `2` seed rows, `audit_logs` intact with both triggers `tgenabled = 'O'`, and `papers` Storage bucket = `0` objects.
4. **Synthetic Data Discipline:** Zero real academic data (universities, colleges, programmes, subjects, schemes, papers, PDFs) may be invented or seeded. All test entities must use `TEST_`-prefixed names (`test-*` codes where lowercase regex constraints apply), created via the `/api/admin/*` API routes wherever possible, and completely deleted (along with temporary auth users and Storage objects) afterward.
5. **Evidence Rule:** Every factual claim requires raw observed evidence (file path + line range, actual SQL output, exact HTTP status/body, Playwright console/request error count = 0). No extrapolated counts, no byte-size proxies for UI comparisons, and no secrets printed (`next.js`, `.env`, keys redacted).
6. **Approval & Environment Checks:** Run `npm run check:env` before DB/server actions; confirm dev ref `inwwoxirmmmhtjpdeflm`; stay strictly within each task's declared Approval Level (`L1`–`L5`).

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
- **Phase 6 — Student Funnel Wiring (`6.1`, `6.1b`, `6.1c`, `6.2`, `6.2b`, plus `6.3`):**
  `6.1` (Home & institution route data swap), `6.1b` (University-to-college selection route `/institutions/[institution]/colleges` & campus offerings), `6.1c` (Direct visual inspection of 6 college-selection pairs), `6.2` (Subject paper-listing route & `/api/download` UI wiring), `6.2b` (Re-verify real cleanliness across all 21 canonical tables).
  *(Note: **Task `6.3`** — Saved PYQs local-first v2 wiring — was also completed and pushed in commit `f981332` right before this handover; see Section 7.)*

---

## 7. Open Items & Pending Decisions

1. **Task 6.3 Status (Saved PYQs Wiring — D2 Stage 1):**
   - Just implemented and pushed in commit `f981332` (`hooks/useBookmarks.js`, `components/SavedPapersDrawer.jsx`, `app/api/papers/by-id/route.js`, `app/institutions/[institution]/[offering]/[semester]/[subject]/page.js`, `scripts/test-task-6-3.mjs`, 6 drawer screenshots). Pending founder Preview verification and UI review.
   - *(Technical note for reviewer: `GET /api/papers/by-id` uses the server-side `supabase` client because `papers` has no anon SELECT policy by Phase 3 design, matching `GET /api/papers/list`, and enforces `is_published` + `is_paper_visible_to_institution` strictly.)*
2. **Phase 7 — AI Pipeline (Deferred):**
   - Wire background queue (`paper_processing_jobs`, `paper_intelligence`, `paper_questions`) with `pg_cron` worker (D7), install/configure needed extensions cleanly, and migrate `app/api/ai/pass-strategy/route.js` (lines `35` and `53` still reference dropped `course_subjects`) and `lib/ai/extractor.js`. Currently deferred; `ExamIntelligenceModal` / `PassTomorrowModal` AI generation should remain untouched until Phase 7.
3. **Decision D2 Stage 2 — Bookmark Account Sync (Deferred):**
   - Optional user login and server-side sync to `public.bookmarks` (RLS policies already exist in `20261128145223_role_model_and_rls_policies.sql`). Do not enable until user auth flows are scoped.
4. **Phases 8–10 — Performance, Full Verification & Production Cutover (Not Started):**
   - **Phase 8 (Performance & SEO/Caching):** Reconcile `force-dynamic` routes vs static/revalidation targets, query efficiency, Vercel Preview checks.
   - **Phase 9 (End-to-End, Security & Load Testing):** Cross-role E2E regression tests (admin upload/publish/override + student discovery + download + AI), admin UI (if scoped), security verification.
   - **Phase 10 (Data Migration & Cutover):** Export/backup legacy production DB (`osdqszlyyhetdnlargrn`) and Storage, migrate/verify counts & checksums, run release gate (`docs/database-v2/SCHEMA_REVIEW.md#L31-L37`), cutover plan, rollback runbook.
   - Also check whether remaining untracked Task 0.3 baseline PNGs (`docs/baseline/ui/preview-*.png`, `production-{home,institution,paper_list,saved_drawer,modal}-*.png`) should be committed or removed.
5. **UI-Structural Decisions Pending Founder Review:**
   - **Institution Offerings Page (`app/institutions/[institution]/page.js`):** Currently renders semantic `<header>` + grouped `<article>` / `<ul>` lists of semesters & subjects (`Task 6.1`) rather than the multi-step `CourseSelector.jsx` -> `SemesterSelector.jsx` -> `SubjectSelector.jsx` funnel cards (which still exist unused under `components/funnel/` referencing legacy `/institutes/...` URLs). Confirm whether to keep the combined offerings/subjects view or restore separate selector steps.
   - **University Campus Card Wording (`app/institutions/[institution]/colleges/page.js#L30-L45`):** Synthesized `"<University Name> (Teaching Departments / Campus)"` `SelectionCard` for direct university offerings (`Task 6.1b`). Visual parity inspected in `Task 6.1c`; copy/placement pending founder sign-off.
   - **`Category` Filter Dropdown (`components/PapersFilterBar.jsx#L84-L96`):** Added a 3rd selector (`Category`: `regular` / `private`) alongside `Exam Type` and `PYQ Year` per D5 (`Task 6.2`), shifting mobile filter card height slightly; pending founder visual sign-off.
   - **`"Unavailable"` State in `SavedPapersDrawer.jsx` (`components/SavedPapersDrawer.jsx#L156-L246`):** Added dimmed opacity (`0.6`), an `"Unavailable"` pill badge, hidden preview/share buttons, and disabled `Download` state for unresolvable legacy bookmarks (`Task 6.3`); pending founder visual sign-off.
   - **Legacy `/institutes/...` Redirect Compatibility (`app/institutes/[university]/[[...slug]]/page.js`):** Catch-all currently redirects `/institutes/[university]/...` to `/institutions/[university]`, dropping deeper legacy course/semester/subject path segments. Decide before cutover if deep legacy bookmark/search URL redirects need full segment mapping.

---

## 8. Known Sharp Edges

1. **Manual `exclude` Can Lock Out a Paper's Own Institution:**
   - Inside `public.is_paper_visible_to_institution` (`supabase/migrations/20261127072425_harden_baseline_invariants.sql#L213-L221`), Step 4 (`Manual Exclusion Veto`) runs unconditionally *before* Step 5 (`Manual Include OR Automatic Curriculum Match`). There is no exception exempting `conducting_institution_id`, so a manual `exclude` row targeting `papers.conducting_institution_id` hides the paper even from its own owning institution. (Admin API/UI workflows should warn against excluding a paper's conducting institution unless intentional takedown is desired.)
2. **Student Category Is Self-Declared, Not Identity-Verified:**
   - `student_category` (`regular` vs `private`) comes from unauthenticated visitor input (`?category=` query param / `PapersFilterBar` dropdown) and is passed to `is_paper_visible_to_institution` and `/api/download`. The backend prevents `private` declarations from accessing `internal_exams`, but does **not** verify against university enrollment rosters whether a visitor selecting `regular` is actually a regular student (by design under Decision D5).
3. **Live Production Runs Old Schema & Old Code Until Cutover:**
   - `https://collegepapers.site` continues serving the legacy application against untouched production Supabase `osdqszlyyhetdnlargrn` until Phase 10 cutover. Never equate live production queries/URLs with `architecture/database-v2` behavior, and never direct dev scripts or keys at `osdqszlyyhetdnlargrn`.
4. **Legacy AI Route Reference Still Present (Deferred):**
   - `app/api/ai/pass-strategy/route.js#L35,L53` still selects `course_subjects(...)` (a table dropped in Task 1.3), so that route will error on `architecture/database-v2` until migrated in Phase 7.
