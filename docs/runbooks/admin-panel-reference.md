# Admin Panel, RBAC & Audit Reference

> **Developer Testing Mode:** A super-admin can enable a two-hour browser cookie under My Account. It survives admin logout and suppresses custom analytics ingestion without granting access. Production and development require separate `TESTING_MODE_SIGNING_SECRET` values.

## Current authentication and feature controls

The deployed app uses awaited Next.js request cookies and dynamic parameters. The isolated release integration and hosted admin denial smoke passed. See [Future work](../FUTURE_WORK.md) for revocation and application-scenario coverage that remains open.

The Dashboard links super administrators to `/admin/feature-flags`. The API
`GET/PATCH /api/admin/feature-flags` verifies a fresh admin session and accepts
only a named flag and a boolean on updates. The service-role-only
`set_feature_flag` function checks and locks the active global role and commits
the setting change and append-only audit record together.

Flags are stored per database project in `app_settings`. The read-only production snapshot on 2026-12-14 found Previous-year Papers, AI Paper Intelligence and Pass Strategy enabled, with AI Student Assistant and Experimental Features disabled. These mutable values can differ across environments. Missing, malformed or
unreadable flags close the student routes. The AI processing pause is separate
and continues to prevent provider calls when active. A previously signed
download URL may remain usable until its existing 60-second expiry.
For the student archive, a malformed or missing AI Paper Intelligence flag
hides the AI entry while a valid enabled Previous-year Papers flag remains
available. Missing or invalid Previous-year Papers settings close the archive.

SEP-03 applied the database migration on V2 staging and verified its defaults
and privileges. The controls passed local checks and need hosted runtime
verification before release.

Original Task 11.4 adds a forward migration to restrict browser-role writes to server-managed catalogue and paper tables and direct audit-log reads. Role-checked service routes remain responsible for these operations. Apply and verify the migration before relying on those restrictions in a deployed environment.

> **Purpose:** Canonical operator and developer reference for the CollegePapers Admin Panel (`/admin`), covering the 3-section navigation layout, role permissions matrix (`super_admin`, `institution_admin`, `paper_editor`), delete vs deactivate vs soft-revoke semantics, and `audit_logs` conventions.
> **Verified Against:** `lib/admin/constants.js`, `lib/admin/session.js`, `lib/admin/edge-auth.js`, `lib/admin/session-cache.js`, `lib/admin/institution-guards.js`, `lib/admin/role-guards.js`, `lib/admin/paper-guards.js`, `lib/admin/catalogue-delete.js`, `lib/admin/audit.js`, `lib/admin/audit-service.js`, `lib/admin/system-guards.js`, `lib/admin/ai-analytics-service.js`, `app/admin/**`, and `app/api/**`.

---

## 1. Authentication, Session Flow & Environment Badge

- **Sign-in & Cookies (`app/api/admin/auth/login/route.js`, `lib/admin/constants.js`):**
  - Admins authenticate at `/admin/login` using Supabase Auth email + password.
  - Successful sign-in sets `HttpOnly`, `SameSite=Lax` cookies: `cp_admin_access_token` (`maxAge = session.expires_in` or `3600s`), `cp_admin_refresh_token` (`7d`), and a 15-second HMAC-SHA256 signed cache cookie `cp_admin_session_cache` (`ADMIN_SESSION_CACHE_TTL_SECONDS = 15`, `lib/admin/session-cache.js`).
  - **Forced Password Rotation:** Accounts created or reset with a temporary password have `app_metadata.must_change_password = true`. Both Edge Middleware (`middleware.js#L142-L157`) and `requireAdminSession()` / `requireApiAdminSession()` (`lib/admin/session.js#L182-L184,L290-L297`) block all other `/admin/*` pages and admin APIs until the user completes `/admin/change-password`.
