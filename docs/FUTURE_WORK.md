# CollegePapers — Future Work & Deferred Items Register

> **Maintenance Rule for Future Sessions:**
> This file is the single running register of every task, fix, decision, or follow-up that has been identified but is **not** being implemented in the current phase. **Update (append to) this file — never recreate it — at the end of every future task** whenever that task's report raises an item in its *Open Questions*, *Manual Steps*, or *Recommended Next Task* sections that is not acted on immediately, rather than letting it live only in a chat transcript. Do not editorialize about priority here; prioritization belongs to the founder.

---

## 1. Frontend / UX

- **Institution offerings page layout (`combined list` vs `multi-step funnel`)**
  - *What it is:* `app/institutions/[institution]/page.js` currently renders a combined `<header>` and grouped `<article>` / `<ul>` list of semesters and subjects, while `components/funnel/CourseSelector.jsx`, `SemesterSelector.jsx`, and `SubjectSelector.jsx` remain unused (referencing legacy `/institutes/...` routes).
  - *Why deferred:* Pending founder review on whether to keep the combined offerings/subjects view or restore separate selector steps.
  - *Source:* `docs/HANDOVER.md#L170` (Task `6.1` / `6.3a`, commit `265f48a` / `4e526f9`).

- **University campus card wording**
  - *What it is:* `app/institutions/[institution]/colleges/page.js` synthesizes a `"<University Name> (Teaching Departments / Campus)"` `SelectionCard` for direct on-campus university offerings.
  - *Why deferred:* Visual parity was inspected in Task `6.1c`, but final copy and placement await founder sign-off.
  - *Source:* `docs/HANDOVER.md#L60,L171` (Task `6.1b` / `6.1c`, commit `3b767db` / `c22fd81`).

- **`Category` filter dropdown in `PapersFilterBar.jsx`**
  - *What it is:* Added a third selector (`Category`: `regular` / `private`) alongside `Exam Type` and `PYQ Year` per Decision D5, which slightly increases mobile filter card height.
  - *Why deferred:* Pending founder visual sign-off.
  - *Source:* `components/PapersFilterBar.jsx`, `docs/HANDOVER.md#L172` (Task `6.2`, commit `b8c122a`).

- **`"Unavailable"` state pill and disabled actions in `SavedPapersDrawer.jsx`**
  - *What it is:* Unresolvable legacy bookmarks render at `0.6` opacity with an `"Unavailable"` pill badge, hidden preview/share buttons, and a disabled `Download` state.
  - *Why deferred:* Pending founder visual sign-off and Preview UI review.
  - *Source:* `components/SavedPapersDrawer.jsx`, `docs/HANDOVER.md#L158,L173` (Task `6.3`, commit `f981332`).

- **Legacy `/institutes/...` deep redirect fidelity**
  - *What it is:* `app/institutes/[university]/[[...slug]]/page.js` currently redirects all `/institutes/[university]/...` URLs to `/institutions/[university]`, dropping deeper legacy course/semester/subject path segments.
  - *Why deferred:* Needs a founder decision before cutover on whether deep legacy bookmark/search URLs require full segment mapping.
  - *Source:* `app/institutes/[university]/[[...slug]]/page.js`, `docs/HANDOVER.md#L174` (Task `6.3a`, commit `4e526f9`).

- **Frontend UI for the natural-language `"Ask AI"` Assistant**
  - *What it is:* No chat widget, prompt input box, or Assistant results display has been designed or built yet.
  - *Why deferred:* Backend API and quota wiring (Task `7.4`) precede UI design/implementation.
  - *Source:* Phase 7 scope split / founder decision recorded in session handover (Task `7.1c`, commit `eeef5d0`).

- **Untracked Task `0.3` baseline screenshots cleanup decision**
  - *What it is:* `docs/baseline/ui/preview-*.png` and `production-{home,institution,paper_list,saved_drawer,modal}-*.png` remain untracked in the working tree.
  - *Why deferred:* Deferred to pre-cutover cleanup so the founder can decide whether to commit or remove them.
  - *Source:* `docs/HANDOVER.md#L168` (Task `0.3` / `6.3a`, commit `4e526f9`).

---

## 2. Data & Product Limitations

