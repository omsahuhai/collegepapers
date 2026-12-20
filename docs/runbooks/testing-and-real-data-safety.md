> Current safety boundary (2026-12-20): the hosted development project now contains copied production data. Treat it as protected and run mutation tests only against verified disposable local fixtures. Older synthetic-only descriptions below are historical.

# Testing & Real-Data Staging Safety Runbook

> **Current safety boundary:** `inwwoxirmmmhtjpdeflm` is live production. Both it and legacy `osdqszlyyhetdnlargrn` are forbidden to mutating tests. Set `COLLEGEPAPERS_DEV_SUPABASE_REF` to the distinct verified development project before hosted tests. The disposable CI fixture accepts only loopback in its temporary checkout. Main/ATKT migration tests must cover explicit scalar variants, same/different-variant duplicates, atomic cross-variant checksum races, ATKT-only visibility, legacy link parity and exact cleanup. Hosted Development contains eight copied real papers and pre-existing AI jobs; production has real student content. Use read-only inventory and signed-download checks after releases.

**SEP-03 local compatibility update:** The checked-in runtime uses Next.js
16.5.1 and React 19.3.1. Next.js requires Node.js 20.9 or later. Run
`npm run lint` through ESLint 9 with `eslint.config.mjs`. The
`react-hooks/set-state-in-effect` rule is disabled only for six existing
components whose effects synchronize UI state, and
`react-hooks/immutability` is disabled only for the retrying bookmark
loader. These scoped exceptions preserve existing behavior during the
framework upgrade. Offline tests do not establish hosted compatibility.
ESLint 9.39.5 is no longer supported upstream. A local ESLint 10.16.0 trial
passed lint but produced incompatible peer declarations from
`eslint-plugin-import`, `eslint-plugin-jsx-a11y`, and `eslint-plugin-react`.
Reassess the lint-tool upgrade when those dependencies support it.

**SEP-01:** Feature flag integration checks must cover browser-role denial,
fresh super-admin authorization, concurrent role changes, atomic audit writes,
failure-closed student routes, and the existing AI pause. Exercise SQL with
synthetic data in a disposable isolated environment before any hosted
migration. SEP-03 applied and verified the flags in V2 staging. Hosted
application and multi-session behavior still need integration verification.
Verify legacy bookmarks remain retryable after a disabled flag, transport
failure, unreadable settings, or transient database error. Exercise concurrent
localStorage changes during migration, and confirm a typed unavailable-paper
404 or an invalid legacy ID can be marked permanently unavailable.

> **Purpose:** Operator guide for disposable integration fixtures and explicitly scoped hosted tests against independent development `ezbssbftfoxedcgshpjn`. Production `inwwoxirmmmhtjpdeflm` and retained legacy `osdqszlyyhetdnlargrn` are never mutating test targets.
> **Verified Against:** `.agents/Standard Preamble.md`, `.agents/Standard Report.md`, `package.json`, `scripts/assert-dev-env.mjs`, `scripts/check-dev-cleanliness.mjs`, `scripts/lib/real-data-guards.mjs`, `scripts/lib/safe-test-cleanup.mjs`, `scripts/seed-synthetic-volume.mjs`, and `scripts/test-*.mjs`.

---

## 1. Staging Rules & Mandatory Preflight

Development Supabase `ezbssbftfoxedcgshpjn` holds only synthetic data, including a persistent TEST_ demo and owner admin. Production `inwwoxirmmmhtjpdeflm` holds the real papers. Never copy those records into development. Preserve the persistent demo with exact-ID cleanup:

1. **Always verify target environment first:**
   ```bash
   npm run check:env
   ```
   Confirms `NEXT_PUBLIC_SUPABASE_URL` matches explicit `COLLEGEPAPERS_DEV_SUPABASE_REF=ezbssbftfoxedcgshpjn` and rejects production `inwwoxirmmmhtjpdeflm`, legacy `osdqszlyyhetdnlargrn`, unknown or conflicting refs (`scripts/assert-dev-env.mjs`).
2. **Never run global zero-row assertions or blanket deletes:** Never delete `WHERE true`, truncate tables, reset the DB, or clean up non-`TEST_` records.
3. **Never run integration/worker tests while real AI jobs are in flight:** `assertSafeToRunTests(client)` (`scripts/lib/real-data-guards.mjs#L415-L472`) inspects `paper_processing_jobs` where `status IN ('pending', 'processing')` and **aborts** if any non-`TEST_` job is active, preventing test workers from accidentally consuming or interfering with real pilot jobs.
4. **Rule #13 — `public.audit_logs` is permanently append-only:**
   - Triggers `trg_audit_logs_no_update_delete` and `trg_audit_logs_no_truncate` reject all `UPDATE`, `DELETE`, and `TRUNCATE` statements.
   - `TEST_`-generated rows in `audit_logs` are permanent proof of the append-only audit trail and **must never** be deleted (never disable triggers or alter `session_replication_role`).