- **Dual API Auth + CSRF (`lib/admin/session.js#L201-L226`, `lib/admin/constants.js#L198-L250`):**
  - `requireApiAdminSession()` accepts either `Authorization: Bearer <jwt>` or same-origin `cp_admin_access_token` cookies.
  - Explicit `Authorization` headers never fall back to cookies. Cookie-authenticated API requests must pass `verifyCookieCsrf()` (`Sec-Fetch-Site !== 'cross-site'`, matching `Origin` or `Referer` against `x-forwarded-host` / `host`).
- **Environment Safety Indicator (`AdminShell.jsx`, `lib/admin/constants.js#L35-L58`):**
  - `resolveAdminEnvironmentBadge()` compares the actual server admin Supabase client's target with the selected public Auth target and the exact known development (`ezbssbftfoxedcgshpjn`) or production (`inwwoxirmmmhtjpdeflm`) ref. A mismatched target, misleading environment selector, legacy ref, malformed URL or unknown ref displays `UNKNOWN`; the badge never exposes a raw ref or credential in the DOM.

---

## 2. Navigation Structure (`Task 8.9` Redesign)

### Top-Level Navigation (`ADMIN_NAV_ITEMS` in `lib/admin/constants.js#L60-L86`)

| Top Nav Label | Route | Allowed Roles | Description |
|---|---|---|---|
| **Dashboard** | `/admin` | `super_admin`, `institution_admin`, `paper_editor` | Operational KPIs, Attention Queue, read-only **User Analytics** (`daily_interaction_rollups` + `daily_search_term_rollups`), recent audit activity, and quick-link buttons to secondary routes (`DashboardView.jsx#L103-L129`). |
| **Edit** | `/admin/edit/[[...path]]` | `super_admin`, `institution_admin`, `paper_editor` | Guided funnel workspace (`Institution -> Offering -> Semester -> Subject -> Papers`) reusing student selector components (`CollegeSelector`, `CourseSelector`, `SemesterSelector`, `SubjectSelector`), `"View as student"` links, quick forms, and embedded `SinglePaperUploadWizard` + `PapersListManager` (`AdminEditWorkspace.jsx`). |
| **AI Management** | `/admin/ai` | `super_admin`, `institution_admin`, `paper_editor` | Tabbed workspace (`AiManagementWorkspace.jsx`): **Pipeline & Jobs** (`AiPipelineDashboard`) and **Comparison Groups & Analytics** (`AnalyticsConsole`, also mounted directly at `/admin/analytics`). |

### Secondary & Direct Routes (`ADMIN_SECONDARY_ROUTE_RULES` in `lib/admin/constants.js#L88-L121`)

Unrecognized `/admin/*` sub-routes fail closed to `super_admin` only (`canRoleAccessAdminPath()`, `lib/admin/constants.js#L133-L136`).

