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
| **Development Supabase Ref** | `inwwoxirmmmhtjpdeflm` (`collegepapers-dev`) — verify via `npm run check:env` (`scripts/assert-dev-env.mjs`) before any DB command. **Now holds real pilot data (`PRSU`, `SAGEMMC`, `BCA`, 1 paper) — treat as staging.** |
| **Production Supabase Ref** | `osdqszlyyhetdnlargrn` — **NEVER TOUCHED** (no API, SQL, MCP, CLI link, credentials, or mutations) |
| **Vercel Deployment Scope** | **Vercel Previews only** (`architecture/database-v2` previews; never deploy to Vercel Production) |
| **Key Client & Server Boundary** | Public catalogue reads use `lib/supabase-public.js` (`anon`/publishable key under RLS). `lib/supabase.js` uses `SUPABASE_SECRET_KEY` / service role and must never reach client bundles. `.env` holds dev credentials and is gitignored (`.gitignore#L9-L10`). |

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
- **D6:** *Not documented in checked-in repo files or recorded session transcripts (`backend-requirements.md` referenced in `docs/architecture/01-v2-gap-analysis.md#L8` is outside the repo). Verify with founder before assuming any D6 semantics.*
- **D7 (`pg_cron` Worker — Implemented in Phase 7):** Asynchronous AI processing (`paper_processing_jobs`, `paper_intelligence`, `paper_questions`, `paper_comparison_groups`, `question_clusters`, `group_analytics`) runs via `pg_cron` (`*/5 * * * *`) + `pg_net` (`290000ms` timeout) + `supabase_vault` calling `private.trigger_ai_worker_call()` -> `POST /api/internal/ai/process-jobs`. Both `semester_exam` and `internal_exams` papers auto-enqueue on publish (`POST /api/papers/publish`) and cancel active jobs on unpublish (`POST /api/papers/unpublish`); `paper_intelligence.extracted_text` is never persisted (`NULL`).
- **D8 (Phase 7 AI Pipeline & Quota Rules):**
  - **Model & Worker Auth:** `GEMINI_AI_MODEL=gemini-3.5-flash-lite` and `AI_WORKER_SECRET` configured in `.env` and Vercel Preview (`architecture/database-v2`), with `ai_worker_secret` and `vercel_protection_bypass` stored in `supabase_vault`.
  - **Comparison Group Identity (`7.2b` / `7.2d`):** `paper_comparison_groups` ignores `examination_session` and groups by institution + exam category + program + scheme + semester + (`scheme_subject_id` XOR `offering_local_subject_id`) + (`assessment_type_id` for `internal_exams`, `NULL` for `semester_exam`), isolating `CIA I` vs `CIA II` while supporting local electives.
  - **Zero-AI Historian (`7.2c`):** `lib/ai/historian.js` makes zero Gemini/paid AI calls (deterministic text normalization + Jaccard `0.65` clustering + analytics). `paper_extraction` is claimed before `group_analysis`. `complete_group_analysis_job` clears and replaces `question_clusters` on every recompute.
  - **Read-Only Existing Modals vs Live Assistant (`7.4`):** `ExamIntelligenceModal.jsx` and `PassTomorrowModal.jsx` (`GET /api/ai/paper-analysis`, `POST /api/ai/pass-strategy`) are thin zero-AI read-only views of pre-computed data with zero quota cost. `POST /api/ai/assistant` (`lib/ai/assistant.js`) is the **only** live per-request Gemini endpoint, gated by `is_paper_visible_to_institution`, isolated to the target paper + its comparison group, delimited against prompt injection, and enforcing `300` tokens/day (guest) / `900` tokens/day (`linked_account_id` set) + `AI_GLOBAL_DAILY_TOKEN_BUDGET`.

### Resolved Architectural Ambiguities (`Ambiguity 1`–`3`)

