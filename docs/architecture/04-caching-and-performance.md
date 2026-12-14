# Caching, Region Colocation & Performance Architecture

> Developer Testing Mode is checked only by analytics ingestion. Public cached pages do not read the testing cookie.

**SEP-03 local compatibility update:** The five public catalogue pages with
`revalidate = 60` opt into `fetchCache = 'default-cache'` to preserve
their intended public-fetch cache behavior with Next.js 16. The subject
archive remains dynamic, while the service-role client retains its explicit
no-store fetch. Validate actual cache behavior in a protected deployment.

**SEP-01 local change:** Flag-protected routes read the relevant
`app_settings` keys through the server client on each request with no
persistent flag cache. Flag administration bypasses both admin session
caches for its API requests. Previously issued signed downloads retain their
existing expiry. The feature flag migration and performance impact remain
unverified in a hosted environment.
Legacy bookmark resolution keeps transient failures retryable and checks for
localStorage changes before committing an asynchronous migration result.

Original Task 11.4 removes in-memory cache reseeding on signed-cookie hits, so a cookie hit cannot start another 15-second cache lifetime. The end-to-end revocation window remains to be verified.

> **Purpose:** Canonical route-by-route reference for Vercel function colocation, Next.js ISR vs `force-dynamic` boundaries, `React.cache` data-layer narrowing, SQL batching RPCs, and the 15-second admin session cache with its security/revocation trade-offs.
> **Origin:** Phase 10 (`Tasks 10.1`, `10.2`, `10.3`, plus `5222d8d`), verified against `vercel.json`, `middleware.js`, `app/layout.js`, `app/**/page.js`, `lib/data/catalogue.js`, `lib/data/papers.js`, `lib/supabase-public.js`, `lib/admin/session-cache.js`, `lib/admin/edge-auth.js`, `lib/admin/session.js`, `lib/admin/audit.js`, `lib/admin/curriculum-service.js`, `lib/admin/papers-service.js`, `lib/ai/assistant.js`, `lib/ai/extractor.js`, and migration `20261206122433_batch_visibility_and_curriculum_count_rpcs.sql`.

---

## 1. Region Colocation (`Task 10.2 Part A`)

- **Configuration (`vercel.json#L1-L4`):**
  ```json
  {
    "$schema": "https://openapi.vercel.sh/vercel.json",
    "regions": ["bom1"]
  }
  ```
- **Why `bom1`:** Dev Supabase (`inwwoxirmmmhtjpdeflm`) is hosted in `ap-south-1` (Mumbai). Pinning Vercel serverless functions to `bom1` (Mumbai) eliminates cross-continent round-trips on multi-query SSR pages and API routes (e.g. default `iad1` ↔ `ap-south-1` RTT).

---

## 2. Route-by-Route Caching & Rendering Matrix

### A. Public Student Portal (`app/`)