- **Manual `exclude` override can lock out `conducting_institution_id`**
  - *What it is:* Inside `public.is_paper_visible_to_institution`, Step 4 (Manual Exclusion Veto) executes before Step 5 (Manual Include OR Automatic Curriculum Match) with no exemption for `papers.conducting_institution_id`. A manual `exclude` row targeting the owning institution hides the paper even from itself.
  - *Why deferred:* Documented sharp edge; admin UI/workflows should warn before excluding a paper's conducting institution unless intentional takedown is desired.
  - *Source:* `docs/HANDOVER.md#L180-L181`, `supabase/migrations/20261127072425_harden_baseline_invariants.sql` (Task `1.4` / `6.3a`, commit `4e526f9`).

- **`student_category` (`regular` / `private`) is self-declared, not enrollment-verified**
  - *What it is:* `student_category` is read from unauthenticated visitor input (`?category=` / `PapersFilterBar.jsx`). The backend blocks `private` selections from viewing `internal_exams`, but does not verify against university enrollment rosters that a visitor selecting `regular` is actually enrolled as a regular student.
  - *Why deferred:* Intentional behavior under Decision D5 (no mandatory student login).
  - *Source:* `docs/HANDOVER.md#L33,L182-L183` (ADR-05 / Task `1.1`, commit `4e526f9`).

---

## 3. AI Pipeline

- **Jaccard similarity threshold (`0.65`) calibration and question-text cleanup against real papers**
  - *What it is:* `SIMILARITY_THRESHOLD = 0.65` in `lib/ai/historian.js` (`L7`) was calibrated on synthetic fixtures. During Task `7.5` live Preview verification, real `gemini-3.5-flash-lite` outputs preserved leading labels (`Q.1(a)`), mark suffixes (`[8 Marks]`), and spelled-out acronyms (`Software Development Life Cycle (SDLC)` vs `SDLC`), matching 2024/2025 variants while leaving the shorter 2026 phrasing in a separate cluster.
  - *Why deferred:* Needs tuning against a corpus of real extracted PYQs (including optional label/marks stripping and acronym normalization) once real data flows through.
  - *Source:* `lib/ai/historian.js#L7`, Tasks `7.2c` & `7.5` reports (`commit 6daa430`).

- **Unstable `question_clusters.id` UUIDs across group recomputes**
  - *What it is:* `public.complete_group_analysis_job` deletes and re-inserts `question_clusters` rows on every full recompute (`cluster_id` omitted by `buildGroupCompletionPayload`), so cluster UUIDs change whenever a group is recomputed.
  - *Why deferred:* Accepted v1 design limitation; only needs revisiting if a future feature requires tracking a persistent cluster identity across recomputes.
  - *Source:* `supabase/migrations/20261202094709_broaden_comparison_group_identity.sql`, `lib/ai/historian.js#L714`, Task `7.2b` / `7.2c` reports (`commit f859644` / `6daa430`).

- **`paper_questions.normalized_text` left unpopulated by deterministic extractor**
  - *What it is:* `lib/ai/extractor.js` leaves `normalized_text` optional/LLM-supplied (`null` when omitted), so `lib/ai/historian.js` computes canonical normalized text on the fly during clustering without writing back to `paper_questions`.
  - *Why deferred:* Deliberate choice to avoid redundant writes and inconsistent LLM normalization; revisit only if on-the-fly normalization becomes a measurable performance bottleneck.
  - *Source:* `lib/ai/extractor.js`, `lib/ai/historian.js#L50-L60`, Task `7.2c` report Section 11 (`commit 6daa430`).

- **Parallel-worker `needs_recompute` race in `complete_group_analysis_job`**
  - *What it is:* `complete_group_analysis_job` clears `paper_comparison_groups.needs_recompute = false` unconditionally at completion. If concurrent workers ever finish a new `paper_extraction` in the same group while a `group_analysis` job is `processing`, that flag could be cleared without spawning a follow-up recompute.
  - *Why deferred:* Currently safe because `pg_cron` dispatches one sequential worker call every 5 minutes; must be fixed (e.g., optimistic version/timestamp check) before enabling concurrent horizontal workers.
  - *Source:* `supabase/migrations/20261202094709_broaden_comparison_group_identity.sql`, Task `7.2c` report Section 11 (`commit 6daa430`).

