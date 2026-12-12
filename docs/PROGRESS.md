# Project Progress Log

> **Resumed in Codex on 2026-12-12.** The founder renewed authorization for the remaining approved work. The saved [handover checkpoint](HANDOVER.md) has been re-audited. Production stays on the established V2 release; production migrations/releases still require explicit approval.


A running, append-only log of tasks completed across the project.

| Task ID | Phase | One-line description | Approval level | Outcome (pass/fail/partial) | Date |
| --- | --- | --- | --- | --- | --- |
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
