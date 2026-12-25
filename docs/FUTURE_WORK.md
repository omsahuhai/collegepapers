# CollegePapers future work

## PRSU academic schemes

The [Development release](HANDOVER.md) is ready for founder testing. Review the [catalogue manifest](prsu/catalogue-manifest.md) for the disputed 2020 BCom start, college adoption dates and outstanding syllabus evidence. The [implementation plan](architecture/06-prsu-academic-schemes-implementation-plan.md) requires separate Production approval. Keep the Development schema baseline current before the next deployment.

## Main/ATKT archive release boundary

See the [implementation plan](architecture/05-main-atkt-implementation-plan.md). The feature branch implements explicit Main/ATKT paper variants, grouped archive, independent exam/year filters and category-independent academic visibility. Development expand migration and its verified eight-paper backfill have been applied. Production code/SQL, final non-null enforcement when writers are migrated, and removal of legacy schema/compatibility writer must follow the approved production and recovery gates. Finalized-paper variant correction is a separate scoped decision; historical analytics data is preserved. Broad analytics instrumentation and AI comparison changes remain deferred.


Use this register for open and deferred work. Record resolutions and evidence in [Progress](PROGRESS.md). [Handover](HANDOVER.md) records the current release and environment. The [superseded register](https://github.com/omsahuhai/collegepapers/blob/997b0559e56c9c807573c75168f57b1c641dfebe/docs/FUTURE_WORK.md) preserves completed items and earlier checkpoints.

## PRO-10 and remaining search work

- **PRO-10 programmatic SEO (`pro-10-programmatic-seo`, `pro-10-ui-parity`, released on `origin/main` `add4dd4` via PR `#16`).** The 6-route academic funnel (`/`, `/institutions/[institution]/colleges`, `/institutions/[institution]`, `/institutions/[institution]/[offering]`, `/institutions/[institution]/[offering]/[semester]`, `/institutions/[institution]/[offering]/[semester]/[subject]`) is live in production with DB-driven metadata/location/aliases, `regular` + `private` eligibility parity (deduplicated by paper ID), non-university `/colleges` 404 & orphaned `affiliated_college` sitemap parity, ancestor `noindex` parity, `CollectionPage`/`ItemList` JSON-LD, bounded pagination (`100,000` cap alignment), explicit error propagation, batched & narrowed discovery, safe 60s `unstable_cache` + targeted `revalidatePublicCatalogue()` invalidation, and automatic `<sitemapindex>` partitioning (`/sitemap.xml` and `/sitemap/[segment]`).
- **Immediate SEO follow-up: individual public paper pages.** Introduce a stable `/papers/[id]` URL keyed by the immutable paper UUID. Resolve one canonical page per published, eligible paper using its verified conducting institution, academic scheme, course, semester, subject, examination session and assessment metadata. University-issued common papers keep their university identity when discovered through multiple affiliated college archives. College-specific internal exams keep their conducting college identity. Use the existing visibility checks for category and download context, including local subjects and shared regular/private papers. Keep private-only papers outside the indexable paper sitemap until their indexing policy is reviewed. A canonical page must return 404 for missing, unpublished or ineligible papers and fail closed on lookup errors. Render useful paper details with a preview/download action using the existing secure download path. Add one canonical URL per eligible paper to the sitemap, and link eligible archive rows to that URL. Preserve `/p/[token]` share behavior, query variants, WhatsApp metadata and preview/development isolation. Test duplicate university papers, college-internal isolation, private-only and unpublished records, and stable canonical identity across changes to affiliations. This needs a deterministic visibility/context resolver and integration tests before release. Year-specific and cross-institution hubs remain deferred.
- **Search Console follow-up.** The Domain property is verified and PRO-10 is live. The December 18 SEO hotfix was released and verified. Inspect the priority URLs and submit or recheck the sitemap. Field Core Web Vitals, Google-selected canonicals and actual indexing remain unverified. [Search runbook](runbooks/search-console.md).
- **Catalogue scale.** PRO-10 replaces PRO-9's sequential sitemap traversal and unpaginated queries with bounded 1,000-row `Range` pagination (`lib/data/pagination.js`, aligned `100,000`-row / `MAX_TOTAL_SITEMAP_LOCATIONS` cap), 500-UUID chunked RPC batching (`lib/seo/discovery.js`), narrowed `academic_scheme_id`/`semester_id` paper queries, 60s `unstable_cache` + `revalidatePublicCatalogue()` invalidation (`lib/cache/public-cache.js`), host-keyed bounded sitemap caching (`lib/seo/sitemap.js`), explicit error propagation in `lib/data/catalogue.js`, and automatic `<sitemapindex>` partitioning above 45,000 URLs or 45 MiB. Hosted database latency and live Search Console crawl telemetry remain to be measured after deployment.
- **Remaining PRO-1 proposals.** Favicons/manifest and `/about` (mission, unofficial/legal notice, privacy/data practices, copyright contact) were added in `BRAND-v1`. Standalone terms/custom error pages and optional Dependabot/CI workflow improvements remain separate decisions.
- **Remaining PRO-2 follow-ups.** Keep leaked-password protection founder-managed and defer unmeasured FK/index work and any `pg_net` relocation. The fixed-value application budget KPI and committed-worker green/red/green application scenarios remain unverified. [PRO-2 evidence](runbooks/database-advisor-pro2.md).

## 1. Frontend / UX

- **University campus card wording**
  - *What it is:* `app/institutions/[institution]/colleges/page.js` synthesizes a `"<University Name> (Teaching Departments / Campus)"` `SelectionCard` for direct on-campus university offerings.
  - *Why deferred:* Visual parity was inspected in Task `6.1c`, but final copy and placement await founder sign-off.
  - *Source:* Task `6.1b` / `6.1c`, commit `3b767db` / `c22fd81`.

- **`Category` filter dropdown in `PapersFilterBar.jsx`**
  - *What it is:* Added a third selector (`Category`: `regular` / `private`) alongside `Exam Type` and `PYQ Year` per Decision D5, which slightly increases mobile filter card height.
  - *Why deferred:* Pending founder visual sign-off.
  - *Source:* `components/PapersFilterBar.jsx` (Task `6.2`, commit `b8c122a`).

- **`"Unavailable"` state pill and disabled actions in `SavedPapersDrawer.jsx`**
  - *What it is:* Unresolvable legacy bookmarks render at `0.6` opacity with an `"Unavailable"` pill badge, hidden preview/share buttons, and a disabled `Download` state.
  - *Why deferred:* Pending founder visual sign-off and Preview UI review.
  - *Source:* `components/SavedPapersDrawer.jsx` (Task `6.3`, commit `f981332`).

- **Legacy `/institutes/...` deep redirect fidelity**
  - *What it is:* `app/institutes/[university]/[[...slug]]/page.js` currently redirects all `/institutes/[university]/...` URLs to `/institutions/[university]`, dropping deeper legacy course/semester/subject path segments.
  - *Why deferred:* Needs a founder decision on whether deep legacy bookmark/search URLs require full segment mapping.
  - *Source:* `app/institutes/[university]/[[...slug]]/page.js` (Task `6.3a`, commit `4e526f9`).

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
  - *Source:* `supabase/migrations/20261127072425_harden_baseline_invariants.sql` (Task `1.4` / `6.3a`, commit `4e526f9`).

- **`student_category` (`regular` / `private`) is self-declared, not enrollment-verified**
  - *What it is:* `student_category` is read from unauthenticated visitor input (`?category=` / `PapersFilterBar.jsx`). The backend blocks `private` selections from viewing `internal_exams`, but does not verify against university enrollment rosters that a visitor selecting `regular` is actually enrolled as a regular student.
  - *Why deferred:* Intentional behavior under Decision D5 (no mandatory student login).
  - *Source:* (ADR-05 / Task `1.1`, commit `4e526f9`).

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

- **Student accounts and authentication deferred**
  - *What it is:* No student login/signup flow or accounts table exists yet. `visitor_identities.linked_account_id` (`supabase/migrations/20261201125813_visitor_identity_ai_quota_ledger.sql#L35`) is a nullable UUID column with no foreign key yet, and `public.bookmarks` account sync (Decision D2 Stage 2) has RLS policies but no auth/UI wiring.
  - *Why deferred:* Schema was prepared in Tasks `1.2` / `3.1` / `7.1c` while keeping Phase 6–7 visitor flows login-free.
  - *Source:* `supabase/migrations/20261201125813_visitor_identity_ai_quota_ledger.sql#L34-L35` (Task `7.1c`, commit `eeef5d0`).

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

- **Current scope.** Maintain the live V2 deployment from the current development line. Retain V1 recovery material. V1 reconciliation only applies if the founder reopens that scope.

- **V1 data reconciliation (SEP-02).** Resolve seven V1 paper paths with no matching object and confirm whether the V1 and V2 CIA I Cyber Security PDFs are distinct versions. The archive application restore, three PDF checks and seven institutional bucket object checks passed locally. See the [rehearsal report](runbooks/v1-migration-rehearsal-report.md).

- **Complete managed-service recovery rehearsal.** The cutover, verified hosted recovery code, exact ledger reconciliation and independent protected Development are complete. Remaining recovery work includes managed Auth and Storage, ownership/ACL, and scheduler/Vault recovery beyond the local archive rehearsal. Keep historical deploys and backups until replacement verification and approval. [Release and recovery](runbooks/production-development-cutover.md).

- **Decision D6 — Vercel Hobby plan commercial-use terms**
  - *What it is:* Decision D6 (Vercel Hobby plan commercial-use restrictions, referenced in external `backend-requirements.md`) was acknowledged by the founder with no final upgrade/hosting decision yet.
  - *Why deferred:* Development currently runs non-commercially on free-tier Previews; must be decided before the platform generates revenue.
  - *Source:* `docs/architecture/01-v2-gap-analysis.md#L8` (Task `1.0` / `6.3a`, commit `4e526f9`).

- **Supabase inactivity monitoring.** Assess free-tier inactivity and operational monitoring before changing account or retention policy. Both active projects were healthy at handover. New costs or account changes require founder approval.

- **Monitoring & alerting for job failures, dead letters, and daily Gemini budget**
  - *What it is:* No automated outbound alerting (email/webhook/Slack) exists for elevated job failure rates, `dead_letter` accumulation, or approaching `ai_provider_budget_daily` caps (`Dashboard` / `/admin/health` provide passive UI visibility only).
  - *Why deferred:* Deferred until operational monitoring/cutover work.
  - *Source:* Phase 7 operational design (`20261201125813`, `20261130182157`).

- **Prerequisites for a separately approved AI re-enable.** Verify worker/Vault and provider bindings, quota and IP-salt requirements, the internal-assessment integrity rule, and current provider limits using the active V2 topology. AI remains paused, so these are dormant prerequisites.

- **Supabase Vault secret rotation strategy**
  - *What it is:* No rotation cadence or zero-downtime dual-secret procedure has been defined for `ai_worker_secret` or `vercel_protection_bypass` stored in `supabase_vault`.
  - *Why deferred:* Initial Vault setup was only completed in Task `7.3` (`commit 73bd308`); rotation policy has not yet been discussed.
  - *Source:* Task `7.3` Vault integration (`supabase/migrations/20261201144325_ai_worker_cron_trigger_and_schedule.sql`, commit `73bd308`).

- **Cross-role E2E regression suite & live Preview load verification**
  - *What it is:* Caching, region colocation (`bom1`), batched RPCs, and session caching shipped in Tasks `10.1`–`10.3`, while a single unified cross-role E2E regression suite (admin upload/publish/override -> student discovery -> download -> AI) on live Preview has not yet been assembled.
  - *Why deferred:* Individual integration scripts in `tests/integration/` cover component slices; representative cross-role and load verification remains a follow-up. Existing isolated upload/download, role, Preview and release smoke tests passed.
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

- **ADMIN-UX-01 local verification.** The independent fixture and browser retests passed, including screenshots, viewport-width checks and one upload intent for rapid submissions. Late identical-PDF conflicts still require manual review of the existing draft. Hosted Preview verification and release require separate approval.


- **Optional custom SMTP / Supabase email-invite switch**
  - *What it is:* Tasks `8.2`/`8.3` issue one-time temporary passwords (`must_change_password = true`) for onboarding and resets because no custom SMTP provider is configured.
  - *Why deferred:* Pending founder preference on whether to configure custom SMTP (`inviteUserByEmail`).
  - *Source:* `lib/admin/roles-service.js`, `app/api/admin/auth/change-password/route.js` (Tasks `8.2` / `8.3`).

- **Outstanding admin visual sign-off**
  - *What it is:* Automated interactive Chrome/DevTools visual verification has been unavailable since Task `8.1` (`DevToolsActivePort` missing in headless sandbox). End-to-end HTTP, SSR HTML, CSRF, RBAC, upload/publish, risky-edit gates, AI pipeline/analytics, dashboard, audit log viewer, system health, account controls, and unit tests ran against the Next.js production build across `/admin/{institutions,curriculum,papers,ai,analytics,audit,health,roles,account}`, while visual layout/theme sign-off is performed manually by the founder on Preview.
  - *Why deferred:* Headless browser DevTools socket unavailable since Task `8.1`; visual sign-off handled manually by founder on Vercel Preview.
  - *Source:* Tasks `8.1`–`8.6` verification runs.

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

- **Institutional copyright and publishing permissions before expansion**
  - *What it is:* Confirm what written permission or licensing terms are needed from each university/college before publishing real question papers at scale to the public.
  - *Why deferred:* Legal/founder verification item to settle before expanding publication.
  - *Source:* Task `8.7b` documentation requirement.

- **Extraction prompt tuning from real dry-run JSON outputs**
  - *What it is:* Review real `backups/dryrun/*.json` previews generated via `npm run extract:dryrun` and refine `buildSystemInstruction()` in `lib/ai/extractor.js` for real paper formatting nuances (watermarks, multi-column scans, OR-group phrasing).
  - *Why deferred:* Intentionally paused per founder decision until real dry-run outputs from pilot PDFs are reviewed.
  - *Source:* Task `8.7b` founder decision.

- **Branded PDF replacements.** The bulk uploader flags matching examination details for review. A dedicated replacement workflow must still preserve the existing paper ID, publishing state and audit history.

---
