# Project Progress Log

> **Resumed in Codex on 2026-12-12.** The founder renewed authorization for the remaining approved work. The saved [handover checkpoint](HANDOVER.md) has been re-audited. Production stays on the established V2 release; production migrations/releases still require explicit approval.


A running, append-only log of tasks completed across the project.

| Task ID | Phase | One-line description | Approval level | Outcome (pass/fail/partial) | Date |
| --- | --- | --- | --- | --- | --- |
| BULK-UPLOAD | Admin UX | Per-file bulk review, drafts, recovery and publication | L2 | disposable fixture verification for founder review | 2026-12-17 |
| ADMIN-UX-01 | Admin UX | Admin workflows, catalogue setup and upload recovery | L2 | local fixture and screenshot-enabled browser retests passed | 2026-12-17 |
| 0.1 | Phase 0 | Repository and code audit of architecture/database-v2 branch | L1 | pass | 2026-11-26 |
| 0.2 | Phase 0 | Production database schema baseline catalog (read-only audit) | L1 | pass | 2026-11-26 |
| 0.3 | Phase 0 | Vercel Preview verification and UI baseline screenshot capture | L4 | pass | 2026-11-26 |
| 0.4 | Phase 0 | Environment variable audit and configuration mapping | L1 | pass | 2026-11-26 |
| 0.5 | Phase 0 | Development database schema catalog audit (20 legacy tables) | L1 | pass | 2026-11-26 |
| 0.6 | Phase 0 | Environment guard script and Preview build path fix | L2 | pass | 2026-11-26 |
| 1.0 | Phase 1 | Gap analysis of existing v2 schema against requirements and founder decisions | L2 | pass | 2026-11-26 |
| 1.1 | Phase 1 | Architecture Decision Records (ADR-01 through ADR-08) and Target ERD | L2 | pass | 2026-11-26 |
| 1.2 | Phase 1 | Authored clean replacement baseline migration series (1-8) and dry-run verified | L2 | pass | 2026-11-26 |
| 1.3 | Phase 1 | Applied clean replacement baseline (9 migrations) to dev, replacing legacy v2 schema | L3 | pass | 2026-11-27 |
| 1.4 | Phase 1 | Authored hardening patch migration and verified all 7 invariant gap probes | L2 | pass | 2026-11-27 |
| 1.5 | Phase 1 | Applied hardening patch migration (20261127072425) to dev, re-verified 7 probes | L3 | pass | 2026-11-27 |
| 1.6 | Phase 1 | Fix documentation tracking in .gitignore and establish running project log | L2 | pass | 2026-11-27 |
| 1.7 | Phase 1 | Relabel dev-schema-catalog as historical snapshot and track Standard Preamble | L2 | pass | 2026-11-28 |
| 3.1 | Phase 3 | Authored role model and RLS policies across all 21 tables; dry-run tested 48 matrix checks | L2 | pass | 2026-11-28 |
| 3.1b | Phase 3 | Verified and tested semesters table policy in rolled-back transaction | L2 | pass | 2026-11-28 |
| 3.2 | Phase 3 | Applied role model and RLS policies migration (20261128145223) to dev | L3 | pass | 2026-11-28 |
| 3.3 | Phase 3 | Post-apply functional spot-check of RLS policies with committed TEST_ fixtures | L2/L3 | pass | 2026-11-28 |
| 4.0 | Phase 4 | Storage bucket audit for project inwwoxirmmmhtjpdeflm (papers bucket) | L1 | pass | 2026-11-28 |
| 4.1 | Phase 4 | Secure upload/finalize pipeline, orphaned sweep, and repaired download route | L2 | pass | 2026-11-29 |
| 4.1b | Phase 4 | Security verification of upload auth, real 51MB size limit test, download denial consistency | L2 | pass | 2026-11-29 |
| 4.2 | Phase 4 | Publish/unpublish workflow, visibility override API with D1a guard, and admin list route | L2 | pass | 2026-11-29 |
| 4.2b | Phase 4 | Verification of audit logging content and admin-list scoping content | L2 | pass | 2026-11-29 |
| 5.1 | Phase 5 | Public catalogue data layer (anon/RLS) and student-facing paper listing endpoint | L2 | pass | 2026-11-29 |
| 5.1b | Phase 5 | Verification of local-subject resolution and examination-category filtering evidence | L2 | pass | 2026-11-29 |
| 5.2 | Phase 5 | Admin CRUD routes for catalogue with role scoping, constraint mapping, and audit logging | L2 | pass | 2026-11-29 |
| 5.2b | Phase 5 | Audit trigger integrity check, persistence rule enforcement, and raw role-scoping denial evidence | L2 | pass | 2026-11-29 |
| 6.1 | Phase 6 | Wire home page and institution funnel to anon catalogue data layer with screenshot validation | L2 | pass | 2026-11-29 |
| 6.1b | Phase 6 | Add university-to-college selection step with time-bounded affiliations, direct campus offerings, and UI parity | L2 | pass | 2026-11-29 |
| 6.1c | Phase 6 | Visual inspection of college selection screenshots across 6 pairs replacing byte-size proxy | L1 | pass | 2026-11-29 |
| 6.2 | Phase 6 | Wire programme/semester/subject paper-listing funnel step to /api/papers/list and /api/download | L2 | pass | 2026-11-29 |
| 6.2b | Phase 6 | Re-verify real database cleanliness across all 21 canonical tables by real name after Task 6.2 | L1 | pass | 2026-11-29 |
| 6.3 | Phase 6 | Wire Saved PYQs bookmarks (D2 Stage 1) with v2 schema, legacy migration via /api/papers/by-id, unavailable fallback, and fixed drawer links/downloads | L2 | pass | 2026-11-29 |
| 6.3a | Phase 6 | Write docs/HANDOVER.md for a fresh session covering decisions, 21 canonical tables/triggers, rules, status, and sharp edges | L1 | pass | 2026-11-29 |
| 7.0 | Phase 7 | AI pipeline audit & design doc | L1 | pass | 2026-11-30 |
| 7.1 | Phase 7 | AI job queue schema and RPCs | L3 | pass | 2026-11-30 |
| 7.1c | Phase 7 | Visitor identity, AI quota & usage ledger schema | L3 | pass | 2026-12-01 |
| 7.2 | Phase 7 | Richer question schema + AI extractor + worker route | L3/L2 | pass | 2026-12-01 |
| 7.3 | Phase 7 | Extensions, Vault, cron schedule, publish-time enqueue | L3/L2 | pass | 2026-12-01 |
| 7.3b | Phase 7 | Fix missing-parent extraction failure (prompt + validator safety net) | L2 | pass | 2026-12-01 |
| 7.2b | Phase 7 | Historian schema: generalized job queue + comparison groups/clusters/analytics | L3 | pass | 2026-12-01 |
| 7.2d | Phase 7 | Broaden comparison group identity (local subjects + internal-exam assessment types) | L3 | pass | 2026-12-02 |
| 7.2c | Phase 7 | Historian worker: clustering, analytics, automatic enqueueing | L3/L2 | pass | 2026-12-02 |
| F1 | Docs | Create docs/FUTURE_WORK.md deferred-items register | L1 | pass | 2026-12-02 |
| 7.4 | Phase 7 | Student-facing AI Assistant: retrieval, live Gemini answer, quota enforcement | L3/L2 | pass | 2026-12-02 |
| 7.5 | Phase 7 | Full end-to-end verification on live Vercel Preview (Phase 7 closeout) | L4 | pass | 2026-12-02 |
| 8.1 | Phase 8 | Admin authentication foundation & panel shell | L3/L2 | pass | 2026-12-03 |
| 8.2 | Phase 8 | Admin & roles management | L3/L2 | pass | 2026-12-03 |
| 8.3 | Phase 8 | Cookie-auth bridge, password reset & institutions/colleges admin UI | L3/L2 | pass | 2026-12-03 |
| 8.3b | Phase 8 | Retire unsafe test script + academic curriculum structure admin UI | L3/L2 | pass | 2026-12-03 |
| 8.4 | Phase 8 | Paper upload (single + bulk) & management console | L3/L2 | pass | 2026-12-03 |
| 8.5 | Phase 8 | AI pipeline inspection & analytics console | L2 | pass | 2026-12-03 |
| 8.6 | Phase 8 | Dashboard, audit log viewer, system health, my account | L3/L2 | pass | 2026-12-04 |
| 8.7 | Phase 8 | Pilot readiness: real-data safety guards, data export, onboarding playbook | L2 | pass | 2026-12-04 |
| 8.7b | Phase 8 | Extraction dry-run tool + scanned-PDF usable-text check | L2 | pass | 2026-12-05 |
| 8.9 | Phase 8 | Fix 8.8 bugs + student UI parity + admin 3-section redesign | L2/L3 | pass | 2026-12-05 |
| 8.10 | Phase 8 | Safe delete + reactivate + processed-paper delete with recompute | L2/L3 | pass | 2026-12-06 |
| 9.1 | Phase 9 | Analytics, consent & marketing-lead schema (schema + rollup, no wiring) | L3/L2 | pass | 2026-12-06 |
| 9.2 | Phase 9/8 | Analytics viewer in dashboard + remove bulk upload UI | L2/L3 | pass | 2026-12-06 |
| 10.1 | Phase 10 | Investigation only: query performance, caching safety, index gaps | L1 | pass | 2026-12-06 |
| 10.2 | Phase 10 | Fix region mismatch + N+1 visibility checks + catalogue duplicate fetches + 1000-row correctness bug | L2/L3 | pass | 2026-12-06 |
| 10.3 | Phase 10 | Fix per-request auth overhead + perceived-speed fixes + main-branch comparison | L2 | pass | 2026-12-06 |
| D.1 | Docs | Full documentation audit & evidence-based rewrite | L1 | pass | 2026-12-07 |
| 11.1 | Phase 11 | Test suite consolidation & trustworthy baseline | L2 | pass | 2026-12-07 |
| 11.2a | Phase 11 | Repair seven legacy test snapshot scopes, verified by 88 offline tests (including 7 focused tests), with staging verification deferred | L2 | pass | 2026-12-08 |
| 11.3 | Phase 11 | Read-only review of session and catalogue caching, PDF upload and extraction checks, and Assistant evidence and quota controls. Three offline checks passed | L1 | pass | 2026-12-08 |
| 11.4 | Phase 11 | Strip PDF processing metadata during upload finalization and verify the downloaded Preview sample offline | L2 | pass | 2026-12-08 |
| 11.5 | Phase 11 | Fix paper permanent delete (`SafeDeleteModal` `extraPayload` query serialization and `DELETE /api/papers/delete` query-param parsing) | L2 | pass | 2026-12-08 |
| 11.6 | Phase 11 | Keep `PapersFilterBar` mounted when switching to an empty student category (e.g. `Private`) and notify the student to try another option | L2 | pass | 2026-12-08 |
| 11.7 | Phase 11 | Format student download PDF filenames as `<Subject>_Sem-<Semester>_<ExamOrAssessment>_<Course>_<Year>.pdf` via `buildPaperDownloadFilename()` | L2 | pass | 2026-12-08 |
| Original 11.4 | Phase 11 | Remediate 11.2 and 11.3 security findings; migration and live verification pending | L2 | partial | 2026-12-09 |
| Institution-Logo | Feature | Add institute logo upload (50 KiB limit, zero compression, optional 1:1 square crop) with institution-logos bucket, one-step edit/remove, guards, and docs | L3/L2 | pass | 2026-12-09 |
| Student-AI-Placeholder | UI | Replace incomplete student AI modal/fetch with `"AI"` button and `"AI is coming soon!! Specially built for your college syllabus and papers"` modal | L2 | pass | 2026-12-09 |
| Admin-PDF-DragDrop | Feature | Add drag-and-drop `.pdf` selection (with replace/clear controls and existing 50 MiB/PDF guards) to `SinglePaperUploadWizard.jsx` | L2 | pass | 2026-12-09 |
| AI-Pipeline-Pause | Ops/Docs | Inspect Gemini `503` high-demand / 0-output-token dead letters, pause live AI calls & publish-time enqueueing via `isAiPaused()` without deleting code, and log in `FUTURE_WORK.md` | L2 | pass | 2026-12-09 |
| SEP-01 | Phase 12 | Publish and restore-check V1 Git tag, audit existing hosting and V2 staging, and prepare server-side feature flags and the gated [cutover runbook](runbooks/production-development-cutover.md) | L2 | partial | 2026-12-09 |
| SEP-02 | Phase 12 | Restore eight V1 application tables locally, verify three PDFs and seven institutional bucket objects, and pass seven isolated migration checks | L2 | partial | 2026-12-10 |
| SEP-03 | V2 security | Back up V2 staging, apply and verify browser grant, consent and feature flag hardening, and verify paper integrity | L3 | pass | 2026-12-10 |
| SEP-04 | V2 release | Add isolated V2 production credential bindings and preserve the worker pause; hosted release checks pending | L2 | partial | 2026-12-10 |

