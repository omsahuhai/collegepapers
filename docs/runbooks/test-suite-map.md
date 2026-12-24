> PRSU feature branch: `node --test tests/unit/academic-periods.test.mjs` covers scheme collisions and navigation. For the isolated SEO fixture below, start a fresh server and cache with `PRSU_TEST_SCHEMES=1` and run `python3 tests/integration/seo-http.test.py <port> --academic-periods`. The fixture adds overlapping subject codes in three different academic periods. The protected disposable Supabase CI also exercises authenticated period creation, subject setup, rejection of mismatched exam categories, upload, finalization, publication, share resolution and download for annual and coursework papers. Run the original test with this setting absent.

# Test suite map

## Main/ATKT feature verification

`paper-variant-identity.test.mjs` tests explicit variants, same exam/different variant reservations and paths, same variant duplicate matching, and ATKT attachment filenames. Updated filter tests cover independent type/year selection, group sorting and stable assessment identity; updated bookmark/share tests verify old links and real variant hydration. The synthetic SEO fixture includes ATKT-only and mixed subject pages. Run all offline unit tests, loopback SEO HTTP/partition checks and disposable DB fixture CI. Hosted Development has copied data and pending AI jobs; do not run broad mutation tests there.


Paths at the starting commit map to the current test paths. Database-connected integration tests require the development safety process in [Testing and real-data safety](testing-and-real-data-safety.md).

| Old path | New path |
| --- | --- |
| `scripts/assert-dev-env.test.mjs` | `tests/unit/development-environment-guard.test.mjs` |
| `scripts/legacy-test-snapshot-wiring.test.mjs` | `tests/unit/integration-snapshot-lifecycle.test.mjs` |
| `scripts/test-ai-assistant.test.mjs` | `tests/unit/ai-assistant.test.mjs` |
| `scripts/test-ai-extractor.test.mjs` | `tests/unit/ai-pdf-extraction.test.mjs` |
| `scripts/test-ai-historian.test.mjs` | `tests/unit/ai-question-history.test.mjs` |
| `scripts/test-ai-pause.test.mjs` | `tests/unit/ai-pause-gate.test.mjs` |
| `scripts/test-analytics-consent.test.mjs` | `tests/unit/analytics-consent.test.mjs` |
| `scripts/test-bookmark-migration.test.mjs` | `tests/unit/saved-paper-bookmark-migration.test.mjs` |
| `scripts/test-bounded-storage-download.test.mjs` | `tests/unit/bounded-storage-download.test.mjs` |
| `scripts/test-deployment-access.test.mjs` | `tests/unit/deployment-access.test.mjs` |
| `scripts/test-development-access.test.mjs` | `tests/unit/development-site-access.test.mjs` |
| *(new)* | `tests/unit/development-access-routes.test.mjs` |
| *(new)* | `tests/integration/development-staging-access.mjs` |
| `scripts/test-development-deployment.test.mjs` | `tests/unit/development-deployment-alias.test.mjs` |
| `scripts/test-download-filename.test.mjs` | `tests/unit/paper-download-filename.test.mjs` |
| `scripts/test-feature-flags.test.mjs` | `tests/unit/feature-flags.test.mjs` |
| `scripts/test-institution-logo.test.mjs` | `tests/unit/institution-logo-validation.test.mjs` |
| `scripts/test-migration-automation.test.mjs` | `tests/unit/release-migration-automation.test.mjs` |
| `scripts/test-paper-archive-filter.test.mjs` | `tests/unit/paper-archive-filters.test.mjs` |
| `scripts/test-paper-delete.test.mjs` | `tests/unit/paper-deletion-requests.test.mjs` |
| `scripts/test-pdf-cleanup.test.mjs` | `tests/unit/pdf-metadata-cleanup.test.mjs` |
| `scripts/test-pdf-upload-client.test.mjs` | `tests/unit/pdf-upload-client.test.mjs` |
| `scripts/test-pdf-upload-flow.test.mjs` | `tests/unit/pdf-upload-finalization.test.mjs` |
| `scripts/test-release-promotion.test.mjs` | `tests/unit/release-promotion.test.mjs` |
| `scripts/test-safe-cleanup-scope.test.mjs` | `tests/unit/synthetic-fixture-cleanup-scope.test.mjs` |
| `scripts/test-supabase-production-config.test.mjs` | `tests/unit/supabase-production-configuration.test.mjs` |
| `scripts/test-task-10-2.mjs` | `tests/integration/catalogue-rendering-and-cache-invalidation.mjs` |
| `scripts/test-task-10-3-session-cache.test.mjs` | `tests/unit/admin-session-cache.test.mjs` |
| `scripts/test-task-4-1b.mjs` | `tests/integration/paper-upload-security-and-audit.mjs` |
| `scripts/test-task-4-2.mjs` | `tests/integration/paper-publication-and-visibility.mjs` |
| `scripts/test-task-4-2b.mjs` | `tests/integration/paper-audit-and-admin-list-scope.mjs` |
| `scripts/test-task-5-1.mjs` | `tests/integration/public-catalogue-and-student-paper-list.mjs` |
| `scripts/test-task-5-1b.mjs` | `tests/integration/local-subject-and-student-category.mjs` |
| `scripts/test-task-5-2.mjs` | `tests/integration/admin-catalogue-crud-and-scope.mjs` |
| `scripts/test-task-6-1.mjs` | `tests/integration/catalogue-ui-navigation-and-screenshots.mjs` |
| `scripts/test-task-6-1b.mjs` | `tests/integration/university-college-selection.mjs` |
| `scripts/test-task-6-2.mjs` | `tests/integration/subject-paper-listing-funnel.mjs` |
| `scripts/test-task-6-3.mjs` | `tests/integration/saved-papers-ui-and-bookmark-migration.mjs` |
| `scripts/test-task-7-3-wiring.mjs` | `tests/integration/paper-publication-ai-queue-wiring.mjs` |
| `scripts/test-task-8-1.mjs` | `tests/integration/admin-authentication-and-panel-shell.mjs` |
| `scripts/test-task-8-10.mjs` | `tests/integration/curriculum-dependencies-and-safe-deletion.mjs` |
| `scripts/test-task-8-2-guards.test.mjs` | `tests/unit/admin-role-mutation-and-route-guards.test.mjs` |
| `scripts/test-task-8-2.mjs` | `tests/integration/admin-and-role-management.mjs` |
| `scripts/test-task-8-3-guards.test.mjs` | `tests/unit/admin-cookie-csrf-and-institution-guards.test.mjs` |
| `scripts/test-task-8-3.mjs` | `tests/integration/admin-cookie-sessions-and-institution-management.mjs` |
| `scripts/test-task-8-3b-guards.test.mjs` | `tests/unit/curriculum-permissions-and-safe-delete.test.mjs` |
| `scripts/test-task-8-3b.mjs` | `tests/integration/academic-curriculum-management.mjs` |
| `scripts/test-task-8-4-guards.test.mjs` | `tests/unit/paper-upload-and-management-guards.test.mjs` |
| `scripts/test-task-8-4.mjs` | `tests/integration/paper-upload-and-management-console.mjs` |
| `scripts/test-task-8-5-guards.test.mjs` | `tests/unit/ai-analytics-and-job-retry-guards.test.mjs` |
| `scripts/test-task-8-5.mjs` | `tests/integration/ai-pipeline-and-analytics-console.mjs` |
| `scripts/test-task-8-6-guards.test.mjs` | `tests/unit/admin-navigation-environment-and-audit-guards.test.mjs` |
| `scripts/test-task-8-6.mjs` | `tests/integration/admin-dashboard-audit-health-and-account.mjs` |
| `scripts/test-task-8-7-guards.test.mjs` | `tests/unit/development-real-data-test-guards.test.mjs` |
| `scripts/test-task-8-9.mjs` | `tests/integration/institution-paper-visibility-and-student-funnel.mjs` |
| `scripts/test-task-9-1-guards.test.mjs` | `tests/unit/analytics-event-validation-and-pii.test.mjs` |
| `scripts/test-task-9-1.mjs` | `tests/integration/analytics-privacy-ingestion-and-rate-limits.mjs` |
| `scripts/test-task-9-2-guards.test.mjs` | `tests/unit/admin-user-analytics-scoping.test.mjs` |
| `scripts/test-task-9-2.mjs` | `tests/integration/admin-user-analytics-and-retention-settings.mjs` |
| `scripts/test-testing-mode-routes.test.mjs` | `tests/unit/developer-testing-mode-routes.test.mjs` |
| `scripts/test-testing-mode.test.mjs` | `tests/unit/developer-testing-mode-cookie.test.mjs` |
| `scripts/verify-task-5-2b.mjs` | `tests/integration/admin-role-scoping-denials.mjs` |

