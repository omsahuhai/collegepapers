> PRSU feature branch: period eligibility keys include the scheme code and stable period key. Sibling caches use period UUIDs. Discovery indexes subject codes and names once per period and shares the same resolver as page navigation. Legacy numeric URLs remain pinned to the original adoption. See the [implementation plan](06-prsu-academic-schemes-implementation-plan.md).

# Caching, Region Colocation & Performance Architecture

## Main/ATKT feature candidate

The subject server component retrieves a single academically relevant published paper set per subject (request memoization), with Main and ATKT inclusive regardless of legacy category input. The archive groups rows by exam type, and type/year filters change client-side from the loaded set using URL history. Discovery uses one batched paper visibility RPC per chunk; it no longer scans both legacy categories. Legacy query links preserve clean subject canonicals. The ancestor cache key namespace is versioned for the new summary representation; existing catalogue/sitemap invalidation tags and expiry continue. Earlier historical statements about category whitelists are superseded by this feature contract when deployed.


> Developer Testing Mode is checked only by analytics ingestion. Public cached pages do not read the testing cookie.

The deployed Next.js 16 catalogue retains the 60-second public revalidation policy and `fetchCache = 'default-cache'` at the root `/` directory and across the four public academic ancestor routes (`/institutions/[institution]/colleges`, `[institution]`, `[offering]`, `[semester]`), backed by `runWithPublicDataCache()` (`unstable_cache` with `public-catalogue` and `feature-flags` tags, `60s` TTL, never caching errors) in `lib/cache/public-cache.js`. `[subject]` stays `export const dynamic = 'force-dynamic'` with per-request `React.cache` (`subjectPapers`, `subjectFeatureFlags`), while `/sitemap.xml` and `/sitemap/[segment]` stay `force-dynamic` + `Cache-Control: no-store` with a bounded host-keyed in-memory + single-flight cache (`lib/seo/sitemap.js`, verified via `isPublicSearchHost(host)` before cache access). Public-affecting mutations immediately call `revalidatePublicCatalogue()`. The route matrix and optimization details below describe the implementation.

---

## 1. Region Colocation (`Task 10.2 Part A`)

- **Configuration (`vercel.json#L1-L4`):**
  ```json
  {
    "$schema": "https://openapi.vercel.sh/vercel.json",
    "regions": ["bom1"]
  }
  ```
- **Why `bom1`:** Both active Supabase projects are hosted in `ap-south-1` (Mumbai). The live production ref is `inwwoxirmmmhtjpdeflm` and isolated development is `ezbssbftfoxedcgshpjn`. Pinning Vercel serverless functions to `bom1` (Mumbai) eliminates cross-continent round-trips on multi-query SSR pages and API routes (e.g. default `iad1` ↔ `ap-south-1` RTT).

---

## 2. Route-by-Route Caching & Rendering Matrix

### A. Public Student Portal (`app/`)