- **Gemini free-tier data-usage terms for `internal_exams` papers**
  - *What it is:* Whether Google's Gemini free-tier terms permit provider logging/training on uploaded `internal_exams` PDF content was flagged as an open confidentiality risk and never formally confirmed.
  - *Why deferred:* Flagged during Phase 7 design audit (`03-ai-pipeline-design.md`) and unresolved before production cutover.
  - *Source:* `docs/architecture/03-ai-pipeline-design.md#L262` (Task `7.0`, commit `9b1c69d`).

- **Admin manual AI enqueue / reprocess endpoint**
  - *What it is:* No route (e.g., `POST /api/admin/ai/enqueue`) exists yet to backfill existing published papers, manually retry `dead_letter` jobs, or reprocess papers after `prompt_version` upgrades.
  - *Why deferred:* Only publish-time automatic enqueueing (`POST /api/papers/publish`) was wired in Task `7.3`.
  - *Source:* `docs/architecture/03-ai-pipeline-design.md#L82-L83,L272` (Task `7.0` / `7.3`, commit `9b1c69d` / `73bd308`).

---

## 4. Quota & Auth

- **Actual authentication / user login system not implemented**
  - *What it is:* No student login/signup flow or accounts table exists yet. `visitor_identities.linked_account_id` (`supabase/migrations/20261201125813_visitor_identity_ai_quota_ledger.sql#L35`) is a nullable UUID column with no foreign key yet, and `public.bookmarks` account sync (Decision D2 Stage 2) has RLS policies but no auth/UI wiring.
  - *Why deferred:* Schema was prepared in Tasks `1.2` / `3.1` / `7.1c` while keeping Phase 6–7 visitor flows login-free.
  - *Source:* `docs/HANDOVER.md#L28-L30,L162-L163`, `supabase/migrations/20261201125813_visitor_identity_ai_quota_ledger.sql#L34-L35` (Task `7.1c`, commit `eeef5d0`).

- **Mid-day quota bump on login (`300` → `900` tokens)**
  - *What it is:* Decision to immediately raise today's `ai_quota_daily.limit_tokens` from `300` to `900` when a guest logs in mid-day (rather than waiting until the next day) is not yet coded in application or RPC logic.
  - *Why deferred:* Depends on the authentication/login system that does not exist yet.
  - *Source:* Task `7.1c` quota design / founder decision (`commit eeef5d0`).

- **Shared-device account conflict handling**
  - *What it is:* When a second user logs in on a browser whose `visitor_identities` row is already linked to a different `linked_account_id`, the app should issue a fresh anonymous identity rather than failing or merging accounts; this is decided but not yet coded.
  - *Why deferred:* Depends on the unbuilt authentication/login system.
  - *Source:* Task `7.1c` quota design / `link_guest_identity_to_account` (`commit eeef5d0`).

- **Assistant `300` / `900` daily token limit sizing vs actual Gemini prompt+response cost**
  - *What it is:* Live Task `7.5` Preview telemetry showed a single Assistant call consumes `~1,026` actual Gemini tokens (`889` input + `137` output). Because `estimateAssistantTokens` caps reservation at `240` tokens (`reconcile_ai_usage` caps per-user charge to `tokens_reserved`), a guest currently gets `1` query/day before hitting `429` while `ai_provider_budget_daily` accrues the full `~1,026` global cost (`capped_to_reserved = true`).
  - *Why deferred:* Decided in Phase 7 to keep the locked `300`/`900` schema figures until frontend UX and production quotas are reviewed (options: raise limits e.g. `1,500`/`4,500`, measure output-only / per-request counts, or compress evidence JSON further).
  - *Source:* `lib/ai/assistant.js`, Task `7.5` live Preview telemetry (`2026-12-02`).