## SEO HTTP fixture

`node --test tests/unit/seo-shared.test.mjs` runs offline canonical, host-policy and slug tests, and `node --test tests/unit/pro10-pseo.test.mjs` runs PRO-10 pagination, error propagation, metadata builder, `<sitemapindex>` partitioning, batched visibility discovery, deduplication, and host-keyed sitemap cache unit tests. `node tests/benchmarks/seo-sitemap-benchmark.mjs` benchmarks PRO-9 sequential vs PRO-10 batched sitemap discovery against a synthetic 1,500-subject / 1,250-paper catalogue. For route integration, build and start an isolated copy of the app with `tests/fixtures/pro9-supabase.cjs` preloaded through `NODE_OPTIONS`, placeholder V2 config bound to `http://127.0.0.1:65432`, a unique `PRO9_TEST_RUN_DIR`, and no inherited secrets or hosted access. The fixture rejects any other Supabase origin. Bind Next to loopback, then run `python3 tests/integration/seo-http.test.py <port> --mode=no-mode-checks` (plus `python3 tests/integration/seo-http.test.py <port> --partitioned --mode=no-mode-checks` with `SITEMAP_MAX_URLS=5` to test `<sitemapindex>` and `/sitemap/[segment]`). Because the 4 ancestor routes and `/sitemap.xml` cache valid responses for 60s, clear `.next/cache/fetch-cache/` between passes within the 60s TTL and run cold-cache failure/flag-off checks on separate ephemeral `next start` ports (reusing the same `.next` build) with `PRO9_FIXTURE_MODE` / `PRO9_TEST_RUN_DIR`: `python3 tests/integration/seo-http.test.py <port2> --mode=flag-off`, `--mode=flag-error`, and `--mode=visibility-error`. The harness sends synthetic canonical and noncanonical Host headers. Keep this separate from the hosted GitHub fixture and from live post-release smoke.
