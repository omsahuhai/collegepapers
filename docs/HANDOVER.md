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
- **D7 (`pg_cron` Worker — Implemented in Phase 7):** Asynchronous AI processing (`paper_processing_jobs`, `paper_intelligence`, `paper_questions`, `paper_comparison_groups`, `question_clusters`, `group_analytics`) runs via `pg_cron` (`*/5 * * * *`) + `pg_net` (`290000ms` timeout) + `supabase_vault` calling `private.trigger_ai_worker_call()` -> `POST /api/internal/ai/process-jobs`. Both `semester_exam` and `internal_exams` papers auto-enqueue on publish (`POST /api/papers/publish`) and cancel active jobs on unpublish (`POST /api/papers/unpublish`); `paper_intelligence.extracted_text` is never persisted (`NULL`).
- **D8 (Phase 7 AI Pipeline & Quota Rules):**
  - **Model & Worker Auth:** `GEMINI_AI_MODEL=gemini-3.5-flash-lite` and `AI_WORKER_SECRET` configured in `.env` and Vercel Preview (`architecture/database-v2`), with `ai_worker_secret` and `vercel_protection_bypass` stored in `supabase_vault`.
  - **Comparison Group Identity (`7.2b` / `7.2d`):** `paper_comparison_groups` ignores `examination_session` and groups by institution + exam category + program + scheme + semester + (`scheme_subject_id` XOR `offering_local_subject_id`) + (`assessment_type_id` for `internal_exams`, `NULL` for `semester_exam`), isolating `CIA I` vs `CIA II` while supporting local electives.
  - **Zero-AI Historian (`7.2c`):** `lib/ai/historian.js` makes zero Gemini/paid AI calls (deterministic text normalization + Jaccard `0.65` clustering + analytics). `paper_extraction` is claimed before `group_analysis`.
  - **Read-Only Existing Modals vs Live Assistant (`7.4`):** `ExamIntelligenceModal.jsx` and `PassTomorrowModal.jsx` (`GET /api/ai/paper-analysis`, `POST /api/ai/pass-strategy`) are thin zero-AI read-only views of pre-computed data with zero quota cost. `POST /api/ai/assistant` (`lib/ai/assistant.js`) is the **only** live per-request Gemini endpoint, gated by `is_paper_visible_to_institution`, isolated to the target paper + its comparison group, delimited against prompt injection, and enforcing `300` tokens/day (guest) / `900` tokens/day (`linked_account_id` set) + `AI_GLOBAL_DAILY_TOKEN_BUDGET`.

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

## 4. Canonical 28 Tables, View & Key Triggers

### All 28 Tables + 1 View in `public` (Exact Real Names)

**Important naming corrections (never substitute the legacy/misremembered names in parentheses):**
1. **`institution_relationships`** *(NOT `institution_affiliations`)*
2. **`offering_scheme_adoptions`** *(NOT `institution_scheme_adoptions`)*
3. **`paper_institution_visibility`** *(NOT `paper_visibility_overrides`)*

Complete alphabetical canonical list (28 tables):
1. `academic_programs`
2. `academic_schemes`
3. `admin_roles`
4. `ai_provider_budget_daily` *(server-only, Phase 7.1c)*
5. `ai_quota_daily` *(server-only, Phase 7.1c)*
6. `ai_usage_ledger` *(server-only, Phase 7.1c)*
7. `assessment_types`
8. `audit_logs` *(append-only)*
9. `bookmarks`
10. `examination_categories` *(2 permanent seed rows: `'semester_exam'` → `'Semester Exam'`, `'internal_exams'` → `'Internal Exams'`)*
11. `group_analytics` *(server-only, Phase 7.2b)*
12. `institution_course_offerings`
13. `institution_relationships`
14. `institutions`
15. `offering_local_subjects`
16. `offering_scheme_adoptions`
17. `paper_comparison_groups` *(server-only, Phase 7.2b/7.2d)*
18. `paper_institution_visibility`
19. `paper_intelligence` *(server-only)*
20. `paper_processing_jobs` *(server-only)*
21. `paper_questions` *(server-only)*
22. `paper_student_categories`
23. `papers`
24. `profiles`
25. `question_clusters` *(server-only, Phase 7.2b)*
26. `scheme_subjects`
27. `semesters`
28. `visitor_identities` *(server-only, Phase 7.1c)*

View:
- `public.comparable_paper_questions` *(excludes container/stem parent rows with children for Historian & cross-year Assistant retrieval; server-only)*

### Key Triggers, Extensions, Vault, Cron & Security Functions (Verified on `inwwoxirmmmhtjpdeflm`, `tgenabled = 'O'`)