| Route | Allowed Roles | Linked From | Purpose |
|---|---|---|---|
| `/admin/institutions` | `super_admin`, `institution_admin` | `/admin/edit` (`Edit` workspace) | Institution registry CRUD (`InstitutionsManager.jsx`), one-step logo upload/square-crop/remove (`LogoCropUploader.jsx`), and `institution_relationships` (`affiliated_to`, `constituent_of`, `partner_of`, `autonomous_successor_of`). |
| `/admin/curriculum` | `super_admin`, `institution_admin`, `paper_editor` | `/admin/edit` (`Edit` workspace) | 3 tabs (`CurriculumWorkspace.jsx`): `Programs & Schemes`, `Offerings, Adoptions & Local Subjects`, and `Assessment Types`, with SQL dependency counts (`admin_curriculum_dependency_counts`). |
| `/admin/papers` | `super_admin`, `institution_admin`, `paper_editor` | `Dashboard` (`Papers Console`), `/admin/edit` | 2 tabs (`PapersWorkspace.jsx`): `Manage Papers` (`PapersListManager`) and `Upload Single Paper` (`SinglePaperUploadWizard`). *(Bulk upload UI removed in Task `9.2`.)* |
| `/admin/papers/[id]/intelligence` | `super_admin`, `institution_admin`, `paper_editor` | `Manage Papers` (`View AI Intelligence`), `Dashboard`, `/admin/ai`, `/admin/analytics` | Read-only extracted summary, `syllabus_weightage`, `topic_frequency`, hierarchical `paper_questions` tree, and admin PDF link (`/api/admin/papers/[id]/pdf`). |
| `/admin/analytics` | `super_admin`, `institution_admin`, `paper_editor` | `Dashboard`, `AI Management` | Direct mount for `AnalyticsConsole` (`paper_comparison_groups`, `group_analytics`, `question_clusters`, plus `super_admin`-only aggregated AI quota/ledger snapshot). |
| `/admin/audit` | `super_admin`, `institution_admin`, `paper_editor` | `Dashboard` (`Audit Logs` / `Full Audit Log ->`) | Redacted keyset-paginated audit viewer (`AuditLogsViewer.jsx`) + `super_admin`-only CSV export. |
| `/admin/health` | `super_admin` only | `Dashboard` (`System Health`) | `public.admin_worker_health()` telemetry: `pg_cron` heartbeat, `pg_net` HTTP response statuses, Vault secret presence, required env var presence, and queue stall thresholds (`SystemHealthView.jsx`). |
| `/admin/roles` | `super_admin` only | `Dashboard` (`Admins & Roles`) | Admin provisioning (temporary password), role/institution assignment, soft revoke/reactivate, and password reset (`RolesManager.jsx`). |
| `/admin/account` | `super_admin`, `institution_admin`, `paper_editor` | `Dashboard` (`My Account`) | Voluntary password change and `Revoke Other Sessions` (`auth.admin.signOut(jwt, 'others')`; other refresh tokens are revoked, while issued access JWTs may work until expiry). |
| `/admin/change-password` | Any authenticated admin | Middleware/guard redirect | Mandatory password rotation screen when `must_change_password = true`. |

---

## 3. Role Definitions & Complete Permissions Matrix

Three canonical roles exist in `public.admin_roles` (`admin_roles_role_check`, `lib/admin/constants.js#L14`, `supabase/migrations/20261203093120_admin_roles_management_and_soft_revoke.sql`):
- **`super_admin`** (`institution_id IS NULL`): Global authority across all institutions, global curriculum, AI retries, audit CSV export, system health, storage sweep, and admin role management.
- **`institution_admin`** (`institution_id NOT NULL`): Full institutional curriculum (`institution_course_offerings`, `offering_scheme_adoptions`, `offering_local_subjects`, `assessment_types`), paper lifecycle, and institution-scoped read views for exactly one `institution_id`.
- **`paper_editor`** (`institution_id NOT NULL`): Paper upload, publish/unpublish, eligibility, D1a visibility overrides, and paper delete for their assigned `conducting_institution_id`; strictly **read-only** on curriculum and AI consoles, **forbidden** from `/admin/institutions` and `/admin/relationships`, and restricted to **own actions only** in `/admin/audit`.

> **Multi-role precedence (`lib/admin/session.js#L23-L31`, `lib/admin/edge-auth.js#L115-L123`):** `admin_roles` enforces `UNIQUE (user_id)` (`admin_roles_user_unique`, Task `8.2`), so each admin holds one active/revoked row; `pickPrimaryRoleRecord()` prioritizes `super_admin > institution_admin > paper_editor`.

### Page, API & Action Matrix

