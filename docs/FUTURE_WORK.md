# CollegePapers — Future Work & Deferred Items Register

> **Current PRO-2 and PRO-9 status, 2026-12-14.** PRO-2’s five migrations are applied to production and the production ledger and covered schema were reconciled read-only through head `20261213144713`. Earlier development-only and pending-production statements below are historical checkpoints. PRO-9 integration into develop is approved and being prepared. Its production release and Search Console submission remain pending. Domain ownership is already verified. See [Handover](HANDOVER.md) for the current release boundary.

> **Historical infrastructure update (superseded by the 2026-12-14 Handover checkpoint):** V2 is live. A separate development Supabase project, development hostname protection, release workflow, and credential rotation remain in progress. Historical V1 import work is superseded by the founder's V2-only release decision.

> **Maintenance Rule for Future Sessions:**
> This file is the single running register of every task, fix, decision, or follow-up that has been identified but is **not** being implemented in the current phase. **Update (append to) this file — never recreate it — at the end of every future task** whenever that task's report raises an item in its *Open Questions*, *Manual Steps*, or *Recommended Next Task* sections that is not acted on immediately, rather than letting it live only in a chat transcript. Do not editorialize about priority here; prioritization belongs to the founder.

---

## 1. Frontend / UX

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
  - *What it is:* 60 untracked PNG files remain in `docs/baseline/ui/` (`preview-*.png` and `production-{home,institution,paper_list,saved_drawer,modal}-*.png`) in `git status`.
  - *Why deferred:* Deferred to pre-cutover cleanup so the founder can decide whether to commit, `.gitignore`, or remove them.
  - *Source:* `docs/HANDOVER.md` (Task `0.3` / `6.3a`, commit `4e526f9`; re-verified in Task `D.1`).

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

- **Admin manual AI backfill / reprocess endpoint (`completed` or unqueued papers)**
  - *What it is:* Task `8.5` (`12520f0`) shipped `POST /api/admin/ai/jobs/retry` (`super_admin`-only) to manually retry `dead_letter`/`failed` jobs. However, no admin route (e.g., `POST /api/admin/ai/enqueue`) exists yet to backfill unqueued published papers or force-reprocess `completed` papers after `prompt_version` upgrades.
  - *Why deferred:* Publish-time automatic enqueueing (`7.3`) and failed/dead-letter retry (`8.5`) cover immediate operational needs; bulk backfill/re-extraction awaits post-pilot prompt tuning (`8.7b`).
  - *Source:* `docs/architecture/03-ai-pipeline-design.md#L82-L83,L272`, `app/api/admin/ai/jobs/retry/route.js` (Task `7.0` / `7.3` / `8.5`).

- **Gemini `503` high-demand errors (`0` output tokens, `> 0` input tokens) & temporary AI pipeline pause (2026-12-09)**
  - *What happened:* Both published PDFs (`cyber_security_and_cyber_law-cia_1-2026-sem_3-regular-sagemmc.pdf` recorded `8 Dec 2026 at 8:08 PM` and `data structure sem-2 bca 2026.pdf` recorded `9 Dec 2026 at 9:56 PM`) exhausted `3/3` attempts and entered `dead_letter` with `Gemini API error: {"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are...`. On `aistudio.google.com`, requests showed `5xx` errors with input tokens counted and `0` output tokens returned.
  - *Codebase findings:*
    - `GEMINI_AI_MODEL` (`gemini-3.5-flash-lite`) is configured as a single model with no fallback model chain in `lib/ai/extractor.js` (`analyzePaper`) or `lib/ai/assistant.js`.
    - `paper_processing_jobs.max_attempts` defaults to `3` (`supabase/migrations/20261130182157_ai_job_queue_schema_and_rpcs.sql`) with short backoff (`fail_paper_processing_job`), so a multi-minute upstream `503` spike burns input tokens across 3 attempts with `0` output tokens and dead-letters the job.
    - `analyzePaper()` in `lib/ai/extractor.js` passes `responseMimeType: 'application/json'` with no fallback model retry or `503` circuit-breaker delay.
  - *Current pause state (no AI code deleted):* Live Gemini calls and publish-time auto-enqueueing are paused via `isAiPaused()` in `lib/ai/pause-state.js` (active whenever `AI_PROCESSING_ENABLED !== 'true'`). This gates `POST /api/papers/publish` (skips `enqueue_paper_processing_job`), `POST /api/internal/ai/process-jobs` (skips claiming/running `paper_extraction`), `lib/ai/extractor.js` (`analyzePaper`), `POST /api/ai/assistant`, `lib/ai/assistant.js`, and manual `paper_extraction` retries in `lib/admin/ai-analytics-service.js`. Student-facing paper rows display `"AI is coming soon!! Specially built for your college syllabus and papers"` via `components/ExamIntelligenceModal.jsx`.
  - *To resume later:* Evaluate a stable Gemini model and/or fallback model list, add a `5xx`/high-demand circuit breaker or longer backoff before burning `max_attempts`, verify with `npm run extract:dryrun` and AI Studio telemetry, set `AI_PROCESSING_ENABLED=true`, and retry the dead-lettered jobs from `/admin/ai`.
  - *Source:* Admin Dashboard `Needs Attention` screenshot (`2026-12-09`), `lib/ai/pause-state.js`, `lib/ai/extractor.js`, `lib/ai/assistant.js`, `app/api/internal/ai/process-jobs/route.js`, `app/api/papers/publish/route.js`, `app/api/ai/assistant/route.js`, `lib/admin/ai-analytics-service.js`.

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

