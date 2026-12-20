# Main and ATKT paper archive — implementation plan

**Status (2026-12-20):** Steps 01–09 implemented, tested and released to Production and Development. Step 10 remains open. The original checklist below is retained as the approved scope and detailed acceptance criteria. The release evidence and precise verification limits are in [Progress](../PROGRESS.md) and [Handover](../HANDOVER.md).

| Work package | Verified outcome |
| --- | --- |
| 01–02 | Base reconciled; separate Development (8 Main) and Production (22 Main) inventories checked against printed headers and PDF hashes. |
| 03–08 | Additive schema, atomic finalization, admin, archive, compatibility and SEO implemented. Development migration and backfill verified. Local/unit, browser, SEO HTTP and disposable hosted fixture passed. |
| 09 | Approved production preparation/release completed via PR #29 and run 50630411986. Fresh private backup and isolated restore, exact manifest backfill, 44 visibility comparisons, all 22 signed-download hashes and 27 sitemap URLs verified. |
| 10 | Pending recovery-contract review and separate migration/release approval. Retain compatible schema, legacy links and historical analytics until the cleanup is verified. |

## 1. Product decisions (fixed scope)

The founder clarified that Regular and Non-College (previously Private) students receive the same paper. Either kind of student can fail and later sit the exam again. Most ATKT candidates sit the Main paper with the next cohort. Sometimes a distinct ATKT paper is issued. Therefore classify the **paper itself**, not the visitor or the student's enrollment status.

| Requirement | Target behavior |
|---|---|
| Paper classification | Exactly one of `main` or `atkt`. Main includes ordinary papers that ATKT candidates also sit. ATKT means a distinct ATKT paper was issued. |
| Academic placement | Use the semester printed on the paper and the verified academic subject, scheme and examination session. An ATKT Semester 3 paper belongs to Semester 3 even if the student is currently studying Semester 5. |
| Student archive | All published, academically relevant papers are rendered on opening the subject. A visitor can read/download either variant. There is no candidate identity selection, eligibility gate, category filter or category toggle. |
| Grouping | Group by actual exam/assessment type (CIA 1, CIA 2, Semester Exam, or other configured assessment type). Main and ATKT papers for the same assessment belong to the same group. |
| Titles | Derive `<Subject> <Exam title> <Examination year>` from catalogue metadata. Example `Environmental Studies CIA - 1 2026`. A distinct ATKT badge before the title identifies ATKT papers. Main has no badge. The ATKT text must also be accessible to screen readers and present in rendered HTML. |
| Filters | Only Exam Type and Year, below the subject heading. Both default to All. Each works independently, applies immediately, and can be cleared. A filter never requires the other input. |
| Admin | Exactly one Main or ATKT selection per uploaded paper. Require the same validation in single and bulk intake. Remove Regular/Private eligibility selection and editing controls. |
| Sorting | Proposed presentation order for this plan: configured internal assessment order, then Semester Exam; other configured assessments retain deterministic catalogue order. Newest year/session first within each group; Main before ATKT for the same examination instance; stable ID as final tie-breaker. Keep full session information when necessary to distinguish same-year papers. |

Example using illustrative inventory (not a claim that these papers exist):

### CIA 1
- Environmental Studies CIA - 1 2026
- Environmental Studies CIA - 1 2025
- Environmental Studies CIA - 1 2024

### CIA 2
- Environmental Studies CIA - 2 2026
- Environmental Studies CIA - 2 2025

### Semester Exam
- Environmental Studies Semester Exam 2026
- Environmental Studies Semester Exam 2025
- **ATKT** Environmental Studies Semester Exam 2025
- Environmental Studies Semester Exam 2024

The word `category` already identifies `semester_exam` versus `internal_exams` in the database. Those exam classifications and their assessment types remain. Use **paper variant** as the technical term for Main/ATKT to prevent ambiguity. Users need no explanation of database terminology.

### Scope boundaries