| Capability / Resource | Route / Endpoint | `super_admin` | `institution_admin` | `paper_editor` | Source Evidence |
|---|---|---|---|---|---|
| **Dashboard KPIs & User Analytics** | `/admin`, `GET /api/admin/dashboard` | All institutions + `daily_search_term_rollups` + global Gemini budget + active admin count | Scoped to `session.institutionId`; `daily_interaction_rollups` scoped; no search terms | Scoped to `session.institutionId`; `daily_interaction_rollups` scoped; no search terms | `lib/admin/dashboard-service.js`, `DashboardView.jsx#L172-L395` |
| **Institutions — Read** | `/admin/institutions`, `GET /api/admin/institutions` | All institutions (filterable) | Own institution + its relationships only | **403 / Redirect** | `app/api/admin/institutions/route.js#L28-L36` |
| **Institutions — Create / Update / Delete** | `POST/PATCH/DELETE /api/admin/institutions` | Allowed (code immutable; risky-edit gates; `logo_url` validated; 0-dep delete cleans managed logo) | **403 Forbidden** | **403 Forbidden** | `app/api/admin/institutions/route.js`, `lib/admin/catalogue-delete.js` |
| **Institution Logo — Upload / Replace / Remove** | `POST/DELETE /api/admin/institutions/logo` | Allowed (CSRF-checked; `<= 51,200` bytes PNG/JPEG/WebP, zero compression, optional `1:1` square crop) | **403 Forbidden** (read-only view shows thumbnail only) | **403 Forbidden** | `app/api/admin/institutions/logo/route.js`, `lib/admin/institution-logo-guards.js` |
| **Institution Relationships — Read** | `GET /api/admin/relationships` | All relationships | Relationships involving own institution only | **403 Forbidden** | `app/api/admin/relationships/route.js#L22-L29` |
| **Institution Relationships — Create / Update / Delete** | `POST/PATCH/DELETE /api/admin/relationships` | Allowed | **403 Forbidden** | **403 Forbidden** | `app/api/admin/relationships/route.js#L54,L168,L317` |
| **Global Curriculum (Programs, Schemes, Semesters, Scheme Subjects) — Read** | `/admin/curriculum`, `GET /api/admin/{programs,schemes,semesters,subjects}` | Allowed (all) | Read-only (global reference) | Read-only (global reference) | `lib/admin/curriculum-service.js#L279-L290` |
| **Global Curriculum — Create / Update / Delete** | `POST/PATCH/DELETE /api/admin/{programs,schemes,semesters,subjects}` | Allowed (`0`-dep safe delete) | **403 Forbidden** | **403 Forbidden** | `lib/admin/institution-guards.js#L103-L109`, `lib/admin/catalogue-delete.js#L14-L20` |
| **Institution Curriculum (Offerings, Adoptions, Local Subjects, Assessment Types) — Read** | `GET /api/admin/{offerings,scheme-adoptions,local-subjects,assessment-types}` | All (filterable by `institution_id`) | Scoped to `session.institutionId` | Read-only, scoped to `session.institutionId` | `lib/admin/curriculum-service.js#L120-L159`, `app/api/admin/{offerings,assessment-types,local-subjects,scheme-adoptions}/route.js` |
| **Institution Curriculum — Create / Update / Delete** | `POST/PATCH/DELETE /api/admin/{offerings,scheme-adoptions,local-subjects,assessment-types}` | Allowed for any target institution | Allowed for `session.institutionId` only | **403 Forbidden** | `lib/admin/institution-guards.js#L105,L111-L118`, `lib/admin/catalogue-delete.js#L265-L269` |
| **Papers — List, Upload, Publish/Unpublish, Eligibility, D1a Visibility, Delete, Admin PDF** | `/admin/papers`, `/api/papers/{admin/list,publish,unpublish,eligibility,visibility,delete}`, `/api/upload/{intent,finalize}`, `/api/admin/papers/[id]/pdf` | All institutions | Scoped to `conducting_institution_id = session.institutionId` | Scoped to `conducting_institution_id = session.institutionId` | `lib/admin/paper-guards.js#L1,L84-L106`, `lib/admin/papers-service.js#L58-L84`, `app/api/papers/*/route.js` |
| **Orphaned Storage Sweep** | `POST /api/upload/sweep` | Allowed | **403 Forbidden** | **403 Forbidden** | `app/api/upload/sweep/route.js#L12-L19` |
| **AI Pipeline, Intelligence & Comparison Analytics — Read** | `/admin/ai`, `/admin/analytics`, `/admin/papers/[id]/intelligence`, `GET /api/admin/{ai,analytics,papers/[id]/intelligence}` | All institutions + global Gemini daily budget + global quota/ledger snapshot | Scoped to `conducting_institution_id`; no global budget/quota snapshot | Scoped to `conducting_institution_id`; no global budget/quota snapshot | `lib/admin/ai-analytics-service.js#L56,L197-L225,L648,L900` |
| **AI Dead-Letter Job Retry** | `POST /api/admin/ai/jobs/retry` | Allowed (`paper_extraction` or `group_analysis`) | **403 Forbidden** | **403 Forbidden** | `app/api/admin/ai/jobs/retry/route.js#L13-L18`, `lib/admin/ai-analytics-service.js#L506-L517` |
| **Audit Logs — View** | `/admin/audit`, `GET /api/admin/audit` | Global (filterable by institution/actor/action/entity/date) | `institution_id = session.institutionId` | Own actions only (`actor_user_id = session.userId`) | `lib/admin/system-guards.js#L140-L210` |
| **Audit Logs — CSV Export** | `GET /api/admin/audit/export` | Allowed (max `5,000` rows, formula-escaped, redacted, audit-logged) | **403 Forbidden** | **403 Forbidden** | `app/api/admin/audit/export/route.js#L11-L20`, `lib/admin/system-guards.js#L2,L212-L256` |
| **System Health** | `/admin/health`, `GET /api/admin/health` | Allowed | **403 / Redirect** | **403 / Redirect** | `lib/admin/system-guards.js#L3`, `lib/admin/system-health-service.js#L45-L58` |
| **Admins & Roles Management** | `/admin/roles`, `GET/POST /api/admin/roles`, `PATCH /api/admin/roles/[id]` | Allowed (invite, update role, soft revoke/reactivate, reset temp password) | **403 / Redirect** | **403 / Redirect** | `app/api/admin/roles/route.js`, `app/api/admin/roles/[id]/route.js` |
| **My Account & Session Revocation** | `/admin/account`, `POST /api/admin/account/revoke-other-sessions`, `POST /api/admin/auth/change-password` | Allowed (self) | Allowed (self) | Allowed (self) | `app/api/admin/account/revoke-other-sessions/route.js#L26` |