- **Client-side event buffering & flushing to `POST /api/analytics/events`**
  - *What it is:* Task `9.1` (`9006332`) built the database schema (`analytics_events` weekly `private` partitions, `daily_interaction_rollups`, `daily_search_term_rollups`, `analytics_ingest_rate_limits`), `POST /api/analytics/events`, and Task `9.2` (`909af9d`) added the Dashboard `User Analytics` viewer. However, no student-facing frontend code calls `POST /api/analytics/events` yet (`"No tracking data yet"`).
  - *Why deferred:* Intentional Task `9.1` scope boundary ("schema + rollup, no wiring") until frontend consent UX and DPDP review are finalized.
  - *Source:* `app/api/analytics/events/route.js`, `docs/PROGRESS.md` (Tasks `9.1` / `9.2`).

- **Third-party Vercel telemetry (`@vercel/analytics` + `@vercel/speed-insights`) — Removed pending consent UI**
  - *What it is:* `@vercel/analytics` and `@vercel/speed-insights` (`app/layout.js` + `package.json`, added in commit `5222d8d` without a consent gate) were removed in Task `11.1` because they send visitor data to a third party without a DPDP consent gate.
  - *Why deferred:* Deferred re-add until Phase 9's consent banner (`visitor_consents` / `analytics_granted_at`) is implemented and reviewed.
  - *Source:* `app/layout.js`, `package.json`, commit `5222d8d` (2026-12-06), removed in Task `11.1` (2026-12-07).

- **Consent-collection UI, marketing-lead capture flow, and legal / DPDP Act compliance review**
  - *What it is:* Database tables `visitor_consents` (granular `analytics`, `ai_conversation_processing`, `marketing_third_party` timestamps) and consent-guarded `marketing_leads` (`trg_marketing_leads_consent_guard`) plus `purge_visitor_data()` exist from Task `9.1`, but no frontend consent banner, lead-capture UI/endpoint, user-facing deletion flow, or formal DPDP legal review exists yet.
  - *Why deferred:* Must be completed prior to collecting real user personal data or enabling client analytics/marketing leads in production.
  - *Source:* `supabase/migrations/20261206064739_analytics_consent_marketing_schema.sql` (Task `9.1`, commit `9006332`).

---

## 6. Infrastructure & Ops

- **Current scope.** Harden `architecture/database-v2` and the existing V2 Supabase project using the current V2 data. The founder excluded V1 data from V2. Keep the V1 recovery material. The historical V1 reconciliation entry below applies only if the founder reopens that scope.

- **V1 data reconciliation (SEP-02).** Resolve seven V1 paper paths with no matching object and confirm whether the V1 and V2 CIA I Cyber Security PDFs are distinct versions. The archive application restore, three PDF checks and seven institutional bucket object checks passed locally. See the [rehearsal report](runbooks/v1-migration-rehearsal-report.md).