- **Ambiguity 1 (Scheme Adoption Batch Ranges — ADR-06):** Option 1 adopted — strict non-overlapping `batch_start` / `batch_end` intervals per offering in `offering_scheme_adoptions`, enforced using generated `int4range` column `batch_range` and `btree_gist` exclusion constraint `offering_scheme_adoptions_no_overlap`.
- **Ambiguity 2 (Elective & Local Subjects — ADR-07):** Option 2 adopted ("Authority Base + Local Extension") — core shared subjects live in `scheme_subjects`, while colleges may register local electives under `offering_local_subjects`. `public.papers` references exactly one via check constraint `papers_subject_xor`.
- **Ambiguity 3 (Autonomy Transition History — ADR-08):** Option 3 adopted — `'autonomous_successor_of'` relationship type in `institution_relationships` with generated `daterange` (`valid_period`), strict date check (`valid_until IS NULL OR valid_until > valid_from`), and `btree_gist` exclusion constraint `institution_relationships_no_overlap`, preserving student access to past pre-autonomy university papers.
- **Additional Resolved Questions (Task 1.2 & 8.9):**
  1. Storage key prefix uses conducting/authority college/university code (`question-papers/{code}/{program-code}/{scheme-code}/semester-{n}/{subject-code}/...`).
  2. Primary offering display title uses `institution_course_offerings.display_name`.
  3. `institution_admin` may manage their own institution's `offering_local_subjects`, while `super_admin` manages shared `scheme_subjects`.
  4. **Scheme authorship ≠ offering (Task 8.9):** An institution only displays courses/programs/papers on student pages if an active `institution_course_offerings` row exists for it (authoring `academic_schemes.authority_institution_id` alone never exposes courses under the university).

---

## 3. Navigation Structure

### A. Student Funnel (`app/` & `lib/data/catalogue.js`)

Restored to full live-production 4-step drill-down parity in Task `8.9` (preserving layout, breadcrumbs, back button, and theme toggle):

1. **Home (`/`, `app/page.js`):**
   - Calls `listInstitutions()` (`supabasePublic` / `anon` under RLS) for active `university` and `autonomous_college` institutions.
   - `university` cards link to `/institutions/[institution]/colleges`; `autonomous_college` cards link directly to `/institutions/[institution]`.
2. **University College & Campus Selector (`/institutions/[institution]/colleges`, `app/institutions/[institution]/colleges/page.js`):**
   - Calls `listAffiliatedColleges(code)` for active time-bounded `affiliated_to` relationships (`valid_from <= CURRENT_DATE`, `valid_until IS NULL OR valid_until > CURRENT_DATE`).
   - Renders `"<University Name> (Teaching Departments / Campus)"` only if the university has active direct `institution_course_offerings`.
3. **Course / Offering Selector (`/institutions/[institution]`, `app/institutions/[institution]/page.js`):**
   - Lists active `institution_course_offerings` for the institution, each linking to `/institutions/[institution]/[offering]`.
4. **Semester Selector (`/institutions/[institution]/[offering]`, `app/institutions/[institution]/[offering]/page.js`):**
   - Resolves semesters across active/historical adopted schemes (Decision D4), linking to `/institutions/[institution]/[offering]/[semester]`.
5. **Subject Selector (`/institutions/[institution]/[offering]/[semester]`, `app/institutions/[institution]/[offering]/[semester]/page.js`):**
   - Lists shared `scheme_subjects` + institution `offering_local_subjects`, linking to `/institutions/[institution]/[offering]/[semester]/[subject]`.
6. **Subject Paper Archive & Download (`/institutions/[institution]/[offering]/[semester]/[subject]`, `app/institutions/[institution]/[offering]/[semester]/[subject]/page.js`):**
   - Queries `GET /api/papers/list` (`institution_id`, `offering_id`, `subject_id`, `student_category`).
   - Renders `PaperArchive.jsx`, `PapersFilterBar.jsx`, `PaperRow.jsx`, `QuickPreviewModal.jsx`, `ExamIntelligenceModal.jsx`, and `PassTomorrowModal.jsx`.
   - Downloads hit `GET /api/download?id=...&institution=...&category=...`, re-running `is_paper_visible_to_institution` before issuing a 60-second signed Storage URL (`302` redirect).

### B. Admin Panel Architecture (`app/admin/`, `lib/admin/`)