- **Stale `'reserved'` AI usage ledger sweep job and salted `ip_hash` wiring**
  - *What it is:* `supabase/migrations/20261201125813_visitor_identity_ai_quota_ledger.sql` created `idx_ai_usage_ledger_reserved_status` (`WHERE status = 'reserved'`) for a future cleanup job to sweep abandoned reservations, plus `visitor_identities.ip_hash` expecting an app-layer salted IP hash using an env-var salt. Neither the sweeper nor the app-layer hashing is built yet.
  - *Why deferred:* App-layer quota integration and Assistant endpoint wiring belong to Task `7.4` / later operational cleanup.
  - *Source:* `supabase/migrations/20261201125813_visitor_identity_ai_quota_ledger.sql#L36-L37,L87-L90` (Task `7.1c`, commit `eeef5d0`).

---

## 5. Analytics & Consent

- **User click, search, and selection event tracking schema & endpoints**
  - *What it is:* Event tracking tables/pipelines (separate from the AI-quota `visitor_identities` / `ai_usage_ledger` schema) have not been designed or built yet.
  - *Why deferred:* Scoped to future Phase U1 analytics after core AI pipeline work (`20261201125813_visitor_identity_ai_quota_ledger.sql#L6-L7`).
  - *Source:* `supabase/migrations/20261201125813_visitor_identity_ai_quota_ledger.sql#L6-L7` (Task `7.1c`, commit `eeef5d0`).

- **90-day raw analytics log retention with nightly rollup-then-delete**
  - *What it is:* Automated retention policy rolling up raw user analytics logs and deleting raw rows older than 90 days.
  - *Why deferred:* Depends on the unbuilt Phase U1 user analytics schema.
  - *Source:* Planned Phase U1 analytics requirements.

- **Three separate consent flags (analytics, AI-conversation processing, marketing/third-party sharing)**
  - *What it is:* Granular per-purpose consent storage covering analytics tracking, AI conversation processing, and marketing/third-party data sharing.
  - *Why deferred:* No user analytics or consent schema exists yet.
  - *Source:* Planned Phase U1 analytics & compliance requirements.

- **Marketing leads table with DB-enforced opt-in requirement**
  - *What it is:* Dedicated leads table with a database constraint ensuring leads cannot be stored without explicit opt-in consent.
  - *Why deferred:* Deferred until consent-collection and Phase U1 analytics are scoped.
  - *Source:* Planned Phase U1 analytics & compliance requirements.

- **Consent-collection UI and legal / DPDP Act compliance review**
  - *What it is:* Frontend consent UI and formal legal/DPDP Act compliance review before any real personal data is collected.
  - *Why deferred:* Must be completed prior to collecting real user personal data in production.
  - *Source:* Planned Phase U1 analytics & compliance requirements.

---

## 6. Infrastructure & Ops

- **Decision D6 — Vercel Hobby plan commercial-use terms**
  - *What it is:* Decision D6 (Vercel Hobby plan commercial-use restrictions, referenced in external `backend-requirements.md`) was acknowledged by the founder with no final upgrade/hosting decision yet.
  - *Why deferred:* Development currently runs non-commercially on free-tier Previews; must be decided before the platform generates revenue.
  - *Source:* `docs/HANDOVER.md#L34`, `docs/architecture/01-v2-gap-analysis.md#L8` (Task `1.0` / `6.3a`, commit `4e526f9`).

- **Supabase free-tier project auto-pause after inactivity**
  - *What it is:* Supabase free-tier projects pause after periods of inactivity, which would halt `pg_cron` and all live queries.
  - *Why deferred:* Needs to be checked/handled (e.g., Pro plan or keep-alive/monitoring decision) before Phase 10 production cutover.
  - *Source:* Free-tier operational constraints (`docs/architecture/03-ai-pipeline-design.md#L7`).

- **Admin UI for job queue health, dead-letter inspection/retry, and AI quota/budget consumption**
  - *What it is:* No admin UI exists to view `paper_processing_jobs` queue health, inspect or retry `dead_letter` jobs, or monitor `ai_quota_daily` / `ai_provider_budget_daily`; all inspection currently requires direct SQL.
  - *Why deferred:* Deferred beyond Phase 7 backend implementation (Phase 9 / admin UI scope).
  - *Source:* `docs/HANDOVER.md#L166`, `docs/architecture/03-ai-pipeline-design.md#L82-L83`.

- **Monitoring & alerting for job failures, dead letters, and daily Gemini budget**
  - *What it is:* No automated alerting exists for elevated job failure rates, `dead_letter` accumulation, or approaching `ai_provider_budget_daily` caps.
  - *Why deferred:* Deferred until operational monitoring/cutover work.
  - *Source:* Phase 7 operational design (`20261201125813`, `20261130182157`).