- **SEP-01 production/development release gate**
  - The V1 Git tag is verified on GitHub and its local bundle and application data were restored in isolation. Remaining release work includes a verified hosted recovery path, V2 migration-ledger reconciliation, and authenticated V2 performance, role and student-path checks. [Cutover runbook](runbooks/production-development-cutover.md).
  - Verify current account entitlements and validate a topology with separate database projects and secret scopes. The legacy production project's access and capacity remain unverified. The Vercel project's observed protection excludes custom domains, so the authenticated generated Preview cannot prove protection for `dev.collegepapers.site`.
  - The feature-flag migration and defaults are verified in V2 staging. The admin controls await hosted verification. Launching a visible Pass Strategy or Assistant student flow is a separate UX change.

- **Decision D6 — Vercel Hobby plan commercial-use terms**
  - *What it is:* Decision D6 (Vercel Hobby plan commercial-use restrictions, referenced in external `backend-requirements.md`) was acknowledged by the founder with no final upgrade/hosting decision yet.
  - *Why deferred:* Development currently runs non-commercially on free-tier Previews; must be decided before the platform generates revenue.
  - *Source:* `docs/HANDOVER.md#L34`, `docs/architecture/01-v2-gap-analysis.md#L8` (Task `1.0` / `6.3a`, commit `4e526f9`).

- **Supabase free-tier project auto-pause after inactivity**
  - *What it is:* Supabase free-tier projects pause after periods of inactivity, which would halt `pg_cron` and all live queries.
  - *Why deferred:* Needs to be checked/handled (e.g., Pro plan or keep-alive/monitoring decision) before Phase 10 production cutover.
  - *Source:* Free-tier operational constraints (`docs/architecture/03-ai-pipeline-design.md#L7`).

- **Monitoring & alerting for job failures, dead letters, and daily Gemini budget**
  - *What it is:* No automated outbound alerting (email/webhook/Slack) exists for elevated job failure rates, `dead_letter` accumulation, or approaching `ai_provider_budget_daily` caps (`Dashboard` / `/admin/health` provide passive UI visibility only).
  - *Why deferred:* Deferred until operational monitoring/cutover work.
  - *Source:* Phase 7 operational design (`20261201125813`, `20261130182157`).

- **Production cutover items (worker URL, Vault secrets, internal `assessment_type_id` audit, Assistant env vars)**
  - *What it is:* At production cutover: update Vault `ai_worker_url` to the production custom domain, provision production Vault `ai_worker_secret` (and remove Preview-only bypass if not needed), set `VISITOR_IP_HASH_SALT` and `AI_GLOBAL_DAILY_TOKEN_BUDGET` in production Vercel env vars, confirm every real production `internal_exams` paper has a non-null `assessment_type_id`, and run the `docs/database-v2/SCHEMA_REVIEW.md` release gate + legacy `osdqszlyyhetdnlargrn` backup/migration/rollback runbook.
  - *Why deferred:* Production `osdqszlyyhetdnlargrn` and Vercel Production remain untouched until production cutover.
  - *Source:* `docs/HANDOVER.md`, `docs/database-v2/SCHEMA_REVIEW.md`, Task `7.3` & `7.4` (`commit 73bd308`).

- **Supabase Vault secret rotation strategy**
  - *What it is:* No rotation cadence or zero-downtime dual-secret procedure has been defined for `ai_worker_secret` or `vercel_protection_bypass` stored in `supabase_vault`.
  - *Why deferred:* Initial Vault setup was only completed in Task `7.3` (`commit 73bd308`); rotation policy has not yet been discussed.
  - *Source:* Task `7.3` Vault integration (`supabase/migrations/20261201144325_ai_worker_cron_trigger_and_schedule.sql`, commit `73bd308`).

- **Cross-role E2E regression suite & live Preview load verification**
  - *What it is:* Caching, region colocation (`bom1`), batched RPCs, and session caching shipped in Tasks `10.1`–`10.3`, while a single unified cross-role E2E regression suite (admin upload/publish/override -> student discovery -> download -> AI) on live Preview has not yet been assembled.
  - *Why deferred:* Individual integration scripts in `tests/integration/` cover component slices; full pre-cutover E2E verification belongs to production cutover readiness.
  - *Source:* `docs/HANDOVER.md` (Tasks `6.3a`, `10.2`, `10.3`).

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