- **Auth & RBAC (`Tasks 8.1–8.3`):** HTTP-only cookies `cp_admin_access_token` / `cp_admin_refresh_token` (`lib/admin/constants.js`), DB `admin_roles` (`super_admin`, `institution_admin`, `paper_editor`) with soft revocation (`is_active`, `revoked_at`, `revoked_by`), `must_change_password` onboarding lock (`/admin/change-password`), and persistent `DEVELOPMENT` vs `PRODUCTION` header badge (never leaks raw project ref).
- **3-Item Top Navigation (`Task 8.9`, `ADMIN_NAV_ITEMS`):**
  1. **Dashboard (`/admin`):** Read-only KPIs, Attention Queue, and cards linking to **Roles** (`/admin/roles`), **Audit** (`/admin/audit`), **Health** (`/admin/health`), **Account** (`/admin/account`), plus legacy direct management routes (`/admin/institutions`, `/admin/curriculum`, `/admin/papers`, `/admin/analytics`).
  2. **Edit (`/admin/edit/[[...path]]`):** Guided drill-down mirroring the student funnel (`Institution → Program → Scheme → Semester → Subject → Paper`), reusing student browse components with layered edit affordances, `"View as student"` links, and authoring-vs-adopting branches.
  3. **AI Management (`/admin/ai` & `/admin/papers/[id]/intelligence`):** Queue job status, manual `dead_letter` retry (`super_admin`), extracted question tree inspection, and comparison-group analytics.
- **Safe Delete vs Deactivate (`Task 8.10`):**
  - Existing **Deactivate** (`is_active = false`) is paired with **"Show inactive"** checkboxes and **"Reactivate"** (`is_active = true`) across all catalogue managers.
  - Permanent **Delete** (`<SafeDeleteModal />`, query-string `DELETE` for catalogue endpoints, `POST /api/papers/delete` for papers) is allowed **only** when live FK dependencies = `0` (`409` with blockers otherwise), requires exact typed-name confirmation (`confirm_name`), and logs full `before_data` snapshots in `audit_logs`.
  - Processed/published papers are deletable with typed-name confirmation: removes `paper_questions`, `paper_intelligence`, `paper_processing_jobs`, and Storage PDF, then forces `enqueue_group_analysis_job(..., true)` (as does `POST /api/papers/unpublish` when `paper_intelligence` exists).

---

## 4. Canonical 37 Tables, View & Key Triggers

### All 37 Tables + 1 View in `public` (Exact Real Names)

**Important naming corrections (never substitute the legacy/misremembered names in parentheses):**
1. **`institution_relationships`** *(NOT `institution_affiliations`)*
2. **`offering_scheme_adoptions`** *(NOT `institution_scheme_adoptions`)*
3. **`paper_institution_visibility`** *(NOT `paper_visibility_overrides`)*

Complete alphabetical canonical list (37 tables in `public`):
1. `academic_programs`
2. `academic_schemes`
3. `admin_roles` *(updated in Task 8.2: PK `id`, `is_active`, `revoked_at`, `revoked_by`, `created_by`, single row per `user_id`)*
4. `ai_provider_budget_daily` *(server-only, Phase 7.1c)*
5. `ai_quota_daily` *(server-only, Phase 7.1c)*
6. `ai_usage_ledger` *(server-only, Phase 7.1c)*
7. `analytics_events` *(server-only, Phase 9.1 — `RANGE`-partitioned weekly by `created_at`; child partitions `private.analytics_events_p_YYYYMMDD`; loose `target_ref_id`, zero secondary indexes)*
8. `analytics_ingest_rate_limits` *(server-only, Phase 9.1)*
9. `analytics_partition_registry` *(server-only, Phase 9.1)*
10. `analytics_rollup_runs` *(server-only, Phase 9.1)*
11. `assessment_types`
12. `audit_logs` *(append-only)*
13. `bookmarks`
14. `daily_interaction_rollups` *(server-only, Phase 9.1 — loose `target_ref_id` & `institution_id`)*
15. `daily_search_term_rollups` *(server-only, Phase 9.1 — k-anonymity `< 3` distinct visitors folded into `'other'`)*
16. `examination_categories` *(2 permanent seed rows: `'semester_exam'` → `'Semester Exam'`, `'internal_exams'` → `'Internal Exams'`)*
17. `group_analytics` *(server-only, Phase 7.2b)*
18. `institution_course_offerings`
19. `institution_relationships`
20. `institutions`
21. `marketing_leads` *(server-only, Phase 9.1 — empty schema; insert blocked without active `marketing_third_party` consent)*
22. `offering_local_subjects`
23. `offering_scheme_adoptions`
24. `paper_comparison_groups` *(server-only, Phase 7.2b/7.2d)*
25. `paper_institution_visibility`
26. `paper_intelligence` *(server-only)*
27. `paper_processing_jobs` *(server-only)*
28. `paper_questions` *(server-only)*
29. `paper_student_categories`
30. `papers`
31. `profiles`
32. `question_clusters` *(server-only, Phase 7.2b)*
33. `scheme_subjects`
34. `semesters`
35. `user_profiles` *(server-only, Phase 9.1 — empty schema; nullable `linked_account_id` + loose IDs, no auth wiring)*
36. `visitor_consents` *(server-only, Phase 9.1 — keyed by `visitor_identity_id`, 3 `granted_at`/`revoked_at` pairs)*
37. `visitor_identities` *(server-only, Phase 7.1c)*