- **Phase 10 production cutover items (worker URL, Vault secrets, internal `assessment_type_id` audit, Assistant env vars)**
  - *What it is:* At Phase 10 production cutover: update Vault `ai_worker_url` to the production custom domain, provision production Vault `ai_worker_secret` (and remove Preview-only bypass if not needed), set `VISITOR_IP_HASH_SALT` and `AI_GLOBAL_DAILY_TOKEN_BUDGET` in production Vercel env vars, confirm every real production `internal_exams` paper has a non-null `assessment_type_id`, and run the `docs/database-v2/SCHEMA_REVIEW.md` release gate + legacy `osdqszlyyhetdnlargrn` backup/migration/rollback runbook.
  - *Why deferred:* Production `osdqszlyyhetdnlargrn` and Vercel Production remain untouched until Phase 10.
  - *Source:* `docs/HANDOVER.md#L167`, `docs/database-v2/SCHEMA_REVIEW.md#L31-L37`, Task `7.3` & `7.4` reports (`commit 73bd308`).

- **Supabase Vault secret rotation strategy**
  - *What it is:* No rotation cadence or zero-downtime dual-secret procedure has been defined for `ai_worker_secret` or `vercel_protection_bypass` stored in `supabase_vault`.
  - *Why deferred:* Initial Vault setup was only completed in Task `7.3` (`commit 73bd308`); rotation policy has not yet been discussed.
  - *Source:* Task `7.3` Vault integration (`supabase/migrations/20261201144325_ai_worker_cron_trigger_and_schedule.sql`, commit `73bd308`).

- **Phase 8 & Phase 9 performance, caching, and cross-role E2E verification**
  - *What it is:* Phase 8 (reconciling `force-dynamic` routes vs static/revalidation targets, query efficiency, Vercel Preview checks) and Phase 9 (cross-role E2E regression tests across admin upload/publish/override, student discovery, download, and AI) have not started.
  - *Why deferred:* Sequenced after Phase 7 AI pipeline completion.
  - *Source:* `docs/HANDOVER.md#L164-L166` (Task `6.3a`, commit `4e526f9`).

---

## 7. Future Upgrades

- **Semantic / vector search for Assistant evidence retrieval**
  - *What it is:* Upgrade the future `"Ask AI"` Assistant's evidence retrieval from Postgres keyword search to semantic/vector embeddings (`pgvector`).
  - *Why deferred:* Start with Postgres keyword search; revisit only if real usage data shows keyword retrieval is insufficient.
  - *Source:* Phase 7 Assistant design scope.

- **Validate real multi-year utility of local elective subject comparison groups**
  - *What it is:* Task `7.2d` broadened `paper_comparison_groups` to include `offering_local_subject_id` and per-`assessment_type_id` internal exam groups.
  - *Why deferred:* Needs confirmation that real multi-year local-subject papers produce useful historical comparisons once real academic data accumulates.
  - *Source:* `supabase/migrations/20261202094709_broaden_comparison_group_identity.sql` (Task `7.2d`, commit `a4925c7`).

---

## 8. Admin Panel (Phase 8)

- **Resolved in Task 8.3 — Cookie-session bridge & temporary password reset:** `requireApiAdminSession()` now bridges both `Authorization: Bearer <jwt>` and same-origin `HttpOnly` cookie sessions (`cp_admin_access_token` with `verifyCookieCsrf`) across all `/api/admin/*`, `/api/papers/*`, and `/api/upload/*` routes, and `/admin/roles` includes a `super_admin`-only `reset_password` action with forced rotation and `ADMIN_PASSWORD_RESET` audit logging.

- **Optional custom SMTP / Supabase email-invite switch**
  - *What it is:* Tasks `8.2`/`8.3` issue one-time temporary passwords (`must_change_password = true`) for onboarding and resets because no custom SMTP provider is configured.
  - *Why deferred:* Pending founder preference on whether to configure custom SMTP (`inviteUserByEmail`).
  - *Source:* `lib/admin/roles-service.js`, `app/api/admin/auth/change-password/route.js` (Tasks `8.2` / `8.3`).

