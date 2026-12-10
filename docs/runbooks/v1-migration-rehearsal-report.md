# CollegePapers V1 migration rehearsal

**2026-12-10 · SEP-02 · Application restore and PDF verification passed · Production hold**

**Scope decision after rehearsal.** The founder chose to keep V2 as its own database and exclude all V1 rows and files from V2. The results below document recovery evidence. Previous proposals about classifying or importing V1 rows are superseded.

## 1. Files inspected

- Legacy schema and fixture history at `v1-production-baseline:database/schema.sql` and `v1-production-baseline:database/seed_dummy.sql`.
- V2 catalogue, visibility, operational and hardening migrations under `supabase/migrations/`, plus the [cutover runbook](production-development-cutover.md).
- Signed-in V1 dashboard and read-only V1 catalogue, Auth and Storage inventory. Read-only V2 staging catalogue and paper inventory.

## 2. Files created/modified (paths)

- This report, the cutover runbook, handover, future work and progress log.
- Temporary PGlite rehearsal harness and output, retained in the Git-ignored `.pipeline/20261209-production-development-separation/rehearsal/`. The harness contains migration mapping evidence and does not connect to a hosted project.

## 3. Database changes (none unless L3; list migration names)

No hosted writes. One disposable PostgreSQL runtime restored the V1 application's `public` schema, table rows, constraints and indexes from the verified custom archive. A separate disposable harness applied the actual V2 catalogue and operational migrations from `20261127062608_extensions_and_conventions.sql` through `20261127062726_operational_tables.sql`, then `20261127072425_harden_baseline_invariants.sql`. The V2 harness supplied managed-schema scaffolding. Neither harness applied the destructive prototype reset or exercised the full hosted Supabase migration chain.

## 4. Implementation details

V1 in Sydney reports PostgreSQL 17.6. The inventory found 10 published paper rows, 3 matching objects in `papers`, and 7 paper paths missing in that bucket. The separate `institutes _images` bucket has 7 objects. V1 had 0 Auth users, identities, profiles, and bookmarks at the time of the query. Revalidate those counts at cutover.

The three stored papers are BCA semester 3, SAGEMMC, CIA I, Sep–Oct 2026. Current V2 staging has the corresponding subjects in `cbcs-2024` with a SAGEMMC adoption. Proposed mappings preserve paper UUIDs and legacy codes:

| V1 subject | V2 subject | V1 PDF size |
| --- | --- | ---: |
| Relational Database Management System (`BCA-301`) | `CASC-08` | 118,931 bytes |
| Software Engineering (`BCA-303`) | `CASC-07` | 143,076 bytes |
| Cyber Security and Cyber Law (`BCA-304`) | `CASE-01` | 120,460 bytes |

Seven unresolved V1 rows remain:

| V1 reference with missing PDF | Observed evidence |
| --- | --- |
| Cyber Security and Cyber Law, CIA II, Oct–Nov 2026 | Plausible V2 counterpart by institution, title, assessment and session. No V1 bytes available for comparison. |
| Software Engineering, CIA II, Oct–Nov 2026 | Plausible V2 counterpart by institution, title, assessment and session. No V1 bytes available for comparison. |
| Programming in Java, CIA II, Oct–Nov 2026 | Plausible V2 counterpart by institution, title, assessment and session. No V1 bytes available for comparison. |
| Discrete Mathematics, Semester 1, Dec–Jan 2025–26 | Paper ID appears in the V1 seed. Live path or session differs from the seed. |
| Data Structure, Semester 2, May–Jun 2025 | Paper ID appears in the V1 seed. Live path differs. The observed V2 paper is from 2026, so it does not establish a match. |
| Chemistry, Semester 4, May–Jun 2026 | Paper ID appears in the V1 seed. Live path differs. |
| Computer Fundamentals and MS Office, Semester 1, Dec–Jan 2025–26 | ID appears as a reference in the legacy demo AI seed. Provenance is unresolved. |

Preserve the seven original rows and any attached records in the backup. Keep unresolved items unpublished in the migration plan. Any alias to a current V2 row needs documented verification.

V1 and V2 each have a Sep–Oct 2026 Cyber Security CIA I row. File sizes and Storage ETags differ. No V2 staging row had the same SHA-256 as any of the three V1 PDFs. Preserve both Cyber Security candidates pending content review. Same-title matching is insufficient for deduplication.

