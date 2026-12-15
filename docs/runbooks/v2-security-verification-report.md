# CollegePapers V2 security verification

> Historical verification report. Follow the [current handover](../HANDOVER.md) and [release runbook](production-development-cutover.md) before taking any operational action.

**2026-12-10 · SEP-03 · V2-only scope**

## 1. Files inspected

- [Security hardening SQL](../../supabase/migrations/20261209124504_security_audit_remediation.sql), [feature flags SQL](../../supabase/migrations/20261209180000_feature_flags.sql), [real-data runbook](testing-and-real-data-safety.md), and the live V2 migration ledger and grants.
- Next.js request handling, package manifests, admin authentication, the five flag gates and related test entry points.

## 2. Files created/modified (paths)

- This report, [cutover runbook](production-development-cutover.md), [handover](../HANDOVER.md), [future work](../FUTURE_WORK.md), and [progress log](../PROGRESS.md).
- The Git-ignored `backups/export-2026-12-10T12-02-10-786Z/` snapshot contains current V2 catalogue rows, seven PDFs and two institution logo objects.
- Updated the local V2 dependency lockfile, lint configuration, and affected admin request handlers for Next.js 16 and React 19. Kept the existing admin permissions, feature gate behavior, and one-minute public catalogue revalidation.

## 3. Database changes

Applied two forward-only migrations to **collegepapers-dev**, ref `inwwoxirmmmhtjpdeflm`. The provider assigned its own versions when recording the checked-in SQL.

| Checked-in SQL | Hosted V2 ledger |
| --- | --- |
| `20261209124504_security_audit_remediation.sql` | `20261210120318` `security_audit_remediation` |
| `20261209180000_feature_flags.sql` | `20261210120339` `feature_flags` |

Reconcile these aliases and the earlier known history differences before any CLI migration push. Applying the same migration body twice can fail and the full historical chain includes a destructive prototype reset.

## 4. Implementation details

The founder narrowed scope to securing the existing V2 branch and database. V1 remains the live deployment and rollback source. No V1 data entered V2. The patch moves administrative table writes behind the server, removes direct browser-role audit reads, and enforces analytics consent on insert. The V2 migration seeded the requested defaults. The intended admin controls require the reviewed application build.

## 5. Tests executed

- `npm run check:env` identified the intended V2 staging ref. `npm run export:catalogue -- --with-files` succeeded after retrying with network access. The local verifier checked all nine object sizes and the stored paper checksums where present.
- Disposable PostgreSQL passed browser/service grant and consent checks and all eight flag migration tests. Hosted read-only checks found zero remaining browser writes on 14 guarded tables, all 42 server-side write grants present, an enabled consent trigger, browser audit read denial, service audit read access, five correct flag values and both audit immutability triggers active.
- Hosted V2 retained 7 published papers, 7 PDFs, 2 logos and 1 Auth user. The ordered paper ID and checksum fingerprint remained `84cf870974a3599cf338d42811ca1613`. The four active real processing jobs remained counted. No worker tests were run.
- `npm run check:clean` passed with zero leftover test fixtures and intact real data and audit triggers.
- Clean install, lint, production-mode build with loopback configuration, all 155 offline tests, and eight isolated HTTP checks passed. Both production and full-tree npm audits reported zero findings. Unknown-institution requests returned HTTP 200 with the not-found view on both Next.js 14 and 16 in the same fixture. [Next.js 14 not-found behavior](https://nextjs.org/docs/14/app/api-reference/file-conventions/not-found).
- The independent reviewer approved the local dependency upgrade. The V2 branch and local `develop` can carry the reviewed changes without triggering a hosted deployment. Preview automation still needs a separate check of its environment bindings.

## 6. Errors or unresolved problems

The initial catalogue export encountered sandbox network restrictions and succeeded on retry. A hosted read-only privilege summary initially omitted its CTE source and the corrected query passed. ESLint 9 remains pinned because the current Next.js lint plugin peer ranges exclude ESLint 10. The full audit returned no findings for the pinned tree. Next.js still emits its middleware convention deprecation. Production deployment, cleanup of legacy migration history, and a distinct protected public dev domain remain separate work.

The security advisor still reports RLS without policies, an extension in the public schema and leaked password protection. The 20 RLS tables without policies have zero browser SELECT grants. The extension is `pg_net`, whose functions are in schema `net`. Supabase offers leaked-password protection on Pro and above, so this Free project retains the warning. Performance advisor findings also remain open. [Supabase password security](https://supabase.com/docs/guides/auth/password-security).

## 7. Security implications

V2 browser roles no longer hold direct writes to the guarded tables or direct audit reads. Service access and existing append-only audit protections remain available. The feature settings table and mutation function are restricted to the server. V1 production credentials were excluded from development.

## 8. Potential regressions

The tested server routes retain service-role grants. Any untracked consumer that wrote directly with a browser role must use an authorized server route. A hosted admin UI test against the reviewed dependency upgrade is still pending.

## 9. Manual steps required from the founder

No production action is requested under this V2-only stage. Production traffic or configuration changes retain their separate approval requirement.

## 10. Acceptance criteria

| Criterion | Status |
| --- | --- |
| V2 forward database security patches and five flags | **MET** |
| Existing V2 paper and Storage preservation | **MET** for the verified catalogue fingerprints, file backup and counts |
| V1 remains isolated | **MET**. No V1 user data or files were imported. |
| V2 dependency and application verification | Local suite, audit, build and loopback HTTP **MET**. Hosted/browser verification pending. |
| Public production change | Outside this stage |

## 11. Recommended next task

Verify the upgraded app on an authorized, protected V2 Preview with confirmed staging-only bindings. Obtain separate approval for any public production change.

## 12. Progress Log Update

See SEP-03 in the [project progress log](../PROGRESS.md).

## 13. Audit logs persistence rule

Both audit guards remained active after applying the migrations. No history was deleted, reset or rewritten.
