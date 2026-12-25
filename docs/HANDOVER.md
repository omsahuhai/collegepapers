# CollegePapers handover

## PRSU Development release — verified 25 December 2026

[PR #33](https://github.com/omsahuhai/collegepapers/pull/33) merged to develop at `94b123a9ab2687c4efdd61b12d44287eb50db523`. The [protected Development workflow](https://github.com/omsahuhai/collegepapers/actions/runs/51600321296) applied all eight migrations and verified the [Development site](https://dev.collegepapers.site/) on READY deployment `dpl_ES3YHhsRmsCwjzc75VR1aC75ky1h`. Anonymous requests to the homepage, paper API and sitemap returned 401 with noindex and private no-store headers. Production remains at `78a41f3`. Founder testing and separate Production approval are pending.

Development `ezbssbftfoxedcgshpjn` has 45 ledger entries through `20261224135142`. Its 903-object digest matches the workflow and the reviewed Development baseline. The 25 December read-only check matched all eight paper IDs, stored checksums, publication states, academic references and linked objects against the pre-migration snapshot. All eight are visible to SAGEMMC. The catalogue has eight schemes, 60 periods, 34 subjects, two offerings and two pinned original adoptions. The 2020 BCom record remains unverified. New programme structures are available to administrators. Student discovery depends on verified institutional offerings and published papers.

## PRSU feature branch — Phase 8 verification

[PR #33](https://github.com/omsahuhai/collegepapers/pull/33) targets Development. The separate local rehearsals model the 37 Production and eight Development paper records and academic relations with synthetic Storage paths. They preserve all 45 identities and 90 institution/paper visibility comparisons. They do not substitute for a hosted migration or a backup. Review the [catalogue manifest](prsu/catalogue-manifest.md) before applying the candidate. Obtain separate approval before hosted migrations.

## PRSU feature branch — Phase 7

The [catalogue manifest](prsu/catalogue-manifest.md) covers the verified programme records and the 25 MSc Environmental Science options in the candidate. This checkpoint predates the Development migration. The [plan](architecture/06-prsu-academic-schemes-implementation-plan.md) records the outstanding full fixture and deployment gates. Admin navigation now disambiguates same-number periods by scheme, and AI labels use the actual academic period while the worker remains paused.

## PRSU feature branch — Phase 5

The [admin reference](runbooks/admin-panel-reference.md) and [Storage guide](database-v2/STORAGE.md) describe the candidate. The isolated schema fixture checked two adopting colleges, denial for an unrelated scheme, manual exclusion and internal-paper isolation. The live inventory has no repeat PDF hashes within either project. Keep the same paper identity across adopting colleges. A shared title or course code alone cannot establish a multi-programme paper.

## PRSU feature branch — Phase 4

The [plan](architecture/06-prsu-academic-schemes-implementation-plan.md) now covers scheme-aware catalogue, navigation, canonical metadata, sharing and sitemap discovery. The [test map](runbooks/test-suite-map.md) records the separate synthetic multi-scheme test. The selector appears only for programmes with multiple available curricula. The existing single-scheme archive layout remains in use. Browser checks at 360 and 1440 pixels confirmed that the new controls fit within the main content. The existing mobile header ran about one pixel past the 360px viewport with blocked external fonts.

## PRSU feature branch — Phase 3

The [schema review](database-v2/SCHEMA_REVIEW.md) lists seven local migrations. The disposable PGlite checks exercised the original academic and visibility triggers and new constraints. The fixture omits the unchanged btree_gist exclusion constraints and managed-service internals. Run the full disposable Supabase fixture before release. Both hosted databases remain at the baseline below.

## PRSU implementation baseline — 24 December 2026

The [PRSU plan](architecture/06-prsu-academic-schemes-implementation-plan.md) runs on `codex/prsu-academic-schemes` from verified Development `7fc35cd`. Production `78a41f3` has the same source tree. Both Vercel aliases resolved to their matching READY builds. The December 22 release hides student scheme labels on programme cards, paper rows and previews.

Read-only Supabase checks matched the reviewed 878-object schema digest and migration head `20261220075330` in both projects (43 Production and 37 Development ledger entries). Production has 37 published Main papers and 37 linked objects. Development has eight published Main papers and eight linked objects. All 45 paper relationships were consistent. The 37 public downloads and eight archived Development PDFs matched their recorded SHA-256 values. Production has 39 unique sitemap URLs covering all 25 paper-bearing subject archives. A compact share, its legacy prefixed equivalent and the BCA Environmental Studies archive returned HTTP 200.

The [classification manifest](prsu/catalogue-manifest.md) records the different BCom identities and BSc coverage by environment. Treat Development as real data. Use disposable fixtures for mutation tests. The 25 December release above supersedes this pre-migration snapshot.


## Main/ATKT feature branch — Development only (2026-12-20)

The founder-approved [implementation plan](architecture/05-main-atkt-implementation-plan.md) supersedes the former D5 candidate eligibility decision for this feature. Branch `codex/main-atkt-paper-archive` reconciles `d7aadc9` (bulk upload and SEO integration) with Main `d1df84d` (Environmental Studies video). The latter remains the production deployment `dpl_HWsgUbtnc8U7ZwCcoeCPpDkwCSbe`; it has not been modified by this work.

Development `ezbssbftfoxedcgshpjn` has additive migrations `20261220072908_main_atkt_paper_variants` and `20261220075330_atomic_variant_finalization` (878 covered schema objects, reviewed fingerprint in `.github/schema-baseline.json`). The private reviewed manifest classifies its eight existing papers Main, from verified PDF headers; exact UUIDs, checksums, publication state, paths, legacy eligibility rows and eight Storage objects were preserved. Four pending extraction jobs were present before and after; mutation tests must remain on disposable fixtures. New code uses unified, institution-scoped visibility and scalar Main/ATKT. The old reader/RPC/table remain available for rollback; the nullable expand-stage field supports the old deployed Development writer until the new candidate is promoted. Production migration/backfill, writer cutover, non-null enforcement and final legacy schema retirement are explicitly deferred. Do not use the Development manifest for production; classify its own current inventory first.


### Production release preparation (2026-12-20)

The founder approved preparing and deploying this feature to Production. The read-only production ledger and 873-object schema match the recorded baseline. The actual Development schema differs only by the five additive Main/ATKT schema objects, so the prepared Production fingerprint is the verified 878-object Development fingerprint. The 22 published production PDFs were downloaded through their existing public authorizations, individually matched to their SHA-256 and file sizes, and classified Main from their printed headers. The two institution logos were also backed up. A fresh PostgreSQL custom archive, role definitions and 24 Storage objects are retained in the ignored private release backup. The exact-inventory backfill rehearsal rejects changed fingerprints and unexpected variants and supports replay. The protected Production release now has an explicitly approved `prepare_main_atkt` path to apply additive migrations and classify the reviewed inventory before candidate smoke verification, then recheck its inventory before promotion. Production release and final legacy schema removal have separate gates.


**Latest release verified 2026-12-18.** [Progress](PROGRESS.md) and [Future work](FUTURE_WORK.md) record the current evidence and remaining tasks.

- Production apex and www serve Vercel `dpl_Hg7KSUhGh6Fwz5QoLSkvf3wW6HWn` from main `d1128e1c8c7b7d73e85adbb8de0c4748179bb185` after the founder-approved SEO-only [PR #26](https://github.com/omsahuhai/collegepapers/pull/26) and [protected release](https://github.com/omsahuhai/collegepapers/actions/runs/50249266937). Recovery target `dpl_4fNtY1XNtEenp6qBQZaKkUN5LPJF` remains available.
- Read-only production reconciliation confirmed all 21 published paper records and linked private objects were preserved, and the reviewed production/development schema fingerprints matched with zero pending migrations.
- Development remained protected on the ongoing bulk-upload tree `ae4cc9d` during the release. PR #25 brings the released SEO ancestry into develop while retaining the existing bulk-upload changes. [Search Console inspection URLs](runbooks/search-console.md).
- The December 16 state below is historical.

## Live and development

| Surface | Verified state |
| --- | --- |
| Production | [www.collegepapers.site](https://www.collegepapers.site/) serves Vercel `dpl_MFp1kyqCH3bVbKsMi7xXFSR2iSoz` at `origin/main` `add4dd4154abd25d5d6a13d2c6174690f12b3fb3` (PR `#16`: PRO-10 programmatic SEO, B1–B5 remediation, pre-PRO-10 UI parity). Apex redirects 308 to www. |
| Development | `origin/develop` is `f7831bad1bf92943f504a8d0345781a5e7c8e0bf`, served by protected `dev.collegepapers.site` (`dpl_EGnptifjdXHKZ4cZhVfGm5mQuiXW`). |
| Brand rollout branch | `brand/identity-v1` (branched from `origin/develop` `f7831ba`) contains the complete Brand v1 UI/UX rollout (`BRAND-v1`: brand tokens, ink dark mode, `BrandMark`, favicons/manifest, sticky/mobile-scroll-hide header, Home hero/trust/directory, `/about`, copyright footer, breadcrumb auto-scroll + inner shadows, fly-to-Saved-PYQs animation, and `scripts/check-contrast.mjs`) with zero backend, SQL, auth, storage, or `.env` changes. Ready for `develop` integration and founder-approved `release-production.yml` (`approve_migrations=false`). |
| Branch relationship | Production main is one release merge ahead of remote develop with the **same file tree**. A docs PR based on released main can carry this ancestry into develop through normal review. Fetch remote refs before branching. The older local develop and historical V2 branch are stale starting points. |
| Database | Production `inwwoxirmmmhtjpdeflm` holds real content, even if labeled “collegepapers-dev” in Supabase. Independent development `ezbssbftfoxedcgshpjn` holds synthetic fixtures. The legacy ref `osdqszlyyhetdnlargrn` is retained and was last recorded as paused. It was outside this audit's connector scope. |
| Schema and data | Both active ledgers end at `20261213144713`. Production has 41 entries and development 35 under the repository's historical mapping. Both match the reviewed 873-object fingerprint. PRO-9 ran with SQL approval disabled. The read-only production snapshot found seven published paper rows and seven objects in the private papers bucket with no missing links. The row/checksum digest matches the pre-release observation. Counts are point-in-time evidence. |

PRO-1 repo maintenance and PRO-2 advisor hardening were independently tested, merged and released through [PR #11](https://github.com/omsahuhai/collegepapers/pull/11). PRO-9 was independently tested, merged in [PR #12](https://github.com/omsahuhai/collegepapers/pull/12) and deployed through [PR #13](https://github.com/omsahuhai/collegepapers/pull/13). All 14 live sitemap URLs passed canonical and metadata checks, including six published subject archives. The tests also covered mobile crawler HTML, sharing metadata, private category exclusion, admin denial, and development protection. Google's Domain property is already verified. Keep submission and indexing requests deferred until PRO-10 is deployed and verified. [Search operations](runbooks/search-console.md).

## Architecture and constraints

- Next.js 16.5.1 and Node 24, one Vercel project in `bom1`, separate Supabase Auth, PostgreSQL and Storage bindings. Student pages read the public catalogue through the publishable client under RLS. Student paper eligibility and signed downloads run server-side. The `papers` bucket is private. The `institution-logos` bucket supports public reads. Never place a private Storage path, account detail or signed URL in a crawlable artifact. [Architecture](architecture/02-adr-and-erd.md) · [Storage](database-v2/STORAGE.md).
- Internal exams are regular-only and scoped to the conducting institution, including under admin overrides (D1/D1a/D5). Student category is self-declared. Scheme authorship does not create a teaching offering. Preserve batch-range adoptions, historical eligibility, local electives and institutional autonomy transitions (D3/D4). Saved PYQs remains local-first with legacy lookup fallback (D2).
- Admin Auth, roles, CSRF and audit logs are separate from the student funnel and Development access gate (`/dev-access`, `POST /api/dev-access/login`, `POST /api/dev-access/logout` via `proxy.js` and `lib/development-access.mjs`). Staging authentication uses a dedicated server-side password (`DEV_ACCESS_PASSWORD`) and independent HMAC-SHA256 signing secret (`DEV_ACCESS_SIGNING_SECRET`) to issue an expiring (`12h`) `HttpOnly`, `SameSite=Lax`, host-bound (`__Host-cp_dev_access` on HTTPS) cookie with brute-force lockout, fail-closed `503`/`401`/`307` behavior, `X-Robots-Tag: noindex, nofollow, noarchive`, and `Cache-Control: private, no-store`, while preserving Vercel protection on other preview deployments. Audit logs are append-only, including test residue. Developer Testing Mode suppresses analytics ingestion without granting access. [Admin reference](runbooks/admin-panel-reference.md).
- AI infrastructure and backend routes exist. Provider calls and publish-time AI enqueue remain paused, and the workflow smoke checks worker denial. The student AI button is a coming-soon UI. Consent/analytics backend exists, while broad client event and consent UI work remains deferred. [AI architecture](architecture/03-ai-pipeline-design.md) · [Deferred work](FUTURE_WORK.md).
- PRO-9 uses existing regularly eligible published subjects for discovery. Sequential sitemap traversal and current catalogue-loader limits can affect completeness or latency at scale. PRO-10 (remediated via PR `#15` and UI-parity follow-up preserving pre-PRO-10 student UI without `CrossLinks` or extra visible SEO summaries) upgrades the existing 6-route academic funnel (`/`, `/institutions/[institution]/colleges`, `/institutions/[institution]`, `/institutions/[institution]/[offering]`, `/institutions/[institution]/[offering]/[semester]`, `/institutions/[institution]/[offering]/[semester]/[subject]`) with DB-driven metadata/location/aliases, `regular` + `private` eligibility parity (`filter_visible_papers_for_institution` deduplicated by paper ID), non-university `/colleges` 404 & orphaned `affiliated_college` sitemap parity, `CollectionPage`/`ItemList` JSON-LD, bounded pagination (`lib/data/pagination.js`, aligned `100,000` cap), explicit error propagation in `lib/data/catalogue.js`, batched & narrowed discovery (`lib/seo/discovery.js`), safe 60s `unstable_cache` + targeted invalidation (`lib/cache/public-cache.js`), and automatic `<sitemapindex>` partitioning (`/sitemap.xml` + `/sitemap/[segment]` with host-keyed bounded in-memory/single-flight cache). Preserve current canonical host, authorization, visibility, protected previews, AI pause, and published paper inventory.

## ADMIN-UX-01 local verification

The feature worktree contains the admin UX overhaul. The independent local fixture and browser retest passed, and review confirmed the usage analytics, empty-state action and guided scheme scope findings are resolved. The screenshot-enabled browser harness passed its viewport-width and rapid-submit assertions on disposable loopback fixtures. The changes remain in the local feature worktree for founder review.

## Bulk paper intake

**Papers → Bulk Upload** uses filename evidence and scoped catalogue entries to suggest per-file metadata. Admins review and select files, upload verified drafts sequentially and publish selected drafts as a separate action. The [pilot guide](PILOT_ONBOARDING.md#3-upload-pilot-papers) covers duplicate review and interrupted uploads. Branded replacement remains a separate workflow to design. The feature requires founder approval before production release.

## Resume safely

1. Fetch and inspect `origin/main`, `origin/develop`, open PRs and the latest checks. Use an isolated feature branch based on the reviewed development line (`origin/develop` or `origin/main`). Incorporate any missing release ancestry through a reviewed PR, without force-pushing.
2. Read the [agent standards](../.agents/Standard%20Preamble.md), [workflow and Antigravity setup](dev-team/README.md), [testing boundaries](runbooks/testing-and-real-data-safety.md), and [search operations](runbooks/search-console.md). Use Node 24, `npm ci`, and an ignored development-only `.env` when needed. Lint and offline unit tests are safe first checks. Use the disposable CI fixture for broad database integration.
3. Keep production and legacy out of all mutating tests. Hosted Development writes require the exact verified development ref, task approval and ID-scoped cleanup. Keep AI paused and use existing services. Request separate approval for new costs, migrations, production merge and protected release. Follow the [release and recovery runbook](runbooks/production-development-cutover.md).
4. Update the docs affected by the work and record exact test and release evidence. For project history, use [Progress](PROGRESS.md), the [historical handover at the release commit](https://github.com/omsahuhai/collegepapers/blob/997b0559e56c9c807573c75168f57b1c641dfebe/docs/HANDOVER.md), and the optional local Obsidian decision log under `Context/DECISIONS_LOG_AND_MEMORY.md`.

This audit did not measure production load, field Core Web Vitals, Google-selected canonicals, or full managed-service disaster recovery. Those are distinct from the verified deployment and public crawl checks.