---

## 4. Delete vs Deactivate vs Soft-Revoke Semantics

Different entity classes use deliberately distinct lifecycle mechanisms (`Tasks 8.2`, `8.10`):

### A. Catalogue Entities (`is_active` Deactivate/Reactivate vs Safe Permanent Delete)
1. **Deactivate / Reactivate (`is_active = false` / `true`):**
   - Supported across `institutions`, `academic_programs`, `academic_schemes`, `scheme_subjects`, `institution_course_offerings`, `offering_local_subjects`, and `assessment_types` (`Task 8.10`).
   - Deactivating an institution with published papers requires explicit `confirm_risky_change: true` (`evaluateInstitutionEditRisk()`, `lib/admin/institution-guards.js#L88-L98`) because it immediately hides the institution and its papers from the public portal.
   - All catalogue UI managers include a **`Show inactive`** toggle and **`Reactivate`** button.
2. **Permanent Safe Delete (`<SafeDeleteModal />`, `lib/admin/catalogue-delete.js`, `lib/admin/institution-guards.js`):**
   - Available for **9** catalogue entity types: `institution`, `program`, `scheme`, `semester`, `scheme_subject`, `offering`, `scheme_adoption`, `local_subject`, `assessment_type`.
   - **Zero-dependency blocker:** `getExactCatalogueDependencies()` (`lib/admin/catalogue-delete.js#L112-L262`) runs exact `head: true` counts across all referencing tables (including `papers` and `paper_comparison_groups`). If any count `> 0`, `DELETE` returns **`409 Conflict`** listing every blocking dependency; deletion must proceed bottom-up (`papers` -> `offering_scheme_adoptions` & `offering_local_subjects` -> `institution_course_offerings` -> `semesters`/`scheme_subjects` -> `academic_schemes` -> `academic_programs` -> `institutions`).
   - **Typed-name confirmation & proxy-safe transport:** Requires `confirm_name` matching the entity's exact name/code (`evaluateSafeCatalogueDelete`). `SafeDeleteModal.jsx` (via `buildSafeDeleteRequest()` in `lib/admin/institution-guards.js`) sends `payloadKey` (`id` / `paper_id`), `confirm_name`, and any `extraPayload` (such as `confirm=true` for papers) as URL query parameters on `DELETE` without a request body (commit `ae1645a` + Task `11.5` fix, avoiding proxy drops of `DELETE` request bodies).
   - **Audit:** Logs a full `before_data` snapshot (`*_DELETED`) before hard-deleting the row (`lib/admin/catalogue-delete.js#L332-L359`).

