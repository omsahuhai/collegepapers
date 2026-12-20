# Catalogue Export Format (`npm run export:catalogue`)

> The catalogue export omits Auth credentials and managed configuration. Preserve those separately for a complete recovery plan.

**SEP-01:** Feature flags are stored in `app_settings`, which this catalogue
export excludes. This export does not provide a full backup of Auth users,
admin roles, profiles, bookmarks, audit history, application settings, or
project configuration. A separate complete, verified backup is required for
production migration and rollback.

Authoritative specification for [`scripts/export-catalogue.mjs`](file:///Users/omsahu/Created/Code/AI/collegepapers/scripts/export-catalogue.mjs), used for guarded development catalogue exports from `ezbssbftfoxedcgshpjn`. Authorized production backup/recovery uses the separate read-only procedures in the [cutover runbook](runbooks/production-development-cutover.md); never transfer development rows into production.

> **Why this exists:** Supabase Free Tier does not provide downloadable automated backups in the Dashboard (Supabase recommends manual `supabase db dump`, which also excludes Storage objects). `npm run export:catalogue` exports all catalogue, paper, AI intelligence, and Storage metadata/files into a local `backups/` directory (gitignored).

---

## 1. Usage

```bash
# Export JSON tables + manifest + storage object list (fast, default)
npm run export:catalogue

# Export JSON tables + manifest + download all PDFs (`papers`) and logos (`institution-logos`)
npm run export:catalogue -- --with-files
```

- **Environment guard:** Requires `assertDevEnv()` to match explicit `COLLEGEPAPERS_DEV_SUPABASE_REF=ezbssbftfoxedcgshpjn`; rejects production `inwwoxirmmmhtjpdeflm` and retained legacy `osdqszlyyhetdnlargrn`.
- **Output directory:** `backups/export-<ISO-timestamp>/` (excluded from Git via `.gitignore`).

---

## 2. Directory Layout

```text
backups/export-2026-12-04T.../
├── manifest.json
├── data/
│   ├── institutions.json
│   ├── ... (all 19 tables)
│   └── group_analytics.json
└── files/                     # Only present when --with-files is passed
    ├── question-papers/...    # Objects from `papers` bucket
    └── institution-logos/...  # Objects from `institution-logos` bucket
```

---

## 3. Foreign-Key-Safe Restore Order (19 Tables)

Tables are exported and must be restored in this exact order to satisfy foreign key constraints:

1. `institutions`
2. `institution_relationships`
3. `academic_programs`
4. `academic_schemes`
5. `semesters`
6. `scheme_subjects`
7. `institution_course_offerings`
8. `offering_scheme_adoptions`
9. `offering_local_subjects`
10. `examination_categories` *(2 permanent seed rows: `semester_exam`, `internal_exams`)*
11. `assessment_types`
12. `papers` (includes scalar `paper_variant` in the current schema)
13. `paper_student_categories` (legacy compatibility rows retained until the separately approved retirement)
14. `paper_institution_visibility`
15. `paper_intelligence`
16. `paper_questions`
17. `paper_comparison_groups`
18. `question_clusters`
19. `group_analytics`

---

## 4. Intentionally Excluded Tables

These tables are **never** exported (secrets, auth, logs, ephemeral rate limits, transient queues, or privacy/analytics/settings tables not part of the academic catalogue snapshot):

- `audit_logs` *(permanent append-only log)*
- `auth.users`, `admin_roles`, `profiles` *(accounts & credentials)*
- `bookmarks`, `visitor_identities`, `ai_quota_daily`, `ai_usage_ledger`, `ai_provider_budget_daily`
- `paper_processing_jobs` *(transient queue state)*
- `analytics_events`, `analytics_ingest_rate_limits`, `analytics_partition_registry`, `analytics_rollup_runs`, `daily_interaction_rollups`, `daily_search_term_rollups`, `visitor_consents`, `marketing_leads`, `user_profiles`, `app_settings` *(Phase 9 analytics, consent, leads, profiles, and runtime retention config; `export-catalogue.mjs` exports only the 19 `EXPORT_TABLES_IN_FK_ORDER` tables above)*

---

## 5. `manifest.json` Schema

- `exported_at`: ISO-8601 UTC timestamp
- `supabase_ref`: `"ezbssbftfoxedcgshpjn"` (verified development target)
- `schema_migrations_count` / `schema_migrations_latest`: Migration count and latest `.sql` filename in `supabase/migrations/`
- `fk_restore_order`: Ordered list of the 19 exported tables
- `excluded_tables`: List of excluded tables
- `table_counts`: `{ [tableName]: number }` exact exported row count per table
- `storage_bucket`: `"papers"`
- `storage_object_count`: Count of objects in the `papers` Storage bucket
- `storage_files_included`: `boolean` (`true` if `--with-files` was used)
- `storage_objects`: Array of `{ path, size, mimetype, paper_id, checksum_sha256 }`
- `logo_storage_bucket`: `"institution-logos"`
- `logo_storage_object_count`: Count of objects in the `institution-logos` Storage bucket
- `logo_storage_objects`: Array of `{ path, size, mimetype, institution_id, institution_code }`