- Keep the current institution/course/semester/subject funnel, subject relationships, authority vs teaching-offering separation, academic matching, manual institution visibility rules, and conducting-institution scoping of internal papers. These select the academically relevant archive. Anyone can navigate to an appropriate public archive and access a published paper regardless of their personal category. A policy allowing unrelated institutions' papers to appear in every archive, or bypassing explicit institutional exclusions on direct ID downloads, would be a separate founder decision.
- Preserve UUIDs of existing papers; preserve existing PDF bytes, Storage paths and hashes; preserve published state, catalogue relationships and existing share/bookmark links. No paper replacement, deletion, re-upload, new campus or curriculum restructuring is required for migration.
- Preserve private Storage, expiring signed downloads, publication/feature guards, role scoping, CSRF, append-only audit records, development access, and the AI pause. The old student-category gate was unauthenticated visitor input; removing it must not weaken these other controls.
- Keep current visual identity, light/dark mode, English/Hindi switch, existing save/share/download actions, breadcrumb/back control, and existing page content (including embedded syllabus/video content where present). Only refine the paper archive and directly affected admin controls.
- Out of scope: new landing-page types, SEO content campaigns, Search Console submissions, new sorting/search features, broad analytics/consent rollout, AI regrouping/reanalysis, paper replacement feature, dependency upgrades, unrelated UI or hosting work. Correcting compatibility and regressions caused by this change is in scope. Any requested extension of these boundaries requires a separate decision before implementation.

## 2. Baseline and dependency findings