---

## 2. Synthetic Data Prefix & Guard Architecture

### Naming Conventions (`scripts/lib/safe-test-cleanup.mjs#L3-L31`)
Every test fixture must satisfy one of the strict ownership patterns enforced by `isTestNamedRecord()`, `isTestEmail()`, and `isTestStoragePath()`:
- **Entity names / filenames (`TEST_NAME_REGEX`):** `/^(TEST_|test[_-])/` (e.g. `TEST_Uni_...`, `TEST_paper.pdf`)
- **Slug codes (`TEST_CODE_REGEX`):** `/^test[-_]/i` (e.g. `test-uni-...`, `test-prog-...`)
- **Auth emails (`TEST_EMAIL_REGEX`):** `/^(test[_-]|probe_auth_)/i` (default prefixes swept: `test_admin_`, `test_user_`, `probe_auth_`)
- **Storage paths (`TEST_STORAGE_REGEX`):** `/^(incoming\/test[-_]|question-papers\/test[-_]|test[-_]papers\/)/i` (plus `incoming/` paths owned by verified `TEST_` papers or explicit unfinalized test uploads)
- **Institution logo paths (`isTestLogoObjectPath`):** `/^test[-_]/i` (matching `<institution.code>/<uuid>.<ext>` in `institution-logos` or `logo_url` owned by verified `TEST_` institutions)

### Runtime Snapshot & Cleanup Helpers
1. **`scripts/lib/real-data-guards.mjs`:**
   - `assertSafeToRunTests(client)`: Verifies the actual client URL against explicit dev ref `ezbssbftfoxedcgshpjn` and ensures 0 real (`non-TEST_`) `paper_processing_jobs` are `pending` or `processing`.
   - `captureRealDataSnapshot(client)` & `assertRealDataUnchanged(client, beforeSnapshot, label)`: Snapshots SHA-256 content hashes (ignoring volatile timestamp columns like `updated_at`, `created_at`, `lease_expires_at`, `last_computed_at`, `computed_at`, `started_at`, `finished_at`, `processed_at`) across **19 tables** (`SNAPSHOT_TABLES`) + **Storage `papers` and `institution-logos` buckets**, partitioned by `partitionRealVsTestDataset()` so only non-`TEST_` rows and objects are compared. Any mutation to real data throws `[REAL-DATA INTEGRITY FAILURE]`.
   - Note: `SNAPSHOT_TABLES` covers the 19 core catalogue, paper, AI, and comparison tables; Phase 9 analytics/consent/settings tables and `admin_roles`/`profiles`/`bookmarks` are not in `SNAPSHOT_TABLES` (`check-dev-cleanliness.mjs` checks `examination_categories = 2`, `audit_logs` trigger integrity, `institution-logos`, and `TEST_` auth users separately).
2. **`scripts/lib/safe-test-cleanup.mjs`:**
   - `cleanupVerifiedTestFixtures(client, options)` resolves candidate `TEST_` records, passes them through `assertSafeDeleteManifest()` (which throws `[SAFE CLEANUP ABORTED]` on any non-`TEST_` target, real `institution-logos` path, or either protected production/legacy URL), and deletes in strict reverse FK order (removing verified `TEST_` `papers` and `institution-logos` objects while leaving `audit_logs` untouched).

---

## 3. Running Tests & Operational Scripts

### 0. Historical broad suites — disposable targets only
Do not run `npm run test:all`, `npm run test:integration` or the zero-fixture cleanliness check against persistent hosted development: its zero-TEST_ cleanliness assumption conflicts with the intentional demo, and older teardown can discover unrelated fixtures. Routine automation uses `.github/scripts/v2-ci-fixture.sh` in an ephemeral checkout with strictly verified loopback Supabase. The historical suite below is retained as coverage inventory and stops on the first failure (`&&` chain; requires `npm run build` up to date):
1. **Preflight guards:** `npm run check:env` (asserts the explicitly configured safe development ref) → `npm run check:clean` (asserts 0 leftover `TEST_` rows/users/objects and `audit_logs` trigger intact).
2. **Offline unit tests:** `npm run test:unit` (`node --test tests/unit/*.test.mjs`).
3. **Safe DB / Next.js E2E scripts (14 suites, in order):**
   - `node tests/integration/public-catalogue-and-student-paper-list.mjs`
   - `node tests/integration/local-subject-and-student-category.mjs`
   - `node --env-file=.env tests/integration/paper-publication-ai-queue-wiring.mjs`
   - `node --conditions=react-server --env-file=.env tests/integration/admin-authentication-and-panel-shell.mjs`
   - `node --conditions=react-server --env-file=.env tests/integration/admin-and-role-management.mjs`
   - `node --conditions=react-server --env-file=.env tests/integration/admin-cookie-sessions-and-institution-management.mjs`
   - `node --conditions=react-server --env-file=.env tests/integration/academic-curriculum-management.mjs`
   - `node --conditions=react-server --env-file=.env tests/integration/paper-upload-and-management-console.mjs`
   - `node --conditions=react-server --env-file=.env tests/integration/ai-pipeline-and-analytics-console.mjs`
   - `node --env-file=.env tests/integration/institution-paper-visibility-and-student-funnel.mjs`
   - `node --env-file=.env tests/integration/curriculum-dependencies-and-safe-deletion.mjs`
   - `node --env-file=.env tests/integration/analytics-privacy-ingestion-and-rate-limits.mjs`
   - `node --env-file=.env tests/integration/admin-user-analytics-and-retention-settings.mjs`
   - `node --env-file=.env tests/integration/catalogue-rendering-and-cache-invalidation.mjs`
