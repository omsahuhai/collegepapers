> [!NOTE]

## Main/ATKT feature branch (2026-12-20)

Migration `20261220072908` adds nullable `papers.paper_variant` constrained to `main` or `atkt` during the expansion window, plus service-role-only two-argument single/batch academic visibility RPC overloads. The latter ignore self-declared candidate categories and preserve publication, institution/academic matching, manual exclusions and internal exam scope. The old three-argument RPCs, enum and table remain for backwards recovery. Production and final `NOT NULL`/old schema retirement await the approved release and recovery gates.

> **RECONCILED AGAINST CURRENT ARCHITECTURE (2026-12-07):** The schema invariants and access-model items below were written for the initial Nov 5 prototype (prior to Task `1.3` clean replacement). All database-level invariants and read-access gates are now **implemented and active** on dev (`inwwoxirmmmhtjpdeflm`); the **Deployment gate** section below remains the active pre-production cutover checklist referenced by `docs/FUTURE_WORK.md`.

# Schema v2 review — invariants and access model

## PRSU Development release — additive migrations

The [implementation plan](../architecture/06-prsu-academic-schemes-implementation-plan.md) covers the eight migrations applied to Development through `20261224135142`. Production ends at `20261220075330`.

- `20261224130836` adds policy, credit mechanism, curriculum framework, duration, public source documents and verification status to `academic_schemes`. Existing schemes default to unverified. Each citation contains kind, reference, title and HTTPS URL.
- `20261224130932` adds `period_kind` and generated `period_key` to `semesters`. Numeric semester URLs remain stable. Annual parts and coursework use `part-N` and `coursework-N`. The scheme, kind and number are immutable, with editable display labels.
- `20261224130956` extends the exam enum. `20261224131008` adds Annual Exam and Coursework Exam and validates external exams against periods. The enum must commit before its values are used. Existing internal assessment and visibility guards remain active.
- `20261224131039` adds nullable `course_category` to shared and local subjects. Explicit category labels are normalized. Credits, subject types and identifiers are preserved.

- `20261224132635` adds evidence to the reviewed PRSU BCA and BCom 2024 frameworks, leaving the conflicting 2020 Development record for review.
- `20261224132712` designates an original adoption for existing numerical URLs. The migration stops if an existing offering has multiple distinct schemes. A partial unique index prevents multiple legacy designations per offering. New adoptions default to explicit scheme URLs.

- `20261224135142` adds programme and syllabus records supported by the [catalogue manifest](../prsu/catalogue-manifest.md). It adds no adoption, institutional offering or paper. The source review holds uncertain cohorts and programme-specific details.

The triggers use private, invoker-rights functions with browser execution revoked. No new tables or browser grants are required. Only public citations belong in the new scheme fields. The Development check confirmed all four exam categories separately from the schema digest.


> The current ledger and application fingerprint are documented in [Handover](../HANDOVER.md) and the [release runbook](../runbooks/production-development-cutover.md). The reviewed PRO-2 migrations are applied through `20261213144713` on both active projects. The design checkpoints below preserve the historical invariant and access review.

## Historical Prototype Invariants & Access Model (Resolved in Phases 1–5)

The initial schema was a structural baseline. The invariants below—originally written against prototype table names (`course_subjects`, `examination_schemes`)—were enforced in PostgreSQL during the clean replacement baseline (`Tasks 1.2`–`1.5`, migrations `20261127062619`–`20261127072425`) and RLS/API phases (`Phases 3`–`5`):

- *Replaced prototype entities:* `course_subjects` was replaced by authority-owned `scheme_subjects` + offering-scoped `offering_local_subjects` (ADR-07); `examination_schemes` was dropped (`papers` links directly to `academic_schemes`, `academic_programs`, `semesters`, `examination_categories`, and `assessment_types`).
- *Enforced invariants (verified live on `inwwoxirmmmhtjpdeflm`):*
  - `validate_paper_academic_consistency` enforces program ↔ scheme ↔ semester ↔ `scheme_subject_id` / `offering_local_subject_id` alignment on `papers`.
  - `trg_offering_scheme_adoptions_program_guard` enforces scheme ↔ offering `academic_program_id` alignment.
  - `trg_papers_internal_assessment_guard` enforces `assessment_types.institution_id = conducting_institution_id`, local-subject ownership, and re-checks existing `private`/visibility rows on `UPDATE` (D1/D1a).
  - `trg_d1a_paper_visibility_guard` blocks manual cross-institution overrides on `internal_exams` papers (D1a).
  - `trg_paper_student_category_guard` rejects `'private'` rows on `internal_exams` papers (D5).
  - `public.is_paper_visible_to_institution` (and batched `public.filter_visible_papers_for_institution`, Task `10.2`) enforce `is_published = true`, student category, D1/D1a isolation, manual exclude veto, manual include, active/historical `offering_scheme_adoptions`, and `autonomous_successor_of` transitions.

## Access model for release (Resolved in Phases 3–6)

Public `anon`/`authenticated` Data API access is hardened via `20261127062753_harden_data_api_grants.sql` and `20261128145223_role_model_and_rls_policies.sql`:
- `papers`, `paper_institution_visibility`, `paper_student_categories`, AI/quota/analytics tables, and `audit_logs` have **zero** `anon` grants.
- Student paper listing (`GET /api/papers/list` and `lib/data/papers.js`) and downloads (`GET /api/download`, 60s signed Storage URL) verify `is_published`, visibility RPCs, and self-declared `student_category` server-side before returning metadata or signed URLs, never exposing `paper_intelligence.extracted_text` or private admin fields.
- Admin mutations use `requireApiAdminSession()` + `private.has_role()` + immutable `audit_logs`.

## Deployment gate (Still Active for Production Cutover)

See the [production and development cutover runbook](../runbooks/production-development-cutover.md) for the current release hold, V1 backup and restore requirements, V2 inventory and approval gates. The early prototype reset `20261127062558_drop_legacy_v2_baseline.sql` assumes an empty database and includes cascading drops. Do not apply it to populated V1 or V2 staging. Reconcile the five prototype migration IDs and the hosted aliases for the security remediation and feature flags migrations listed in the [V2 verification report](../runbooks/v2-security-verification-report.md) before choosing any new remote migration path.

Never promote v2 migrations to the existing production project (`osdqszlyyhetdnlargrn`) until:
- the full v2 app has been switched and tested against this schema,
- the database invariants and access tests pass (`npm run check:clean` + integration/unit suites),
- backup/export of all legacy data and storage files is complete,
- old and new paper counts/checksums/AI relationships reconcile,
- a rollback plan exists.