| Route | Rendering / Cache Config | Data Source | Why Cached vs Dynamic | Invalidation / Freshness |
|---|---|---|---|---|
| `/` (`app/page.js`) | `export const revalidate = 60` (`fetchCache = 'default-cache'`) | `listInstitutions()` (`supabasePublic` anon/RLS + `React.cache` + `fetchAllPaginated`) | Public active universities & autonomous colleges change rarely; avoids per-visit DB round-trips. | `60s` TTL + `revalidatePublicCatalogue()` via `lib/admin/audit.js` and mutation routes. |
| `/institutions/[institution]/colleges` (`app/institutions/[institution]/colleges/page.js`) | `export const revalidate = 60`, `fetchCache = 'default-cache'` | `getUniversityDirectoryEligibility(code)` (`React.cache` + `runWithPublicDataCache`, `listAffiliatedColleges` enforcing `institution_type === 'university'` + scoped `evaluateInstitutionVisibility`) | Caches public university directory eligibility for 60s across requests; non-university codes return `404` + `noindex`; errors never cached. | `60s` TTL (`public-catalogue`, `feature-flags`) + immediate `revalidatePublicCatalogue()` on catalogue, paper, visibility, eligibility, and feature-flag mutations. |
| `/institutions/[institution]` (`app/institutions/[institution]/page.js`) | `export const revalidate = 60`, `fetchCache = 'default-cache'` | `getInstitutionEligibilitySummary(code)` (`React.cache` + `runWithPublicDataCache`, `getInstitutionOfferingsOverview` + scoped `evaluateInstitutionVisibility`) | Caches eligible offerings, paper counts, and `noindex` vs `index` status for 60s; errors never cached. | `60s` TTL (`public-catalogue`, `feature-flags`) + immediate `revalidatePublicCatalogue()` on catalogue, paper, visibility, eligibility, and feature-flag mutations. |
| `/institutions/[institution]/[offering]` (`app/institutions/[institution]/[offering]/page.js`) | `export const revalidate = 60`, `fetchCache = 'default-cache'` | `getOfferingEligibilitySummary(code, offeringCode)` (`React.cache` + `runWithPublicDataCache`) | Caches semester-level eligibility, paper counts, and sibling eligible offerings for 60s; errors never cached. | `60s` TTL (`public-catalogue`, `feature-flags`) + immediate `revalidatePublicCatalogue()` on catalogue, paper, visibility, eligibility, and feature-flag mutations. |
| `/institutions/[institution]/[offering]/[semester]` (`app/institutions/[institution]/[offering]/[semester]/page.js`) | `export const revalidate = 60`, `fetchCache = 'default-cache'` | `getSemesterEligibilitySummary(code, offeringCode, semesterNumber)` (`React.cache` + `runWithPublicDataCache`) | Caches subject-level eligibility (`regular` + `private` deduplicated by paper ID), safe slugs, and sibling eligible semesters for 60s; errors never cached. | `60s` TTL (`public-catalogue`, `feature-flags`) + immediate `revalidatePublicCatalogue()` on catalogue, paper, visibility, eligibility, and feature-flag mutations. |
| `/institutions/[institution]/[offering]/[semester]/[subject]` (`app/institutions/[institution]/[offering]/[semester]/[subject]/page.js`) | `export const dynamic = 'force-dynamic'` | `getInstitutionOfferingSemesterSubjects`, parallel `subjectPapers` (`regular` + `private` via `React.cache`), `resolveParentUniversityForInstitution` | **Must stay `force-dynamic`:** Paper visibility depends on live `is_published`, manual D1a include/exclude overrides, and self-declared `?category=regular\|private` (Decision D5 / D1a). Wrapped in `<Suspense fallback={<SubjectArchiveSkeleton />}>`. | Live per request for paper rows & `?category=`; client-side `Exam Type` and `PYQ Year` filters use `window.history.pushState`. |
| `/sitemap.xml` & `/sitemap/[segment]` | `export const dynamic = 'force-dynamic'` + bounded host-keyed in-memory/single-flight cache (`60s` TTL, max 4 hosts) | `sitemapLocations({ host })` -> `discoverEligibleCatalogue()` (`React.cache`) | Validates `isPublicSearchHost(host)` before cache access, preserves `Cache-Control: no-store`, and partitions via `<urlset>` vs `<sitemapindex>` (`DEFAULT_SITEMAP_PAGE_SIZE = 45000`, `45 MiB`, cap `MAX_TOTAL_SITEMAP_LOCATIONS = 100000`). Fails closed (`503` + `Retry-After: 60`) without caching errors. | `60s` TTL + single-flight coalescing across partitioned segments + immediate `invalidateSitemapCache()` via `revalidatePublicCatalogue()`. |
| `/institutes/[university]/[[...slug]]` | Dynamic redirect | `redirect()` | Redirects legacy v1 URLs to `/institutions/[university]`. | N/A |

**Important `supabasePublic` note (`lib/supabase-public.js#L17-L20`):** `supabasePublic` intentionally uses default `fetch` behavior (no forced `cache: 'no-store'`) so each route segment's `export const revalidate = 60` or `export const dynamic = 'force-dynamic'` governs Next.js Data Cache behavior.

### B. API Routes (`app/api/`)

Dynamic API routes covering these features export `export const dynamic = 'force-dynamic'` and `export const runtime = 'nodejs'` (with most also exporting `export const fetchCache = 'force-no-store'`), ensuring zero stale caching for auth checks, signed Storage URLs (`GET /api/download`, `GET /api/admin/papers/[id]/pdf`), visibility evaluation, AI quotas, and analytics ingestion.

### C. Admin Panel (`app/admin/`)

The protected admin panel uses `force-dynamic` in `app/admin/(panel)/layout.js`. Major admin sections include a Next.js `loading.js` boundary rendering `<AdminSectionSkeleton />` (`components/AdminSectionSkeleton.jsx`, `Task 10.3`) for immediate navigation feedback while SSR runs.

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

### Mechanism (`lib/admin/session-cache.js`, `lib/admin/edge-auth.js`, `lib/admin/session.js`, `proxy.js`)
Previously, every `/admin/*` navigation executed `fetchSupabaseUser` + `fetchOwnActiveAdminRoles` in Next.js Proxy **and** `supabase.auth.getUser` + `admin_roles` in Node SSR, causing 4 remote Supabase round-trips per page load.