- **Resolved in Task 8.3b — Academic curriculum structure UI & safe test teardown:** Added `/admin/curriculum` (`academic_programs`, `academic_schemes`, `semesters`, `scheme_subjects`, `institution_course_offerings`, `offering_scheme_adoptions`, `offering_local_subjects`, `assessment_types`) with strict ownership boundaries, read-only `paper_editor` reference views, and `scripts/lib/safe-test-cleanup.mjs` retiring blanket cleanup across legacy test scripts (`paper-upload-security-and-audit.mjs` et al.).

- **Automated Chrome visual verification unavailable (`DevToolsActivePort` missing) — Manual founder sign-off pending**
  - *What it is:* Automated interactive Chrome/DevTools visual verification has been unavailable since Task `8.1` (`DevToolsActivePort` missing in headless sandbox). End-to-end HTTP, SSR HTML, CSRF, RBAC, upload/publish, risky-edit gates, AI pipeline/analytics, dashboard, audit log viewer, system health, account controls, and unit tests ran against the Next.js production build across `/admin/{institutions,curriculum,papers,ai,analytics,audit,health,roles,account}`, while visual layout/theme sign-off is performed manually by the founder on Preview.
  - *Why deferred:* Headless browser DevTools socket unavailable since Task `8.1`; visual sign-off handled manually by founder on Vercel Preview.
  - *Source:* Tasks `8.1`–`8.6` verification runs.

- **Resolved in Task 8.4 — Paper upload (single + bulk) & management console:** Built `/admin/papers` (`SinglePaperUploadWizard`, `BulkPaperUploadWizard` sharing `uploadSinglePaperPipeline`, and `PapersListManager`) with server-side hierarchy + `examination_session` year-inclusion enforcement on `/api/upload/intent`, multi-facet search/filtering on `/api/papers/admin/list`, `POST/PATCH /api/papers/eligibility`, `DELETE /api/papers/visibility`, safe unprocessed-only `POST/DELETE /api/papers/delete` (blocking processed papers with `409`), and `/admin/papers/[id]/intelligence` Task `8.5` placeholder.

- **Resolved in Task 8.5 — AI pipeline inspection & analytics console:** Built `/admin/papers/[id]/intelligence` (`PaperIntelligenceViewer`), `/admin/ai` (`AiPipelineDashboard` with queue health, dead-letter review, `super_admin`-only `POST /api/admin/ai/jobs/retry` reusing Phase 7 enqueue RPCs with `AI_JOB_MANUAL_RETRY_ENQUEUED` audit logging, and global token budget), and `/admin/analytics` (`AnalyticsConsole` with `paper_comparison_groups` browser, `group_analytics` + `question_clusters` drill-down, and `super_admin`-only aggregated `ai_quota_daily`/`ai_usage_ledger` usage snapshot), with read-only institution-scoped access for `institution_admin` and `paper_editor`.

- **Resolved in Task 8.6 — Admin dashboard, audit log viewer, system health & my account:** Replaced `/admin` placeholder so every `ADMIN_NAV_ITEMS` route is live with zero "Coming Soon" pages (`Dashboard`, `Institutions`, `Curriculum`, `Papers`, `AI Pipeline`, `Analytics`, `Audit Logs`, `System Health`, `Admins & Roles`, `My Account`), added persistent `AdminShell` environment badge (`DEVELOPMENT` vs `PRODUCTION`/`UNKNOWN`), read-only redacted `/admin/audit` with keyset pagination + `super_admin`-only capped CSV export (`AUDIT_LOGS_EXPORTED`), `public.admin_worker_health()` (`service_role`-only RPC) powering `super_admin`-only `/admin/health`, and `/admin/account` with voluntary password change + multi-device sign-out (`ADMIN_OTHER_SESSIONS_REVOKED`).

- **Retired legacy upload harness historical record**
  - *What it was:* The retired harness had a plain-Node `next/headers` import failure and an out-of-scope real-data snapshot. Its upload verification coverage lives in `tests/integration/paper-upload-security-and-audit.mjs`, `tests/integration/admin-cookie-sessions-and-institution-management.mjs`, and `tests/integration/paper-upload-and-management-console.mjs`.
  - *Source:* Task `8.5` verification run, Task `D.1` audit, and `docs/runbooks/testing-and-real-data-safety.md` §4.