View:
- `public.comparable_paper_questions` *(excludes container/stem parent rows with children for Historian & cross-year Assistant retrieval; server-only)*

### Key Triggers, Extensions, Vault, Cron & Security Functions (Verified on `inwwoxirmmmhtjpdeflm`, `tgenabled = 'O'`)

| Table | Trigger Name | Trigger Function | Enforced Invariant |
|---|---|---|---|
| `audit_logs` | **`trg_audit_logs_no_update_delete`** | `trg_fn_audit_logs_immutable()` | Blocks `UPDATE`/`DELETE` on `audit_logs` even for privileged roles (Rule #13) |
| `audit_logs` | **`trg_audit_logs_no_truncate`** | `trg_fn_audit_logs_immutable()` | Blocks `TRUNCATE` on `audit_logs` |
| `admin_roles` | `trg_admin_roles_last_super_admin_guard` | `trg_fn_admin_roles_last_super_admin_guard()` | Prevents deleting/demoting/revoking the last active `super_admin` |
| `paper_institution_visibility` | `trg_d1a_paper_visibility_guard` | `trg_fn_d1a_paper_visibility_guard()` | Blocks cross-institution visibility overrides on `internal_exams` papers (D1a) |
| `papers` | `trg_papers_internal_assessment_guard` | `trg_fn_papers_internal_assessment_guard()` | Enforces `assessment_types.institution_id = conducting_institution_id`, local-subject ownership, and re-validates existing `private`/visibility rows on `UPDATE` (D1/D1a) |
| `papers` | `validate_paper_academic_consistency` | `validate_paper_academic_consistency()` | Validates programme ↔ scheme ↔ semester ↔ `scheme_subject`/`offering_local_subject` alignment |
| `paper_student_categories` | `trg_paper_student_category_guard` | `trg_fn_paper_student_category_guard()` | Rejects `'private'` category entries on `internal_exams` papers (D5) |
| `offering_scheme_adoptions` | `trg_offering_scheme_adoptions_program_guard` | `trg_fn_offering_scheme_adoptions_program_guard()` | Ensures adopted scheme belongs to the offering's `academic_program_id` |
| `paper_questions` | `trg_paper_questions_parent_guard` | `trg_fn_paper_questions_parent_guard()` | Enforces `parent_question_id` belongs to the same `paper_intelligence_id` |
| `paper_comparison_groups` | `trg_paper_comparison_groups_assessment_type_guard` | `trg_fn_paper_comparison_groups_assessment_type_guard()` | Enforces `internal_exams` requires `assessment_type_id` belonging to `conducting_institution_id`; `semester_exam` requires `NULL` |
| `analytics_events` | `trg_analytics_events_scrub_pii` | `trg_fn_analytics_events_scrub_pii()` | Two-layer DB backstop: scrubs emails/phones in `search_query` (`private.scrub_analytics_search_query`) & truncates text lengths |
| `marketing_leads` | `trg_marketing_leads_consent_guard` | `trg_fn_marketing_leads_consent_guard()` | Blocks inserts/updates unless `visitor_consents` has `marketing_third_party_granted_at IS NOT NULL` and `revoked_at IS NULL` |
| *Updated-at tables (22)* | `trg_*_updated_at` | `set_updated_at()` | Maintains `updated_at` across baseline tables, AI tables, `admin_roles`, and Phase 9.1 tables |

Core SQL security, Phase 7/8/9 RPCs, and `pg_cron` jobs:
- `public.is_paper_visible_to_institution(p_paper_id uuid, p_institution_id uuid, p_student_category public.student_category_code)` (`SECURITY DEFINER`, `SET search_path = ''`)
- `private.has_role(p_role text, p_institution_id uuid DEFAULT NULL)` (`SECURITY DEFINER`, `SET search_path = ''`, requires `is_active = true`)
- `private.trigger_ai_worker_call()` (`SECURITY DEFINER`, `postgres`-only; reads Vault `ai_worker_secret` + `vercel_protection_bypass` and dispatches `net.http_post` with `290000ms` timeout when runnable jobs exist)
- `service_role`-only Queue & Historian RPCs (`7.1`–`7.2c`): `enqueue_paper_processing_job`, `enqueue_group_analysis_job`, `claim_next_paper_processing_job`, `complete_paper_processing_job`, `complete_group_analysis_job`, `fail_paper_processing_job`, `release_paper_processing_job_no_penalty`, `cancel_paper_processing_jobs`, `get_or_create_comparison_group`, `resolve_paper_comparison_group`
- `service_role`-only Quota & Identity RPCs (`7.1c`): `get_or_create_visitor_identity`, `reserve_ai_quota`, `reconcile_ai_usage`, `link_guest_identity_to_account`, `get_remaining_quota`
- `service_role`-only Admin RPCs (`8.2`, `8.6`): `revoke_user_auth_sessions`, `admin_worker_health`
- `service_role`-only Analytics & Privacy RPCs (`9.1`): `check_analytics_ingest_rate`, `create_analytics_partition_for_date`, `ensure_analytics_weekly_partitions`, `run_daily_analytics_rollup`, `drop_expired_analytics_partitions` (`21`-day default, `>= 14`-day safety margin, requires completed post-day IST rollups for every day in partition), `purge_visitor_data`
- Installed extensions & active `pg_cron` schedules: `pg_cron`, `pg_net`, `supabase_vault`; `ai_paper_worker_tick` (`*/5 * * * *`), `prune_cron_job_run_details` (`0 3 * * *`), `analytics_daily_rollup_and_partitions` (`45 18 * * *`), `analytics_partition_retention_sweep` (`15 19 * * *`).

---

## 5. Standing Rules & Operational Guardrails

1. **Rule #13 — `audit_logs` Permanent Persistence:** `public.audit_logs` is append-only (`trg_audit_logs_no_update_delete` / `trg_audit_logs_no_truncate`). `TEST_`-generated `audit_logs` rows are harmless permanent residue and **MUST NEVER** be deleted during any cleanup, ever, by any means (see `.agents/Standard Report.md#L13`).
2. **Never Disable Triggers:** **Never** execute `ALTER TABLE ... DISABLE TRIGGER` (or superuser `session_replication_role` bypasses) on `audit_logs` or any protected invariant table.
3. **Real-Data Staging & Snapshot Guard (`Task 8.7` — Replaces Old Zero-Row Rule):** Dev (`inwwoxirmmmhtjpdeflm`) holds real pilot data (`PRSU`, `SAGEMMC`, `BCA`, real paper `38a5eb70-...`). Every DB/server test script runs `assertSafeToRunTests()` before starting (aborting if any non-`TEST_` AI job is `pending` or `processing`), captures `captureRealDataSnapshot()`, and asserts `assertRealDataUnchanged()` at exit (`scripts/lib/real-data-guards.mjs`). Verify cleanliness with `npm run check:clean` (`scripts/check-dev-cleanliness.mjs`) — **never** run legacy pre-`8.7` destructive test scripts blindly.
4. **Synthetic Data Discipline:** Zero real academic data may be invented or seeded. All test entities must use `TEST_`-prefixed names (`test-*` codes where lowercase regex constraints apply), cleaned up afterward via `scripts/lib/safe-test-cleanup.mjs` (along with synthetic `visitor_identities`, Storage objects, and `test_*` auth users).
5. **Pilot Backup & Dry-Run Tooling (`Tasks 8.7` & `8.7b`):**
   - Back up pilot data before risky work via `npm run export:catalogue` (`scripts/export-catalogue.mjs`, documented in `docs/EXPORT_FORMAT.md`).
   - Follow `docs/PILOT_ONBOARDING.md` for manual pilot entry.
   - Preview PDF extraction offline via `npm run extract:dryrun` (`scripts/extract-dryrun.mjs`, reads PDFs in gitignored `local-samples/`, zero Supabase/worker calls). `evaluateLocalTextUsability` (`lib/ai/extractor.js#L545`) rejects URL-only/watermark-only local text (e.g., `"collegepapers.site"`) so phone-scan PDFs always route to Gemini multimodal fallback.
6. **Evidence Rule & Approval Checks:** Every factual claim requires raw observed evidence (file path + line range, actual SQL output, exact HTTP status/body). Always run `npm run check:env` before DB/server actions and stay strictly within the task's Approval Level (`L1`–`L5`).

---

## 6. Completed Phases & Task IDs

Authoritative task-by-task log lives in [`docs/PROGRESS.md`](file:///Users/omsahu/Created/Code/AI/collegepapers/docs/PROGRESS.md).

- **Phase 0 (`0.1`–`0.6`):** Repo/UI audit, prod schema baseline, Preview screenshots, env audit, legacy 20-table dev catalog, `assert-dev-env.mjs`.
- **Phase 1 (`1.0`–`1.7`):** Gap analysis, ADRs 01–08, clean replacement baseline migrations + invariant hardening patch, `docs/PROGRESS.md`. *(Phase 2 invariants merged into `1.2`–`1.5`.)*
- **Phase 3 (`3.1`, `3.1b`, `3.2`, `3.3`):** Role model & RLS policies across all tables (`private.has_role`), zero anon exposure on private/AI tables.
- **Phase 4 (`4.0`, `4.1`, `4.1b`, `4.2`, `4.2b`):** Storage bucket, `/api/upload/{intent,finalize,sweep}`, `/api/download`, `/api/papers/{publish,unpublish,visibility,admin/list}` with D1a DB guard.
- **Phase 5 (`5.1`, `5.1b`, `5.2`, `5.2b`):** Anon catalogue layer (`lib/data/catalogue.js`), `/api/papers/list`, admin CRUD routes, Rule #13 audit trigger check.
- **Phase 6 (`6.1`–`6.3a`):** Student funnel wiring, university-to-college selection, Saved PYQs local-first v2 drawer (`D2 Stage 1`), initial `docs/HANDOVER.md`.
- **Phase 7 (`7.0`–`7.5`, `F1`) — DONE:** AI queue schema & RPCs, `visitor_identities` + quota/ledger, hybrid PDF extractor (`lib/ai/extractor.js`), `pg_cron`/`pg_net`/Vault worker, zero-AI Historian (`lib/ai/historian.js`), read-only modals + live `/api/ai/assistant`, live Preview closeout, `docs/FUTURE_WORK.md`.
- **Phase 8 (`8.1`–`8.10`) — DONE:** Cookie admin auth & 3-role RBAC (`8.1`–`8.3`), curriculum & offerings UI (`8.3b`), single/bulk paper console (`8.4`), AI inspection & analytics UI (`8.5`), dashboard/audit/health/account (`8.6`), real-data guards & export/onboarding (`8.7`), scanned-PDF dry-run & usability check (`8.7b`), student 4-step parity & admin 3-section redesign (`8.9`), safe delete + reactivate + processed-paper delete with recompute (`8.10`).
- **Phase 9 (`9.1` — IN PROGRESS):** `9.1` analytics/consent/marketing-lead/user_profiles schema, `POST /api/analytics/events`, two-layer PII scrub, daily IST rollups (`< 3` k-anonymity `'other'`), `pg_cron` retention drop, `purge_visitor_data`.

---

## 7. Open Items & Pending Decisions

Authoritative running register of deferred/open items lives in [`docs/FUTURE_WORK.md`](file:///Users/omsahu/Created/Code/AI/collegepapers/docs/FUTURE_WORK.md). **Maintenance rule:** append newly deferred items to `docs/FUTURE_WORK.md` at the end of every task rather than leaving them in chat transcripts.

Summary of key remaining categories:
1. **Frontend / UX (`docs/FUTURE_WORK.md` §1):** Student `"Ask AI"` Assistant chat UI (API exists, no frontend widget yet), untracked Task `0.3` baseline screenshots cleanup (`docs/baseline/ui/*.png`).
2. **AI Pipeline & Quota Calibration (`docs/FUTURE_WORK.md` §3–4):** Extraction prompt tuning after `local-samples/` dry-run review, Jaccard `0.65` / label normalization against real corpus, guest `300`-token calibration vs `~1,026` real tokens per Assistant call, parallel-worker `needs_recompute` concurrency check, and `ai_usage_ledger` stale `'reserved'` sweeper.
3. **Phase 9 Client/UI Wiring & Auth (`docs/FUTURE_WORK.md` §4–5):** Client event batching/flushing + DPDP consent banner UI (`visitor_consents`), `/admin/analytics` data wiring (`9.2+`), `user_profiles`/student auth integration (`linked_account_id`, `D2 Stage 2` bookmark sync), and `purge_visitor_data` user-facing flow.
4. **Phase 10 & Production Readiness (`docs/FUTURE_WORK.md` §6):** Legacy `osdqszlyyhetdnlargrn` data migration & cutover, Vercel Hobby commercial terms (`D6`), Supabase free-tier auto-pause mitigation, and tunable retention config vs SQL default `21` days.

---

## 8. Known Sharp Edges

1. **Manual `exclude` Can Lock Out a Paper's Own Institution:** Inside `public.is_paper_visible_to_institution`, Step 4 (`Manual Exclusion Veto`) runs unconditionally *before* Step 5 (`Manual Include OR Automatic Curriculum Match`). Excluding a paper's `conducting_institution_id` hides the paper even from its own institution.
2. **Student Category Is Self-Declared:** `student_category` (`regular` vs `private`) comes from unauthenticated visitor input (`?category=`). Backend blocks `private` on `internal_exams` (D5), but does not verify enrollment.
3. **Live Production Runs Old Schema & Old Code Until Cutover:** `https://collegepapers.site` serves legacy code against untouched production Supabase `osdqszlyyhetdnlargrn` until Phase 10 cutover. Never direct dev scripts or keys at `osdqszlyyhetdnlargrn`.
4. **Assistant Guest `300`-Token Cap & Sequential `pg_cron`:** `reconcile_ai_usage` caps per-guest charges at `tokens_reserved` (`capped_to_reserved = true`, ~1 question/day) while `ai_provider_budget_daily` logs actual Gemini spend. `complete_group_analysis_job` clears `needs_recompute = false` unconditionally (safe only while `pg_cron` runs sequentially every 5 minutes).
5. **Catalogue Safe Delete Must Proceed Bottom-Up (`Task 8.10`):** Deleting an institution, program, scheme, or offering returns `409` if any child row (`offering_scheme_adoptions`, `offering_local_subjects`, `papers`, `paper_comparison_groups`) still references it. Delete leaves first (papers → adoptions/local subjects → offering).
6. **Pure-SQL Partition Retention (`21` Days Default, `Task 9.1`):** Because `analytics_partition_retention_sweep` runs via pure-SQL `pg_cron`, Vercel/`.env` variables are inaccessible inside PostgreSQL (`p_retention_days` defaults to `21`, min `14`), and the sweeper refuses to drop any weekly partition unless every IST day in `[start_date, end_date]` has a completed rollup recorded after that day ended.