- **Resolved in Task 8.3b — Academic curriculum structure UI & safe test teardown:** Added `/admin/curriculum` (`academic_programs`, `academic_schemes`, `semesters`, `scheme_subjects`, `institution_course_offerings`, `offering_scheme_adoptions`, `offering_local_subjects`, `assessment_types`) with strict ownership boundaries, read-only `paper_editor` reference views, and `scripts/lib/safe-test-cleanup.mjs` retiring blanket cleanup across legacy test scripts (`test-task-4-1b.mjs` et al.).

- **Automated Chrome visual verification unavailable (`DevToolsActivePort` missing) — Manual founder sign-off pending**
  - *What it is:* Automated interactive Chrome/DevTools visual verification has been unavailable since Task `8.1` (`DevToolsActivePort` missing in headless sandbox). End-to-end HTTP, SSR HTML, CSRF, RBAC, upload/publish, risky-edit gates, AI pipeline/analytics, dashboard, audit log viewer, system health, account controls, and unit tests ran against the Next.js production build across `/admin/{institutions,curriculum,papers,ai,analytics,audit,health,roles,account}`, while visual layout/theme sign-off is performed manually by the founder on Preview.
  - *Why deferred:* Headless browser DevTools socket unavailable since Task `8.1`; visual sign-off handled manually by founder on Vercel Preview.
  - *Source:* Tasks `8.1`–`8.6` verification runs.

- **Resolved in Task 8.4 — Paper upload (single + bulk) & management console:** Built `/admin/papers` (`SinglePaperUploadWizard`, `BulkPaperUploadWizard` sharing `uploadSinglePaperPipeline`, and `PapersListManager`) with server-side hierarchy + `examination_session` year-inclusion enforcement on `/api/upload/intent`, multi-facet search/filtering on `/api/papers/admin/list`, `POST/PATCH /api/papers/eligibility`, `DELETE /api/papers/visibility`, safe unprocessed-only `POST/DELETE /api/papers/delete` (blocking processed papers with `409`), and `/admin/papers/[id]/intelligence` Task `8.5` placeholder.

- **Resolved in Task 8.5 — AI pipeline inspection & analytics console:** Built `/admin/papers/[id]/intelligence` (`PaperIntelligenceViewer`), `/admin/ai` (`AiPipelineDashboard` with queue health, dead-letter review, `super_admin`-only `POST /api/admin/ai/jobs/retry` reusing Phase 7 enqueue RPCs with `AI_JOB_MANUAL_RETRY_ENQUEUED` audit logging, and global token budget), and `/admin/analytics` (`AnalyticsConsole` with `paper_comparison_groups` browser, `group_analytics` + `question_clusters` drill-down, and `super_admin`-only aggregated `ai_quota_daily`/`ai_usage_ledger` usage snapshot), with read-only institution-scoped access for `institution_admin` and `paper_editor`.

- **Resolved in Task 8.6 — Admin dashboard, audit log viewer, system health & my account:** Replaced `/admin` placeholder so every `ADMIN_NAV_ITEMS` route is live with zero "Coming Soon" pages (`Dashboard`, `Institutions`, `Curriculum`, `Papers`, `AI Pipeline`, `Analytics`, `Audit Logs`, `System Health`, `Admins & Roles`, `My Account`), added persistent `AdminShell` environment badge (`DEVELOPMENT` vs `PRODUCTION`/`UNKNOWN`), read-only redacted `/admin/audit` with keyset pagination + `super_admin`-only capped CSV export (`AUDIT_LOGS_EXPORTED`), `public.admin_worker_health()` (`service_role`-only RPC) powering `super_admin`-only `/admin/health`, and `/admin/account` with voluntary password change + multi-device sign-out (`ADMIN_OTHER_SESSIONS_REVOKED`).

- **Legacy upload harness `scripts/test-task-4-1.mjs` housecleaning**
  - *What it is:* Direct Node invocation of `scripts/test-task-4-1.mjs` fails with `ERR_MODULE_NOT_FOUND` for `next/headers` via `lib/papers-storage.js` → `lib/admin/session.js` (introduced when `/api/upload/*` was cookie-bridged in Task `8.3`). Its `/api/upload/*` verification coverage now lives in `scripts/test-task-8-3.mjs` and `scripts/test-task-8-4.mjs`.
  - *Why deferred:* Retire or rewrite `scripts/test-task-4-1.mjs` in a future test-housekeeping cleanup once approved.
  - *Source:* Task `8.5` verification run (`scripts/test-task-4-1.mjs`).