- **Staging verification of seven legacy test scripts**
  - *What it is:* Task `11.2a` repairs the snapshot scope and preflight ordering in seven excluded legacy scripts. Verify their integration behavior and teardown on dev staging before considering them for `npm run test:all`. The two Task `6.1` scripts also require their Playwright environment.
  - *Why deferred:* Task `11.2a` is limited to offline verification, with real pilot data present in dev.
  - *Source:* `docs/runbooks/testing-and-real-data-safety.md` §4.

- **Task `11.3` control review follow-ups**
  - *Original Task 11.4 remediation:* The source changes address the identified cache composition and quota settlement paths and omit unscoped group analytics from student AI responses. SEP-03 verified the V2 staging migration's grants and consent trigger. Live application behavior, revocation policy and observed timing, provenance-aware group analytics, actual provider cost and output, and concurrent quota behavior remain open.
  - *Admin session expiry:* Cookie hits no longer seed a fresh in-memory entry. The acceptable revocation window and live timing remain open. (`lib/admin/session.js`, `lib/admin/session-cache.js`)
  - *Assistant evidence visibility:* Unscoped group summaries and clusters are withheld from student endpoints pending provenance-aware reconstruction. Peer excerpts remain subject to eligibility filtering. (`lib/ai/assistant.js`, `lib/ai/historian.js`)
  - *Assistant quota settlement:* Completion and refund paths check the reconciliation result. Recovery of an unconfirmed settlement and live concurrent behavior remain open. (`lib/ai/assistant.js`)
  - *Verification still open:* Hosted cache freshness and PDF resource limits, actual provider spend and output behavior, and concurrent quota accounting remain unverified. Task `11.4` added PDF metadata cleanup. Upload and AI extraction still apply different size limits.
  - *Source:* Task `11.3` read-only review of `d853bd980dbbc867ce7d251b7727d1409471067b`. Three targeted offline checks passed. The review did not make application or hosted changes.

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

---

## 9. Resolved Items (Historical Record)

- **Resolved in Task `8.5` (`12520f0`, 2026-12-03) — Admin UI for AI queue health, dead-letter retry, and comparison analytics:** Built `/admin/ai`, `/admin/analytics`, `/admin/papers/[id]/intelligence`, and `super_admin`-only `POST /api/admin/ai/jobs/retry` with `AI_JOB_MANUAL_RETRY_ENQUEUED` audit logging and institution-scoped read views for `institution_admin` / `paper_editor`.
- **Resolved in Task `8.9` (`7dbdcda`, 2026-12-05) — Multi-step student funnel layout parity:** Restored the 3-step student drill-down parity (`CourseSelector.jsx`, `SemesterSelector.jsx`, `SubjectSelector.jsx`) across `/institutions/[institution]`, `/[offering]`, and `/[semester]`, replacing the temporary combined-list layout noted in Tasks `6.1`/`6.3a`.
- **Resolved in Tasks `9.1` & `9.2` (`9006332`, `909af9d`, 2026-12-06) — Analytics, consent, leads & retention schema + Dashboard viewer:** Built `private.analytics_events_p_*` weekly partitions, `POST /api/analytics/events` with `120`/min rate limiting and 2-layer PII scrubbing, `daily_interaction_rollups` + `daily_search_term_rollups` (`< 3` visitor `'other'` suppression), `pg_cron` daily IST rollup + retention sweep reading `app_settings.retention_days` (`21` days default, `14`-day safety floor), `visitor_consents`, consent-guarded `marketing_leads`, `user_profiles`, `purge_visitor_data()`, and the read-only Dashboard `User Analytics` subsection. *(Remaining frontend consent/event-emission wiring stays in §5 above.)*
- **Resolved in Tasks `10.1`–`10.3` (`9672063`, `88a7c9a`, `4134b05`, `a162e00`, 2026-12-06) — Performance, region colocation & caching:** Pinned `vercel.json` to `bom1`, added `filter_visible_papers_for_institution` & `admin_curriculum_dependency_counts` SQL RPCs (`20261206122433`), added `React.cache` narrowed catalogue loaders, fixed `>1000`-row `student_category` filtering via `!inner` join, added `15s` HMAC admin session caching (`cp_admin_session_cache` + Node LRU), enabled `60s` ISR + `revalidatePath` on student catalogue routes, added client-side exam-type/year filtering, skeletons, and lazy `@google/genai`/`unpdf` imports. *(See `docs/architecture/04-caching-and-performance.md`.)*