At planning time, fetched Git refs show `origin/main` at `d1128e1` (PR #26 SEO-only hotfix) and `origin/develop` at `ae4cc9d` (bulk upload). Production deployment identity and live inventory must be rechecked when work actually starts. The local checkout is older and has existing user changes. [Handover](../HANDOVER.md) records the December 17 inventory: 21 published papers and 21 private PDFs, of which 14 semester papers have both Regular and Private eligibility rows and seven internal papers have Regular eligibility. This is historical evidence, not a live count or source for variant classification.

Current dependencies verified in the refs:

| Layer | Relevant locations and behavior |
|---|---|
| Schema and visibility | `supabase/migrations/20261127062655_exam_taxonomy_and_papers.sql`, `20261127062716_visibility_enforcement.sql`, `20261127072425_harden_baseline_invariants.sql`, `20261128145223_role_model_and_rls_policies.sql`, `20261206122433_batch_visibility_and_curriculum_count_rpcs.sql`. Legacy `student_category_code`, `paper_student_categories`, whitelist triggers and single/batched visibility functions enforce Regular/Private. |
| Upload | `app/api/upload/intent/route.js`, `finalize/route.js`, `lib/papers-storage.js`, `lib/admin/paper-guards.js`, admin single/bulk wizards and upload client. On `develop`, duplicate detection compares academic details/session and canonical destination, and the draft UUID reserves the destination. Both variants would collide if only a database column were added. Finalization also checks original/sanitized byte hashes. |
| Administration | `app/api/papers/publish/route.js` requires eligibility rows; `/api/papers/eligibility` edits membership. `lib/admin/papers-service.js`, `/api/papers/admin/list`, `PapersListManager`, audit labels, delete/visibility operations and admin edit/preview entry points need review. |
| Public listing | `lib/data/papers.js`, `/api/papers/list`, `lib/seo/subject.js`, the final subject `page.js`, `components/funnel/PaperArchive.jsx`, `PapersFilterBar.jsx`, `PaperRow.jsx`, `lib/paper-archive-state.js`, translations. Page currently fetches Regular and Private separately; default archive only shows Regular. Current See Papers control still requires both Exam Type and Year. |
| Download, sharing, bookmarks | `/api/download`, `lib/paper-download-filename.js`, `lib/data/public-paper.js`, `/api/papers/by-id`, `lib/share.js`, `/p/[token]`, `SharedPaperView`, `ShareRedirectClient`, `SavedPapersDrawer`, `hooks/useBookmarks.js` and any old quick-preview routes. A private share token has a `p_` prefix. Legacy local bookmarks and URLs contain category values. |
| SEO and caching | `lib/seo/discovery.js`, `shared.mjs`, `subject.js`, `structured-data.js`, academic route metadata, sitemap and cache invalidation. Current discovery computes Regular/Private unions, counts and a private-category canonical/index policy. Preserve the PR #26 change that renders unfiltered paper links. |
| Secondary consumers | AI paper analysis/pass strategy/assistant and their visibility calls; analytics schema retains a historical `student_category` enum field; exports, fixture seeds, cleanup guards, SQL dependencies, benchmarks, integration tests and docs. Update only compatibility needed for this feature. |

## 3. Ordered work packages

Each package must end with the stated evidence. Do not skip ahead with unresolved prerequisites or turn a discovered issue into an unrelated enhancement. Record status and evidence in the existing Progress/Handover docs during implementation, along with the tested Git SHA, test commands, migration versions and approval gates. This plan can be corrected if repo evidence changes; a change to product scope requires the founder's decision.

### Step 01 — Reconcile the execution base and capture the baseline

- [ ] Re-read current `AGENTS.md`, `docs/PROGRESS.md`, `HANDOVER.md`, `FUTURE_WORK.md`, schema/storage/test/release runbooks and historical `Context/DECISIONS_LOG_AND_MEMORY.md` at its current Obsidian location. Read installed Next.js documentation before app edits as required by the repository.
- [ ] Verify remote refs, deployment identities, schema ledgers, feature flags and existing worktrees; preserve the dirty checkout. Work in a separate `codex/` feature branch/worktree from the reconciled development base containing the latest Main SEO hotfix and bulk uploader. Do not mix unrelated unmerged changes into the candidate. If the branch merge brings unrelated release scope, stop and present it for a release decision.
- [ ] Inventory runtime references to `student_category`, `student_categories`, category helpers, both visibility RPCs, legacy token/URL formats, admin edit/upload calls, SQL triggers and policies, generated contracts, dependencies and tests. Verify actual database catalog dependencies before writing migrations. Record a file-by-file change list and distinguish historical references from active behavior.
- [ ] Capture real paper row IDs, checksums, Storage object paths/bytes or verified hashes, published timestamps/state, academic relationships, old category rows, orphan/draft inventory, analytics/AI associations and sitemap subject inventory. Use read-only queries; save private evidence outside tracked files. Treat development as protected because it holds copied data.
- [ ] Record initial `lint`, unit, relevant fixture integration, build and HTTP/screenshot baseline where runnable. If an existing unrelated failed gate exists, report it with evidence rather than silently altering unrelated code.

**Gate:** Verified execution base; dependency inventory; protected environment and paper baseline; no unreviewed unrelated release changes.

### Step 02 — Classify existing papers from evidence

Create a private deterministic migration manifest keyed by existing paper UUID. Include original filename, existing exam/session/year, scheme and printed semester, observed classification evidence, expected current hash and proposed `main`/`atkt`. Inspect the actual PDF or independently verified source manifest where needed. A normal paper issued to both groups is Main. An explicitly distinct ATKT paper is ATKT. Never infer ATKT from `private`, `regular`, failed-student access or the year difference. Never create a second row for one PDF due to legacy eligibility members.

- [ ] Verify every existing row (including drafts) is classified once. Use filename evidence only if unambiguous; inspect source otherwise. Present unresolved or contradictory rows to the founder and stop classification of those rows. Do not default unknown rows to Main. Do not silently rewrite other metadata if a mismatch is found.
- [ ] Check whether any two proposed papers have the same normalized examination identity including variant. Distinguish legitimate Main/ATKT pairs from duplicate rows or multiple real sets. Do not delete/merge or invent a third classification for a conflict. If necessary, obtain a separate resolution.
- [ ] Rehearse idempotent backfill by UUID + expected fingerprint; abort on missing, changed or unexpected rows. Plan a short admin paper-write freeze/coordination for the production migration window, with in-flight uploads either completed or explicitly accounted for. Recheck the manifest against production immediately before migration.

**Gate:** Reviewable manifest covers 100% of current rows, no unresolved classification or identity conflicts, row IDs and PDFs unaffected.

### Step 03 — Add the new schema and replace candidate-dependent logic (expand phase)

Use a new migration, never rewrite old migration history. Preferred model is a `paper_variant` field on `public.papers`, backed by a `main`/`atkt` enum or equivalent strict database check. Use a scalar rather than an eligibility join table. Final contract: required, explicit selection, no default that masks omissions, exactly one allowed value.

- [ ] Add the field as nullable initially for a backward-compatible migration, add restricted allowed-value validation, backfill using the reviewed manifest, then enforce non-null only when all writers and the release sequence support the field. No storage changes in backfill. Verify permissions for the new field and preserve `anon` denial of direct papers/table reads.
- [ ] Implement a category-independent canonical visibility predicate for academically relevant published papers, and its batched equivalent. Remove only the `paper_student_categories` match and special Private/internal rule from the new predicate. Preserve current active institution, publication, D1/D1a internal institution scoping, manual exclude precedence/include, historical scheme/semester/local elective and autonomy behavior. Compare single and batched results across identical fixture scenarios; resolve any existing discrepancy explicitly as part of necessary visibility parity, without expanding policy.
- [ ] Keep old RPC signatures and old table temporarily available for the previously deployed application and rollback. New application uses the new two-argument/scope-based predicate; use explicit service-role-only grants, fixed search paths, minimal exposed data and fail closed on errors. Do not broaden client privileges or loosen RLS. Retire old triggers/functions only in Step 10 after dependency verification. Existing whole-database migration fingerprint checks must pass.
- [ ] Plan the compatibility writer for the rollback window: new writers may maintain legacy eligibility rows purely for old application recovery, using the former exam-type rule; these rows never encode Main/ATKT or drive new UI. Retaining historical rows avoids destructive early migration. Hold real new ATKT uploads until the variant-aware production candidate is healthy and fallback is verified. If old and new writers cannot safely coexist, stop and prepare the coordinated release window instead of guessing.

**Gate:** Exactly one reviewed variant per migrated row; old release can still operate before switch; new visibility passes fixture and raw-grant checks; data/Storage invariants reconcile.

### Step 04 — Make upload identity, draft reservation and Storage variant-aware

This is a mandatory dependency, not a new upload feature. Define one logical identity from the existing authority/scheme/program, academic semester, subject ID (scheme or local), examination category, assessment, year and normalized session, including the variant. Preserve the current normalizations and existing internal-vs-semester authority behavior. Use the existing validated hierarchy rather than inventing new course identity rules.

- [ ] Extend duplicate checks and the bulk batch key to use the variant consistently. Preserve existing academic lookup that recognizes older Storage paths. Two distinct PDFs with otherwise identical exam details (one Main, one ATKT) must both succeed. Same variant + same examination identity must be rejected as a duplicate/possible replacement, with zero unnecessary writes. Continue byte-content dedupe across variants; the same PDF should not become two records merely because ATKT candidates sat it.
- [ ] Update deterministic draft reservation to include variant, so concurrent intents for the same variant converge and each distinct variant reserves its own ID. Existing IDs are never regenerated. Ensure retry/check-only, concurrent requests, reservation collision handling, abandoned drafts and finalization all agree about the exact normalized identity. Check in-flight historical drafts at cutover.
- [ ] Use variant-bearing canonical paths for new uploads, for example `question-papers/<authority>/<program>/<scheme>/semester-3/<subject>/semester-exam/main/<session>.pdf` and `.../semester-exam/atkt/<session>.pdf` (`.../internal-exams/<variant>/<session>/<assessment>.pdf` for internal assessments). Align upload intent and finalization on one helper. Existing paths remain referenced exactly as stored; no object moves required. Finalization reads explicit stored variant, never infers it from a client filename. Keep private bucket, size/PDF validation, cleaning, checksum, no-overwrite behavior, bounded downloads and error compensation.
- [ ] Replace legacy eligibility publish prerequisites with validated variant. Ensure missing/invalid values fail before a signed upload reservation/publication or any partial row mutation. Require correct admin role and audit variant at upload and publication. Add ATKT to the existing human download filename (e.g. `Environmental_Studies_Sem-3_Semester_Exam_BCA_2025_ATKT.pdf`); keep Main download naming stable. The stored PDF path is not the download filename.
- [ ] Handle classification correction carefully: selection is editable in the upload wizard before reservation. Once a paper has a reserved identity/destination, changing the variant can invalidate that identity or collide with another row. Remove old eligibility-edit action. Do not implement a finalized-paper reclassification/relocation workflow implicitly; if correction of finalized records is needed, bring the collision and stable-ID requirements to the founder for a separate scoped decision. The initial reviewed manifest provides correct labels for existing inventory.

**Gate:** Fixtures demonstrate independent Main/ATKT IDs and objects, no duplicates/races/overwrites, no altered existing records or objects, correct downloads and auditing, pending-intent retry safety.

### Step 05 — Update administrative workflows

- [ ] Single upload: replace the eligibility checkbox group with Main/ATKT radio controls under paper details, no selected value until explicitly chosen. Keep exam category and assessment independent. Main helper copy: standard paper including cases where ATKT candidates sit it. ATKT helper copy: a distinct ATKT paper. Server rejects missing, invalid, array, or both-value payloads.
- [ ] Development bulk upload: use the same scalar per-file value. Explicit per-row selection/confirmation is mandatory. May suggest ATKT only when evidence is unambiguous; a filename without ATKT is insufficient evidence for automatic classification. Preserve existing review, check-only, journal, draft retry, publish-selected and duplicate review behavior. Do not send an unconfirmed value.
- [ ] Update `PapersListManager`, list API/service, admin previews and relevant audit/export labels to show Main/ATKT. Replace obsolete candidate filters/editor with a classification column and an admin-only paper variant filter if replacing the existing management filter. Remove legacy eligibility endpoints from active admin UI; legacy mutation API must not quietly translate old eligibility into a variant (retire/return a clear error once old writer rollback is no longer required). Maintain scoped access for every read and mutation.
- [ ] Confirm admin layouts and language/text states on desktop and mobile. Keep paper management, publish, unpublish, deletion and visibility overrides working.

**Gate:** Every normal admin path writes one valid variant, including bulk intake; invalid input is rejected by both API and DB; scope, audit, preview and management regressions pass.

### Step 06 — Update public listing, links, downloads and auxiliary consumers

- [ ] `lib/data/papers.js` and `/api/papers/list` fetch one unified set for the selected academic context, using category-independent batched visibility. Retain bounded paging, all existing scheme/local-subject resolution, error handling and stable ID deduplication. Return variant, assessment identity/order, year and session from validated data. Remove visitor-category parameters from new calls.
- [ ] `/api/download` validates paper ID and context, publication, academic visibility, correct private bucket and PDF; neither Main nor ATKT restricts anyone. Generate the existing 60-second signed attachment link and no-store response. Ignore historical `category=regular/private` query values for compatibility, including their absence; they cannot change the result. Preserve valid IDs, invalid/unpublished/real institution-denial behavior and fail-closed errors.
- [ ] Update `resolvePublicPaperById`, `/api/papers/by-id`, `/p/[token]`, shared view and share builder. New compact tokens use the same stable UUID encoding without the `p_` prefix. Accept legacy prefixed and unprefixed tokens and treat the prefix solely as obsolete link syntax; never infer variant. Keep institution/offering context, existing fallback resolution, exact paper highlight and redirection. Do not issue new duplicate category URLs. Old subject URLs with `category=regular/private` open the same unified archive while retaining valid type/year/highlight and clean canonical; old query parameters do not filter or gate it.
- [ ] Update Saved Papers storage schema/migration to hydrate variant from the resolved record, including existing bookmarks with old category values, preserving IDs, order and unavailable handling. Never convert an old `private` bookmark to ATKT by assumption. Verify old locally cached download/share IDs continue to work, and save/remove/share from both variants works.
- [ ] Change remaining legacy request consumers only as required for correctness (QuickPreviewModal/pass strategy/paper analysis/assistant, exports, demo and synthetic fixture seeds and cleanup/snapshot guards). Do not activate AI or change comparison group identity, AI prompts, extraction or reanalysis. Existing historical analytics rows stay intact; no new candidate identity collected. Broad consent/event collection remains deferred; this plan does not promise new download counts. Report if an AI data grouping decision or analytics schema change is necessary beyond compatibility.

**Gate:** Unified public paper set, each variant downloadable and shareable by anonymous visitor; legacy links/bookmarks resolve to same UUID; no new category gating; drafts, unrelated academic records, private paths and protected data remain denied as before.

### Step 07 — Build grouped archive and two independent filters

- [ ] Use existing product design and components on the final subject page. Eliminate old category selector and all alternate-category notices, as they no longer describe reality. Place the two labeled selects immediately below the subject heading. Desktop: side by side with clear action; mobile: responsive controls with usable touch targets. Default All exam types and All years. Show actual paper/result count and Clear filters when relevant.
- [ ] Apply filters immediately on change (no See Papers button), updating `type`/`year` query only, preserving the subject route and paper highlight behavior. Individual selections, combined selections, all and reset must work; browser back/forward and direct links restore state. A selected type/year remains valid and produces an intelligible no-results state when the combination has none. No filter input is mandatory; show all available papers on default entry.
- [ ] Construct shared grouping/title logic from stable assessment IDs/codes, configured labels/order and exam categories, not arbitrary string matching or filename. Keep grouping for unknown/custom assessment labels using actual configured names. Normalize CIA display as needed (`CIA I`/`CIA 1` configured equivalent, without merging distinct assessment IDs). Use semantic H1 subject / H2 exam group / row headings, visible title and accessible ATKT badge, optional full session when same year is ambiguous. Keep default SSR content; client filtering operates on already loaded rows. Preserve existing save/share/download controls, existing theme/language support, and no-overflow mobile row layout. Do not add a candidate filter, badge for Main, cross-page navigation or unrelated decorative features.
- [ ] Validate the specified example with Main and ATKT for the same session and year, additional sessions and empty cases. Capture desktop and mobile screenshots in light and dark themes, English and Hindi where changes affect labels. Use existing approved UI patterns and project design assets.

**Gate:** Visual review and behavior tests show all papers on entry, correct titles/groups/order/badges, independently functioning filters, empty-state recovery and existing actions. No hidden category gate or overload of controls.

### Step 08 — Align SEO discovery, metadata and cache

- [ ] Use the same published/relevant paper set for subject archive, metadata, parent eligibility summaries and sitemap discovery. Remove Regular/Private dual queries, fallback metadata counts and private exclusion logic. Treat Main and ATKT as equally eligible for the single existing subject canonical URL. Count each UUID exactly once; do not create variant-specific or arbitrary year/type landing pages. Continue existing clean canonical host/path and query exclusion policy for filter/share variations. Ensure legacy private-category URL normalizes to the clean subject archive behavior and canonical.
- [ ] Preserve anonymous rendered HTML with all visible group headings, paper titles, ATKT labels and download anchors before any filter interaction. Keep the current server rendering/Suspense architecture and ensure final completed response has content; do not replace it with a client-only search or skeleton that hides results. Metadata uses meaningful exam/year inventory without unsupported claims. Preserve collection/breadcrumb structured data, sitemap partition thresholds, bounded pagination/concurrency and errors, robots/protected previews, and social preview consistency.
- [ ] Update cache keys/data shape and reuse existing `revalidatePublicCatalogue()` lifecycle. Publish/unpublish, delete and academic visibility mutations must invalidate all derived catalogue/sitemap data. Avoid staleness from old cache entries after schema/representation change.
- [ ] Adapt `tests/integration/seo-http.test.py`, `tests/fixtures/pro9-supabase.cjs`, sitemap benchmark and unit metadata tests. Include a subject whose only paper is ATKT, mixed variants, duplicate elimination, no paper/draft exclusion, filter URL canonical, legacy share, crawler response and error propagation. Verify no storage paths, signed URLs, or admin/private fields in public archive HTML.

**Gate:** Unfiltered crawler response and sitemap parity, old SEO hotfix behavior preserved, structured metadata valid, cache and publication transitions correct. Actual Google indexing is separate and cannot be asserted from these tests.

### Step 09 — Full release checks, migration rehearsal and controlled promotion

- [ ] Run relevant focused tests at each step, then `npm run lint`, `npm run test:unit`, `npm run build`, and existing offline/hosted fixture CI. Rehearse new SQL from canonical baseline on isolated disposable environment including fresh migration, re-run/backfill safety, permissions, schema fingerprint, pre/post inventory and rollback. Use existing `docs/runbooks/testing-and-real-data-safety.md` guards for all DB-connected tests; never treat copied real data as disposable. Tests must use fictional fixtures with exact cleanup; verify scope/cleanup identities and real-data counts/hashes.
- [ ] Regression suite: `paper-archive-filters.test.mjs`, `paper-download-filename.test.mjs`, `saved-paper-bookmark-migration.test.mjs`, `social-sharing.test.mjs`, `bulk-paper-metadata.test.mjs`, upload/admin guards and finalization tests, `public-catalogue-and-student-paper-list.mjs`, `local-subject-and-student-category.mjs` (update to new contract), `institution-paper-visibility-and-student-funnel.mjs`, `subject-paper-listing-funnel.mjs`, bookmark integration, paper upload/publication/visibility/audit/management tests, bulk browser scenario, SEO HTTP/sitemap/cache tests, and AI pause and permission tests. Update expectations that deliberately depended on candidate eligibility; retain unrelated security and visibility assertions. Add focused tests where existing tests cannot catch variant identity/migration/legacy-link regressions.
- [ ] Minimum release matrix: Main-only / ATKT-only / mixed subject / zero papers; same date/session variants with different PDFs; identical-content duplicate; same-variant duplicate; retry/concurrent intent; invalid/missing variant; unfinalized/unpublished; valid/unrelated institution; Main/ATKT for anonymous access; legacy `p_` token and category query; legacy saved bookmark; custom assessments and local elective; hide/re-publish; correct SEO grouping and sitemap; preview protection and role denial. Record expected/observed result for each.
- [ ] Independent review of changed SQL, data/permission semantics, app paths and migration safety, then developer preview and exact candidate checks. Compare baseline inventory UUIDs, object paths, byte hashes, publication state, associated records, existing academic links and sitemap canonical set. Present concrete migration manifest summary and approved release candidate to founder. Do not submit production SQL or release before required approvals in existing release workflow.
- [ ] Follow `docs/runbooks/production-development-cutover.md`: fresh verified DB/Storage backups, production migration/rollback compatibility, short agreed upload-write window, exact reviewed main SHA and protected Production workflow. Apply additive/backfill migration before switching reader/writer version (schema must match actual release sequence). Bring all writer processes to new contract, verify completeness then enforce non-null. If workflow stages smoke before migrating, use the existing supported isolated candidate procedure or surface the dependency for founder approval; do not modify CI protections or production aliases as a workaround.
- [ ] After authorized promotion, verify production host aliases, exact deployment SHA, migrated inventory and signed-download PDF integrity read-only, public archive behavior, Main/ATKT group/filter behavior, old links, SEO HTTP, admin denial, AI pause and separate protected Development. Compare against prior baseline plus legitimate new rows. Resume upload writes only after checks pass. If a release fails, stop rollout, preserve backup and evidence, route to rehearsed compatible recovery deployment and avoid destructive down-migration. Keep variant data and existing IDs; do not revert live new uploads by deleting them. A fallback must preserve correct visibility and variant labeling for any new ATKT paper once real uploads resume.

**Gate:** Release checks and founder approvals complete; production inventory and access validated; concrete rollback route demonstrated. If verification cannot be completed, report and leave the old/compatible release in control.

### Step 10 — Retire the legacy system and document the final contract

This cleanup is the final phase of the same feature, after production is stable and the compatible fallback is verified. The release plan must make the final cleanup separately reviewable so old deployments do not break unexpectedly.

- [ ] Verify no active application, RPC, trigger, policy, admin route, seed, export, worker or cleanup guard depends on the legacy eligibility table/field/signature. Preserve legacy URL/token parsing for permanent compatibility. Change rollback target to a verified variant-aware build before removing schema required by older code.
- [ ] Back up legacy category table exactly and confirm retention treatment. In a new reviewed migration remove obsolete legacy category guard, eligibility mutation logic, dependencies and `paper_student_categories` table with explicit dependency handling (no `DROP ... CASCADE`). Preserve historical audit events and analytics values; the old enum may need to remain solely for the historical analytics column. It cannot be used by active paper selection, creation, gates or filters. If truly deleting the historical analytics column/type is needed, request a separate decision due to historical data implications. Make the final column `NOT NULL` if not already enforced; remove transitional dual writes and old signatures/grants after compatibility proof. Do not drop broader visibility or academic integrity guards.
- [ ] Rehearse clean migration and legacy-link checks again in isolated environment and obtain the existing production migration/release approval for cleanup. Compare data/Storage/permissions before and after retirement.
- [ ] Update `docs/PROGRESS.md`, `HANDOVER.md`, `FUTURE_WORK.md`, relevant architecture decision/storage/admin/test/runbook docs. Mark obsolete D5 (student-category admission) as superseded by the new decision; preserve historical records rather than rewriting prior history. Record actual migration/deployment IDs, evidence, classification summary, known limitations, recovery version and cleanup status. Remove superseded deferred candidate-filter task, while leaving unrelated Future Work untouched.

**Gate:** Active paper system has only Main/ATKT and no legacy eligibility mechanism. Legacy references remain only for backwards-compatible links, preserved history, migration history or explicitly documented historical data. All feature acceptance tests and recovery checks pass.

## 4. Defer-or-escalate rules for execution

Continue routine work within the steps above without repeatedly requesting confirmation. Stop at the affected step and tell the founder if any of the following occurs; carry on with independent tasks only if safe:

1. A real PDF cannot be reliably classified or current inventory/metadata conflicts with the approved migration manifest.
2. The requested change would require merging/splitting papers, moving/deleting existing Storage objects, changing paper IDs, changing institutional academic relevance or allowing papers excluded by institutional policy to become directly accessible.
3. A requirement emerges to reclassify a finalized paper, support multiple sets with the same normalized exam identity/variant, or change AI comparison semantics. Present the concrete case, its impact and a minimal proposed design; do not silently broaden the task.
4. A dependency requires an unrelated package/Next.js upgrade, new data collection, feature activation, unrelated UI work, infrastructure or permission changes, or bringing unintended commits into production.
5. A production migration/release/cleanup is pending, rollback or security fails, real-data protection is uncertain, or the release workflow cannot support the reviewed migration order. Present exact evidence and required decision per the existing operational rules.

Acceptance is based on the product decisions in Section 1, verified migration integrity and release gates above. Future implementation must follow the steps in order and report deviations. The approved plan was implemented through Step 09. The original planning-time findings describe the pre-change baseline.