The archived V1 application restored 5 universities, 1 college, 7 courses, 10 papers, 2 intelligence records, 14 questions, and zero profiles/bookmarks. Both Auth COPY sections contain zero rows. The archive includes 10 Storage metadata rows across two buckets. The founder provided the location of the database backup and a ZIP containing three paper PDFs. The read-only public image backup captured the other bucket's seven objects: six image keys and one zero-byte folder placeholder. All matched archived sizes and ETags and have SHA-256 entries in `backups/v1-config-evidence/institution-images/manifest.json`.

## 5. Tests executed

- `shasum -a 256 -c SHA256SUMS` passed for the supplied database dump and roles file. `pg_restore --file=/dev/null` read the full archive without error. The isolated V1 application restore parsed and loaded all eight expected public tables and applied their archived constraints.
- Verified all three PDFs directly from the founder's ZIP. Byte lengths and computed MD5 values matched the live V1 Storage sizes and ETags. All three started with a PDF header. Computed their SHA-256 values for the rehearsal.
- `node --test /private/tmp/collegepapers-feature-flag-db.j2lPEW/rehearse-v1.mjs` passed **7/7** after independent review. It verified three unpublished UUID- and SHA-256-preserving drafts, an idempotent retry, whole-batch rollback for an unmapped subject, rejection of inconsistent metadata and hash retries, and rejection of private eligibility for internal exams. The local publication canary was visible to regular students at the conducting college only.
- A scratch attempt initially lacked the Supabase `extensions` schema. Added it to the local harness and reran successfully. No repository migration was edited to accommodate the harness.
- The V2 scratch run used fixture catalogue rows with the observed target codes and verified PDF hashes. It did not upload files to Supabase, test Auth sign-in or a hosted rollback, restore the managed services, or run a complete hosted compatibility rehearsal.

## 6. Errors or unresolved problems

Seven missing source paths have no approved disposition. Supabase Auth and other project configuration capture is open. The isolated hosted topology, dependency remediation, V2 migration history, and final-delta/rollback rehearsal are pending.

The connected V2 organization reports the Free plan. Its visible project list does not establish whether the founder has an additional free project allocation while V1 and V2 staging remain active. The [Supabase project quota](https://supabase.com/docs/guides/platform/billing-faq#how-many-free-projects-can-i-have) depends on owner/admin membership. No project was provisioned.

A temporary Next.js 16.5.1 and React 19 dependency graph initially had two transitive findings. Running npm's lockfile-only remediation in the temporary checkout brought `npm audit --omit=dev` to zero. The isolated build and all 155 offline tests passed. The existing `next lint` command failed under Next.js 16, and App Router call sites still use synchronous request APIs. Complete the compatibility change and verify real route behavior before using the candidate. The checked-in dependency versions remain unchanged.

## 7. Security implications

The dashboard queries selected aggregates and paper metadata without reading key values or Auth records. The scratch rehearsal used no production credentials. The three catalogue rows were kept unpublished in the model, and the actual V2 invariant rejected private eligibility for internal exams.

## 8. Potential regressions

Dropping unresolved V1 IDs or using title-only deduplication can strand existing saved links or discard real variants. Import paths must retain legacy UUIDs or resolve approved aliases. Storage integrity requires byte-level verification before publishing.

## 9. Manual steps required from the founder

The founder supplied the encrypted local backup location. Confirm whether older originals exist for the seven unresolved V1 references. If originals are unavailable, confirm the disposition of those legacy references and the possible V2 counterparts. Approval for any named production write is requested after the remaining rehearsal and topology checks pass.

## 10. Acceptance criteria

| Criterion | Result |
| --- | --- |
| Read-only V1 migration inventory | **MET** |
| Isolated schema-level rehearsal for three V1 mapped drafts | **MET** |
| Verified V1 application-schema restore and byte reconciliation of the three available PDFs | **MET** in a disposable runtime |
| Seven institutional bucket objects recovered and checksummed | **MET** |
| Full managed environment and Auth/Storage rollback | **NOT VERIFIED** |
| No loss of real records, confirmed fixture exclusion, and duplicate reconciliation | **NOT VERIFIED** |
| Hosted production migration, V2 release, separate development environment | **NOT MET** |

## 11. Recommended next task

Find any original copies for unresolved PDF paths and select V2 production and development targets against actual plan capacity. Verify the exact hosted release configuration, migration and rollback behavior and present an approval packet with its source, destination, resolved exceptions and measured recovery procedure.

## 12. Progress Log Update

Added a partial SEP-02 entry covering the source inventory and passed isolated mapping test.

## 13. Audit logs persistence rule

Hosted audit records and audit triggers were left intact. The rehearsal used a disposable local database.