| Route | Rendering / Cache Config | Data Source | Why Cached vs Dynamic | Invalidation / Freshness |
|---|---|---|---|---|
| `/` (`app/page.js#L7`) | `export const revalidate = 60` (ISR `60s`) | `listInstitutions()` (`supabasePublic` anon/RLS + `React.cache`) | Public active universities & autonomous colleges change rarely; avoids per-visit DB round-trips. | `60s` TTL + `revalidatePath('/', 'page')` on admin catalogue audit writes (`lib/admin/audit.js#L17-L26`). |
| `/institutions/[institution]/colleges` (`app/institutions/[institution]/colleges/page.js#L5`) | `export const revalidate = 60` (ISR `60s`) | `listAffiliatedColleges(code)` (`supabasePublic` + `React.cache`) | Lists active `affiliated_to` colleges + direct campus offering flag. | `60s` TTL + `revalidatePath('/institutions/[institution]', 'layout')` on catalogue writes. |
| `/institutions/[institution]` (`app/institutions/[institution]/page.js#L9`) | `export const revalidate = 60` (ISR `60s`) | `getInstitutionOfferingsOverview(code)` + `resolveParentUniversityForInstitution(id)` | `Task 10.2` narrowed loader skips fetching `scheme_subjects` / `offering_local_subjects` at the course-selection step. | `60s` TTL + `revalidatePath('/institutions/[institution]', 'layout')`. |
| `/institutions/[institution]/[offering]` (`app/institutions/[institution]/[offering]/page.js#L8`) | `export const revalidate = 60` (ISR `60s`) | `getInstitutionOfferingSemesters(code, offeringCode)` (`React.cache`) | `Task 10.2` narrows query to that single offering code rather than all offerings at the institution. | `60s` TTL + `revalidatePath('/institutions/[institution]', 'layout')`. |
| `/institutions/[institution]/[offering]/[semester]` (`app/institutions/[institution]/[offering]/[semester]/page.js#L8`) | `export const revalidate = 60` (ISR `60s`) | `getInstitutionOfferingSemesterSubjects(code, offeringCode, semesterNumber)` (`React.cache`) | `Task 10.2` resolves matching `semesters.id` first and fetches only that semester's `scheme_subjects` and `offering_local_subjects`. | `60s` TTL + `revalidatePath('/institutions/[institution]', 'layout')`. |
| `/institutions/[institution]/[offering]/[semester]/[subject]` (`app/institutions/[institution]/[offering]/[semester]/[subject]/page.js#L11`) | `export const dynamic = 'force-dynamic'` | `getInstitutionOfferingSemesterSubjects`, `listVisiblePapersForStudent` (`service_role` + `filter_visible_papers_for_institution`), `resolveParentUniversityForInstitution` | **Must stay `force-dynamic`:** Paper visibility depends on live `is_published`, manual D1a include/exclude overrides, and self-declared `?category=regular\|private` (Decision D5 / D1a). Wrapped in `<Suspense fallback={<SubjectArchiveSkeleton />}>` (`Task 10.3`). | Always fresh per request; client-side `Exam Type` and `PYQ Year` filter changes via `PapersFilterBar.jsx#L52-L57` update URL with `window.history.pushState` (zero server round-trip unless `category` changes). |
| `/institutes/[university]/[[...slug]]` | Dynamic redirect | `redirect()` | Redirects legacy v1 URLs to `/institutions/[university]`. | N/A |

**Important `supabasePublic` note (`lib/supabase-public.js#L17-L20`):** `supabasePublic` intentionally uses default `fetch` behavior (no forced `cache: 'no-store'`) so each route segment's `export const revalidate = 60` or `export const dynamic = 'force-dynamic'` governs Next.js Data Cache behavior.

### B. API Routes (`app/api/`)

All API route handlers explicitly export `export const dynamic = 'force-dynamic'` and `export const runtime = 'nodejs'` (with most also exporting `export const fetchCache = 'force-no-store'`), ensuring zero stale caching for auth checks, signed Storage URLs (`GET /api/download`, `GET /api/admin/papers/[id]/pdf`), visibility evaluation, AI quotas, and analytics ingestion.

### C. Admin Panel (`app/admin/`)

All `/admin/*` pages export `export const dynamic = 'force-dynamic'` (`app/admin/(panel)/layout.js#L6` and every route page). Every admin section includes a Next.js `loading.js` boundary rendering `<AdminSectionSkeleton />` (`components/AdminSectionSkeleton.jsx`, `Task 10.3`) for immediate navigation feedback while SSR runs.

---

## 3. Query Optimization & Correctness Fixes (`Tasks 10.2` & `10.3`)

### A. Batched Visibility SQL RPC (`filter_visible_papers_for_institution`)
- **Problem (`Task 10.1` / `10.2`):** Previously, `listVisiblePapersForStudent()` (`lib/data/papers.js`) and `lib/ai/assistant.js` (`retrieveAssistantEvidence()`) called `is_paper_visible_to_institution` once per candidate paper in an N+1 RPC loop.
- **Fix (`20261206122433_batch_visibility_and_curriculum_count_rpcs.sql`):**
  - Added `public.filter_visible_papers_for_institution(p_paper_ids uuid[], p_institution_id uuid, p_student_category public.student_category_code)` (`SECURITY DEFINER`, `SET search_path = ''`, granted to `service_role` only).
  - Evaluates `public.is_paper_visible_to_institution(candidate_id, p_institution_id, p_student_category)` inside PostgreSQL over `unnest(p_paper_ids)` in **1 RPC round-trip**.
  - Used by both `listVisiblePapersForStudent` (`lib/data/papers.js#L145-L152`) and `retrieveAssistantEvidence` (`lib/ai/assistant.js`, verified in `tests/integration/catalogue-rendering-and-cache-invalidation.mjs`).

