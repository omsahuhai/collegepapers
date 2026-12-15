# SEP-01 CollegePapers production and development separation

> Historical verification report. Follow the [current handover](../HANDOVER.md) and [release runbook](production-development-cutover.md) before taking any operational action.

**2026-12-09 · Local preparation and release audit · Partial**

V1 code is preserved on GitHub and in a verified local bundle. Production served the same READY V1 deployment after the tag was published. The independent reviewer approved the local V2 feature-flag changes after a second test and review round. Production data preservation and the cutover are held at the founder approval gate.

## 1. Files inspected

- [Standard Preamble](../../.agents/Standard%20Preamble.md), [Standard Report](../../.agents/Standard%20Report.md), [four-agent workflow](../dev-team/README.md), [progress](../PROGRESS.md), [handover](../HANDOVER.md), [future work](../FUTURE_WORK.md), and the Obsidian architecture checkpoint under `Context/DECISIONS_LOG_AND_MEMORY.md`.
- The V1 Git tree at `ff162708b7a0db7ea9c370f9546c0b500557b09f`, including `database/schema.sql`, `database/seed_dummy.sql`, and `lib/supabase.js`.
- V2 at `aab54a3abd3c4f8cb3aa37b2f48b6f475e4f8f4d`, including the [prototype reset](../../supabase/migrations/20261127062558_drop_legacy_v2_baseline.sql), [settings schema](../../supabase/migrations/20261206110744_app_settings_and_retention_config.sql), [security remediation](../../supabase/migrations/20261209124504_security_audit_remediation.sql), [admin session guard](../../lib/admin/session.js) and existing catalogue, download, AI, Storage, admin and Saved PYQs paths.
- Read-only GitHub, Vercel, DNS and V2 Supabase management data. The connected Supabase account listed only the existing V2 project, and production database access is reserved for the founder under the current project guard.

## 2. Files created/modified (paths)

- Added the [cutover runbook](production-development-cutover.md) and this report. Updated [handover](../HANDOVER.md), [future work](../FUTURE_WORK.md), [progress](../PROGRESS.md), [schema review](../database-v2/SCHEMA_REVIEW.md), [Storage](../database-v2/STORAGE.md), [pilot onboarding](../PILOT_ONBOARDING.md), [export coverage](../EXPORT_FORMAT.md), [AI architecture](../architecture/03-ai-pipeline-design.md), [caching](../architecture/04-caching-and-performance.md), [admin reference](admin-panel-reference.md) and [test safety](testing-and-real-data-safety.md).
- Added `lib/feature-flags.js`, `lib/feature-gate-response.js`, the admin page and client view under `app/admin/(panel)/feature-flags/`, `app/api/admin/feature-flags/route.js` and the forward SQL migration. Updated admin authorization, Dashboard navigation, student paper and AI routes, the subject archive and Paper Row, and the Saved PYQs bookmark migration hook.
- Extended offline feature-flag, PDF flow and session-cache tests. Stage handoffs and the first independent review are in the Git-ignored `.pipeline/20261209-production-development-separation/` run directory.
- Created the ignored `backups/v1-production-baseline.bundle` and local and remote annotated tag `v1-production-baseline`. No application commits were made during the four-agent review. After the founder requested implementation again, the reviewed changes were recorded on the local V2 branch.

## 3. Database changes (none unless L3; list migration names)

No hosted database changes were made. The local forward migration [`20261209180000_feature_flags.sql`](../../supabase/migrations/20261209180000_feature_flags.sql) was executed against a disposable in-memory PostgreSQL test database. It seeds five keys in `public.app_settings` in a way that preserves existing overrides. It adds a service-role-only invoker RPC for a permitted global-admin change and same-transaction append-only audit entry.

## 4. Implementation details