| Table | Trigger Name | Trigger Function | Enforced Invariant |
|---|---|---|---|
| `audit_logs` | **`trg_audit_logs_no_update_delete`** | `trg_fn_audit_logs_immutable()` | Blocks `UPDATE`/`DELETE` on `audit_logs` even for privileged roles (Rule #13) |
| `audit_logs` | **`trg_audit_logs_no_truncate`** | `trg_fn_audit_logs_immutable()` | Blocks `TRUNCATE` on `audit_logs` |
| `paper_institution_visibility` | `trg_d1a_paper_visibility_guard` | `trg_fn_d1a_paper_visibility_guard()` | Blocks cross-institution visibility overrides on `internal_exams` papers (D1a) |
| `papers` | `trg_papers_internal_assessment_guard` | `trg_fn_papers_internal_assessment_guard()` | Enforces `assessment_types.institution_id = conducting_institution_id`, local-subject ownership, and re-validates existing `private`/visibility rows on `UPDATE` (D1/D1a) |
| `papers` | `validate_paper_academic_consistency` | `validate_paper_academic_consistency()` | Validates programme ↔ scheme ↔ semester ↔ `scheme_subject`/`offering_local_subject` alignment |
| `paper_student_categories` | `trg_paper_student_category_guard` | `trg_fn_paper_student_category_guard()` | Rejects `'private'` category entries on `internal_exams` papers (D5) |
| `offering_scheme_adoptions` | `trg_offering_scheme_adoptions_program_guard` | `trg_fn_offering_scheme_adoptions_program_guard()` | Ensures adopted scheme belongs to the offering's `academic_program_id` |
| `paper_questions` | `trg_paper_questions_parent_guard` | `trg_fn_paper_questions_parent_guard()` | Enforces `parent_question_id` belongs to the same `paper_intelligence_id` |
| `paper_comparison_groups` | `trg_paper_comparison_groups_assessment_type_guard` | `trg_fn_paper_comparison_groups_assessment_type_guard()` | Enforces `internal_exams` requires `assessment_type_id` belonging to `conducting_institution_id`; `semester_exam` requires `NULL` |
| *Updated-at tables (16)* | `trg_*_updated_at` | `set_updated_at()` | Maintains `updated_at` across baseline tables plus `ai_quota_daily`, `ai_provider_budget_daily`, `paper_comparison_groups`, `question_clusters`, `group_analytics` |

Core SQL security & Phase 7 RPCs:
- `public.is_paper_visible_to_institution(p_paper_id uuid, p_institution_id uuid, p_student_category public.student_category_code)` (`SECURITY DEFINER`, `SET search_path = ''`)
- `private.has_role(p_role text, p_institution_id uuid DEFAULT NULL)` (`SECURITY DEFINER`, `SET search_path = ''`, used by RLS policies)
- `private.trigger_ai_worker_call()` (`SECURITY DEFINER`, `postgres`-only; reads Vault `ai_worker_secret` + `vercel_protection_bypass` and dispatches `net.http_post` with `290000ms` timeout when runnable jobs exist)
- `service_role`-only Queue & Historian RPCs (`7.1`–`7.2c`): `enqueue_paper_processing_job`, `enqueue_group_analysis_job`, `claim_next_paper_processing_job`, `complete_paper_processing_job` (auto-enqueues `group_analysis`), `complete_group_analysis_job`, `fail_paper_processing_job`, `release_paper_processing_job_no_penalty`, `cancel_paper_processing_jobs`, `get_or_create_comparison_group`, `resolve_paper_comparison_group`
- `service_role`-only Quota & Identity RPCs (`7.1c`): `get_or_create_visitor_identity`, `reserve_ai_quota`, `reconcile_ai_usage`, `link_guest_identity_to_account`, `get_remaining_quota`
- Installed extensions & `pg_cron` schedules: `pg_cron`, `pg_net`, `supabase_vault`; `ai_paper_worker_tick` (`*/5 * * * *`) and `prune_cron_job_run_details` (`0 3 * * *`).

---

## 5. Standing Rules & Operational Guardrails

1. **Rule #13 — `audit_logs` Permanent Persistence:** `public.audit_logs` is append-only (`trg_audit_logs_no_update_delete` / `trg_audit_logs_no_truncate`). `TEST_`-generated `audit_logs` rows are harmless permanent residue and **MUST NEVER** be deleted during any cleanup, ever, by any means (see `.agents/Standard Report.md#L13`).
2. **Never Disable Triggers:** **Never** execute `ALTER TABLE ... DISABLE TRIGGER` (or superuser `session_replication_role` bypasses) on `audit_logs` or any protected invariant table.
3. **Verify Cleanup Against All 28 Real Tables + View:** Every database teardown must verify across **all 28 canonical table names + `comparable_paper_questions` view** listed in Section 4 (without substituting aliases), confirm operational tables are at `0` rows, `examination_categories` = `2` seed rows, `audit_logs` intact with both triggers `tgenabled = 'O'`, and `papers` Storage bucket = `0` objects.
4. **Synthetic Data Discipline:** Zero real academic data (universities, colleges, programmes, subjects, schemes, papers, PDFs) may be invented or seeded. All test entities must use `TEST_`-prefixed names (`test-*` codes where lowercase regex constraints apply), created via the `/api/admin/*` API routes wherever possible, and completely deleted (along with temporary auth users and Storage objects) afterward.
5. **Evidence Rule:** Every factual claim requires raw observed evidence (file path + line range, actual SQL output, exact HTTP status/body, Playwright console/request error count = 0). No extrapolated counts, no byte-size proxies for UI comparisons, and no secrets printed (`next.js`, `.env`, keys redacted).
6. **Approval & Environment Checks:** Run `npm run check:env` before DB/server actions; confirm dev ref `inwwoxirmmmhtjpdeflm`; stay strictly within each task's declared Approval Level (`L1`–`L5`).
7. **Real-Data Staging & Snapshot Guard (Task 8.7):** Once real pilot data exists on `inwwoxirmmmhtjpdeflm`, dev is a staging database. Every DB/server test script runs `assertSafeToRunTests()` before starting (aborting if any non-`TEST_` job is `pending` or `processing`), captures `captureRealDataSnapshot()` across all 19 tables + `papers` Storage, and asserts `assertRealDataUnchanged()` at exit. Use `npm run check:clean` (`scripts/check-dev-cleanliness.mjs`) instead of zero-row table assertions, and back up pilot data before risky changes via `npm run export:catalogue`.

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

---

## 7. Open Items & Pending Decisions

Authoritative running register of all deferred/open items lives in [`docs/FUTURE_WORK.md`](file:///Users/omsahu/Created/Code/AI/collegepapers/docs/FUTURE_WORK.md). **Maintenance rule:** append newly deferred items to `docs/FUTURE_WORK.md` at the end of every task rather than leaving them in chat transcripts.

Summary of key open categories:
1. **Frontend / UX (`docs/FUTURE_WORK.md` §1):** Five Phase 6 UI decisions pending founder visual sign-off (offerings list vs multi-step funnel, campus card wording, `Category` filter dropdown, `"Unavailable"` drawer pill, `/institutes/...` deep redirect mapping), `"Ask AI"` Assistant frontend chat UI (no UI built yet), and untracked Task `0.3` baseline PNG cleanup.
2. **AI Pipeline & Quota Calibration (`docs/FUTURE_WORK.md` §3–4):** Live Task `7.5` Preview telemetry showed single Assistant calls cost `~1,026` real tokens vs `300`-token guest cap (`capped_to_reserved = true`) and Gemini preserves `Q.1`/`[8 Marks]`/acronym variations in extracted `question_text`; also pending are `group_analytics` aggregate-visibility policy (`7.4` Open Question), login/auth wiring (`300` -> `900` mid-day bump, shared-device handling, `D2 Stage 2` bookmark sync), and stale `'reserved'` ledger sweeper.
3. **Analytics, Consent & Infrastructure (`docs/FUTURE_WORK.md` §5–6):** Phase U1 user analytics & DPDP consent UI/legal review, Vercel Hobby commercial terms (`D6`), Supabase free-tier auto-pause, admin queue/budget UI & alerting, Vault rotation, and **Phases 8–10** (performance/caching, cross-role E2E/security testing, and legacy production `osdqszlyyhetdnlargrn` data migration & cutover).

---

## 8. Known Sharp Edges

1. **Manual `exclude` Can Lock Out a Paper's Own Institution:**
   - Inside `public.is_paper_visible_to_institution` (`supabase/migrations/20261127072425_harden_baseline_invariants.sql#L213-L221`), Step 4 (`Manual Exclusion Veto`) runs unconditionally *before* Step 5 (`Manual Include OR Automatic Curriculum Match`). There is no exception exempting `conducting_institution_id`, so a manual `exclude` row targeting `papers.conducting_institution_id` hides the paper even from its own owning institution. (Admin API/UI workflows should warn against excluding a paper's conducting institution unless intentional takedown is desired.)
2. **Student Category Is Self-Declared, Not Identity-Verified:**
   - `student_category` (`regular` vs `private`) comes from unauthenticated visitor input (`?category=` query param / `PapersFilterBar` dropdown) and is passed to `is_paper_visible_to_institution`, `/api/download`, and `/api/ai/*`. The backend prevents `private` declarations from accessing `internal_exams`, but does **not** verify against university enrollment rosters whether a visitor selecting `regular` is actually a regular student (by design under Decision D5).
3. **Live Production Runs Old Schema & Old Code Until Cutover:**
   - `https://collegepapers.site` continues serving the legacy application against untouched production Supabase `osdqszlyyhetdnlargrn` until Phase 10 cutover. Never equate live production queries/URLs with `architecture/database-v2` behavior, and never direct dev scripts or keys at `osdqszlyyhetdnlargrn`.
4. **Assistant Guest `300`-Token Cap & Sequential `pg_cron` Assumptions:**
   - Because `estimateAssistantTokens` bounds per-request reservations to `[40, 240]` tokens to fit the `300`-token guest daily limit while actual Gemini calls average `~1,026` tokens, `reconcile_ai_usage` caps per-guest charges at `tokens_reserved` (`capped_to_reserved = true`, effectively ~1 question/day) while `ai_provider_budget_daily` tracks full actual spend.
   - `complete_group_analysis_job` clears `paper_comparison_groups.needs_recompute = false` unconditionally; this is safe while `pg_cron` dispatches sequentially every 5 minutes, but needs optimistic concurrency checks before enabling parallel workers.