### B. Per-Request `React.cache` & Narrowed Catalogue Loaders (`lib/data/catalogue.js`)
- Previously, `generateMetadata` and the page component both called `getInstitutionWithOfferings()`, fetching every offering, scheme, semester, and subject across the whole institution twice per SSR render.
- **Fix (`Task 10.2`):**
  - Wrapped `listInstitutions`, `listAffiliatedColleges`, `getInstitutionOfferingsOverview`, `getInstitutionOfferingSemesters`, `getInstitutionOfferingSemesterSubjects`, and `resolveParentUniversityForInstitution` in `React.cache` so `generateMetadata` + page component share one fetch per render pass.
  - Added `loadInstitutionOfferingsCore(code, includeSubjects, targetOfferingCode, targetSemesterNumber)` to skip unneeded joins at higher funnel steps (`[institution]` skips subjects; `[offering]` scopes to one offering; `[semester]` / `[subject]` filters `semesters` first and fetches only that semester's subjects).
  - Parallelized `listAffiliatedColleges` (affiliations + direct offerings) and `[subject]/page.js` (`listVisiblePapersForStudent` + `resolveParentUniversityForInstitution`).

### C. SQL Curriculum Dependency Counts (`admin_curriculum_dependency_counts`) & `>1000`-Row Admin Filter Fix
- **Curriculum Counts (`20261206122433_batch_visibility_and_curriculum_count_rpcs.sql`, `lib/admin/curriculum-service.js#L425-L456`):**
  - Replaced whole-table row transfers (`papers`, `institution_course_offerings`, `offering_scheme_adoptions`, `paper_comparison_groups`)—which also suffered from Supabase/PostgREST's 1,000-row default cap—with 1 SQL `GROUP BY` RPC `public.admin_curriculum_dependency_counts(p_institution_id uuid)` returning exact counts JSONB (`offeringsByProgram`, `publishedByProgram`, `adoptionsByScheme`, `publishedByScheme`, `groupsByScheme`, `publishedBySchemeSubject`, `groupsBySchemeSubject`, `publishedByLocalSubject`, `groupsByLocalSubject`, `publishedByAssessmentType`, `groupsByAssessmentType`).
- **`>1000`-Row Student Category Filter Fix (`lib/admin/papers-service.js#L210,L261-L263`):**
  - Previously, filtering `/api/papers/admin/list` by `student_category` fetched a batch of IDs and clipped at PostgREST's 1,000-row limit. Now uses an inner join `student_category_filter:paper_student_categories!inner(student_category)` directly in the paginated query (`range(offset, offset + limit - 1)`), preserving exact `count` and pagination across `>1,000` papers.

### D. Lazy Heavy Imports & Client Filtering (`Task 10.3`)
- **Lazy AI & PDF imports (`lib/ai/assistant.js`, `lib/ai/extractor.js`):** `@google/genai` and `unpdf` are imported dynamically only on execution paths rather than at module top-level, shrinking cold-start and route-compilation overhead for non-AI requests (and allowing Node unit/integration scripts to import metadata/helpers safely).
- **Client-side filter fast path (`components/PapersFilterBar.jsx#L52-L57`):** Because `SubjectArchiveContent` passes all published visible papers for the active `category` (`regular` or `private`), changing `Exam Type` or `PYQ Year` updates query params via `window.history.pushState` without triggering an SSR re-fetch (`PaperArchive` reads `useSearchParams()`). Switching `Category` still triggers `router.push(...)` so server-side D5/D1a visibility rules re-run.

---

## 4. 15-Second Admin Session Cache & Security Trade-Off (`Task 10.3`)

### Mechanism (`lib/admin/session-cache.js`, `lib/admin/edge-auth.js`, `lib/admin/session.js`, `middleware.js`)
Previously, every `/admin/*` navigation executed `fetchSupabaseUser` + `fetchOwnActiveAdminRoles` in Edge Middleware **and** `supabase.auth.getUser` + `admin_roles` in Node SSR, causing 4 remote Supabase round-trips per page load.

Now:
1. **Signed Cookie Cache (`cp_admin_session_cache`, Edge + Node):**
   - On login (`POST /api/admin/auth/login`), password change, or cache miss in Edge Middleware (`verifyAdminRequestEdge()`), the server verifies the JWT with Supabase Auth and `public.admin_roles` (`is_active = true`), then mints `cp_admin_session_cache` signed with **HMAC-SHA256** using Web Crypto (`crypto.subtle` — identical code runs in both Edge Runtime and Node.js).
   - Secret lookup order (`getCacheSecret()`, `lib/admin/session-cache.js#L24-L32`): `SUPABASE_JWT_SECRET` → `SUPABASE_SECRET_KEY` → `SUPABASE_SERVICE_ROLE_KEY` → `AI_WORKER_SECRET`.
   - Payload binds `sub`, `email`, `role`, `instId`, `inst`, `mustChg`, `roles`, `tok` (SHA-256 digest prefix of the exact `access_token`), and `exp = min(now + 15s, jwt.exp)`.
   - Edge Middleware (`middleware.js`) and Node SSR (`getAdminSession()` wrapped in `React.cache`) verify the HMAC signature, expiration, and token binding locally with **zero** Supabase Auth HTTP calls during the 15s window.
2. **In-Memory Node LRU Cache (`lib/admin/session-cache.js#L18-L19,L230-L279`):**
   - Stores up to `500` verified sessions for `15s` (capped by `jwt.exp`), covering `Authorization: Bearer <jwt>` API callers and repeat API hits without a cookie cache.
   - Explicitly invalidated on logout (`/api/admin/auth/logout`), password change (`/api/admin/auth/change-password`), and role revocation/demotion (`lib/admin/roles-service.js` calls `invalidateAdminSessionCache({ userId })`), and cookie cache is cleared on logout / password change / unauthorized middleware rejection.

### Explicit Security & Revocation Trade-Off
- **Trust Window:** The cache TTL is 15 seconds, capped by token expiry. Original Task 11.4 prevents a cookie hit from reseeding a Node cache entry. Actual end-to-end revocation timing, including the behavior of fresh Supabase Auth verification, remains unverified.
- **Other-device sign-out:** `auth.admin.signOut(jwt, 'others')` revokes the other sessions' refresh tokens. An already-issued access JWT can remain valid until its expiry under Supabase Auth's documented contract. The 15-second local cache ceiling does not bound that JWT lifetime. Verify other-device refresh denial and preservation of the current device; report any immediate route access separately.
- **No unsigned JWT trust:** Client JWT claims are never trusted without prior server verification (`verifySignedAdminSessionCookie` requires a valid server HMAC signature and matches the SHA-256 digest of `cp_admin_access_token`).

---

## 5. Client Telemetry Packages (`app/layout.js`)

- Task 11.1 removed the Vercel Analytics and Speed Insights components pending consent review.
- Note: Client-side event wiring to the first-party Phase 9 `POST /api/analytics/events` endpoint and DPDP consent gating (`visitor_consents`) are not yet wired (see `docs/FUTURE_WORK.md` §5).

## PRO-9 search discovery

The sitemap and robots endpoints are request-aware and return `no-store` so a response for one host cannot be reused on another. The sitemap traverses existing catalogue readers and performs visibility checks sequentially. It has no long-lived discovery cache and returns a temporary error when the explicit feature-flag, catalogue or visibility checks fail. Existing subject loaders suppress some subject-query errors and remain subject to their configured response limits. See the [Search Console runbook](../runbooks/search-console.md).

The academic index pages retain their 60-second revalidation and the subject archive remains dynamic. Subject metadata and content share a React request cache for the same institution, offering, subject and category, with eligibility calculated for the active request. Canonical paths exclude filter parameters and private-category responses are noindexed.