1. Verified the current GitHub `main` SHA and production Vercel deployment. Tagged and published that exact V1 commit. Restored the code bundle into a temporary bare repository, ran `git fsck`, and confirmed the matching commit.
2. Inspected the branch, deployment history, environment variable names and targets, live apex/www responses, V2 Preview access, authoritative DNS, V2 database counts and Storage, migration history, role grants, security and performance advisors, and dependencies. The [cutover runbook](production-development-cutover.md) documents observed values and unverified account details.
3. Implemented per-Supabase-project feature settings. **ON** by default are Previous-year Papers, AI Paper Intelligence, and Pass Strategy. **OFF** are AI Student Assistant and Experimental Features. Global super administrators manage them through Dashboard → Feature Flags. Admin writes require fresh authentication and RBAC, and the database locks the active global role and flag row.
4. Enforced all student gates on the server. Existing AI and Pass Strategy endpoints continue to apply paper visibility, and the current coming-soon AI UI stays in place. Pass Strategy currently has no mounted student modal. The Assistant requires both its flag and the existing live-processing enablement. A temporarily gated or failed Saved PYQs lookup remains retryable and cannot permanently invalidate the legacy entry.
5. Recorded the order for founder-run V1 preservation, data provenance and reconciliation, an isolated restore and delta rehearsal, approvals, zero-cost environment ownership, protected/noindex development and rollback. The founder-run backup path was selected after the founder delegated the choice. It uses the existing production access boundary.

## 5. Tests executed: command + actual result (pass/fail counts). List tests you could NOT run and why.

| Check | Result |
| --- | --- |
| Starting V2 `npm run test:unit`, `npm run lint`, isolated `npm run build` | 129 passed, 0 failed. Lint and the production-mode build passed with a loopback placeholder Supabase configuration. |
| Updated V2 `npm run test:unit`, `npm run lint`, `git diff --check`, isolated `npm run build` | 155 passed, 0 failed and 0 skipped. Lint and diff checks passed. The isolated production build generated all 18 static pages and listed the new admin page and API. |
| Disposable SQL check on updated migration | 8 passed, 0 failed. It used PGlite 0.6.3 reporting PostgreSQL 19.0 with synthetic Auth/roles and the checked-in settings and operational schema. Browser roles could neither read settings nor invoke the RPC. A valid global admin update recorded the exact audit payload. An audit insert failure rolled the flag write back. |
| `git ls-remote`, `git bundle verify`, bare clone and `git fsck --full --no-reflogs` | Tag peeled to `ff162708b7a0db7ea9c370f9546c0b500557b09f` locally, remotely and after Git bundle restore. |
| Public HTTP and DNS | Apex 308 to www, www 200. V2 Preview 302 to Vercel sign-in with `x-robots-tag: noindex`. Development hostname NXDOMAIN for A and CNAME. |
| `npm audit --omit=dev --json` | **Release gate fails.** npm reported 1 critical and 4 high package findings for the current lockfile. The audit command output was summarized without changing dependencies. |

Live release-candidate UI, authenticated Preview, integrated Auth/CSRF, real signed PDF and AI responses, PG17 migration history and concurrent sessions, capacity/load verification, full production backup and restore, production delta and cross-environment writes remain unverified. They depend on the approved isolated target, founder-run backup, or live environment setup. The shared-hosted integration suite was excluded from local safety checks because the V2 staging database already contains real papers.

## 6. Errors or unresolved problems