| SEP-05 | Infrastructure | Add isolated test guards, reusable fixture workflow and developer testing mode | L2 | partial | 2026-12-11 |

---

### Git History Reconciliation Notes (Verified in Task `D.1`, 2026-12-07)
- **Ad-hoc / hotfix commits without separate task rows above:** `ae1645a` (`SafeDeleteModal` query-param `DELETE` fix, post-`8.10`), `7e11550` (`OfferingsAdoptionsManager` institution display/delete fix, post-`8.10`), `5222d8d` (`chore: add @vercel/speed-insights to root layout`, post-`10.3`), and doc-only sync commits `e55cfe2`, `0218805`, `db27ca1`, `ea90bc1`, `4db2aba`.
- **Task `8.8` absence:** `8.9` references fixing `8.8` bugs, but no `8.8` commit or `PROGRESS.md` row exists in git history (exact origin `NOT FOUND` in repo).

| SEP-06 | Infrastructure | Verify reset production PG credential, fresh V2 DB archive, pause backed-up legacy, create isolated V2 dev schema and Preview bindings, reconcile migration history read-only, and add controlled Actions drafts | L2/L3/L4 | partial: hosted release and recovery gates remain | 2026-12-11 |

| SEP-07 | Infrastructure verification | Pass 186 offline tests and full isolated development lifecycle; add canonical sequence privilege hardening (dev only), matching 866-object schema fingerprints, independent dev owner admin and synthetic demo | L2/L3/L4 | partial: Actions, Vercel hostname and production approval pending | 2026-12-11 |