### B. Papers (`unpublish` vs Permanent Paper Delete — `Task 8.10`)
- **Unpublish (`POST /api/papers/unpublish`):** Sets `is_published = false`, cancels active `paper_processing_jobs` (`cancel_paper_processing_jobs`), preserves `paper_intelligence` / `paper_questions` so re-publishing avoids re-spending Gemini quota, and if `paper_intelligence` exists, forces `enqueue_group_analysis_job(groupId, true)` so group analytics exclude the unpublished paper (`app/api/papers/unpublish/route.js`).
- **Permanent Paper Delete (`POST` / `DELETE /api/papers/delete`, `app/api/papers/delete/route.js`):**
  - Works for draft, published, **and AI-processed** papers (Task `8.10`; before `8.10`, processed papers were blocked).
  - **Proxy-safe request parsing (`Task 11.5`):** `parsePaperDeleteRequest()` (`lib/admin/paper-guards.js`) accepts URL query parameters (`paper_id`, `confirm=true`, `confirm_name`) for bodyless `DELETE` requests from `SafeDeleteModal`, while preserving JSON request body parsing for `POST` (e.g. upload-failure cleanup) and `DELETE`-with-body callers.
  - Safety confirmation (`evaluatePaperDeletionSafety()`, `lib/admin/paper-guards.js`): requires `confirm: true`, and if the paper is published or has `paper_intelligence` or `processing`/`completed` jobs, requires `confirm_name` matching `paper.title` or `paper.original_filename`.
  - Execution order: (1) resolves `comparison_group_id` via `resolve_paper_comparison_group` RPC, (2) deletes `paper_questions`, `paper_intelligence`, and `paper_processing_jobs` for `paper_id`, (3) removes the PDF object from `papers` Storage bucket, (4) deletes the `papers` row (`bookmarks`, `paper_student_categories`, `paper_institution_visibility` cascade), (5) logs `PAPER_DELETED` with `before_data` to `audit_logs`, and (6) enqueues `enqueue_group_analysis_job(groupId, true)` so cluster/analytics recompute without the deleted paper.

### C. Admin Accounts (`admin_roles` Soft Revoke — Never Hard-Deleted)
- **Soft Revocation (`Task 8.2`, `supabase/migrations/20261203093120_admin_roles_management_and_soft_revoke.sql`):**
  - Admins are **never** hard-deleted in `/admin/roles`; revoking sets `is_active = false`, `revoked_at = now()`, `revoked_by = actorUserId` (enforced by check constraint `admin_roles_active_revoked_consistency_check`) and calls `revoke_user_auth_sessions(targetUserId)` to invalidate Supabase Auth sessions.
  - **Self-protection & Last-Super-Admin Guards (`lib/admin/role-guards.js`, DB trigger `trg_admin_roles_last_super_admin_guard`):** An admin cannot revoke or demote themselves (`409`), and neither app code nor raw SQL can delete, demote, or deactivate the last active `super_admin`.
  - **Reactivate:** Restores `is_active = true`, `revoked_at = null`, `revoked_by = null`.
  - **Immediate vs Cached Session Effect (`Task 10.3`):** DB `private.has_role()` and `requireApiAdminSession()` reject revoked rows immediately on DB lookup; existing browser sessions holding `cp_admin_session_cache` (or Node in-memory LRU for Bearer tokens) remain trusted for at most **`<= 15s`** before re-verification rejects them (`lib/admin/session-cache.js#L11-L13`).

