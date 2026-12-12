# CollegePapers — Session Handover Guide


## Current infrastructure checkpoint — 2026-12-12

Codex resumed at the founder's request and preserved the prior working tree. V2 is already live; do not repeat the V1 cutover. The approved development work is implemented and verified. **Production migration, promotion and revocation of the formerly shared API key still require explicit founder approval.** AI remains paused. No student registration/login was added. One repository, one CollegePapers Vercel application project and two independent active free Supabase projects remain the target. Leave `old-collegepapers` and retained paused legacy Supabase alone. Refer to the existing [cutover runbook](runbooks/production-development-cutover.md), [testing safety runbook](runbooks/testing-and-real-data-safety.md) and PROGRESS.md rather than creating new planning documents.

### Git and release state

- Repository `omsahuhai/collegepapers`. Local and remote `main`/`origin/main` are verified at `708b715163cbeeee9b20fa5802cd2bbe6d20ab1e`; the stale local V1 pointer was fast-forwarded without changing the develop tree. PR #5 is already merged.
- Infrastructure changes were preserved and committed on `develop`: `ee13e2869e7b8ee056f0b9c982e5f0bb8062b060`, then `ea6eb4761f9d809b89c9308e01399f1e842bba2f`. Workflow/CLI head `276e208bae13fdc5dc27f982e270450aba34c7b1` passed both CI gates. Documentation follow-up `807af5f` exposed a transient dev-host alias bootstrap race after fixture/schema/build passed; a strict bounded exact-alias retry and four actual-script regression cases correct it, with hosted replay pending; draft PR [#7](https://github.com/omsahuhai/collegepapers/pull/7) is the review surface. The reconciled A–E checklist is in PROGRESS.md. Use current `git status`, `git log` and the new draft PR for the latest exact head. No main merge or new public production release has occurred.
- App runtime code is unchanged between those two develop commits; the hosted lifecycle and staged-production proof exercise the same runtime. Later follow-ups tighten CI, cleanup and configuration handling. Preserve unrelated `.codex-attachments/`; the founder instructed us to ignore its image. Private `backups/` and `.pipeline/finalize-infrastructure/` must not be committed.
- `architecture/database-v2` remains at `b59603badebd594296482d124a74bfac4cf74104`; `codex/v2-fixture-check` remains at `7523555289592bb4db8bd57fd28d607508546392`. Useful fixture commits `2b7b4e4`, `0fecf63`, `7523555` were reviewed/adapted and verified restore/fsck bundles retained: `backups/collegepapers-v2-fixture-check-7523555.bundle`, `backups/collegepapers-v2-main-708b715.bundle`. Branch cleanup is held until approved release/key rotation and recovery checks complete.
- `main` requires a PR and successful `fixture / v2-fixture` and `deploy` checks, strict up-to-date status, admin enforcement, conversation resolution, and no force push/deletion. Production GitHub Environment requires reviewer `omsahuhai` and branch `main`; self-review is allowed for the sole owner. Development Environment permits `develop`. Production workflow remains manual and SHA-pinned; no production dispatch has run.

### Verified infrastructure

| Boundary | Current evidence |
| --- | --- |
| Public production | `collegepapers.site`/`www.collegepapers.site` remain on `dpl_3wMiSCpWVoNrEQsXtgh86PCp6PMV`. Supabase `inwwoxirmmmhtjpdeflm` (misleading display name `collegepapers-dev`), Mumbai, org `bqalhmijkakrrigkmgks`. 7 published papers, 7 PDFs, 2 logos and 1 Auth admin preserved. |
| Development | `develop → https://dev.collegepapers.site → ezbssbftfoxedcgshpjn` (`collegepapers-v2-development`, same org/region). Separate Auth/Storage/keys/analytics. One persistent fictional TEST_ university/course/subject/PDF and one owner admin. No production records copied. Auth site URL and redirect allowlist use the dev hostname. |
| Development DNS/TLS | Founder added CNAME `dev → 2f3e337a8f28be1a.vercel-dns-017.com`, TTL300. Vercel reports configured. Managed auto-renewing TLS certificate `cert_aeupD5kAzVuHX0gutdFQXE4D`. Bare requests redirect302 to Vercel sign-in; after platform access, the app gate requires `developer` plus its separate password. Unauthorized app pages/APIs/assets return401 with noindex/private-no-store. Authorized browsing, robotsDisallow and normal admin authorization verified on the exact hostname. Never treat a followed200 Vercel login page as app success. |
| Vercel | Existing `collegepapers` project `prj_Ce3VHwYky5OIYO3DXp6Z7yltDV8Q`, team `team_7a2EBQfWgYJRHNTssfNV0h3Z`, slug `omsahuhais-projects`; region `bom1`; `autoAssignCustomDomains=false`; Standard Protection `all_except_custom_domains` still protects custom Preview hostnames. `vercel.json` disables automatic Git deployments. Remote ignored-build guard for `develop` was retained; explicit controlled API builds have succeeded. |
| Preview configuration | Only independent dev Supabase bindings, dev marker/ref, separate gate/signer and AI=false. Production/legacy/Gemini/worker secrets removed from Preview scopes. Variables are Sensitive and intentionally opaque through Vercel reads; actual hosted behavior proves target binding. Old immutable Previews retain the formerly shared production key until the approved revocation. |
| Production preparation | Future builds use a new Production-only Sensitive backend key and independent Testing Mode signer. New key ID `419356a0-cd0d-41d4-8657-b98be1bfb381`; formerly shared key ID `19303f8b-0716-4992-92d3-822eeb786565` matched the previous private local credential and remains active. No revocation yet. `AI_PROCESSING_ENABLED=false`, `V2_AI_WORKER_SECRET` absent. |
| Staged production candidate | `dpl_8MBVtqk8ZAGDzqFoPpDYYFivgMWE` / `collegepapers-1qun86hb1-omsahuhais-projects.vercel.app`, source `ea6eb47`, Production target, no public domain assignment. Homepage, all7 PDF hashes, no dev data, admin401, AI503 and signed Testing Mode analytics accepted0/no visitor cookie/no auth grant verified. Generated staging hosts receive Vercel noindex; check public-host indexing separately after approved promotion. |
| Compatible V2 recovery | `dpl_93qpHpXfLqf57gAyk6wQ7NbGAXsi` / `collegepapers-19nutyllw-omsahuhais-projects.vercel.app`, source stable main `708b715`, rebuilt with the replacement Production key. All7 PDF hashes, homepage/admin/AI/isolation checks passed. Production GitHub variable `PRODUCTION_ROLLBACK_DEPLOYMENT_ID` points here for this rotation; script records and rechecks same-project READY recovery. This recovery build is staged, not previously promoted: recover by promoting it rather than assuming the rollback endpoint accepts it. Do not use old-key builds after old-key revocation. Clear the temporary override after approved rotation so later releases select their current compatible production build. |
| Legacy | `osdqszlyyhetdnlargrn`, separate legacy org/Sydney, INACTIVE (paused). Fresh backups and dependency checks preceded disabling its GitHub deploy-to-production toggle. The whole integration/app was not uninstalled. New develop checks show Supabase Preview skipped instead of replaying prototype SQL. Nothing deleted in legacy. |
| Obsolete Vercel shell | Empty `collegepapers-v2-dev`, ID `prj_O8nyY1qiN4s9txQt3ChiHGaRDrqt`, was removed under explicit prior authorization after replacement proof. It had zero deployments/Git/integration bindings and only an unused default hostname. Proof: `backups/infrastructure-cleanup-20261212/empty-dev-verification.json`. `old-collegepapers` (`prj_J2HVups5fr7R7wur30AQtK0r2S3j`) retained untouched. |

GitHub Development secrets: `DEV_DATABASE_URL`, `VERCEL_TOKEN`, `DEV_ACCESS_PASSWORD`; Production secrets: `PROD_DATABASE_URL`, `VERCEL_TOKEN`. Both have project/org variables; Development also its Supabase ref, Production the temporary recovery ID. Provider credentials are scoped to trusted workflow steps, never app runtime or PR fixtures. Public/fork fixtures use disposable loopback Supabase. Action versions are pinned to verified upstream commit SHAs. The deployment token is powerful, so keep branch/workflow control trusted.

### Data, migrations, backups and proof

- Historical failed main check `149692739193` (`42P07`, `papers` already exists) came from the legacy integration replaying prototype migration `20261105000100`. Do not retry/reset legacy. Canonical empty-target baseline starts `20261127062608`; exclude prototypes and destructive reset `20261127062558`. Existing production history is reconciled, not replayed.
- The migration runner preserves five historical prototype aliases and security/flags aliases (`20261209124504 → 20261210120318`, `20261209180000 → 20261210120339`). Fifteen exact historical checksum pairs are reviewed in `.github/migration-baseline.json`. CLI terminal-semicolon and multi-statement serialization regressions passed; the suspected literal-newline bug was disproved.
- `20261211160142_restrict_audit_sequence_browser_access.sql` is applied to dev only. It revokes PUBLIC/anon/authenticated access to the audit sequence while retaining service writes, without changing rows or sequence values. Production already has those permissions; applying/recording the canonical migration still requires approval. Final read-only checks: dev no pending SQL; production only this one pending migration.
- Both schema fingerprints match across866 covered application objects: `8d62bca43639cc03667d1234c4e465d71ea3b3d8892bd9db16d0e7c5559a5d6d`. Heads: dev `20261211160142`, production `20261210120339`. Coverage/exclusions are explicit in `.github/scripts/schema-fingerprint.sql` and the runbook; enum labels, view bodies, sequence parameters, schema ACLs, managed internals and automatic partitions are outside this fingerprint and need review. After an approved apply, update the reviewed baseline head before subsequent deployments. UI-only changes skip SQL apply.
- Private full archives: `backups/legacy-fresh-20261211T120245Z`, `backups/v2-full-20261211T123656Z`; SHA256 and full archive decoding passed. Legacy eight-table restore and all10 Storage objects verified. V2 supplementary catalogue/PDF/logo backup `backups/export-2026-12-10T13-56-15-776Z` and operational/Auth metadata backup `backups/v2-operational-2026-12-11T02-17-41-514Z` retained. Today all7 live PDFs and both live logos matched stored/backup hashes.
- New local in-memory V2 recovery rehearsal restored81 COPY data sections including application/Auth/Storage metadata,2 sequence positions and post-data constraints/indexes/triggers/policies; verified7 published papers,9 objects,1 Auth user. Bundled btree_gist/pg_trgm were used. Evidence/script: `backups/recovery-rehearsal-20261212/`. Ownership/ACL and managed Auth/Storage HTTP service, cron/net/Vault operation were not exercised; do not claim a full managed-service restore. No real data payloads/hashes/password fields were printed or committed.
- Hosted 19-paper lifecycle passed against isolated dev: admin auth/upload/finalize/publish, search/filtering, eligibility, signed PDF bytes, bookmarks, cross-institution denial, SSR/audit checks and Testing Mode RBAC/CSRF/logout retention/analytics exclusion. Exact-ID cleanup left all persistent demo rows/file metadata and owner identity/roles unchanged; post-cleanup paper/object/user/role counts1/1/1/1. No production canary writes. Real production candidate probes were non-writing: reads, denied admin, paused worker and empty analytics batches.
- Local suite:227 passed,0 failed; lint/build passed, independent review gates passed. Green development Actions [48940855892](https://github.com/omsahuhai/collegepapers/actions/runs/48940855892) includes disposable fixture/schema/deployment gates; retry after free TLS provisioning succeeded. The first run deliberately stopped before aliasing on an incorrect share-header protocol; fixed to private `_vercel_share` bootstrap plus `_vercel_jwt` cookie. Only newly created600-second candidate tokens are used/revoked, with same-origin enforcement and sanitized failures. No permanent project-wide bypass was created.
- Cleanup now rejects both real refs and verifies actual client URL/explicit dev configuration before any provider query. `discoverByTestPrefixes=false` consistently scopes schemes, papers, users and roots; Task8.4 uses it and no email-prefix discovery. Local CLI reads only allowlisted non-secret guard configuration; library guards stay strict. Existing private/gitignored `.env` now points to isolated dev, mode0600, AI=false; unrelated settings preserved. `npm run check:env` passes. Never print or commit that file.

### Secure credential retrieval

Generic Keychain service prefix **`CollegePapers cutover `**, account **`omsahu`**, login keychain **`/Users/omsahu/Library/Keychains/login.keychain-db`**. Existing suffixes: `production_pg_password`, `development_pg_password`, `legacy_pg_password`, `supabase_setup_token`, `vercel_release_token`, `development_access_password`, `development_testing_signing_secret`, `development_admin_password`. New preparation suffixes: `production_candidate_http_key`, `production_testing_signing_secret`. Dev gate username `developer`; independent dev admin `developer@collegepapers.site`, initial password change required. No student login was added.

Inspect through Keychain Access locally. For programmatic use, capture `security find-generic-password -s <service> -a omsahu -w` privately inside a subprocess; never stream values to tool output, chat, logs or process arguments. Pass DB passwords in `PGPASSWORD`/`SUPABASE_DB_PASSWORD`; CLI DB URLs are passwordless process arguments. Session pooler `aws-0-ap-south-1.pooler.supabase.com:5432`, database `postgres`, user `postgres.<verified-ref>`, SSL required. GitHub uses existing macOS Git credential storage, captured in memory. On the final read-only recheck, saved `supabase_setup_token` returned401 and no alternate Supabase CLI credential was found. The connected plugin confirms both V2 projects healthy/free but cannot access the separate legacy project; current legacy status cannot be reconfirmed with that scope. Database passwords, GitHub and Vercel credentials work. Renew management access securely before API-key retirement, or have the owner retire the recorded old key in the dashboard only after verified replacement live/recovery. Never request another DB password reset for this management-token issue. Reuse helper `/private/tmp/cp-infra.py` after inspection; do not print secret-bearing returned payloads. Credentials/roles backups remain private and ignored.

### Exact remaining sequence and approval boundary

1. Record/review the last workflow/CLI/docs follow-up on develop and complete its latest CI/PR checks. A new draft develop→main PR is the review surface; PR#5 is historical. Never overwrite unrelated changes or delete private backups.
2. Obtain explicit founder approval for that reviewed PR, the single non-data REVOKE migration, production promotion and coordinated old-key revocation. Current public routing remains on3w. The unreleased candidate/recovery above prove replacement-key compatibility; production workflow must stage/test the exact new main SHA again before promoting it.
3. Only after approval: merge the reviewed head, dispatch manual SHA-pinned Production workflow, approve the matching protected Environment job under owner authorization. Fixture and current-main/rollback/staging gates precede SQL; recheck main immediately before SQL, then reverify/promote the same candidate and confirm exact live mapping. Preserve held auto-assignment and verify production indexing/security/data and development isolation.
4. After live and compatible B recovery pass with the replacement key, revoke **only** old shared key ID19303f8b-0716-4992-92d3-822eeb786565. Verify old credential rejected and new live/recovery succeed. Do not rotate JWT signing keys or reset passwords. Update the Production schema baseline head after the approved apply, clear the temporary rollback override and retain verified recovery evidence.
5. Cleanup obsolete architecture/fixture branches only after release/credential isolation and useful-commit preservation are proven. Retain paused legacy Supabase and `old-collegepapers`. Keep AI paused; do not provision worker authorization or paid services. Managed-service restore limitations remain documented.

Rollback is to compatible **V2**, preferably the verified replacement-key recovery ID above during this rotation. Reassign/roll back production only within approved release/recovery scope. Code rollback does not undo database/storage writes, Auth changes or key revocations. The current SQL is backward-compatible and has no row changes. Do not resurrect V1 or revoke the live key before replacement and recovery checks pass. Historical planning memory: `/Users/omsahu/Created/Code/Obsidian/collegepapers.in/College Papers Major Update/Context/DECISIONS_LOG_AND_MEMORY.md`; earlier Make AI Agents path is stale.

---

> **Infrastructure update:** The live V2 production Supabase ref is `inwwoxirmmmhtjpdeflm`. The historical ref `osdqszlyyhetdnlargrn` is legacy. Never run mutating tests against either project. Hosted tests require a separate project and an explicit `COLLEGEPAPERS_DEV_SUPABASE_REF`. Production releases and migrations require founder approval. AI remains paused.

> **V2 production binding:** Production deployments use
> `NEXT_PUBLIC_V2_SUPABASE_URL`, `NEXT_PUBLIC_V2_SUPABASE_PUBLISHABLE_KEY`,
> and the server-only `V2_SUPABASE_SECRET_KEY`. The production selector is
> `VERCEL_ENV=production` or `NEXT_PUBLIC_COLLEGEPAPERS_ENV=production`.
> Missing V2 values fail closed rather than falling
> back to other project credentials. Preview and local environments retain the
> existing Supabase variable names. Production worker authorization uses
> `V2_AI_WORKER_SECRET`; leave it unset while worker execution is paused.

> **Purpose:** Current application and operations handover. Work on `develop`; release reviewed commits through the founder-approved production workflow.
> **Canonical Rules & Templates:** `.agents/Standard Preamble.md` and `.agents/Standard Report.md`.

---

## 1. Project Identity

| Attribute | Value / Rule |
|---|---|
| **Product** | **CollegePapers** (`collegepapers.site`) — Next.js App Router, Supabase (PostgreSQL, Storage and Auth), and Vercel. The V2 branch pins Next.js 16.5.1. V2 is live in production. |
| **Git Repository** | `omsahuhai/collegepapers` |
| **Working Branch** | `develop` for ongoing work; production changes require founder approval |
| **Development Supabase Ref** | `ezbssbftfoxedcgshpjn` (`collegepapers-v2-development`, Mumbai). Preview credentials and Auth are independent of production. |
| **Production Supabase Ref** | `inwwoxirmmmhtjpdeflm` — real production data. Mutating tests are forbidden. |
| **Vercel Deployment Scope** | One `collegepapers` project. `develop` uses protected Preview and `dev.collegepapers.site`; `main` releases to `collegepapers.site` only with explicit founder approval. Automatic Git builds are disabled in the reviewed infrastructure change. Region `bom1` matches both databases. |
| **Key Client & Server Boundary** | Public catalogue reads use `lib/supabase-public.js` (`anon`/publishable key under RLS). `lib/supabase.js` uses `SUPABASE_SECRET_KEY` / service role and must never reach client bundles. Local `.env` may still contain production credentials. Mutating scripts must reject both production and legacy refs and require the explicit development ref. Never run `test:all` against the local file without verifying its target. |
| **Main NPM Commands** | `npm run check:env`, `npm run check:clean`, `npm run export:catalogue`, `npm run extract:dryrun`, `npm run seed:volume`, `npm run admin:create`, `npm run test:env`, `npm run lint`, `npm run build` |
| **Root Client Telemetry** | The current V2 `app/layout.js` omits Vercel Analytics and Speed Insights. First-party `POST /api/analytics/events` client wiring and DPDP consent UI remain deferred. |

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
- **D6:** *Not documented in checked-in repo files or recorded session transcripts (`backend-requirements.md` referenced in `docs/architecture/01-v2-gap-analysis.md#L8` is outside the repo). Verify with founder before assuming any D6 semantics.* (Acknowledged in `docs/FUTURE_WORK.md` §6 regarding Vercel Hobby commercial-use terms before revenue launch.)
- **D7 (`pg_cron` Worker — Implemented in Phase 7):** Asynchronous AI processing (`paper_processing_jobs`, `paper_intelligence`, `paper_questions`, `paper_comparison_groups`, `question_clusters`, `group_analytics`) runs via `pg_cron` (`*/5 * * * *`) + `pg_net` (`290000ms` timeout) + `supabase_vault` calling `private.trigger_ai_worker_call()` -> `POST /api/internal/ai/process-jobs`. Both `semester_exam` and `internal_exams` papers auto-enqueue on publish (`POST /api/papers/publish`) and cancel active jobs on unpublish (`POST /api/papers/unpublish`); `paper_intelligence.extracted_text` is never persisted (`NULL`).
- **D8 (Phase 7 AI Pipeline & Quota Rules):**
  - **Model & Worker Auth:** `GEMINI_AI_MODEL=gemini-3.5-flash-lite` and `AI_WORKER_SECRET` configured in `.env` and Vercel Preview (`architecture/database-v2`), with `ai_worker_secret` and `vercel_protection_bypass` stored in `supabase_vault`.
  - **Comparison Group Identity (`7.2b` / `7.2d`):** `paper_comparison_groups` ignores `examination_session` and groups by institution + exam category + program + scheme + semester + (`scheme_subject_id` XOR `offering_local_subject_id`) + (`assessment_type_id` for `internal_exams`, `NULL` for `semester_exam`), isolating `CIA I` vs `CIA II` while supporting local electives.
  - **Zero-AI Historian (`7.2c`):** `lib/ai/historian.js` makes zero Gemini/paid AI calls (deterministic text normalization + Jaccard `0.65` clustering + analytics). `paper_extraction` is claimed before `group_analysis`. On every recompute, `complete_group_analysis_job` clears `question_clusters` and inserts fresh clusters instead of appending.
  - **Read-Only Existing Modals vs Live Assistant (`7.4`) & Current Pause (`2026-12-09`):** `GET /api/ai/paper-analysis` and `POST /api/ai/pass-strategy` are zero-AI read-only routes for pre-computed data. On the student UI, `PaperRow.jsx` renders an `"AI"` button that currently opens `ExamIntelligenceModal.jsx` as a coming-soon notice (`"AI is coming soon!! Specially built for your college syllabus and papers"`) without fetching `/api/ai/paper-analysis` or exposing `PassTomorrowModal.jsx`. Additionally, all live Gemini calls (`lib/ai/extractor.js`, `lib/ai/assistant.js`, `POST /api/ai/assistant`, `POST /api/internal/ai/process-jobs` `paper_extraction`, `POST /api/papers/publish` auto-enqueue, and `paper_extraction` manual retries) are temporarily paused via `isAiPaused()` (`lib/ai/pause-state.js`, active whenever `AI_PROCESSING_ENABLED !== 'true'`) after upstream `503` high-demand errors (`0` output tokens); see `docs/FUTURE_WORK.md`.

### Resolved Architectural Ambiguities (`Ambiguity 1`–`3`)

- **Ambiguity 1 (Scheme Adoption Batch Ranges — ADR-06):** Option 1 adopted — strict non-overlapping `batch_start` / `batch_end` intervals per offering in `offering_scheme_adoptions`, enforced using generated `int4range` column `batch_range` and `btree_gist` exclusion constraint `offering_scheme_adoptions_no_overlap`.
- **Ambiguity 2 (Elective & Local Subjects — ADR-07):** Option 2 adopted ("Authority Base + Local Extension") — core shared subjects live in `scheme_subjects`, while colleges may register local electives under `offering_local_subjects`. `public.papers` references exactly one via check constraint `papers_subject_xor`.
- **Ambiguity 3 (Autonomy Transition History — ADR-08):** Option 3 adopted — `'autonomous_successor_of'` relationship type in `institution_relationships` with generated `daterange` (`valid_period`), strict date check (`valid_until IS NULL OR valid_until > valid_from`), and `btree_gist` exclusion constraint `institution_relationships_no_overlap`, preserving student access to past pre-autonomy university papers.
- **Additional Resolved Questions (Tasks 1.2 & 8.9):**
  1. Storage key prefix uses conducting/authority college/university code (`question-papers/{code}/{program-code}/{scheme-code}/semester-{n}/{subject-code}/...`).
  2. Primary offering display title uses `institution_course_offerings.display_name`.
  3. `institution_admin` may manage their own institution's `offering_local_subjects`, while `super_admin` manages shared `scheme_subjects`.
  4. **Scheme authorship is separate from offering a course (Task 8.9):** Creating an `academic_schemes` row with `authority_institution_id = university_id` only marks that university as the scheme author. A university or college shows a course/program and its papers on the student site **only** when it has an active row in `institution_course_offerings` (with adopted scheme).

---

## 3. Navigation Structure

### Part A — Student-Facing Funnel (`app/` & `lib/data/catalogue.js`)

Restored in Task `8.9` to match the live production site's exact multi-step layout, breadcrumbs, back button, and theme toggle:

   - **Home (`/`, `app/page.js`) & Levels 1–3 (`colleges`, `[institution]`, `[offering]`, `[semester]`):** Use `export const revalidate = 60` (`60s` ISR via `lib/supabase-public.js`), automatically invalidated via `revalidatePath` in `lib/admin/audit.js` on admin catalogue writes (`institutions`, `relationships`, `programs`, `schemes`, `semesters`, `scheme_subjects`, `offerings`, `adoptions`, `local_subjects`). Level 4 (`[subject]/page.js`), `/api/papers/list`, and `/api/download` remain `force-dynamic` to preserve live D1a/eligibility rules, while `PapersFilterBar.jsx` filters Exam Type & PYQ Year purely client-side (`history.pushState`) when `category` is unchanged.
1. **Home (`/`, `app/page.js`):**
   - Calls `listInstitutions()` (`supabasePublic` / `anon` under RLS).
   - Lists **top-level active institutions together**: both `university` and `autonomous_college` (`institution_type IN ('university', 'autonomous_college')`), since autonomous colleges have no parent university to go through.
   - `university` cards link to `/institutions/[institution]/colleges`.
   - `autonomous_college` cards link directly to `/institutions/[institution]`.
2. **University College & Campus Selector (`/institutions/[institution]/colleges`, `app/institutions/[institution]/colleges/page.js`):**
   - Calls `listAffiliatedColleges(code)` using time-bounded active affiliations (`institution_relationships` with `relationship_type = 'affiliated_to'`, `valid_from <= CURRENT_DATE`, and `valid_until IS NULL OR valid_until > CURRENT_DATE`).
   - Also checks whether the university conducts active direct on-campus `institution_course_offerings`; if so, renders a `"<University Name> (Teaching Departments / Campus)"` card linking directly to `/institutions/[institution]`. If a university only authors schemes for affiliated colleges and has zero active offerings of its own, that campus card is not shown.
   - Renders via `components/funnel/CollegeSelector.jsx`, or shows a clear empty state when zero active affiliated colleges and zero campus offerings exist.
3. **Institution Offerings Selector (`/institutions/[institution]`, `app/institutions/[institution]/page.js`):**
   - Calls `getInstitutionOfferingsOverview(code)` (`anon`/RLS, `React.cache`, no subjects fetched) and `resolveParentUniversityForInstitution(id)` in parallel (used for breadcrumb navigation back to the university's college list when coming through an affiliated college).
   - Renders `components/funnel/CourseSelector.jsx` showing only active `institution_course_offerings` owned by that institution, each linking to `/institutions/[institution]/[offering]`.
4. **Semester Selector (`/institutions/[institution]/[offering]`, `app/institutions/[institution]/[offering]/page.js`):**
   - Calls `getInstitutionOfferingSemesters(code, offeringCode)` (`React.cache`, scoped to that offering's semesters without fetching subjects) and renders `components/funnel/SemesterSelector.jsx`, each linking to `/institutions/[institution]/[offering]/[semester]`.
5. **Subject Selector (`/institutions/[institution]/[offering]/[semester]`, `app/institutions/[institution]/[offering]/[semester]/page.js`):**
   - Calls `getInstitutionOfferingSemesterSubjects(code, offeringCode, semesterNumber)` (`React.cache`) to list active `scheme_subjects` from adopted schemes and institution-specific `offering_local_subjects` for that semester via `components/funnel/SubjectSelector.jsx`, each linking to `/institutions/[institution]/[offering]/[semester]/[subject]`.
6. **Subject Paper Archive & Download (`/institutions/[institution]/[offering]/[semester]/[subject]`, `app/institutions/[institution]/[offering]/[semester]/[subject]/page.js`):**
   - The local SEP-01 implementation requires the Previous-year Papers flag for access to the subject archive and student paper APIs. AI Paper Intelligence controls the visibility of the existing student AI button and its read-only analysis API.
   - Resolves context via `getInstitutionOfferingSemesterSubjects(...)`, `listVisiblePapersForStudent(...)` (using batched `filter_visible_papers_for_institution` RPC), and `resolveParentUniversityForInstitution(...)` in parallel (`Promise.all`). `GET /api/papers/list` shares `listVisiblePapersForStudent`.
   - Renders `PaperArchive.jsx`, `PapersFilterBar.jsx` (`Category: regular|private`, `Exam Type`, `PYQ Year` — always kept mounted even when a category has `0` papers, showing an empty-category notice via `lib/paper-archive-state.js`), `PaperRow.jsx` (with `"AI"` button), `QuickPreviewModal.jsx`, and `ExamIntelligenceModal.jsx` (currently showing the AI coming-soon notice).
   - Downloads hit `GET /api/download?id=...&institution=...&category=...`, which re-runs `is_paper_visible_to_institution` before issuing a 60-second signed Storage URL (`302` redirect). Student filenames are formatted via `buildPaperDownloadFilename()` (`lib/paper-download-filename.js`) as `<Subject>_Sem-<Semester>_<ExamOrAssessment>_<Course>_<Year>.pdf` (e.g. `Data_Structure_Sem-2_Semester_Exam_BCA_2026.pdf`, `Cyber_Security_and_Cyber_Law_Sem-1_CIA-1_BCA_2026.pdf`) rather than the upload filename.
   - Bookmarks (`components/SavedPapersDrawer.jsx`) store local-first v2 identifiers in `localStorage` under `'saved_pyqs'` with legacy resolution via `GET /api/papers/by-id`.

New PDF uploads are rewritten during finalization to remove document properties and standard metadata streams. The finalized object’s hash and size describe the cleaned bytes. Previously finalized objects require separate cleanup. See `docs/database-v2/STORAGE.md` for failure handling and scope.

### Part B — Admin Panel (`app/admin/`, `lib/admin/`)

1. **Authentication, Cookies, Roles & Environment Safety (`Tasks 8.1`–`8.3`, `8.6`):**
   - Admins sign in at `/admin/login` (`POST /api/admin/auth/login`), which stores Supabase JWT tokens in `HttpOnly` cookies (`cp_admin_access_token` / `cp_admin_refresh_token` in `lib/admin/constants.js`) plus a 15-second HMAC-SHA256 verified session cache cookie (`cp_admin_session_cache`, `lib/admin/session-cache.js`). `middleware.js` and `lib/admin/session.js` trust that 15s cache (and in-memory Node LRU cache for Bearer tokens) instead of hitting Supabase Auth remotely on every click — revocations take effect in DB immediately and in active browser cookies within `<= 15s`. API routes use `requireApiAdminSession()` (`lib/admin/session.js`), which accepts both `Authorization: Bearer` headers and same-origin cookies (`verifyCookieCsrf`) and resolves active role from `public.admin_roles`.
   - Three roles exist: `super_admin` (`institution_id IS NULL`), `institution_admin` (scoped to one `institution_id`), and `paper_editor` (scoped to one `institution_id`). Soft-revoked accounts (`is_active = false`) lose access immediately via `private.has_role()` and `requireApiAdminSession()`.
   - New or password-reset admin accounts start with `must_change_password = true` and are locked to `/admin/change-password` until they rotate their temporary password.
   - `AdminShell` shows a persistent header badge resolved by `resolveAdminEnvironmentBadge()` (`DEVELOPMENT`, `PRODUCTION`, or `UNKNOWN`) without exposing the raw Supabase project ref in the UI.
2. **3-Section Top Navigation (`Task 8.9`, `ADMIN_NAV_ITEMS` in `lib/admin/constants.js`):**
   - **Dashboard (`/admin`):** Shows read-only KPIs, an Attention Queue, a read-only **User Analytics** subsection (`daily_interaction_rollups` + `daily_search_term_rollups` with server-side role scoping and `"No tracking data yet"` empty state), recent activity, and navigation cards linking to secondary admin screens.
   - **Edit (`/admin/edit/[[...path]]`, `AdminEditWorkspace.jsx`):** One guided workflow mirroring the student funnel (`Institution -> Offering -> Semester -> Subject -> Papers`). It reuses the same student selector components (`CollegeSelector`, `CourseSelector`, `SemesterSelector`, `SubjectSelector`), adds `"View as student"` links at each level, supports authoring global programs/schemes (`super_admin`) vs adopting existing schemes (`super_admin` / `institution_admin`), supports multiple offerings/batches per institution, and embeds `SinglePaperUploadWizard` and `PapersListManager` directly at the subject level.
   - **AI Management (`/admin/ai` & `/admin/papers/[id]/intelligence`):** Queue health counts, `dead_letter` job inspection and `super_admin`-only manual retry (`POST /api/admin/ai/jobs/retry`), comparison group analytics browser, global daily token budget view, and per-paper extracted question hierarchy tree.
3. **Secondary / Direct Routes (`ADMIN_SECONDARY_ROUTE_RULES` in `lib/admin/constants.js`):**
   - `/admin/institutions` (`super_admin`, `institution_admin`) — institution CRUD (`super_admin`-only writes), direct one-step logo upload/replace/remove + optional `1:1` square crop (`POST`/`DELETE /api/admin/institutions/logo`, `institution-logos` public Storage bucket capped at `51,200` bytes / `50 KiB` PNG/JPEG/WebP with zero compression), and time-bounded `institution_relationships`
   - `/admin/curriculum` (`super_admin`, `institution_admin`, read-only for `paper_editor`) — tabs for `Programs & Schemes`, `Offerings, Adoptions & Local Subjects`, and `Assessment Types` (dependency counts via `admin_curriculum_dependency_counts` SQL RPC)
   - `/admin/papers` (`super_admin`, `institution_admin`, `paper_editor`) — single upload wizard (`SinglePaperUploadWizard` with drag-and-drop `.pdf` selection via shared `uploadSinglePaperPipeline()`), search/filter console (`!inner` join on `paper_student_categories`, unclipped beyond 1,000 rows), eligibility & D1a visibility overrides, publish/unpublish *(bulk upload UI removed in Task `9.2`, deferred to `docs/FUTURE_WORK.md`)*
   - `/admin/analytics` (`super_admin`, `institution_admin`, `paper_editor`) — comparison group analytics UI
   - `/admin/audit` (`super_admin`, `institution_admin`, `paper_editor`; CSV export `/api/admin/audit/export` `super_admin` only) — redacted keyset-paginated audit viewer (`redactAuditPayload`)
   - `/admin/roles` (`super_admin` only) — admin provisioning, role updates, soft revoke/reactivate, temporary password reset
   - `/admin/feature-flags` (`super_admin` only, local SEP-01 implementation) — project-specific switches with server enforcement and audit history
   - `/admin/health` (`super_admin` only) — worker heartbeat, cron run history, net HTTP status, Vault secret presence (`public.admin_worker_health()`)
   - `/admin/account` (all active admin roles) — voluntary password change and `revoke_user_auth_sessions`
4. **Safe Delete vs Deactivate & Processed-Paper Delete (`Task 8.10`):**
   - **Deactivate / Reactivate:** Existing `is_active = false` deactivation stays unchanged. Every catalogue manager (`InstitutionsManager.jsx`, `ProgramsSchemesManager.jsx`, `OfferingsAdoptionsManager.jsx`, `AssessmentTypesManager.jsx`) includes a **"Show inactive"** checkbox and a **"Reactivate"** (`is_active = true`) button.
   - **Permanent Delete (`<SafeDeleteModal />`, `lib/admin/catalogue-delete.js`, `lib/admin/institution-guards.js#evaluateSafeCatalogueDelete`):** Distinct **Delete** button on all 9 catalogue entity types (`institutions`, `academic_programs`, `academic_schemes`, `semesters`, `scheme_subjects`, `institution_course_offerings`, `offering_scheme_adoptions`, `offering_local_subjects`, `assessment_types`). The server runs live dependency counts across every referencing table; if count `> 0`, it returns `409` listing the exact blocking counts. If count `=== 0`, the UI requires typing the item's exact name (`confirm_name`), sends query parameters on `DELETE` (no request body, avoiding proxy blocks on `DELETE`-with-body), hard-deletes the row, and logs a full `before_data` snapshot in `audit_logs`.
   - **Processed & Published Paper Delete (`app/api/papers/delete/route.js`, `lib/admin/paper-guards.js`):** Published or AI-processed papers can now be deleted with typed-name confirmation. `SafeDeleteModal` forwards `paper_id`, `confirm_name`, and `extraPayload` (`confirm=true`) as query parameters on `DELETE` (without a request body), and `parsePaperDeleteRequest()` accepts both query-string `DELETE` parameters and JSON bodies (`POST` / `DELETE`-with-body). Deleting a paper: (a) resolves its `comparison_group_id`, (b) deletes `paper_questions`, `paper_intelligence`, and `paper_processing_jobs`, (c) removes the PDF from Storage, (d) deletes the `papers` row and logs `before_data`, and (e) forces a comparison group recompute (`enqueue_group_analysis_job(..., true)`). `POST /api/papers/unpublish` also forces `enqueue_group_analysis_job(..., true)` whenever the unpublished paper has `paper_intelligence`.

---

> **Canonical Runbooks & Architecture Docs:**
> - Admin Panel, RBAC & Audit Reference: [docs/runbooks/admin-panel-reference.md](runbooks/admin-panel-reference.md)
> - Caching, Region Colocation & Performance: [docs/architecture/04-caching-and-performance.md](architecture/04-caching-and-performance.md)
> - Testing & Real-Data Staging Safety: [docs/runbooks/testing-and-real-data-safety.md](runbooks/testing-and-real-data-safety.md)

## 4. Canonical 38 Tables, View & Key Triggers

### All 38 Tables + 1 View in `public` (Exact Real Names)

**Important naming corrections (never substitute the legacy/misremembered names in parentheses):**
1. **`institution_relationships`** *(NOT `institution_affiliations`)*
2. **`offering_scheme_adoptions`** *(NOT `institution_scheme_adoptions`)*
3. **`paper_institution_visibility`** *(NOT `paper_visibility_overrides`)*

Complete alphabetical canonical list (38 tables in `public`, plus weekly `private.analytics_events_p_YYYYMMDD` child partitions in schema `private`):
1. `academic_programs`
2. `academic_schemes`
3. `admin_roles` *(extended in Task `8.2`: `id` uuid PK, `created_by`, `is_active`, `revoked_at`, `revoked_by`, `updated_at`, single row per `user_id`)*
4. `ai_provider_budget_daily` *(server-only, Phase 7.1c)*
5. `ai_quota_daily` *(server-only, Phase 7.1c)*
6. `ai_usage_ledger` *(server-only, Phase 7.1c)*
7. `analytics_events` *(server-only, Phase 9.1 — `RANGE`-partitioned weekly by `created_at` aligned to IST Mondays; columns `id`, `visitor_identity_id` FK -> `visitor_identities(id)`, `event_type` in `('page_view', 'click', 'search')`, `target_type` <= 64, `target_ref_id` loose UUID with NO FK so analytics never block catalogue deletes, `target_label` <= 160, `page_path` <= 500, `search_query` <= 300 scrubbed at both API & DB trigger, `created_at`; zero secondary indexes beyond PK `(id, created_at)`)*
8. `analytics_ingest_rate_limits` *(server-only, Phase 9.1 — per-visitor 1-minute counter)*
9. `analytics_partition_registry` *(server-only, Phase 9.1 — tracks partition date windows & `dropped_at`)*
10. `analytics_rollup_runs` *(server-only, Phase 9.1 — records daily IST rollup completion status & timestamp)*
11. `app_settings` *(server-only, Task `9.2` — `key` text PK, `value` text, `updated_at`; seeded with `retention_days = '21'`)*
12. `assessment_types`
13. `audit_logs` *(append-only)*
14. `bookmarks`
15. `daily_interaction_rollups` *(server-only, Phase 9.1 — permanent aggregate interaction counts; loose `target_ref_id` & `institution_id`)*
16. `daily_search_term_rollups` *(server-only, Phase 9.1 — permanent aggregate search terms; k-anonymity `< 3` distinct visitors folded into `'other'` bucket with reconciling total hits)*
17. `examination_categories` *(2 permanent seed rows: `'semester_exam'` → `'Semester Exam'`, `'internal_exams'` → `'Internal Exams'`)*
18. `group_analytics` *(server-only, Phase 7.2b)*
19. `institution_course_offerings`
20. `institution_relationships`
21. `institutions`
22. `marketing_leads` *(server-only, Phase 9.1 — empty schema; insert blocked by `trg_marketing_leads_consent_guard` unless active `marketing_third_party` consent exists)*
23. `offering_local_subjects`
24. `offering_scheme_adoptions`
25. `paper_comparison_groups` *(server-only, Phase 7.2b/7.2d)*
26. `paper_institution_visibility`
27. `paper_intelligence` *(server-only)*
28. `paper_processing_jobs` *(server-only)*
29. `paper_questions` *(server-only)*
30. `paper_student_categories`
31. `papers`
32. `profiles`
33. `question_clusters` *(server-only, Phase 7.2b)*
34. `scheme_subjects`
35. `semesters`
36. `user_profiles` *(server-only, Phase 9.1 — empty schema, no auth wiring; nullable `linked_account_id` + loose academic IDs so catalogue deletes are never blocked)*
37. `visitor_consents` *(server-only, Phase 9.1 — keyed by `visitor_identity_id`, with `analytics`, `ai_conversation_processing`, and `marketing_third_party` `granted_at`/`revoked_at` timestamps; automatically carried forward when `link_guest_identity_to_account` updates `visitor_identities.linked_account_id`)*
38. `visitor_identities` *(server-only, Phase 7.1c — reused by Phase 9.1 analytics & consent)*

View:
- `public.comparable_paper_questions` *(excludes container/stem parent rows with children for Historian & cross-year Assistant retrieval; server-only)*

### Key Triggers, Extensions, Vault, Cron & Security Functions (Verified on `inwwoxirmmmhtjpdeflm`, `tgenabled = 'O'`)

| Table | Trigger Name | Trigger Function | Enforced Invariant |
|---|---|---|---|
| `audit_logs` | **`trg_audit_logs_no_update_delete`** | `trg_fn_audit_logs_immutable()` | Blocks `UPDATE`/`DELETE` on `audit_logs` even for privileged roles (Rule #13) |
| `audit_logs` | **`trg_audit_logs_no_truncate`** | `trg_fn_audit_logs_immutable()` | Blocks `TRUNCATE` on `audit_logs` |
| `admin_roles` | `trg_admin_roles_last_super_admin_guard` | `trg_fn_admin_roles_last_super_admin_guard()` | Prevents deleting, demoting, or revoking the last active `super_admin` |
| `paper_institution_visibility` | `trg_d1a_paper_visibility_guard` | `trg_fn_d1a_paper_visibility_guard()` | Blocks cross-institution visibility overrides on `internal_exams` papers (D1a) |
| `papers` | `trg_papers_internal_assessment_guard` | `trg_fn_papers_internal_assessment_guard()` | Enforces `assessment_types.institution_id = conducting_institution_id`, local-subject ownership, and re-validates existing `private`/visibility rows on `UPDATE` (D1/D1a) |
| `papers` | `validate_paper_academic_consistency` | `validate_paper_academic_consistency()` | Validates programme ↔ scheme ↔ semester ↔ `scheme_subject`/`offering_local_subject` alignment |
| `paper_student_categories` | `trg_paper_student_category_guard` | `trg_fn_paper_student_category_guard()` | Rejects `'private'` category entries on `internal_exams` papers (D5) |
| `offering_scheme_adoptions` | `trg_offering_scheme_adoptions_program_guard` | `trg_fn_offering_scheme_adoptions_program_guard()` | Ensures adopted scheme belongs to the offering's `academic_program_id` |
| `paper_questions` | `trg_paper_questions_parent_guard` | `trg_fn_paper_questions_parent_guard()` | Enforces `parent_question_id` belongs to the same `paper_intelligence_id` |
| `paper_comparison_groups` | `trg_paper_comparison_groups_assessment_type_guard` | `trg_fn_paper_comparison_groups_assessment_type_guard()` | Enforces `internal_exams` requires `assessment_type_id` belonging to `conducting_institution_id`; `semester_exam` requires `NULL` |
| `analytics_events` | `trg_analytics_events_scrub_pii` | `trg_fn_analytics_events_scrub_pii()` | Two-layer DB backstop: strips control chars, truncates field lengths, and calls `private.scrub_analytics_search_query` to redact email/phone strings from `search_query` |
| `marketing_leads` | `trg_marketing_leads_consent_guard` | `trg_fn_marketing_leads_consent_guard()` | Blocks inserts/updates unless `visitor_consents` has `marketing_third_party_granted_at IS NOT NULL` and `marketing_third_party_revoked_at IS NULL` |
| *Updated-at tables (22)* | `trg_*_updated_at` | `set_updated_at()` | Maintains `updated_at` across baseline tables, AI tables, `admin_roles`, and Phase 9.1 tables |

Core SQL security, Phase 7/8/9 RPCs, API ingest & `pg_cron`:
- `public.is_paper_visible_to_institution(p_paper_id uuid, p_institution_id uuid, p_student_category public.student_category_code)` (`SECURITY DEFINER`, `SET search_path = ''`)
- `private.has_role(p_role text, p_institution_id uuid DEFAULT NULL)` (`SECURITY DEFINER`, `SET search_path = ''`, requires `is_active = true`; used by RLS policies)
- `private.trigger_ai_worker_call()` (`SECURITY DEFINER`, `postgres`-only; reads Vault `ai_worker_secret` + `vercel_protection_bypass` and dispatches `net.http_post` with `290000ms` timeout when runnable jobs exist)
- `service_role`-only Queue & Historian RPCs (`7.1`–`7.2c`): `enqueue_paper_processing_job`, `enqueue_group_analysis_job`, `claim_next_paper_processing_job`, `complete_paper_processing_job` (auto-enqueues `group_analysis`), `complete_group_analysis_job`, `fail_paper_processing_job`, `release_paper_processing_job_no_penalty`, `cancel_paper_processing_jobs`, `get_or_create_comparison_group`, `resolve_paper_comparison_group`
- `service_role`-only Quota & Identity RPCs (`7.1c`): `get_or_create_visitor_identity`, `reserve_ai_quota`, `reconcile_ai_usage`, `link_guest_identity_to_account`, `get_remaining_quota`
- `service_role`-only Admin RPCs (`8.2`, `8.6`): `revoke_user_auth_sessions`, `admin_worker_health`
- `service_role`-only Analytics & Privacy RPCs (`9.1`): `check_analytics_ingest_rate`, `create_analytics_partition_for_date`, `ensure_analytics_weekly_partitions`, `run_daily_analytics_rollup`, `drop_expired_analytics_partitions`, `purge_visitor_data`
- Analytics Write Route (`9.1`, no page wiring yet): `POST /api/analytics/events` (`app/api/analytics/events/route.js`, `lib/analytics/guards.js`, `lib/analytics/ingest.js`) accepts batches up to `50` events (`page_view`, `click`, `search`), reuses `visitor_identities` (`cp_visitor_id`), enforces `120`/minute sanity cap, and applies Layer 1 email/phone PII scrubbing and length truncation before insert.
- Installed extensions & active `pg_cron` schedules: `pg_cron`, `pg_net`, `supabase_vault`; `ai_paper_worker_tick` (`*/5 * * * *`), `prune_cron_job_run_details` (`0 3 * * *`), `analytics_daily_rollup_and_partitions` (`45 18 * * *` — ensures upcoming weekly partitions and runs `run_daily_analytics_rollup` for yesterday IST), and `analytics_partition_retention_sweep` (`15 19 * * *` — calls `drop_expired_analytics_partitions()`, reading `retention_days` from `public.app_settings` with fallback `21`, dropping weekly partitions only if `end_date` is past the window and every day in that week has a completed post-day IST rollup).

---

## 5. Standing Rules & Operational Guardrails

1. **Rule #13 — `audit_logs` Permanent Persistence:** `public.audit_logs` is append-only (`trg_audit_logs_no_update_delete` / `trg_audit_logs_no_truncate`). `TEST_`-generated `audit_logs` rows are harmless permanent residue and **MUST NEVER** be deleted during any cleanup, ever, by any means (see `.agents/Standard Report.md#L13`).
2. **Never Disable Triggers:** **Never** execute `ALTER TABLE ... DISABLE TRIGGER` (or superuser `session_replication_role` bypasses) on `audit_logs` or any protected invariant table.
3. **Real-Data Staging & Snapshot Guard (`Task 8.7` — Replaces Pre-Pilot Zero-Row Rule):** Dev (`inwwoxirmmmhtjpdeflm`) now holds real pilot data (`PRSU`, `SAGEMMC`, `BCA`, real paper `38a5eb70-...`, storage PDF). Every DB/server test script runs `assertSafeToRunTests()` before starting (aborting if any non-`TEST_` AI job is `pending` or `processing`), captures `captureRealDataSnapshot()`, and asserts `assertRealDataUnchanged()` at exit (`scripts/lib/real-data-guards.mjs`). Verify cleanliness with `npm run check:clean` (`scripts/check-dev-cleanliness.mjs`, which checks zero leftover `TEST_` fixtures across all snapshot tables, storage, and auth users, plus `examination_categories = 2` and `audit_logs` trigger integrity). **Never** run legacy pre-`8.7` destructive test scripts against dev.
4. **Synthetic Data Discipline:** Zero real academic data (universities, colleges, programmes, subjects, schemes, papers, PDFs) may be invented or seeded. All test entities must use `TEST_`-prefixed names (`test-*` codes where lowercase regex constraints apply), created via `/api/admin/*` API routes wherever possible, and deleted cleanly afterward using `scripts/lib/safe-test-cleanup.mjs` (plus synthetic `visitor_identities`, Storage objects, and `test_*` auth users).
5. **Pilot Backup, Onboarding & Offline Extraction Tooling (`Tasks 8.7` & `8.7b`):**
   - **Backup/Export:** Supabase Free Tier does not provide downloadable dashboard backups. Use `npm run export:catalogue -- --with-files` (`scripts/export-catalogue.mjs`, `docs/EXPORT_FORMAT.md`) to save JSON across 19 FK-ordered tables plus `papers` Storage PDFs into gitignored `backups/`.
   - **Pilot Onboarding:** Follow `docs/PILOT_ONBOARDING.md` (Dry-run PDFs -> Institutions -> Programs & Schemes -> Offerings & Adoptions -> Single-paper guided upload of canary papers -> Wait for worker -> Remaining single-paper uploads).
   - **Offline Extraction Dry-Run:** Put real sample PDFs only in gitignored `local-samples/` and run `npm run extract:dryrun -- local-samples/<file>.pdf [--no-gemini]` (`scripts/extract-dryrun.mjs`), writing outputs to gitignored `backups/dryrun/`. `evaluateLocalTextUsability` (`lib/ai/extractor.js#L545`) strips URLs and repeated watermarks (such as `"collegepapers.site"`) before deciding between `local_text` and `pdf_multimodal_fallback` so phone-scan PDFs are never misclassified as having usable text.
6. **Evidence Rule & Approval Checks:** Every factual claim requires raw observed evidence (file path + line range, actual SQL output, exact HTTP status/body). Run `npm run check:env` before DB/server actions, confirm dev ref `inwwoxirmmmhtjpdeflm`, and stay strictly within each task's Approval Level (`L1`–`L5`).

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
- **Phase 8 — Admin Panel, Pilot Readiness & Safe Operations (`8.1`–`8.10`) — DONE:**
  `8.1` (Admin cookie/JWT auth foundation & protected `/admin/*` shell), `8.2` (`admin_roles` soft revocation, last-`super_admin` DB trigger guard, `/admin/roles`), `8.3` (Cookie-CSRF bridge across `/api/admin|papers|upload/*`, forced `must_change_password` flow, `/admin/institutions`), `8.3b` (`scripts/lib/safe-test-cleanup.mjs` + `/admin/curriculum` programs, schemes, semesters, subjects, offerings, adoptions, local subjects & assessment types), `8.4` (`SinglePaperUploadWizard`, `BulkPaperUploadWizard`, `PapersListManager`, multi-facet `/api/papers/admin/list`), `8.5` (`/admin/ai`, `/admin/papers/[id]/intelligence`, `/admin/analytics`, manual `dead_letter` retry), `8.6` (`Dashboard`, redacted keyset `/admin/audit` + CSV export, `admin_worker_health()` + `/admin/health`, `/admin/account` + session revocation), `8.7` (`real-data-guards.mjs`, `export:catalogue`, `EXPORT_FORMAT.md`, `PILOT_ONBOARDING.md`), `8.7b` (`evaluateLocalTextUsability` scanned-PDF URL/watermark guard & offline `extract:dryrun`), `8.9` (Student 4-step drill-down parity fix, `authorship !== offering` bugfix & paper visibility alignment, Admin 3-nav redesign with guided `/admin/edit/[[...path]]`), `8.10` (Distinct Safe Delete with `0`-dependency blocker + typed-name confirm + `before_data` audit, `"Show inactive"` + `"Reactivate"`, processed/published paper delete + unpublish forced group recompute; query-string `DELETE` fix in `SafeDeleteModal` & institution heading/selection fix in `OfferingsAdoptionsManager`).
- **Phase 9 — Analytics, Consent & Privacy Foundation (`9.1`–`9.2` — Schema & Dashboard Viewer Done; Client Wiring Deferred):**
  `9.1` (`20261206064739_analytics_consent_marketing_schema.sql`: weekly partitioned `analytics_events` in `private` schema, `POST /api/analytics/events` batch ≤ 50 & `120`/min rate limit, two-layer email/phone PII scrub, daily IST rollups with `< 3` visitor `'other'` suppression, pure-SQL `pg_cron` retention drop verifying complete rollups, `visitor_consents` keyed by `visitor_identity_id`, consent-guarded `marketing_leads`, empty `user_profiles`, and `purge_visitor_data`), `9.2` (`20261206110744_app_settings_and_retention_config.sql`: `app_settings` table with `retention_days = 21` read dynamically by `drop_expired_analytics_partitions()`, read-only role-scoped Dashboard `"User Analytics"` subsection backed by `daily_interaction_rollups` + `daily_search_term_rollups`, and removal of bulk upload UI).
- **Phase 10 — Performance, Region Colocation & Caching (`10.1`–`10.3`, plus `5222d8d` — DONE):**
  `10.1` (`9672063`: reusable synthetic-volume seed/teardown script `scripts/seed-synthetic-volume.mjs` and Phase 10 investigation), `10.2` (`88a7c9a` + `4134b05`: `vercel.json` `bom1` colocation, `20261206122433_batch_visibility_and_curriculum_count_rpcs.sql` with `filter_visible_papers_for_institution` and `admin_curriculum_dependency_counts`, `React.cache` narrowed catalogue loaders in `lib/data/catalogue.js`, and `!inner` `>1000`-row `student_category` filter fix in `lib/admin/papers-service.js`), `10.3` (`a162e00`: `15s` HMAC `cp_admin_session_cache` + Node LRU in `lib/admin/session-cache.js` / `edge-auth.js` / `session.js`, `60s` ISR + `revalidatePath` on student catalogue routes, `PapersFilterBar.jsx` `history.pushState` client filtering, `SubjectArchiveSkeleton` + `AdminSectionSkeleton`, lazy `@google/genai`/`unpdf` imports), and `5222d8d` (added `@vercel/speed-insights` `<SpeedInsights />` to `app/layout.js`). *(See [docs/architecture/04-caching-and-performance.md](architecture/04-caching-and-performance.md).)*

---

## 7. Open Items & Pending Decisions

**V2-only scope (2026-12-10).** The founder requested security hardening for the existing V2 branch and database with V1 data excluded. Keep the V1 code, records and archives as rollback evidence. The V1 migration rehearsal remains historical. Any production release still requires separate approval.

**V2 database secured (SEP-03).** The security and feature flag migrations are live on V2 staging as hosted versions `20261210120318` and `20261210120339`. All seven published papers, seven files and their paper checksum fingerprint remained intact. The five flag defaults and browser/service role boundaries were verified. See the [verification report](runbooks/v2-security-verification-report.md) for migration-ledger mapping before any future CLI push.

**V1 migration rehearsal (SEP-02, 2026-12-10).** Signed-in V1 inventory found ten published rows, three matching paper objects, seven missing paths, and no Auth users or identities. The actual V1 archive restored all eight application tables locally. The three backed-up PDFs matched live Storage and all seven institutional bucket objects were recovered and checksummed. A disposable V2 rehearsal preserved the paper IDs and hashes and passed seven checks, including local student visibility. Missing-path dispositions, managed-service recovery and production target selection remain open. See the [rehearsal report](runbooks/v1-migration-rehearsal-report.md).

**Production/development separation (SEP-01, 2026-12-09).** The [cutover runbook](runbooks/production-development-cutover.md) ties the V1 tag and verified restore to the Vercel and DNS inventory. The checked-in V2 history includes a destructive migration for an empty prototype. Never replay it over populated V1 or V2 staging. See SEP-02 for backup evidence and SEP-03 for the current V2 database and dependency verification.

**Feature flags.** The staging database has the five verified defaults. The local `/admin/feature-flags` controls require a global `super_admin`, and each changed value has an atomic audit record. Defaults enable Previous-year Papers, AI Paper Intelligence, and Pass Strategy, and disable AI Student Assistant and Experimental Features. The current student AI placeholder, Pass Strategy API and Gemini pause remain in place. The admin controls await hosted runtime verification. See the [admin panel reference](runbooks/admin-panel-reference.md).

Authoritative running register of all deferred/open items lives in [`docs/FUTURE_WORK.md`](file:///Users/omsahu/Created/Code/AI/collegepapers/docs/FUTURE_WORK.md). **Maintenance rule:** append newly deferred items to `docs/FUTURE_WORK.md` at the end of every task rather than leaving them in chat transcripts.

Summary of key open categories:
1. **Frontend / UX (`docs/FUTURE_WORK.md` §1 & §8):** Student `"Ask AI"` Assistant chat UI (API exists in `7.4`, no frontend widget yet), side-by-side PDF viewer and question-editing UI on `/admin/papers/[id]/intelligence`, `/admin/papers?published=unpublished` query filter & `15 MiB` AI PDF warning alignment, and 60 untracked Task `0.3` baseline PNGs (`docs/baseline/ui/*.png`). Note: automated DevTools browser testing (`DevToolsActivePort`) has been unavailable in the sandbox since `8.1`, so visual checks rely on Preview inspection by the founder.
2. **AI Pipeline & Quota Calibration (`docs/FUTURE_WORK.md` §3–4):** Extraction prompt tuning (`lib/ai/extractor.js`) after reviewing real `backups/dryrun/*.json` outputs from `local-samples/`, Jaccard `0.65` & label/acronym normalization against real PYQs, manual backfill/re-extract endpoint for `completed`/unqueued papers (`POST /api/admin/ai/jobs/retry` covers `dead_letter`/`failed`), calibrating guest `300`-token limit vs `~1,026` real tokens per Assistant call, optimistic concurrency on `complete_group_analysis_job` before enabling parallel workers (`ai_paper_worker_tick` currently processes 1 job every 5 minutes), and stale `'reserved'` `ai_usage_ledger` sweeper.
3. **Phase 9 Client/UI Wiring & User Auth (`docs/FUTURE_WORK.md` §4–5):** Client event buffering/flushing to `POST /api/analytics/events`, undecided `@vercel/analytics` + `@vercel/speed-insights` (`app/layout.js`) policy alongside DPDP consent (`visitor_consents`) and legal review, `user_profiles`/student login (`visitor_identities.linked_account_id`, `300 -> 900` mid-day bump, `D2 Stage 2` bookmark sync), and user-facing `purge_visitor_data` deletion flow.
4. **Infrastructure & Production Cutover (`docs/FUTURE_WORK.md` §6 & §8):** Legacy `osdqszlyyhetdnlargrn` backup/migration/rollback (`docs/database-v2/SCHEMA_REVIEW.md`), production Vault/worker URL setup, Vercel Hobby commercial terms (`D6`), Supabase free-tier auto-pause, custom SMTP vs temporary passwords, institutional copyright sign-off, and staging integration verification for the seven legacy scripts repaired in Task `11.2a` (see [testing and real-data safety runbook](runbooks/testing-and-real-data-safety.md)).

**Phase 11 and Phase 12 planning:** The founder's working checklist from the earlier planning chat remains relevant. Phase 11 has open security fixes, a session-revocation decision, staging verification of the seven repaired tests, a unified institution and eligibility scenario suite, failure audit-log coverage, and a production environment checklist. Phase 12 covers Preview end-to-end verification, a production cutover and rollback runbook with restore rehearsal, and the production database choice. The founder approves each task individually. Production cutover execution is L5 and human-only. The proposed Phase 11 task numbers 11.4–11.7 were subsequently reused for different completed fixes in `PROGRESS.md`; preserve those entries and identify the planned work by description until the founder agrees on numbering. See `FUTURE_WORK.md` for the recorded status and limits.

**Original Task 11.4 remediation:** The forward migration restricts direct browser-role writes to server-managed catalogue tables and audit reads and adds a transactional analytics consent check. SEP-03 applied the SQL and verified those grants and the active trigger on V2 staging. Analytics ingestion requires an existing active consent. Cookie cache hits no longer extend the in-memory trust window. Student AI responses omit group aggregates and clusters until source visibility can be verified; peer question evidence remains visibility-filtered. Quota settlement failures return an unconfirmed status. Prompt instructions do not guarantee semantic compliance, the provider budget uses estimates, and the visitor quota is scoped to the visitor identity. Live application behavior requires separate verification.

---

## 8. Known Sharp Edges

1. **Manual `exclude` Can Lock Out a Paper's Own Institution:**
   - Inside `public.is_paper_visible_to_institution` (`supabase/migrations/20261127072425_harden_baseline_invariants.sql#L213-L221`), Step 4 (`Manual Exclusion Veto`) runs unconditionally *before* Step 5 (`Manual Include OR Automatic Curriculum Match`). There is no exception exempting `conducting_institution_id`, so a manual `exclude` row targeting `papers.conducting_institution_id` hides the paper even from its own owning institution.
2. **Student Category Is Self-Declared, Not Identity-Verified:**
   - `student_category` (`regular` vs `private`) comes from unauthenticated visitor input (`?category=` query param / `PapersFilterBar` dropdown) and is passed to `is_paper_visible_to_institution`, `/api/download`, and `/api/ai/*`. The backend prevents `private` declarations from accessing `internal_exams`, but does **not** verify against university enrollment rosters whether a visitor selecting `regular` is actually a regular student (by design under Decision D5).
3. **Historical staging labels are obsolete:**
   - V2 is live on `inwwoxirmmmhtjpdeflm`; legacy `osdqszlyyhetdnlargrn` is paused and retained. Follow the Antigravity checkpoint above. Neither real-data project is a mutating test target.
4. **Assistant Guest `300`-Token Cap & Sequential `pg_cron` Assumptions:**
   - Because `estimateAssistantTokens` bounds per-request reservations to `[40, 240]` tokens to fit the `300`-token guest daily limit while actual Gemini calls average `~1,026` tokens, `reconcile_ai_usage` caps per-guest charges at `tokens_reserved` (`capped_to_reserved = true`, effectively ~1 question/day) while `ai_provider_budget_daily` tracks full actual spend.
   - `complete_group_analysis_job` clears `paper_comparison_groups.needs_recompute = false` unconditionally; this is safe while `pg_cron` dispatches 1 job sequentially every 5 minutes, but needs optimistic concurrency checks before enabling parallel workers.
5. **Upload `50 MiB` Limit vs AI `15 MiB` / `40`-Page Limit:**
   - Storage upload (`lib/papers-storage.js`) accepts PDFs up to `50 MiB`, while AI extraction (`lib/ai/extractor.js`) rejects PDFs above `15 MiB` (`MAX_AI_PDF_BYTES`), `40` pages (`MAX_AI_PDF_PAGES`), or `80,000` characters (`MAX_AI_TEXT_CHARS`). Large PDFs will publish successfully for students, while AI extraction will fail (`failed`/`dead_letter`).
6. **Bottom-Up Deletion Order Required (`Task 8.10`):**
   - Catalogue **Delete** is intentionally blocked (`409`) whenever live dependencies exist. To remove a mistakenly added course offering or scheme, delete leaf dependencies first in order: `papers` -> `offering_scheme_adoptions` & `offering_local_subjects` -> `institution_course_offerings` -> `semesters`/`scheme_subjects` -> `academic_schemes` -> `academic_programs` -> `institutions`. Also remember not to delete shared schemes/programs still used by other active colleges.
7. **Pure-SQL Partition Retention Window (`app_settings.retention_days`, Default `21`, `Task 9.1` / `9.2`):**
   - Because `analytics_partition_retention_sweep` is a pure-SQL `pg_cron` job running inside PostgreSQL, Next.js/Vercel `.env` variables are not readable by `pg_cron`. As of Task `9.2`, `drop_expired_analytics_partitions()` reads `retention_days` from `public.app_settings` (seeded to `'21'`, with safe fallback to `21` if absent and a hard minimum safety margin of `14` days), and still refuses to drop any weekly partition until every IST day in `[start_date, end_date]` has a completed post-day rollup in `analytics_rollup_runs`.