## Antigravity checkpoint — 2026-12-11 (historical; superseded by current handover)

- V2 remains live on the established deployment `dpl_3wMiSCpWVoNrEQsXtgh86PCp6PMV`, Production DB `inwwoxirmmmhtjpdeflm`: 7 published papers, 7 PDFs, 2 logos, 1 admin preserved. AI paused. Production release/migration approval has not been granted for the new infrastructure change. PR #5 was already merged earlier.
- Fresh legacy and V2 DB/roles backups passed SHA256 and full archive decoding. Legacy public restore/10 Storage-object recovery evidence verified; complete managed V2 recovery rehearsal remains open. Legacy integration deploy toggle disabled and legacy Supabase paused without deletion.
- Independent free dev project `ezbssbftfoxedcgshpjn` created, canonical schema installed, isolated Preview keys/Auth configured. Development audit-sequence REVOKE applied via CLI, both covered schema fingerprints now match across 866 objects. Separate owner admin and one persistent fictional TEST_ paper/course/PDF seeded; idempotent repeat passed. No production data copied.
- Development and Production GitHub Environments configured with branch restrictions and encrypted secrets; Production requires founder review. All workflow/application/instruction changes remain local and uncommitted. Vercel dev domain is associated with `develop`, but hosted development deployment, Hostinger DNS and TLS verification are pending. Empty Vercel dev shell/obsolete branches retained; `old-collegepapers` untouched.
- Earlier complete offline suite: **186 passed, 0 failed**, plus clean-install lint/build and actual isolated-dev lifecycle/Testing Mode checks. Two final CLI-serialization regression tests were added afterward and were **not run** before stop. The latest comparator/reconstruction patch, demo seeder and sequence migration need final tests/review. Read-only checks after the patch passed: dev has no pending SQL; production lists only `20261211160142_restrict_audit_sequence_browser_access.sql`, unapplied.
- Critical remaining security gate: scope cleanup does not revoke credentials in immutable old Previews. Coordinate production API-key rotation with tested new live/recovery builds and explicit approval. Production Testing Mode signer is not configured. No permanent project-wide Vercel bypass was created; automatic approval rejected that broad setting and ambiguous link revocation. Planned per-candidate expiring access remains to be rehearsed.
- Resume order: preserve/inspect → run final serialization/unit/lint/build/review gates → commit/push develop and exercise Actions/protected candidate → verify exact dev domain and give founder the recorded CNAME → finish recovery/security evidence → request approval for concrete production PR/SQL/release/rotation → verify live → cleanup last. Exact file inventory, provider IDs, Keychain item names, evidence paths and technical risks are in HANDOVER.md, with links to existing runbooks. All credentials remain private in macOS Keychain/GitHub/Vercel settings; none are recorded here.

| SEP-08 | Resume audit | Reverify local/remote checkpoint, available secure credentials, isolated Preview scopes, unchanged live data and matching schema gates; execute final serialization regressions and 189 offline tests | L1/L2 | pass; protected development deployment rehearsal next | 2026-12-12 |

| SEP-09 | Development rehearsal | Commit/push reviewed develop ee13e28; fixture CI and no-pending schema gate passed, Vercel candidate READY; correct and rehearse share-link cookie bootstrap after smoke stopped on protection redirect, and enforce actual-target/exact-fixture cleanup before hosted lifecycle checks | L2/L4 | local/hosted protection gates pass; 212 unit tests pass; Actions replay next; public routing unchanged | 2026-12-12 |