### D. Institutional Relationships (`DELETE /api/admin/relationships`)
- Unlike `is_active` entities, `institution_relationships` has no `is_active` column and is hard-deleted via `DELETE /api/admin/relationships` (`super_admin` only), logging `INSTITUTION_RELATIONSHIP_DELETED` (`before_data`). For normal historical transitions (ending an affiliation or recording autonomy), prefer updating `valid_until` rather than deleting history.

---

## 5. Audit Logging Conventions (`public.audit_logs`)

- **Schema & Immutability (`Rule #13`):** `audit_logs` (`id`, `actor_user_id`, `institution_id`, `action`, `entity_type`, `entity_id`, `before_data`, `after_data`, `created_at`) is strictly append-only. Triggers `trg_audit_logs_no_update_delete` and `trg_audit_logs_no_truncate` block `UPDATE`, `DELETE`, and `TRUNCATE` even for `service_role` / privileged DB sessions.
- **Writers (`lib/admin/audit.js#L41`, `lib/papers-storage.js#L123`):**
  - Both `writeAdminAuditLog` (`lib/admin/audit.js`) and `writeAuditLog` (`lib/papers-storage.js`) insert immutable rows into `audit_logs`.
  - `writeAdminAuditLog` additionally triggers Next.js ISR invalidation (`revalidatePath('/', 'page')` and `revalidatePath('/institutions/[institution]', 'layout')`) whenever `entity_type` is one of the 9 public catalogue tables (`institutions`, `institution_relationships`, `academic_programs`, `academic_schemes`, `semesters`, `scheme_subjects`, `institution_course_offerings`, `offering_scheme_adoptions`, `offering_local_subjects`).
- **Server-Side Redaction (`redactAuditPayload()` in `lib/admin/system-guards.js#L45-L88`):**
  - Before leaving the server (in `/admin/audit`, `/api/admin/audit`, `/api/admin/audit/export`), all `before_data` / `after_data` JSON payloads are recursively scrubbed. Any key matching `password|passwd|passphrase|secret|token|credential|authorization|auth_header|cookie|salt|bypass|jwt|apikey|privatekey|publickey` or `(^|_)key($|_)` is replaced with `'[REDACTED]'` (while allowing boolean `must_change_password`).
- **Audit Logs (`INSTITUTION_LOGO_UPDATED` / `INSTITUTION_LOGO_REMOVED`):** `POST` and `DELETE /api/admin/institutions/logo` log full `before_data` / `after_data` snapshots on `entity_type = 'institutions'` via `writeAdminAuditLog`, automatically revalidating `/` and `/institutions/[institution]`. One-step logo changes on `/admin/institutions` (`Add Logo` / `Change Logo` row action) and staged logo uploads in `CreateInstitutionWizard` / `EditInstitutionWizard` support an optional `1:1` square crop frame without compression (`51,200` bytes max).
- **CSV Export (`GET /api/admin/audit/export`):** `super_admin`-only, capped at `5,000` rows (`AUDIT_CSV_MAX_ROWS`), formula-injection escaped (`sanitizeCsvCell` prefixes `=`, `+`, `-`, `@`, `\t`, `\r` with `'`), redacted, and itself audit-logged as `AUDIT_LOGS_EXPORTED`.