- The existing V2 project's migration history lacks the earlier security remediation and its expected consent trigger. Some authenticated table-level grants the remediation would revoke are still present. The historical baseline includes destructive drops and cannot be replayed against populated V1 or V2 staging.
- The installed Next.js is 14.2.35 and the dependency audit has unresolved findings. Patch on a supported version and run the full affected regression matrix before an approved release. [Next.js support policy](https://nextjs.org/support-policy) · [Next.js advisories](https://github.com/vercel/next.js/security/advisories).
- Current Vercel environment metadata includes a shared Preview/Production Gemini key and broad Preview Supabase and worker secret scopes. Current Vercel protection excludes custom domains. Account entitlements, actual project/key associations, valid protected custom domain configuration and isolated capacity remain open.
- V1 database/Auth, PDF and configuration backup remain pending. No production migration, V2 deployment or DNS changes were performed. `develop` and its distinct Supabase target await a verified free topology and safe deployment scopes.

## 7. Security implications

Only the trusted server can read feature settings and call the atomic update RPC. The admin API derives the actor from a fresh verified session and reuses the existing same-origin cookie check. Unauthorized calls, malformed flags and unavailable settings fail closed. Published paper scope and signed-download authorization remain in force. Production secrets were neither decrypted nor copied to a development scope during the audit. The latest plan must replace shared Preview/Production secrets and verify project refs before creating an automatically deployed development branch.

## 8. Potential regressions

Deploying guarded code before applying the flag migration makes gated routes unavailable. Each gated request adds one scoped settings query, and the added lookup's live latency is unmeasured. Already issued signed PDFs may remain available until the existing 60-second link expiry. Existing student AI and Pass Strategy presentation are preserved, and launch of new student AI UI remains a separate change. The first review found a legacy bookmark regression, optional AI availability coupling and RPC error misclassification. The second implementation round addressed all three before repeating verification.

## 9. Manual steps required from the founder

Perform the encrypted V1 backup under existing production access, including application DB and Auth, Storage bytes and checksums, and recoverable Vercel/Supabase/Hostinger configuration, using the historical preservation procedure linked under [Recovery and historical evidence](production-development-cutover.md#recovery-and-historical-evidence). Supply the non-secret backup manifest with project ref, timestamps, counts, checksums and available free project capacity. Keep credentials and raw backup contents in the founder-controlled secure location. Approve migration and release with the source and target refs after the recovery and delta rehearsals produce a go/no-go packet.

## 10. Acceptance criteria: each one marked MET / NOT MET / NOT VERIFIED, with evidence

| Criterion | Result and evidence |
| --- | --- |
| V1 Git tag and restorable code | **MET.** Verified the remote annotated tag, the matching Vercel V1 commit, and Git restore. |
| V1 database, Auth, PDF and configuration preservation | **NOT MET.** Production backup and restore need founder access. |
| V2 audit | **MET** for the initial audit. **NOT MET** for production readiness, based on the dependency, migration and live verification gates. |
| Secure feature flags and five requested defaults | **MET** for local implementation and SQL/app verification. **NOT VERIFIED** on hosted Supabase or an authenticated Preview. |
| Real-only data migration and reconciliation | **NOT MET.** Pending inventory, target selection, approved mappings, trial restore and authorization. |
| V2 production deployment | **NOT MET.** V1 still serves the canonical domain and `main` remains at the V1 SHA. |
| Separate `develop`, V2 development project, and protected/noindex domain | **NOT MET.** `develop` had no remote ref and `dev.collegepapers.site` returned NXDOMAIN. |
| Isolation, downtime and rollback | **MET** for the Git code restore. **NOT VERIFIED** for target environments, the V1 data restore and Vercel app rollback, which require rehearsal. No release outage was introduced. |
| Zero additional cost and data safety | **MET** for this work stage. Used existing services and temporary local testing with no paid provisioning or production data writes. **NOT VERIFIED** for the proposed hosted topology. |

## 11. Recommended next task

Complete V1 preservation and restoration evidence while preparing a separate supported dependency-remediation change. Use the V1 inventory and verified free capacity to choose the production and development topology. Run the isolated V2 migration rehearsal and approve each production action against measured recovery and verification evidence.

## 12. Progress Log Update: Append one row to docs/PROGRESS.md summarizing this task (Task ID, phase, one-line description, approval level, outcome, date), and commit it in the same commit as any other changes from this task (or as its own small commit for research-only tasks).

Added a dated **SEP-01** entry in the [progress log](../PROGRESS.md). The four-agent handoffs remain local. The reviewed implementation is committed locally and the V1 preservation tag was published separately. The production migration and deployment are separate approval gates.

## 13. Audit logs persistence rule: `public.audit_logs` is append-only by design (`trg_audit_logs_no_update_delete` / `trg_audit_logs_no_truncate`). `TEST_`-generated audit log rows are harmless permanent residue and MUST NEVER be deleted during any cleanup, ever, by any means (including superuser-level trigger disabling). Their presence in the database is proof that the append-only audit design works. Teardown routines and cleanups must leave `public.audit_logs` rows permanently in place.

The read-only V2 catalog query found both audit triggers active. The feature migration only appends audit entries and changes no audit policies or triggers. No hosted audit records were altered or removed.