4. **Post-suite cleanliness guard:** `npm run check:clean`.

PRO-9 SEO uses a separate synthetic fetch fixture and HTTP harness. See the [test suite map](test-suite-map.md) for its exact runner. This suite uses no hosted data.

### A. Fast Offline Unit Tests (No DB / No Network)
```bash
npm run test:unit   # runs node --test tests/unit/*.test.mjs
```
*(Or `npm run test:env` for `development-environment-guard.test.mjs` alone.)*

### B. DB / Next.js Integration Suites (`tests/integration/*.mjs`)
- **Prerequisites:** Valid dev `.env` / `.env.local` targeting `ezbssbftfoxedcgshpjn` with that explicit dev ref, `npm run build` up to date if the script spawns `next start`, and no active real AI jobs.
- **Required `--conditions=react-server` flag for `server-only` scripts:**
  Scripts that directly import Next.js server modules marked `import 'server-only'` (such as `lib/admin/audit.js` in `tests/integration/admin-authentication-and-panel-shell.mjs`, `tests/integration/admin-and-role-management.mjs`, `tests/integration/admin-dashboard-audit-health-and-account.mjs`) **must** be invoked with:
  ```bash
  node --conditions=react-server tests/integration/admin-and-role-management.mjs
  ```
  (`tests/integration/catalogue-rendering-and-cache-invalidation.mjs` registers its own `server-only` stub via `node:module` `registerHooks` and uses `node --env-file=.env tests/integration/catalogue-rendering-and-cache-invalidation.mjs`.)
- **Disposable-only post-test cleanliness check (not the persistent demo project):**
  ```bash
  npm run check:clean
  ```
  Verifies zero leftover `TEST_` fixtures in `SNAPSHOT_TABLES`, `papers` bucket, `institution-logos` bucket, and `auth.users`, confirms `examination_categories = 2`, and actively probes `audit_logs` `DELETE` refusal (`audit_trigger_intact=true`).

- **Institution Logo Feature Suites:**
  - Unit tests (`tests/unit/institution-logo-validation.test.mjs`, included in `npm run test:unit`): magic-byte format validation, `0`/`51200`/`51201` byte limits, `extractManagedLogoObjectPath`, `validateInstitutionLogoUrlInput`, `computeSquareCropSourceRect`, `buildInstitutionDiffRows`, rollback cleanup, and `institution-logos` guard checks.
  - Integration suite (`node --env-file=.env scripts/test-institution-logo.mjs`, after `npm run build`): live `POST`/`DELETE /api/admin/institutions/logo` (`401`, `403` RBAC/CSRF, `400` rejections, `51,200`-byte SHA-256 byte-identity, old-logo deletion, institution-delete cleanup, `audit_logs` verification, anon write block).

### C. Volume Seeding & Catalogue Backup / Dry-Run Utilities
Volume seeding/teardown examples below are for disposable targets, not persistent hosted dev. Retain the demo and owner; catalogue export is read-only development tooling, not the production backup procedure.
- **Synthetic scale dataset (`Task 10.1`):**
  ```bash
  npm run seed:volume -- --seed       # Seeds TEST_VOL_* dataset (25 institutions, ~1200+ papers, etc.)
  npm run seed:volume -- --status     # Inspects TEST_VOL_* counts
  npm run seed:volume -- --teardown   # Removes TEST_VOL_* dataset safely + verifies real-data snapshot
  ```
- **Catalogue backup (`Task 8.7`):** `npm run export:catalogue -- --with-files` writes to gitignored `backups/`.
- **Offline AI extraction dry-run (`Task 8.7b`):** `npm run extract:dryrun -- local-samples/<file>.pdf [--no-gemini]` writes to gitignored `backups/dryrun/`.

---

## 4. Known Broken / Retired / Excluded Test Scripts