- **Worker throughput & parallel `pg_cron` concurrency (Phase 9/10)**
  - *What it is:* `ai_paper_worker_tick` currently claims 1 job per 5-minute cron tick (`*/5 * * * *`), and `complete_group_analysis_job` clears `needs_recompute = false` unconditionally assuming sequential execution.
  - *Why deferred:* Sufficient for `< 50` pilot papers; scaling beyond pilot requires optimistic concurrency checks and multi-job batching/parallel workers.
  - *Source:* `supabase/migrations/20261201144325_ai_worker_cron_trigger_and_schedule.sql`, Task `8.7`.

- **Side-by-side PDF viewer on `/admin/papers/[id]/intelligence`**
  - *What it is:* Allow admins to view the original PDF alongside extracted `paper_questions` on `/admin/papers/[id]/intelligence`.
  - *Why deferred:* Not needed for initial pilot; parked for post-pilot admin UX polish.
  - *Source:* Task `8.7` founder decision.

- **Extraction-editing UI for `paper_questions`**
  - *What it is:* Allow admins to edit/correct AI-extracted `paper_questions` (marks, text, hierarchy, OR-groups) in the admin panel.
  - *Why deferred:* Parked for post-pilot admin UX polish after reviewing real pilot extraction accuracy.
  - *Source:* Task `8.7` founder decision.

- **Papers list `?published=unpublished` deep-link filter & 15 MiB AI PDF ceiling alignment**
  - *What it is:* `DashboardView.jsx` links stale unpublished drafts to `/admin/papers?published=unpublished`, but `PapersListManager.jsx` does not read `?published=` from URL searchParams yet. Separately, upload accepts up to `50 MiB` (`lib/papers-storage.js`), while `lib/ai/extractor.js` caps AI PDF extraction at `15 MiB` (`MAX_AI_PDF_BYTES`), `40` pages (`MAX_AI_PDF_PAGES`), and `80,000` chars (`MAX_AI_TEXT_CHARS`).
  - *Why deferred:* Documented in `docs/PILOT_ONBOARDING.md` for pilot; align UI filter and upload/AI size warning in a future UI polish task.
  - *Source:* Task `8.7` observations.

- **Institutional copyright & publishing permission sign-off (before public launch)**
  - *What it is:* Confirm what written permission or licensing terms are needed from each university/college before publishing real question papers at scale to the public.
  - *Why deferred:* Legal/founder verification item to settle during/after private pilot before public rollout.
  - *Source:* Task `8.7b` documentation requirement.

- **Extraction prompt tuning from real dry-run JSON outputs**
  - *What it is:* Review real `backups/dryrun/*.json` previews generated via `npm run extract:dryrun` and refine `buildSystemInstruction()` in `lib/ai/extractor.js` for real paper formatting nuances (watermarks, multi-column scans, OR-group phrasing).
  - *Why deferred:* Intentionally paused per founder decision until real dry-run outputs from pilot PDFs are reviewed.
  - *Source:* Task `8.7b` founder decision.

- **Bulk Paper Upload UI (deferred until multi-college expansion)**
  - *What it is:* Bulk upload UI (`BulkPaperUploadWizard.jsx`, single/bulk toggles in `PapersWorkspace.jsx` and `AdminEditWorkspace.jsx`) was removed per founder request so `SinglePaperUploadWizard.jsx` is the sole upload path during initial pilot.
  - *Why deferred:* Deferred until multi-college expansion requires multi-PDF batch uploads.
  - *Reference & reuse:* Original implementation is preserved in Task `8.4` commit `a614c6e` (`app/admin/(panel)/papers/BulkPaperUploadWizard.jsx`); the shared client pipeline `uploadSinglePaperPipeline()` in `app/admin/(panel)/papers/paperUploadClient.js` remains intact and reusable when rebuilt.
  - *Source:* Task `9.2` founder decision.