### Infrastructure checkpoint — 2026-12-12

Production PR7/main da9eede and protected independent development are verified. The only approved migration is recorded; AI remains paused. The old modern secret19303f8b was deleted, and subsequent credential-matched gateway401s plus two old Preview503/no-signed-URL probes resolve the earlier rejection STOP. Three-round actual authorization controls and live/recovery7PDF/data checks pass. Exact enforcement delay/internal cause is unknown; standalone raw-old replay was unavailable, so immutable direct callers and provider fingerprint correlation were used. No ongoing ineffective revocation observed and no support message submitted.

Remaining limits: historical public client configuration/cached HTML is not erased by key retirement; complete deployment-artifact retirement was not performed. Managed-service/ownership/ACL recovery remains outside the local rehearsal. No branches/builds, unrelated credentials, JWT keys or legacy resources were changed. Retain tested recovery93q; its one-time override was cleared after verified rotation so future approved releases select the current healthy production build. Baseline head20261211160142 is integrated through the gated recording closeout PR and develop synchronized; this metadata-only integration does not redeploy production. The infrastructure milestone closes after those integration checks pass. Current evidence and exact scope are in HANDOVER.md/PROGRESS.md and the private revocation-investigation summary.


Nonblocking infrastructure follow-up is limited to full managed-service disaster-recovery rehearsal, representative performance/load measurement and existing advisor evaluation, and conservative historical branch/build retirement after preservation/dependency review. Useful fixture code/complete bundles are preserved; old-collegepapers and paused legacy remain by explicit direction. Historical public configuration/cached HTML is not a private-key privilege leak after verified rejection. These are documented limits/maintenance, not a reason to replay migrations or restart the completed production/development setup.


## PRO-1 founder proposals

- **Resolved 2026-12-13:** The founder confirmed Om Sahu as copyright holder, an all-rights-reserved license, proprietary ownership, and no open-source licensing for now.
- Review app metadata, privacy and terms pages, not-found and error pages, favicon, robots and sitemap as a separate UI task.
- Review Dependabot and whether a separate fast pull-request lint/build job adds value; the existing fixture already runs both checks.


## PRO-2 advisor checkpoint — 2026-12-13

PRO-2: the first four migrations passed independent development role, partition/rollup, cron, trigger, advisor, ledger and integration checks. Reviewer found an unnecessary exclusive lock on existing analytics leaves; a fifth guarded forward migration is on development with independent rollback-scoped Tester PASS and Reviewer SHIP on 2026-12-14. Review production-specific drift, lock impact and exact SQL before any approved release. Defer pg_net relocation and retain the founder-managed leaked-password setting. See [advisor runbook](runbooks/database-advisor-pro2.md).

### PRO-2 verification prerequisite — 2026-12-13

The local development-only environment inputs remain in an ignored private `.env`. Prior independent Tester used legitimate signed development Auth claims and completed the original PRO-2 development checks; the fifth migration passed the independent existing-leaf lock, new-leaf RLS/rollup, hosted ledger and fingerprint tests and follow-up review. Two unsafe retention scripts remain replaced by founder-approved rollback-scoped probes. The fixed-value budget row was verified in a rollback-only probe, while its application KPI case remains unverified; the committed-worker green/red/green app transition is also unverified. No production apply is authorized. See the PRO-2 runbook and archived handoffs; do not repeat applied development migrations or delete audit logs.

## PRO-9 candidate follow-up

The local PRO-9 candidate addresses metadata, robots and sitemap from the PRO-1 proposal. Privacy, terms, error pages and favicon remain separate. Review public catalogue pagination and sitemap partitioning as the catalogue grows. The existing catalogue loader can suppress subject-query errors, which can make sitemap discovery incomplete during an upstream failure. See [Search Console setup](runbooks/search-console.md).