| SEP-10 | Infrastructure verification | Green development Actions48940855892; founder-added CNAME, free managed TLS and both exact-host auth layers verified; hosted19-paper lifecycle and exact cleanup preserve demo/owner1/1/1/1;223 local tests pass | L2/L4 | pass; final follow-up CI recorded separately | 2026-12-12 |
| SEP-11 | Recovery and release preparation | Restore81 V2 data sections/2sequence positions locally; verify all7PDF and2logo hashes; stage/test new-key production candidate8MB and stable-V2 recovery93q; protected main/Production approval; remove only verified empty Vercel dev shell | L1/L2/L4 | pass within documented recovery scope; production migration/promotion/old-key revocation pending explicit approval | 2026-12-12 |


## Reconciled infrastructure checklist — 2026-12-12

This is the current task checklist; historical partial rows above are checkpoint history. Evidence is the actual source/configuration, private backup reports, local test logs and linked Actions. PR [#7](https://github.com/omsahuhai/collegepapers/pull/7) reviews the accumulated develop changes; runtime/workflow head `276e208` passed CI and its final alias-retry follow-up is recorded below; production remains stable `main` `708b715`. Production approval has **not** been given.

| Original requirement | Status | Evidence / remaining condition |
| --- | --- | --- |
| A: V2 production and real data integrity | COMPLETED | Public alias still3w; read-only counts7 published/9 objects/1 Auth; all7 PDF and2 logo byte hashes verified earlier today. |
| A: Legacy backup/recoverability/pause | PARTIAL | Archive/roles checksums revalidated; eight-table and10-object recovery evidence retained. Pause/integration disable was verified earlier. Current connected plugin cannot access the separate legacy organization and saved management PAT returns401, so current pause cannot be rechecked. Managed-service recovery is outside rehearsal scope. |
| A: Failed Supabase Preview/integration | COMPLETED | Historical42P07 traced to prototype replay; legacy deploy toggle disabled. New PR/develop checks skip that integration and use canonical disposable fixtures instead. |
| A: Preserve fixture commits | COMPLETED | Useful fixture changes adapted; branch bundle restore/fsck proof and original branches retained. |
| A: Obsolete infrastructure/branches | PARTIAL | Verified empty Vercel dev shell removed; branch/old Preview cleanup waits for approved release and key retirement. old-collegepapers and legacy retained. |
| B: develop and isolated Supabase | COMPLETED | Dev ezbssbftfoxedcgshpjn healthy, separate Auth/Storage/keys/analytics; read-only count1/1/1, no production data copied. |
| B: Branch credentials/local test guards | PARTIAL | Preview/local now use dev only; real refs rejected before fixture access. Immutable historical Preview builds retain the old privileged production key until approved coordinated revocation. |
| B: dev DNS/TLS/protection/noindex | COMPLETED | Founder-added CNAME, managed certificate and exact-host platform/app access checks passed. Both app pages/APIs/assets denied without gate; authorized routes pass. |
| B: Realistic isolated test data | COMPLETED | Persistent fictional TEST_ academic structure/PDF/owner preserved after exact19-paper lifecycle cleanup; independent analytics database. |
| C: Actions/CLI development pipeline | COMPLETED | Pinned free Actions/CLI, fixture then schema/ledger check/apply/deploy; earlier green48940855892. Runtime/workflow run48985023032 passed. Documentation-head48985464722 passed fixture/schema/build but stopped on immediate custom-host SSO propagation; bounded exact-alias retry added and locally verified, hosted replay next. |
| C: Approval/migration order/UI-only/data boundary/drift/races | COMPLETED (implementation) | Protected main/Production Environment; exact SHA, staged build before SQL, current-main recheck, no-pending skip, reviewed schema/ledger baseline, serialized deployment groups and code/migrations only. Unit/failure-path tests pass. |
| C: Execute approved production workflow | PENDING | Founder approval required for PR#7, one sequence-privilege REVOKE migration, exact new-main deployment and coordinated old-key retirement. No production dispatch/SQL/promotion performed. |
| D: Testing Mode admin controls/signed cookie/logout/future auth | PARTIAL | Implemented and isolated hosted-tested; signed host-bound2h cookie, fresh superadmin+CSRF, explicit disable and logout retention. Replacement-key production staging probe passed; public production rollout requires approval. No student accounts added. |
| D: Analytics/counters/authorization/performance boundaries | COMPLETED (implementation) | Valid-cookie ingestion skips before visitor/DB/counter writes; Vercel Analytics omitted, authorization/quotas/logging unchanged. Root public rendering stays cookie-independent; unit/hosted security tests pass. |
| E: Functional/security/performance checks | PARTIAL |227 local tests, lint/build and hosted19-paper lifecycle pass; independent promotion review5/5. Supabase security:19 intended RLS default-deny INFO findings, pg_net placement and leaked-password-protection WARNs. Dev performance:16 missing-FK-index INFO,6 auth-initplan WARN,16 unused-index INFO. No unrelated schema changes made. Public homepage3 samples200,238–619ms, HIT/STALE cache, indexable; these are availability/cache samples, not load or managed-recovery proof. Final live checks wait for release. |
| E: Backup/rollback | PARTIAL | Full archive checksums pass; V2 local81-section/2-sequence/post-data restore passes7/9/1. New-key stable-V2 recovery build93q verified. Actual emergency public promotion/managed-service restoration not exercised. |
| E: Documentation/agent instructions | COMPLETED | Existing HANDOVER/runbook/Standard Preamble updated; this reconciled checklist prevents task drift. Private pipeline reports retain historical handoffs. |
| Architecture/cost/AI | COMPLETED (configured) | One CollegePapers repository/project, independent active V2 projects in confirmed free Supabase organization, Vercel Hobby; unrelated old-collegepapers and paused legacy retained. AI false/no worker secret, no new paid services. Complete credential isolation remains gated on old-key retirement above. |

**Required founder actions, collected:** approve the reviewed PR/SQL/release/key-retirement sequence. Supabase management access will need renewal for API-key retirement (saved `CollegePapers cutover supabase_setup_token` rejected401; no alternative CLI credential found), or the owner can retire the exact recorded old key through the dashboard after replacement-live/recovery verification. The connected plugin still accesses both V2 projects but cannot access legacy; no DB-password reset is needed. Never send credentials in chat. Recheck current legacy status if management access is restored; do not unpause/delete or re-run its migrations.


| Task ID | Phase | One-line description | Approval level | Outcome | Date |
| --- | --- | --- | --- | --- | --- |
| SEP-12 | Final reconciliation | Reconcile original A–E checklist, publish draft PR7, verify free plans/read-only7/9/1 and1/1/1/schema/backups/protections, resolve transient dev-alias bootstrap race with strict bounded retry | L1/L2/L4 |227 local tests pass; final hosted replay required; production approval and management-token renewal pending |2026-12-12 |

The failed807 deployment nevertheless mapped to its exact READY candidate; after propagation, a fresh deployment-scoped600-second token verified exact-host200 authorized/401 denied/noindex/no-store and was precisely revoked. No public production change. The correction adds only deployment verification retries, not application features or weaker protection. Latest CI status is linked from PR7; do not infer approval or production release from development success.

Safety-document reconciliation: corrected active testing/export/onboarding and HANDOVER guardrails that still called production “dev”; persistent demo excludes broad zero-TEST_ cleanup, development accepts fictional data only and AI remains paused. Historical reports retain their dated evidence.


## Approved production release — 2026-12-12

| Task ID | Phase | One-line description | Approval level | Outcome | Date |
| --- | --- | --- | --- | --- | --- |
| SEP-13 | Approved production release | Merge approved PR7 head0d3b315 as da9eede; fresh DB/roles/9-object backup and81-section restore; exact-main workflow48989112986; only approved sequenceREVOKE; live7PDF/analytics/admin/AI and unchanged data/schema gates pass | Explicit founder production approval | Production LIVE on dpl_2iSq7irPEtptExYyGobvkpHmEC5s; security retirement verification BLOCKED below |2026-12-12 |

Supersedes the pre-release pending-approval rows above: C production migration/release and D public Testing Mode rollout are **COMPLETED**. Production ledger35→36 adds only20261211160142; covered schema hash unchanged. All public-table fingerprints and full paper/Storage/Auth records match the fresh pre-release snapshot. Post-deletion live7PDF/security/analytics checks pass. Workflow: https://github.com/omsahuhai/collegepapers/actions/runs/48989112986 .

**BLOCKED security gate:** Old shared key19303f8b-0716-4992-92d3-822eeb786565 DELETE accepted and absent active inventory, yet old-key REST returned200 across the60-second verification window. Invalid/no-key controls401 and replacement key200. Effective old-key rejection and post-retirement old-Preview isolation are **NOT VERIFIED**. The task stopped all further infrastructure/cleanup changes; own temporary verification links were precisely revoked. No speculative JWT rotation, restart or other-key revocation. Keep recovery93q and the temporary rollback override, both databases and all retained branches/builds. Management token renewal succeeded; no credential input needed now.

Fresh evidence/backups: `backups/approved-release-20261212T145934Z/`; recovery81 sections/2sequences/post-data7/9/1, managed service/ownership/ACL restoration excluded. Current owners' next action is Supabase-side investigation/controlled old-key and old-Preview rejection retest; further remediation must respect the STOP and approval boundary. Local baseline-head/docs changes record actual applied state only, remain uncommitted and unpushed. Main still needs that reviewed baseline metadata before a future deployment; do not run another release first. See current HANDOVER.md for exact IDs/limitations and private evidence names.


## Focused revocation verification — 2026-12-12 (supersedes SEP-13 STOP)

| Task ID | Phase | One-line description | Approval level | Outcome | Date |
| --- | --- | --- | --- | --- | --- |
| SEP-14 | Revocation investigation | Correlate exact retired modern-key fingerprint in old200/current401 gateway requests;2 immutable callers503/no signed URL;3round protected-row controls; reverify live/recovery7PDF and unchanged data; record operational baseline/docs only | Explicit focused investigation + record approval | PASS for retired-key rejection and tested privileged Preview paths; standalone raw-old replay unavailable; exact lag cause unknown |2026-12-12 |

Supabase logs show matching retired-credential fingerprints at REST401/request01a26aed-7ab1-7691-b267-21c0176f821f (15:44:38.065 UTC) and visibilityRPC401/request01a26aed-90d2-704a-a075-02f8d3e33835 (15:44:43.730 UTC). Same credential previously had32 accepted requests, last15:13:20.678 UTC. The two immutable Preview download calls fail closed503/no signed URL, cacheMISS. New-key3/3 protected-row matches; invalid/no-key/anonymous-role each3/3 denied. Effective enforcement is now verified; exact propagation interval/internal cause is not. The deleted value was unavailable for a new standalone header replay; immutable callers plus official gateway identity correlation supply that old-key control.

Production/recovery all7PDF hashes, security/isolation and live Testing Mode analytics checks pass; all public-table/paper/Storage/Auth snapshots unchanged. Production stays on da9eede/dpl_2iSq7irPEtptExYyGobvkpHmEC5s; no new deployment, migration, JWT/key rotation, restart or cleanup. AI paused. Old public client configuration/cached HTML and intentionally public catalogue access are outside the privileged-denial claim; historical artifact retirement was not performed. Evidence: `backups/approved-release-20261212T145934Z/revocation-investigation/verification-summary.md` and associated sanitized JSON/logs. Pending baseline/docs recording is committed locally only; review it onto main before any future release. No further credential entry or support escalation is required for current denial; exact delay remains an optional provider inquiry.


## Infrastructure milestone closeout — 2026-12-12

| Task ID | Phase | One-line description | Approval level | Outcome | Date |
| --- | --- | --- | --- | --- | --- |
| SEP-15 | Recording integration/closure | Review06c56aa five-file scope and secrets; reverify baseline/configuration/data/protection; integrate records through protected PR; synchronize develop without a duplicate deployment | Explicit founder main integration/closure approval | CLOSED after required real head checks, PR merge and branch synchronization; production release unchanged |2026-12-12 |

Original A–E reconciliation is recorded in the current HANDOVER closeout table. Operational/runtime, data-isolation, release-approval and retired-key privilege gates passed. Commit06c56aa changes no runtime/dependency/SQL/workflow files; only baseline date/head and four docs. Main requires real Actions `fixture / v2-fixture` and `deploy` checks: one development verification deployment is required by existing protection. Final merge `[skip ci]` prevents only the redundant synchronized-develop build, never replaces those checks; no protection/workflow change or production deployment. Exact run/PR/ref evidence is attached to the closeout PR. Both baselines match/no pending migrations; prod7/9/1, dev1/1/1 and public-table fingerprints unchanged; production routing/AI pause/protected dev/Auth and credential scopes pass.

The one-time recovery override was cleared after no-active-release/current-live+stable-recovery READY checks; the tested stable recovery build remains retained and the workflow now records the then-current healthy production build. Nonblocking limits/maintenance remain explicit: full managed-service/ownership/ACL restore, load benchmarking/advisor follow-up and exhaustive historical branch/build retirement. Fixture code/bundles, legacy backups and compatible recovery are retained; no old-collegepapers/legacy/real-data deletion. No secret entry, paid service, feature or refactor is part of closure. This closure entry takes effect after the gated integration and synchronization are verified; do not infer a new public release from newer metadata-only Git SHAs.

| PRO-1 | Repository maintenance | Professionalize repository documentation, policy files and test organization | L2 | implemented: founder authorized local commit; baseline and changed lint, offline fixture builds and 227/227 unit tests passed; subsequent independent Tester PASS and Reviewer SHIP for 3d2e2bf; feature-branch hosted CI green | 2026-12-13 |


| PRO-2 | Database advisor hardening | Apply advisor candidates and partition lock follow-up to isolated development | L3 | partial: original four passed independent development Tester; Reviewer found repeated exclusive leaf lock; fifth forward migration applied to dev; independent lock/rollup Tester PASS and Reviewer SHIP on 2026-12-14; hosted integration and production gates pending | 2026-12-13 |

| PRO-9 | Search discovery | Add public sitemap, indexing safeguards, metadata, structured data and Search Console guide | L2 | independent Tester PASS and Reviewer SHIP locally (230 unit tests and 85 synthetic HTTP assertions). Founder approved implementation on 2026-12-14. Production release approval and hosted verification pending | 2026-12-13 |

## PRO-9 integration preparation — 2026-12-14 (historical gate)

| Task ID | Phase | One-line description | Approval level | Outcome | Date |
| --- | --- | --- | --- | --- | --- |
| PRO-9 integration | Integration preparation | Record verified production schema baseline and current release evidence for the reviewed SEO candidate | L2 and read-only production verification | Preparation in progress. Production workflow 49239314004 passed for main `95583ec152e7077be8c57f37e9d66359fcf81561`, with READY deployment `dpl_JBqur7BEfC8QhaiQWTzYpKMxEydv`. Production ledger has 41 entries and head `20261213144713`; 873-object fingerprint matches development. Feature head `5af87d71fcce1793530b8091a715ee0482fcd5ed` passed hosted isolated CI and prior independent tests/review. Final candidate gates and develop integration remain pending. Production release needs founder approval. | 2026-12-14 |

## Release and Antigravity handover — 2026-12-14

| Work | Implemented and tested | Merge and deployment | Remaining |
| --- | --- | --- | --- |
| PRO-1 | Repo policy, docs, and test organization. Independent Tester/Reviewer and hosted fixture passed. | [PR #9](https://github.com/omsahuhai/collegepapers/pull/9) and [release PR #11](https://github.com/omsahuhai/collegepapers/pull/11), deployed by [49239314004](https://github.com/omsahuhai/collegepapers/actions/runs/49239314004). | Deferred proposals are in [Future work](FUTURE_WORK.md). |
| PRO-2 | Five advisor migrations and admin identity correction. Independent checks covered role claims, analytics partition RLS/lock guard and rollup. | [PR #10](https://github.com/omsahuhai/collegepapers/pull/10) and PR #11. Both ledgers end at `20261213144713`. Verified 41 production / 35 development entries and matching 873-object schema digest. | Deferred advisor and coverage limitations remain in the [PRO-2 runbook](runbooks/database-advisor-pro2.md). |
| PRO-9 | 230 unit tests, 85 synthetic SEO HTTP assertions, seven Preview checks, 21 release checks, independent review and hosted CI passed. | [PR #12](https://github.com/omsahuhai/collegepapers/pull/12) to develop `6309039`; [PR #13](https://github.com/omsahuhai/collegepapers/pull/13) to main `997b055`. [Production run 49250074303](https://github.com/omsahuhai/collegepapers/actions/runs/49250074303) succeeded with migration approval disabled. Apex/www serve READY `dpl_4eX2jm286gypuq5cEUqAz1zPjthN`. | Submission and indexing requests deferred until PRO-10 deployment and verification. |
| PRO-10 | Planned Antigravity task. No repository implementation or tests found in inspected refs. | No PR or deployment verified. | Implement from founder-approved scope and verify independently. |
| Handover | Docs-only reconciliation of remote Git, Actions, read-only Supabase/Vercel and live HTTP. | No app, database, workflow or infrastructure change in this task. | Review the docs PR for integration. |

| PRO-10 | Programmatic SEO | Implement DB-driven pSEO across 6 funnel routes, regular+private & ancestor eligibility parity, bounded pagination, error propagation, batched discovery, and `<sitemapindex>` partitioning | L2 | partial: Antigravity Planner/Coder/Tester/Reviewer SHIP (lint, build, 246 unit tests, 223+26 HTTP assertions, 7,117->52 query benchmark); independent Codex review, hosted CI, and release pending | 2026-12-14 |
| PRO-10-remediation | Programmatic SEO remediation & UI parity | Remediate B1-B5, duplicate subject slug links, `discoverByTestPrefixes: false` cleanup, and restore pre-PRO-10 student UI (removing CrossLinks and extra visible SEO summaries while keeping semantic `<Link>` crawlability & all technical pSEO) | L2/L3 | verified locally (`253` unit tests, UI-parity HTTP suite, `ezbssbftfoxedcgshpjn` cache invalidation) | 2026-12-15 |

## Brand rollout & home redesign — 2026-12-16

| Task ID | Phase | One-line description | Approval level | Outcome | Date |
| --- | --- | --- | --- | --- | --- |
| BRAND-v1 | Brand rollout, UX polish & docs sync | Roll out CollegePapers brand tokens (light + ink dark mode), `BrandMark`, favicons/manifest, sticky/mobile-scroll-hide navbar (`Home`, `About`, `Saved PYQs`, theme toggle), Home hero/trust/directory, `/about` mission/legal/privacy/contact page, copyright footer, breadcrumb auto-scroll + inner shadows, fly-to-Saved-PYQs animation (`880ms`), `scripts/check-contrast.mjs`, `.gitignore`/`AGENTS.md` hygiene, and living docs sync | L2 | verified locally (48/48 contrast checks, lint, build, 254 unit tests, 24 light/dark screenshots, mobile scroll hide/reveal + breadcrumb + bookmark fly verified, 0 console errors, 0 horizontal overflow; ready for `develop` -> founder-approved `main` production release) | 2026-12-16 |
| SOCIAL-OG | Brand Open Graph previews & compact sharing | Replace legacy OG preview image with unified brand `public/collegepapers-share.png?v=2`, separate concise social previews from SEO metadata across funnel routes, centralize sharing with 1-line WhatsApp context in `lib/share.js`, and add compact `/p/[token]` paper share links | L2 | verified locally (`npm run lint`, `263/263` unit tests, `npm run build`, deployed to `develop` / `dev.collegepapers.site`) | 2026-12-16 |
| DEV-ACCESS | Staging password protection for `dev.collegepapers.site` | Replace Basic Auth with branded `/dev-access` password screen, `/api/dev-access/{login,logout}`, HMAC-SHA256 `HttpOnly` `SameSite=Lax` expiring (`12h`) cookie using separate `DEV_ACCESS_SIGNING_SECRET`, brute-force lockout, fail-closed `503`/`401`/`307`, `middleware.js` -> Next.js 16 `proxy.js` migration, `noindex`/`no-store` hardening, and read-only PII/credential audit on `ezbssbftfoxedcgshpjn` | L2 | verified locally (`npm run lint`, `263/263` unit tests, `npm run build`, E2E `next start` staging/fail-closed/expiry/production-isolation checks; headless Chrome DevTools unavailable; Vercel preview env var + `dev.collegepapers.site` Deployment Protection Exception pending deployment) | 2026-12-16 |

Live PRO-9 check covered all 14 unique sitemap URLs, including six published subject archives. Robots, apex redirect, canonicals, sharing metadata, WebSite/BreadcrumbList JSON-LD, mobile HTML, filtered and private cases, admin denial, and Development access protection passed. The sitemap took 3.8 seconds in one observation. This is a small live crawl, without load or field performance evidence. The read-only production paper digest matched the prior observation. Seven published papers had seven private linked objects with no missing links. Main and develop contained identical files, with main one release merge ahead.

## SEO launch hotfix — 2026-12-18

- Audited production main `202b27e` (READY Vercel deployment `dpl_4fNtY1XNtEenp6qBQZaKkUN5LPJF`, also the recovery target) and protected development `ae4cc9d`. The December 18 coverage export identifies six crawled-but-currently-not-indexed academic URLs. [Inspection URLs and search-intent research](runbooks/search-console.md).
- Rewrote homepage and academic metadata around verified institution/degree aliases, examination years and types. Unfiltered subject archives now render eligible paper rows and download anchors. The same synthetic mixed-category subject rendered zero anchors before and two regular anchors after, while the filtered URL returned one in both builds. Retained clean canonicals, existing share exclusion and WhatsApp metadata, category eligibility, and approved imagery. No SQL, dependency, production database, storage object, or security policy changes.
- Local gates passed: lint, Next.js production build, 271 unit tests, 333 full synthetic SEO HTTP assertions, 28 partitioned-sitemap assertions, 6 feature-disabled assertions, and 3 assertions for each lookup-error and visibility-error mode. Live baseline checks verified a regular share and PDF response and independent development denial/noindex. The individual paper canonical resolver and sitemap expansion are the immediate [follow-up](FUTURE_WORK.md).
- The integration branch targets development in PR #25 and passed hosted fixture run 50246072406. The founder chose an SEO-only release, preserving the three bulk-upload commits on develop. The candidate-only Development path ran read-only migration reconciliation and protected Preview smoke. Both required checks passed in [50248240551](https://github.com/omsahuhai/collegepapers/actions/runs/50248240551) and the temporary branch authorization was removed; main's required checks and Production reviewer protection remained in force.
- Founder-approved [PR #26](https://github.com/omsahuhai/collegepapers/pull/26) merged to main `d1128e1c8c7b7d73e85adbb8de0c4748179bb185` with the approved tree. [Production run 50249266937](https://github.com/omsahuhai/collegepapers/actions/runs/50249266937) passed with migrations disabled after the explicit Production environment review. Apex and www now serve READY `dpl_Hg7KSUhGh6Fwz5QoLSkvf3wW6HWn` at that exact SHA.
- Post-release live crawler checks passed for all six export URLs, the homepage, priority BCA semester/subject, filters, private noindex, existing share, 27-URL sitemap, approved favicon/image and protected development. Software Engineering now shows two eligible download anchors without filters. The downloaded PDF SHA-256 matches its recorded checksum. Read-only comparisons preserved all 21 published paper rows, checksums and linked objects, with zero pending migrations and matching schema baselines. Google's indexing/rankings remain for Search Console follow-up.

## Environmental Studies revision video — 2026-12-18

- The SAGEMMC BCA Semester 3 Environmental Studies archive (`/institutions/sagemmc/bca/3/AEC-01`) renders the unlisted YouTube revision video immediately after the archive heading and before the paper filters. The responsive privacy-enhanced player uses `lib/featured-videos.js` for the archive-to-video mapping and `components/funnel/FeaturedVideo.jsx` for presentation. Playback starts on request and uses YouTube's standard controls.
- The matching uses the resolved institution, offering, semester and safe subject slug. Other archives retain their existing layout. No database migration, paper update, or video file upload to CollegePapers storage is required. To replace or retire this embed, update the corresponding entry in `lib/featured-videos.js`.

## Main and ATKT archive implementation — 2026-12-20

- [Plan](architecture/05-main-atkt-implementation-plan.md). Steps 01–02 verified on feature base `eedb092` (reconciles Development `d7aadc9` with Main `d1df84d`, retaining the Environmental Studies embed). Isolated Node 24.24.0 baseline: lint, 273/273 unit tests, production build with synthetic configuration and 333 SEO HTTP assertions passed. Hosted Development `ezbssbftfoxedcgshpjn` ledger through `20261213144713`: eight published rows, eight linked PDF objects, zero incoming; all eight downloaded hashes matched and actual printed exam headers were inspected. All eight classify as Main; no identity collisions. Private evidence and manifest are outside Git. Four real pending extraction jobs observed, so hosted mutation tests are excluded. Production is outside the implementation boundary.
- Step 03: Additive Development migration `20261220072908` was applied after schema fingerprint matched the baseline (873 objects); new fingerprint 877 objects. Isolated PGlite fixture covered 32 single/batch comparisons, browser-role denial, invalid variant and legacy parity. Reviewed manifest replay was idempotent and rejected a changed hash. The actual Development backfill changed only the variant field and normal update timestamps. All eight are Main, eight objects unchanged, four pending jobs unchanged, 16 current paper/institution comparisons matched the old union and new batched predicate. The application read-only service-key listing succeeded against the Development endpoint. Production schema was not touched.
- Steps 04–08: variant-aware upload intent/finalize/publish, admin single/bulk, listing/download/share/bookmark flows, paper group/filter UI and unified SEO discovery implemented in the branch. Focused identity/finalize, bulk metadata, archive filter, bookmark/share and SEO tests passed. Synthetic public build and 333 HTTP assertions passed; desktop and mobile browser checks confirmed default papers, ATKT label, independently changing type/year, reset, history and no horizontal overflow. Existing finalization, role and AI pause behaviors retained. Pending comprehensive fixture and final review status will be recorded after the candidate gate.
- Finalization race review: `20261220075330_atomic_variant_finalization` serializes cleaned-PDF checksum commits using a transaction advisory lock, retains storage compare-and-set and existing IDs, and returns a confirmed duplicate before publication. Local SQL fixture and focused finalization tests passed; Development migration ledger matches the reviewed SQL, verified 878-object digest, eight Main rows/eight objects/four pending jobs and no browser-role execute grant.
- Candidate local release checks: 279/279 unit tests, lint, Next.js build, 333 default SEO HTTP assertions, 28 partitioned sitemap assertions, six disabled-feature assertions, three flag-error and three visibility-error assertions. Playwright on loopback fictional papers verified desktop/mobile archive filters, scroll-width parity, ATKT badge and both theme layouts; screenshots and raw logs retained in the private feature evidence directory. Broad hosted integration tests remain gated on disposable CI, never Development real-data records. Production and legacy table retirement are not part of this release candidate.

## Main/ATKT protected production release — 2026-12-20

- [PR #28](https://github.com/omsahuhai/collegepapers/pull/28) merged to develop `b89ff6aa3cbe00a01156d25e0c10d70ccdc1d6bc`. The exact updated feature fixture, lint and 279 unit tests passed ([50629343331](https://github.com/omsahuhai/collegepapers/actions/runs/50629343331)). [Development deployment](https://github.com/omsahuhai/collegepapers/actions/runs/50629806266) passed and assigned protected READY `dpl_F5YzYHV2HR9wPYki7HuAxTajitEj`.
- Production preflight matched the original 873-object schema. All 22 production PDFs were downloaded through existing authorizations, matched in byte size and SHA-256, and classified Main from printed headers. PostgreSQL archive, roles and 24 Storage objects retained in the private ignored backup `backups/main-atkt-pre-release-20261220/`. The isolated restore recovered 82 data sections, two sequence positions, 22 papers, 24 Storage records and one Auth user. Both additive migrations and the production backfill passed; wrong inventory, unexpected variant and replay checks passed. All 44 institution/paper visibility comparisons matched the old category union.
- The protected release gained the explicitly approved `prepare_main_atkt` option. It reconciles the ledger, prepares the schema and exact reviewed inventory, stages and verifies the candidate, rechecks the inventory and promotes the exact approved main SHA. The normal release path and required founder approval remain in place.
- [PR #29](https://github.com/omsahuhai/collegepapers/pull/29) merged to main `9148dfd2a1dbca09e73f61c4a14ba0b8a850a7aa`, identical to the verified Development tree. The founder approved [Production run 50630411986](https://github.com/omsahuhai/collegepapers/actions/runs/50630411986); fixture, schema/backfill, candidate smoke, pre-promotion recheck and promotion all passed. Apex/www map to READY production `dpl_65VDdEFg2ZN4YLG11KyWvvpBjJ1E`. Previous production `dpl_HWsgUbtnc8U7ZwCcoeCPpDkwCSbe` is the additive-schema recovery option for the reviewed Main inventory.
- Post-release production reconciliation found 22 published Main papers, 22 linked PDF objects and two logos. All 22 signed-download hashes matched the backup, exact inventory fingerprint matched, schema preflight passed with zero pending migrations, all 27 sitemap URLs were preserved, clean and legacy category Cyber Security URLs displayed both CIA papers, anonymous admin was denied and Development remained protected and noindex. Production workflow confirmed AI worker denial.
- The live admin writer requires a variant. Legacy eligibility rows, old overloads and nullable variant column remain for the recovery window. Step 10, including a verified variant-aware recovery option and eventual `NOT NULL`/legacy SQL retirement, remains separately approved work.