1. **Scripts excluded from `npm run test:all` (audited in Task `11.1`, 2026-12-07):**
   - **`paper-upload-security-and-audit.mjs`, `paper-publication-and-visibility.mjs`, `paper-audit-and-admin-list-scope.mjs`, `admin-catalogue-crud-and-scope.mjs`, `admin-role-scoping-denials.mjs`, `catalogue-ui-navigation-and-screenshots.mjs`, `university-college-selection.mjs`:** Task `11.2a` moved the safety guard and snapshot out of `waitForServer()` into the suite scope before server start and cleanup, making the snapshot available to the final comparison. These scripts remain excluded pending staging integration verification. `6-1` and `6-1b` also depend on `/tmp/pw-env/bin/python3` Playwright.
   - **`subject-paper-listing-funnel.mjs`, `saved-papers-ui-and-bookmark-migration.mjs`:** `serviceClient` init-order bug fixed in Task `11.1` (all API/SSR/teardown steps pass), but excluded from `test:all` because their Playwright step expects `/tmp/pw-env/bin/python3`.
   - **`admin-dashboard-audit-health-and-account.mjs`:** Excluded from `test:all` — fails `expected 401, got 200` assertion (flagged in Task `11.1` audit for follow-up).
   - *(Note: the legacy upload harness is no longer present; its upload/finalize/sweep coverage lives in `tests/integration/`.)*
2. **Pre-Task-8.7 cleanup pattern (Retired in Task `8.3b`):** All active `tests/integration/*.mjs` and `tests/integration/admin-role-scoping-denials.mjs` were updated in `8.3b` and `8.7` to use `cleanupVerifiedTestFixtures` and `assertSafeToRunTests`/`captureRealDataSnapshot`/`assertRealDataUnchanged`.


The isolated development demo is seeded without deletion by `scripts/seed-development-demo.mjs` with securely supplied environment values and `AI_PROCESSING_ENABLED=false`. It uses deterministic fixture IDs and TEST_ labels, refuses Storage overwrites and preserves a completed demo on repeat. It creates one fictional PDF and course funnel only. Broad legacy test teardown can discover TEST_ rows across the development project; run routine integration suites on disposable local CI instead. If running against persistent dev, set exact fixture discovery/cleanup options and preserve the demo IDs. Never run mutating suites against production or retained legacy.


Hosted Task 8.4 cleanup now explicitly disables prefix discovery and uses the exact IDs/paths created by that run. With `discoverByTestPrefixes=false`, the cleanup helper scopes institutions, programmes, schemes, papers and Auth users consistently; unrelated persistent TEST_ demo rows remain. Cleanup also checks the actual client URL against the explicitly configured development ref before any provider query and rejects both protected projects, missing configuration and conflicting URLs. The legacy default prefix-discovery behavior is retained for explicitly broad disposable cleanup only. Scoped Vercel verification first establishes its share-link cookie, keeps it and application cookies private in memory, and rejects cross-origin requests/redirects.


## PRO-2 advisor checkpoint — 2026-12-13

PRO-2: the founder approved rollback-scoped SQL and read-only cron probes instead of the two analytics retention integration scripts that may drop partitions or affect shared settings. See [advisor runbook](database-advisor-pro2.md).

For the PRO-2 persistent development check, `academic-curriculum-management.mjs` and `admin-dashboard-audit-health-and-account.mjs` require the local development-access header in addition to each route's own admin session. Both create only run-owned `TEST_` fixtures and use exact created IDs with prefix discovery disabled during cleanup. The academic suite verifies the local AI pause configuration and accepts only the assistant's exact disabled-feature `404` contract or the paused `503` contract, since feature gating precedes the pause check. The dashboard suite reads today's provider-budget value and checks that the dashboard reports it; it does not write or restore the shared daily budget row. That read-only assertion does not cover the original controlled `4321` budget fixture scenario. Use a separately reported, transaction-rolled-back SQL probe for budget row behavior, and report any application KPI scenario not covered by that probe as unverified. These hosted suites still require a safety review of the current target, dependencies, and server build before execution; do not run the broad `test:all` suite on persistent development.

The dashboard hosted suite now reads health telemetry without creating an overdue pending job. The original pending-job `green → red → green` application transition is unverified on persistent development: the active cron can dispatch a committed due job before cleanup, regardless of the local server's AI pause. The existing offline worker-status unit test covers the decision thresholds; a separate rollback-scoped SQL probe can cover the health RPC's queue aggregation, but neither proves the application transition. A complete hosted transition requires a positively isolated disposable worker-disabled fixture and is outside this persistent-development run. Do not pause the shared cron merely to run this scenario. The hosted health response should be checked for its actual level, cron activity, Vault-presence booleans and missing runtime settings; `green` or present Vault secrets cannot be assumed from the local `.env`.
