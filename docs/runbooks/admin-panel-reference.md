> PRSU candidate: Curriculum supports scheme evidence, policy, credit mechanism, duration and verification, plus semester, annual part and coursework periods. Use public HTTPS citations and check the programme-specific syllabus before marking a scheme verified. Set course category separately from delivery type. Empty credits remain unknown or inapplicable. Single and bulk uploads offer the appropriate external exam plus internal assessments. Review every file and explicitly select Main or ATKT. A filename mentioning ATKT is a hint only.

# Admin Panel, RBAC & Audit Reference

## Main/ATKT feature candidate

Single and bulk uploads require one explicit Main or ATKT paper selection; Main is the standard paper even when a failed student sits it, and ATKT marks a separate exam paper. Each bulk file must be confirmed independently. Manage Papers shows and filters by variant. It no longer offers the legacy student-eligibility editor; finalized-paper variant correction is not a supported operation. Institution visibility overrides, scoped roles, publish and safe deletion remain. The old endpoint/table temporarily support recovery during the additive migration; they are retired after the reviewed release and rollback gate.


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
  - **Forced Password Rotation:** Accounts created or reset with a temporary password have `app_metadata.must_change_password = true`. Both Next.js Proxy (`proxy.js`) and `requireAdminSession()` / `requireApiAdminSession()` (`lib/admin/session.js#L182-L184,L290-L297`) block all other `/admin/*` pages and admin APIs until the user completes `/admin/change-password`.
- **Dual API Auth + CSRF (`lib/admin/session.js#L201-L226`, `lib/admin/constants.js#L198-L250`):**
  - `requireApiAdminSession()` accepts either `Authorization: Bearer <jwt>` or same-origin `cp_admin_access_token` cookies.
  - Explicit `Authorization` headers never fall back to cookies. Cookie-authenticated API requests must pass `verifyCookieCsrf()` (`Sec-Fetch-Site !== 'cross-site'`, matching `Origin` or `Referer` against `x-forwarded-host` / `host`).
- **Environment Safety Indicator (`AdminShell.jsx`, `lib/admin/constants.js#L35-L58`):**
  - `resolveAdminEnvironmentBadge()` compares the actual server admin Supabase client's target with the selected public Auth target and the exact known development (`ezbssbftfoxedcgshpjn`) or production (`inwwoxirmmmhtjpdeflm`) ref. A mismatched target, misleading environment selector, legacy ref, malformed URL or unknown ref displays `UNKNOWN`; the badge never exposes a raw ref or credential in the DOM.

---

## 2. Navigation and upload

The workspace links Overview, Papers, Institutions, Curriculum, Academic workspace, Analytics and AI Management. Analytics contains Usage analytics and AI comparisons. Existing comparison and group links remain available. Audit logs, System health, Feature flags, Admin roles and Account remain available according to the route role matrix below. The Upload Paper shortcut opens the upload tab. The environment badge continues to indicate Development, Production or Unknown.

The paper upload retains a selected file during inline setup. Global administrators can add institutions, courses, semesters and shared subjects. Institution administrators can add offerings, adopt existing schemes and add local electives and assessment types within their scope. Paper editors can upload but cannot change the catalogue. Shared subjects affect a scheme and its adopters; local electives affect an individual offering.

Subject-specific links carry the chosen subject ID. Older ambiguous links ask the administrator to choose. Upload status recovery checks the existing scoped paper before attempting finalization or publication. An unconfirmed intent response requires checking the library before starting again. Internal exams remain regular-only. The student-view action appears after the public resolver confirms visibility for the selected category.

The Papers console includes **Bulk Upload** for per-file review and selective draft upload and publication. Its catalogue dialogs apply the same role restrictions as single upload. Bulk upload status can also be retrieved using the original upload request ID and authenticated uploader, then checked under the paper's institution scope.


The admin pages share heading, action, form and feedback styles. Wide management tables scroll within their own region on narrow screens, while the paper library uses stacked rows. Overview links each recent paper directly to its filtered record.

After a known upload intent, recovery retains the selected PDF and checks the scoped paper before retrying a missing transfer, finalization or publication. A timed-out upload URL may expire and require manual draft review. Matching active catalogue records can be selected in the inline dialog. A canonical destination already occupied by a paper, or a confirmed duplicate database insertion, is returned before draft creation with a specific no-write code. The form retains its details and PDF so the administrator can correct them. Other unconfirmed intent failures still require checking Papers before another attempt. A later finalization conflict offers a link to the exact scoped draft for review. The scoped `GET /api/admin/papers/[id]/upload-status` endpoint checks the authenticated administrator’s institution before returning the existing paper lifecycle state. The role restrictions on individual API endpoints and existing safe deletion checks remain authoritative. The local fixture and browser retest passed, and review confirmed the product findings resolved. The screenshot-enabled browser harness passed checks for viewport width and one upload intent after two rapid submissions.

## 3. Role Definitions & Complete Permissions Matrix

Three canonical roles exist in `public.admin_roles` (`admin_roles_role_check`, `lib/admin/constants.js#L14`, `supabase/migrations/20261203093120_admin_roles_management_and_soft_revoke.sql`):
- **`super_admin`** (`institution_id IS NULL`): Global authority across all institutions, global curriculum, AI retries, audit CSV export, system health, storage sweep, and admin role management.
- **`institution_admin`** (`institution_id NOT NULL`): Full institutional curriculum (`institution_course_offerings`, `offering_scheme_adoptions`, `offering_local_subjects`, `assessment_types`), paper lifecycle, and institution-scoped read views for exactly one `institution_id`.
- **`paper_editor`** (`institution_id NOT NULL`): Paper upload, publish/unpublish, eligibility, D1a visibility overrides, and paper delete for their assigned `conducting_institution_id`; strictly **read-only** on curriculum and AI consoles, **forbidden** from `/admin/institutions` and `/admin/relationships`, and restricted to **own actions only** in `/admin/audit`.

> **Multi-role precedence (`lib/admin/session.js#L23-L31`, `lib/admin/edge-auth.js#L115-L123`):** `admin_roles` enforces `UNIQUE (user_id)` (`admin_roles_user_unique`, Task `8.2`), so each admin holds one active/revoked row; `pickPrimaryRoleRecord()` prioritizes `super_admin > institution_admin > paper_editor`.

### Page, API & Action Matrix

| Capability / Resource | Route / Endpoint | `super_admin` | `institution_admin` | `paper_editor` | Source Evidence |
|---|---|---|---|---|---|
| **Overview & Usage Analytics** | `/admin`, `/admin/analytics?view=usage`, `GET /api/admin/dashboard` | All institutions and global search terms | Scoped interaction rollups; no global search terms | Scoped interaction rollups; no global search terms | `lib/admin/dashboard-service.js`, `analytics/UsageAnalytics.jsx` |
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