Now:
1. **Signed Cookie Cache (`cp_admin_session_cache`, Edge + Node):**
   - On login (`POST /api/admin/auth/login`), password change, or cache miss in Next.js Proxy (`verifyAdminRequestEdge()`), the server verifies the JWT with Supabase Auth and `public.admin_roles` (`is_active = true`), then mints `cp_admin_session_cache` signed with **HMAC-SHA256** using Web Crypto (`crypto.subtle`).
   - Secret lookup order (`getCacheSecret()`, `lib/admin/session-cache.js#L24-L32`): `SUPABASE_JWT_SECRET` → `SUPABASE_SECRET_KEY` → `SUPABASE_SERVICE_ROLE_KEY` → `AI_WORKER_SECRET`.
   - Payload binds `sub`, `email`, `role`, `instId`, `inst`, `mustChg`, `roles`, `tok` (SHA-256 digest prefix of the exact `access_token`), and `exp = min(now + 15s, jwt.exp)`.
   - Next.js Proxy (`proxy.js`) and Node SSR (`getAdminSession()` wrapped in `React.cache`) verify the HMAC signature, expiration, and token binding locally with **zero** Supabase Auth HTTP calls during the 15s window.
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

The 2026-12-14 production crawl found 14 unique sitemap URLs including six subject archives. The sitemap returned in 3.8 seconds in one live sample. This does not establish a load or field performance baseline. See the [search runbook](../runbooks/search-console.md).

## PRO-10 batched discovery, caching, pagination & sitemap partitioning

- **Bounded `Range` pagination & cap alignment (`lib/data/pagination.js`, `lib/data/catalogue.js`, `lib/data/papers.js`, `lib/seo/sitemap-xml.mjs`):** All multi-row reads in `catalogue.js`, `papers.js`, and `discovery.js` paginate deterministically via `fetchAllPaginated()` (`DEFAULT_PAGE_SIZE = 1000`, `DEFAULT_MAX_PAGES = 100`, max `100,000` rows, deterministic `.order(..., 'id')`, plus unpaginated-mock bound enforcement) aligned 1:1 with `MAX_TOTAL_SITEMAP_LOCATIONS = 100000` so catalogues never truncate silently. `catalogue.js` propagates errors explicitly, `listAffiliatedColleges` enforces `institution_type === 'university'`, and `resolveParentUniversityForInstitution` returns only active `university` parents.
- **Batched visibility discovery & narrowed queries (`lib/seo/discovery.js`):** Replaces PRO-9's sequential nested traversal with 7 parallel paginated bulk reads followed by `evaluateInstitutionVisibility()` (`concurrency = 8`, `filter_visible_papers_for_institution` RPC chunked at `500` UUIDs via `chunkArray`). Checks `'regular'` first and executes `'private'` fallback RPCs for non-regular-visible private-capable candidates (`!regularVisibleSet.has(id) && canPaperBePrivate(p)`), deduplicating mixed regular/private papers by `paper.id` for exact counts and year ranges without modifying SQL visibility rules. Registers orphaned active `affiliated_college` institutions with eligible offerings in `destinations` (`directories: []`) for 100% sitemap<->SSR parity. Scoped loaders (`fetchSubjectsAndPapersForScope`) narrow `papers` queries by `academic_scheme_id` (and `semester_id` in `getSubjectSiblingEligibility`).
- **Safe public caching, targeted invalidation & bounded sitemap cache (`lib/cache/public-cache.js`, `lib/seo/sitemap.js`):** Restores `revalidate = 60; fetchCache = 'default-cache'` + `runWithPublicDataCache()` (`unstable_cache` with `public-catalogue` and `feature-flags` tags; errors never cached) on the 4 ancestor routes while keeping `[subject]` `force-dynamic`. `revalidatePublicCatalogue()` clears `sitemapCache` and expires `/` + `/institutions/[institution]` layout + `public-catalogue` / `sitemap` (and `feature-flags` when toggled) via `revalidateTag(..., { expire: 0 })` across `lib/admin/audit.js`, `/api/papers/{publish,unpublish,visibility,delete,eligibility}`, and `/api/admin/feature-flags`. `/sitemap.xml` and `/sitemap/[segment]` validate `isPublicSearchHost(host)` before accessing the bounded host-keyed in-memory + single-flight cache (`60s` TTL, `MAX_SITEMAP_CACHE_HOSTS = 4`), preserve `Cache-Control: no-store`, and fail closed (`503` + `Retry-After: 60`) on any error or size overflow.
