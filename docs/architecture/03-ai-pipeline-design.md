# Phase 7 — AI Pipeline Audit & Design (`03-ai-pipeline-design.md`)

## Current operation

The AI pipeline is implemented, and provider processing remains paused in production and protected Development. The student AI button displays a coming-soon message. The Assistant API is feature-gated and the student chat UI remains deferred. Read-only paper intelligence and pass strategy use stored outputs. Production release smoke verified the paused worker response.

The Main/ATKT release updates stored-output and assistant visibility checks to the two-argument academic visibility RPCs. Institution-scoped internal exams remain isolated. Old visitor category arguments no longer determine paper visibility. AI comparison/regrouping semantics and provider activation remain deferred. The historical Phase 7 D5 discussion below records the former contract.

AI processing is separate from search discovery. Keep the extractor/historian/queue, quotas, Vault and cron configuration idle for PRO-10. Any re-enable requires a founder decision and the checks in [Future work](../FUTURE_WORK.md). The audit below describes Phase 7 on its original branch and historical environment. Use [Handover](../HANDOVER.md) for current project refs and approval boundaries.

---

## 1. Historical pre-implementation findings (Audit A–C)

### A. Current AI Code & UI Callers

| File | Role | Inputs | Outputs | LLM / Env Var | Sync vs Async | DB Reads / Writes | Broken / Gaps vs v2 Schema |
|---|---|---|---|---|---|---|---|
| `app/api/ai/paper-analysis/route.js` (`L1-L52`) | Reads cached AI intelligence & questions for a paper | Query params: `paper_id` (UUID), `institution` (UUID), `category` (`regular` \| `private`) (`L9-L16`) | `200` JSON `{ cached: true, intelligence, questions }` (`L45-L47`); `400`/`403`/`404`/`500`/`503` | None (no LLM call) | Synchronous DB read | RPC `is_paper_visible_to_institution` (`L19-L23`); `SELECT` `paper_intelligence` (`L27-L31`), `paper_questions` (`L38-L43`). Writes: none | SQL matches v2 columns, **but** UI caller `ExamIntelligenceModal.jsx` omits `institution` & `category` (`400`) and expects non-existent fields (`syllabus_mapping`, `key_topics`, `section`, `question_type`, `syllabus_unit`, `model_answer`). Missing `runtime = 'nodejs'` and `fetchCache = 'force-no-store'`. |
| `app/api/ai/pass-strategy/route.js` (`L1-L84`) | Generates live revision strategy from stored intelligence + student inputs | JSON body: `paper_id`, `institution`, `category`, `exam`, `studyHours`, `completed`, `goal` (`L11-L25`) | `200` JSON `{ strategy }` (`L79`); `400`/`403`/`404`/`409`/`500`/`503` | `@google/genai` (`GoogleGenAI`), model `'gemini-3.5-flash-lite'` (`L3, L74`), `GEMINI_API_KEY` (`L51-L52`) | **Synchronous** Gemini call inside HTTP `POST` (`L73-L78`) | RPC `is_paper_visible_to_institution` (`L27-L29`); `SELECT` `papers` + `course_subjects` + `paper_intelligence` (`L33-L37`), `paper_questions` limit 20 (`L44-L48`). Writes: none | **Broken:** `L35, L53` select dropped table `course_subjects` (dropped in Task 1.3; replaced by `scheme_subjects` XOR `offering_local_subjects`). UI caller `PassTomorrowModal.jsx` omits `institution` & `category` (`400`) and expects different JSON keys (`confidence`, `expectedMarks`, `skipTopics`, `memorizeQuestions`, `motivation`). No rate limit on unauthenticated `POST`. Missing `runtime`/`fetchCache`. |
| `lib/ai/extractor.js` (`L1-L77`) | Unused extraction helper | `(paperText, subjectName)` (`L6`) | JSON `{ paper_intelligence: { syllabus_mapping, key_topics }, paper_questions: [...] }` (`L8-L46, L72`) | `@google/genai`, `new GoogleGenAI({})` at module top-level (`L4`, uses `GEMINI_API_KEY`), model `'gemini-3.5-flash-lite'` (`L63`) | Single async `generateContent` call (`L62-L70`) | None | **Unused** (never imported anywhere). **Bug (`L72`):** calls `response.text()` as a function, whereas `@google/genai` `^2.13.0` defines `text` as a getter (`node_modules/@google/genai/dist/genai.d.ts#L5186,L9282`). **Schema mismatch:** output keys do not match v2 `paper_intelligence` / `paper_questions` columns. Hardcodes `"computer science curriculum"` (`L51`), no PDF download/text extraction, no key check before init. |
| `components/PaperRow.jsx` (`L6, L11, L13, L80-L90, L132-L134`) | Renders AI trigger button per paper row | `paper` prop from `PaperArchive.jsx` (`L90`) | Mounts `<ExamIntelligenceModal paper={paper} />` (`L133`) | None | Client state | None | `app/institutions/.../[subject]/page.js#L74-L82` injects `institution_id` and `_category` (not `student_category`); `PaperRow.jsx#L13` reads `paper.student_category || 'regular'`. |
| `components/ExamIntelligenceModal.jsx` (`L1-L245`) | Displays intelligence summary & question resolver; launches `PassTomorrowModal` | `paper` prop (`L6`) | Fetches `GET /api/ai/paper-analysis?paper_id=${paper.id}` (`L16`) | None | Client fetch on mount | None | **Broken:** omits `institution` & `category` params -> always `400`. Expects `syllabus_mapping`, `key_topics`, `q.section`, `q.question_type`, `q.syllabus_unit`, `q.model_answer` (`L131, L150, L187-L227`). |
| `components/PassTomorrowModal.jsx` (`L1-L280`) | 4-step wizard for personalized exam strategy | `paper` prop (`L50`) + user inputs (`examDate`, `studyHours`, `completedSyllabus`, `goal`) (`L58-L61`) | `POST /api/ai/pass-strategy` (`L87-L97`) | Calls backend route | Client fetch | None | **Broken:** omits `institution` & `category` in request body (`L90-L96`) -> always `400`. Expects `confidence`, `expectedMarks.{minimum,maximum}`, `skipTopics`, `memorizeQuestions`, `motivation` (`L207-L273`). |

*Note on model identifier:* Both `app/api/ai/pass-strategy/route.js#L74` and `lib/ai/extractor.js#L63` hardcode `'gemini-3.5-flash-lite'`. Whether that exact model ID is accepted by the live Gemini API is **NOT FOUND** in this L1 read-only audit (no live LLM calls were executed).  
*Note on environment:* `.env` defines `GEMINI_API_KEY` (verified key name only; value never read or printed) and `package.json#L14` declares `"@google/genai": "^2.13.0"`.

---

### B. v2 AI Tables (`inwwoxirmmmhtjpdeflm` Catalog & Migrations)

Verified against `supabase/migrations/20261127062738_ai_pipeline_tables.sql`, `20261127062608_extensions_and_conventions.sql`, `20261127062753_harden_data_api_grants.sql`, `20261128145223_role_model_and_rls_policies.sql`, and live read-only catalog queries on `inwwoxirmmmhtjpdeflm`:

- **Shared Enum:** `public.paper_processing_status` (`20261127062608_extensions_and_conventions.sql#L57-L62`): `'pending'`, `'processing'`, `'completed'`, `'failed'`.
- **Current Row Counts (dev):** `paper_processing_jobs = 0`, `paper_intelligence = 0`, `paper_questions = 0`.

#### 1. `public.paper_intelligence`
- **Columns:** `id` (`uuid`, PK, `gen_random_uuid()`), `paper_id` (`uuid`, NOT NULL, UNIQUE, FK -> `papers(id) ON DELETE CASCADE`), `status` (`paper_processing_status`, NOT NULL, `'pending'`), `extracted_text` (`text`, nullable), `summary` (`jsonb`, nullable), `syllabus_weightage` (`jsonb`, nullable), `topic_frequency` (`jsonb`, nullable), `model_provider` (`text`, nullable), `model_name` (`text`, nullable), `prompt_version` (`text`, nullable), `error_message` (`text`, nullable), `processed_at` (`timestamptz`, nullable), `created_at` (`timestamptz`, NOT NULL, `now()`), `updated_at` (`timestamptz`, NOT NULL, `now()`).
- **Constraints:** `paper_intelligence_pkey`, `paper_intelligence_paper_id_key` (`UNIQUE (paper_id)`), `paper_intelligence_paper_id_fkey` (`ON DELETE CASCADE`).
- **Indexes:** `paper_intelligence_pkey`, `paper_intelligence_paper_id_key`, `idx_paper_intelligence_paper` (`btree (paper_id)` — redundant with `UNIQUE`), `idx_paper_intelligence_status` (`btree (status)`).
- **Triggers:** `trg_paper_intelligence_updated_at` (`BEFORE UPDATE`, `set_updated_at()`, `tgenabled = 'O'`).
- **RLS & Grants:** RLS enabled (`relrowsecurity = true`, `relforcerowsecurity = false`), **0 policies**. Grants: `postgres` (ALL, grantable) and `service_role` (ALL, not grantable). **Zero grants** for `anon` or `authenticated`.

#### 2. `public.paper_questions`
- **Columns:** `id` (`uuid`, PK, `gen_random_uuid()`), `paper_intelligence_id` (`uuid`, NOT NULL, FK -> `paper_intelligence(id) ON DELETE CASCADE`), `question_number` (`text`, nullable), `question_text` (`text`, NOT NULL), `normalized_text` (`text`, nullable), `marks` (`numeric(6,2)`, nullable), `section_label` (`text`, nullable), `unit_reference` (`text`, nullable), `topic_tags` (`text[]`, NOT NULL, `'{}'::text[]`), `display_order` (`integer`, NOT NULL, `1`), `metadata` (`jsonb`, NOT NULL, `'{}'::jsonb`), `created_at` (`timestamptz`, NOT NULL, `now()`).
- **Constraints:** `paper_questions_pkey`, `paper_questions_paper_intelligence_id_fkey` (`ON DELETE CASCADE`), `paper_questions_marks_check` (`marks IS NULL OR marks >= 0`), `paper_questions_display_order_check` (`display_order > 0`).
- **Indexes:** `paper_questions_pkey`, `idx_paper_questions_intelligence` (`btree (paper_intelligence_id)`), `idx_paper_questions_tags` (`gin (topic_tags)`).
- **Triggers:** None.
- **RLS & Grants:** RLS enabled, **0 policies**. Grants: `postgres` and `service_role` only. **Zero grants** for `anon` or `authenticated`.

#### 3. `public.paper_processing_jobs`
- **Columns:** `id` (`uuid`, PK, `gen_random_uuid()`), `paper_id` (`uuid`, NOT NULL, FK -> `papers(id) ON DELETE CASCADE`), `status` (`paper_processing_status`, NOT NULL, `'pending'`), `attempt_count` (`smallint`, NOT NULL, `0`), `scheduled_at` (`timestamptz`, NOT NULL, `now()`), `started_at` (`timestamptz`, nullable), `finished_at` (`timestamptz`, nullable), `error_message` (`text`, nullable), `created_at` (`timestamptz`, NOT NULL, `now()`), `updated_at` (`timestamptz`, NOT NULL, `now()`).
- **Constraints:** `paper_processing_jobs_pkey`, `paper_processing_jobs_paper_id_fkey` (`ON DELETE CASCADE`), `paper_processing_jobs_attempt_count_check` (`attempt_count >= 0`).
- **Indexes:** `paper_processing_jobs_pkey`, `idx_paper_processing_jobs_paper` (`btree (paper_id)`), `idx_paper_processing_jobs_status_sched` (`btree (status, scheduled_at)`).
- **Triggers:** `trg_paper_processing_jobs_updated_at` (`BEFORE UPDATE`, `set_updated_at()`, `tgenabled = 'O'`).
- **RLS & Grants:** RLS enabled, **0 policies**. Grants: `postgres` and `service_role` only. **Zero grants** for `anon` or `authenticated`.

#### Effective Access Matrix Today
| Role | Read (`SELECT`) | Write (`INSERT` / `UPDATE` / `DELETE`) | Mechanism |
|---|---|---|---|
| `anon` | **Denied** | **Denied** | Zero table grants + RLS enabled with 0 policies (`20261127062753_harden_data_api_grants.sql#L42-L44`) |
| `authenticated` (students & JWT admins via PostgREST) | **Denied** | **Denied** | Zero table grants + RLS enabled with 0 policies (`20261128145223_role_model_and_rls_policies.sql#L75,L496-L500`) |
| `service_role` (Next.js server via `lib/supabase.js`) | **Allowed** | **Allowed** | Full table grants + `service_role` bypasses RLS |
| `postgres` (DB owner / `pg_cron` jobs) | **Allowed** | **Allowed** | Table owner + superuser/bypassrls |

*Rule #13 verification:* `public.audit_logs` triggers `trg_audit_logs_no_update_delete` and `trg_audit_logs_no_truncate` remain intact with `tgenabled = 'O'`.

---

### C. Trigger Point Analysis (Where Jobs Should Be Enqueued)

Inspected `app/api/upload/intent/route.js`, `app/api/upload/finalize/route.js`, `app/api/upload/sweep/route.js`, `app/api/papers/publish/route.js`, and `app/api/papers/unpublish/route.js`:

1. **`POST /api/upload/intent` (`app/api/upload/intent/route.js#L166-L200`) — NOT viable:**
   - Creates a draft `papers` row (`is_published = false`) with temporary `storage_path = 'incoming/<uuid>.pdf'` *before* the client has uploaded the PDF bytes to Storage. Enqueueing here would fail on missing Storage objects.
2. **`POST /api/upload/finalize` (`app/api/upload/finalize/route.js#L77-L287`) — Viable for pre-warming, with downsides:**
   - Downloads the uploaded file, validates `<= 50 MiB` (`lib/papers-storage.js#L6`), verifies `%PDF-` magic bytes (`L105`), computes & deduplicates `checksum_sha256` (`L114-L133`), moves the PDF to `canonicalPath` (`L232-L234`), and updates `papers` while leaving `is_published = false` (`L243-L255`).
   - *Pros:* AI extraction could start before publish so intelligence is ready immediately when published.
   - *Cons:* Burns free-tier Gemini quota on unpublished drafts (including abandoned or unreviewed uploads) and creates intelligence for papers that may never be published.
3. **`POST /api/papers/publish` (`app/api/papers/publish/route.js#L89-L149`) — Preferred automatic enqueue point:**
   - Already validates all publish prerequisites: `storage_path` is finalized (not `incoming/`), `checksum_sha256` is present, and `paper_student_categories` has >=1 row (`L90-L117`), then sets `is_published = true, published_at = now()` (`L121-L130`) and logs `PAPER_PUBLISHED` (`L137-L144`).
   - *Pros:* Zero LLM spend on unpublished drafts; guarantees valid canonical PDF; naturally pairs with idempotent skip if `paper_intelligence` is already `'completed'` for the paper's `checksum_sha256`.
4. **Manual Admin Enqueue / Reprocess Endpoint (e.g., `POST /api/admin/ai/enqueue`) — Required companion:**
   - Needed to backfill existing published papers, retry `dead_letter`/`failed` jobs after fixes, or reprocess papers after `prompt_version` upgrades, scoped to `super_admin` or `institution_admin`/`paper_editor` for `conducting_institution_id`.

---

## 2. Transport Analysis (D–E)

### D. `pg_cron` -> `pg_net` -> Vercel HTTPS Worker

Catalog check on dev `inwwoxirmmmhtjpdeflm` (`pg_available_extensions`):
- `pg_cron` (`1.6.4`): **available, NOT installed** (`installed_version = null`).
- `pg_net` (`0.20.4`): **available, NOT installed** (`installed_version = null`).
- `supabase_vault` (`0.3.1`): **installed** (`installed_version = '0.3.1'`).

Analysis of the four transport questions:

1. **Vercel Deployment Protection on Preview Deployments:**
   - the Phase 7 handover restricts deployments on `architecture/database-v2` to **Vercel Previews only** (`production` untouched until Phase 10).
   - Whether Deployment Protection is currently enabled on this project's Vercel Preview deployments is **NOT FOUND** in checked-in repo files (no `vercel.json` or `.vercel/` directory in repo; Vercel MCP OAuth refresh token was invalid during this session).
   - Per Vercel Deployment Protection docs (`https://vercel.com/docs/deployment-protection` and `https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation`), when Standard/Vercel Authentication protection is active on Previews, unauthenticated requests from Supabase `pg_net` receive a `401`/`403` protection challenge before reaching the Next.js route.
   - **Bypass mechanism:** Enable **Protection Bypass for Automation** in Vercel Project Settings -> Deployment Protection, which exposes `VERCEL_AUTOMATION_BYPASS_SECRET` to builds and accepts the secret via HTTP header `x-vercel-protection-bypass: <secret>` (or query param `?x-vercel-protection-bypass=<secret>`). *(Note: `x-vercel-trusted-oidc-idp-token` is for Vercel OIDC Trusted Sources in CLI/CI, not static `pg_net` requests.)*
   - **URL target stability:** `pg_cron` must call the stable git-branch Preview alias (or Production custom domain after cutover), not a per-commit deployment URL, otherwise every push breaks the worker target.

2. **`pg_net` Limits & Timeouts:**
   - Per Supabase `pg_net` docs (`https://supabase.com/docs/guides/database/extensions/pg_net`) and `github.com/supabase/pg_net`:
     - **Default timeout trap:** `net.http_post(..., timeout_milliseconds int default 2000)` cancels requests after **2 seconds** by default if `timeout_milliseconds` is omitted.
     - **Max timeout:** `pg_net` imposes no hard extension-level cap on `timeout_milliseconds` (`integer`); Supabase's own `automatic-embeddings` guide (`https://supabase.com/docs/guides/ai/automatic-embeddings`) passes `5 * 60 * 1000` (`300000` ms). However, `pg_net` uses a background worker and **unlogged tables** (`net.http_request_queue`, `net._http_response` with 6-hour default TTL) — unlogged rows are lost on DB crash/restart, and long-held requests consume `pg_net` worker slots (intended max throughput: ~200 req/s, `POST` JSON only).
     - **Async fire-and-forget semantics:** `net.http_post()` returns only a `bigint` `request_id` upon transaction commit; HTTP `4xx`/`5xx` or timeouts do NOT raise SQL errors in `pg_cron` (only inspectable asynchronously in `net._http_response`). Therefore, job lease expiry and retry state must live in `paper_processing_jobs`, not in `pg_net` response handling alone.

3. **Vercel Hobby Function Max Duration & Body Limits:**
   - Per Vercel Functions limits (`https://vercel.com/docs/functions/limitations` and `https://vercel.com/docs/functions/configuring-functions/duration`):
     - **Max Duration (Hobby):** Under Fluid Compute (default for new projects since April 23, 2025), Vercel **Hobby** default and maximum duration is **300 seconds (5 minutes)**; exceeding it returns `504 FUNCTION_INVOCATION_TIMEOUT`. *(Pro/Enterprise allow 800s GA / 1800s beta.)* Verify Fluid Compute is enabled in Vercel Project Settings (legacy pre-Fluid Hobby was capped at 10s–60s).
     - **Memory / CPU (Hobby):** Fixed Standard instance (**2 GB RAM / 1 vCPU**, non-configurable on Hobby).
     - **Request / Response Body Limit:** **4.5 MB** (`413 FUNCTION_PAYLOAD_TOO_LARGE`). Therefore `pg_net` MUST send only a tiny JSON trigger/hint (e.g., `{ "trigger": "pg_cron", "max_jobs": 1 }`), and the Vercel worker must download the PDF directly from Supabase Storage (`papers` bucket) — never pass PDF bytes in the `pg_net` HTTP body.

4. **Authenticating `pg_cron` -> Vercel Worker Calls (Supabase Vault vs Env Var):**
   - `pg_cron` runs inside Postgres and cannot read Next.js `.env` variables.
   - `supabase_vault` (`0.3.1`) is already installed on `inwwoxirmmmhtjpdeflm` (`https://supabase.com/docs/guides/database/vault`). Vault stores secrets AEAD-encrypted (`libsodium`) on disk and in backups/WAL, decrypting only via `vault.decrypted_secrets` (whose encryption key stays in Supabase's backend outside the DB).
   - **Recommended split:**
     - **Supabase Vault:** stores `ai_worker_url`, `ai_worker_secret` (dedicated 32-byte random bearer token), and optionally `vercel_protection_bypass` (for Preview only). Accessed exclusively inside a `SECURITY DEFINER` function (`SET search_path = ''`, `REVOKE ALL FROM public, anon, authenticated`) invoked by `pg_cron`.
     - **Vercel Env Vars:** stores `AI_WORKER_SECRET` (matching Vault) and `GEMINI_API_KEY`.
     - **Auth check in Next.js worker:** constant-time comparison (`crypto.timingSafeEqual`) of `Authorization: Bearer <token>` against `process.env.AI_WORKER_SECRET` (fail-closed `503` if env var missing, `401` if invalid). Never pass `SUPABASE_SECRET_KEY` over `pg_net`.

---

### E. Transport Alternatives Considered (Design Level Only)

| Criterion | Option 1: `pg_cron` + `pg_net` -> Vercel Next.js Route (**D7, Preferred**) | Option 2: `pg_cron` + `pg_net` -> Supabase Edge Function Worker | Option 3: Vercel Cron / Vercel Schedules -> Vercel Next.js Route |
|---|---|---|---|
| **Free-Tier Limits** | Supabase Free (`pg_cron` rec. `<= 8` concurrent jobs, `< 10 min` each); Vercel Hobby (`300s` maxDuration on Fluid Compute, `2 GB` RAM, `4.5 MB` payload) (`https://supabase.com/docs/guides/cron`, `https://vercel.com/docs/functions/limitations`) | Supabase Free: `500,000` invocations/mo, `256 MB` RAM, `150s` wall-clock limit, **`2s` active CPU limit**, `20 MB` bundle (`https://supabase.com/docs/guides/functions/limits`, `/pricing`) | Vercel Hobby legacy Cron: **once per day** max frequency (deploy fails otherwise), up to 1h jitter. Vercel Schedules (beta) on Hobby: **15-min min cadence**, **15-min fixed jitter**, **inactive by default on Preview** (`https://vercel.com/docs/cron-jobs`) |
| **Failure Modes** | (1) `pg_net` 2s default timeout if omitted; (2) Preview Deployment Protection `401/403` without bypass header; (3) `cron.job_run_details` table growth if unpruned; (4) fire-and-forget HTTP error invisibility without lease recovery | (1) `256 MB` RAM & **`2s` CPU limit** easily exceeded when parsing multi-MB PDFs in JS/WASM; (2) Deno runtime cannot share `lib/` Node modules cleanly; (3) splits secrets & deploys across Supabase CLI + Vercel | (1) **1x/day** (or 15-min + 15-min jitter) causes hours-long delay after paper publish; (2) Preview schedules disabled by default; (3) still needs `CRON_SECRET` on path routes |
| **Fit with D7** | **Exact match.** Preserves `pg_cron` DB-driven worker and keeps Node.js / `@google/genai` / Supabase logic in one codebase. | **Partial fit.** Keeps `pg_cron`/`pg_net`, avoids Preview protection, but tighter `256 MB` / `2s` CPU limits risk PDF worker failures. | **Poor fit.** Replaces D7's `pg_cron` worker; Hobby cadence (daily / 15-min) is too coarse for interactive publish -> AI readiness. |

---

## 3. Proposed Design (F–I)

### Architecture Flow

```mermaid
flowchart TD
    A["Admin POST /api/papers/publish (or Manual Enqueue)"] -->|"Paper is_published=true & no completed AI for checksum"| B["INSERT paper_processing_jobs (status='pending')"]
    B --> C["pg_cron (e.g. every 1 min) checks pending/expired jobs"]
    C -->|"If >=1 runnable job & daily cap not reached"| D["pg_net net.http_post -> Vercel Worker (Vault secret + bypass header)"]
    D --> E["POST /api/internal/ai/process-jobs (timingSafeEqual auth)"]
    E -->|"RPC claim_paper_processing_job: FOR UPDATE SKIP LOCKED"| F{"Job claimed?"}
    F -->|"No"| G["Return 200 idle"]
    F -->|"Yes (status='processing', lease_expires_at)"| H["Check GEMINI_API_KEY, is_published, & AI size/page caps"]
    H -->|"Missing key"| I["Release lease to pending (no attempt penalty) -> 503"]
    H -->|"Published & within caps"| J["Download PDF from private 'papers' bucket & extract text"]
    J --> K["Call Gemini API (delimited untrusted text + JSON responseSchema)"]
    K -->|"Validates Zod/schema & size caps"| L["Atomic RPC: upsert paper_intelligence + replace paper_questions + mark job 'completed'"]
    K -->|"Transient error & attempt < max"| M["Update job status='pending', scheduled_at=now()+backoff"]
    K -->|"Permanent error or attempt >= max"| N["Update job status='dead_letter'/'failed' + intelligence='failed'"]
    L --> O["Student GET /api/ai/paper-analysis or POST /api/ai/pass-strategy"]
    O -->|"is_paper_visible_to_institution = true"| P["Return sanitized AI intelligence / strategy"]
```

---

### F. Job Lifecycle Design

1. **States & Schema Gaps to Close in Phase 7:**
   - Existing `paper_processing_status` enum: `'pending'`, `'processing'`, `'completed'`, `'failed'`.
   - Recommended Phase 7 additions on `paper_processing_jobs`: `lease_expires_at timestamptz`, `worker_run_id uuid`, `max_attempts smallint NOT NULL DEFAULT 3`, `source_checksum text`, and either adding `'dead_letter'` + `'cancelled'` to `paper_processing_status` or treating `'failed'` with `attempt_count >= max_attempts` as terminal dead-letter (see Open Question 4).
   - Partial unique index: `CREATE UNIQUE INDEX idx_paper_processing_jobs_active_paper ON public.paper_processing_jobs (paper_id) WHERE status IN ('pending', 'processing');` to guarantee at most one active job per paper.

2. **Claim / Lease with `FOR UPDATE SKIP LOCKED`:**
   - Worker calls a `service_role`-only Postgres RPC (`claim_next_paper_processing_job(p_lease_seconds int DEFAULT 360, p_worker_run_id uuid)`):
     - Selects 1 row where `(status = 'pending' AND scheduled_at <= now()) OR (status = 'processing' AND lease_expires_at < now())`, ordered by `scheduled_at ASC, created_at ASC`, `FOR UPDATE SKIP LOCKED LIMIT 1`.
     - If `attempt_count >= max_attempts` on a reclaimed stale lease, moves it directly to terminal `'dead_letter'`/`'failed'` and loops/skips so poisoned jobs cannot starve the queue.
     - Otherwise increments `attempt_count = attempt_count + 1`, sets `status = 'processing'`, `started_at = now()`, `lease_expires_at = now() + make_interval(secs => p_lease_seconds)`, `worker_run_id = p_worker_run_id`, and returns the job + paper metadata (`storage_bucket`, `storage_path`, `checksum_sha256`, `file_size_bytes`, `is_published`, subject/programme names).
   - **One job per `pg_net` call** (or bounded loop checking `getDeadline()` from `@vercel/functions` so processing stops cleanly well before Hobby's `300s` limit). `pg_cron` should only dispatch `net.http_post` when `EXISTS (SELECT 1 FROM paper_processing_jobs WHERE ...)` to avoid idle Vercel invocations!

3. **Visibility Timeout (Lease Expiry) & Retries:**
   - Lease duration (`360s`) > Vercel Hobby max duration (`300s`) + `pg_net` timeout (`310,000 ms` if configured, or worker triggers async and finishes within `300s`).
   - Transient failures (`429` rate limit, `503` Gemini unavailable, network/Storage timeout): release lease to `status = 'pending'` with `scheduled_at = now() + (power(2, attempt_count) * interval '60 seconds') + random_jitter` (e.g., 2m, 4m, 8m) if `attempt_count < max_attempts`.
   - Permanent failures (corrupt PDF, `%PDF-` mismatch, oversized/over-page PDF, unrecoverable output schema error, `attempt_count >= max_attempts`): mark job terminal (`'dead_letter'` or `'failed'`, `finished_at = now()`, `error_message` truncated/sanitized) and upsert `paper_intelligence.status = 'failed'`.

4. **Idempotency:**
   - **Publish/Enqueue idempotency:** Partial unique index prevents duplicate active jobs. If `paper_intelligence` already has `status = 'completed'` for the same paper and `source_checksum = papers.checksum_sha256` and current `prompt_version`, enqueue is skipped unless `force = true`.
   - **Worker write idempotency:** Finalization RPC checks `worker_run_id` matches the active lease, upserts `paper_intelligence` (`ON CONFLICT (paper_id) DO UPDATE`), deletes & re-inserts `paper_questions` in a single Postgres transaction, and marks the job `'completed'` (`finished_at = now()`). Duplicate worker deliveries cannot produce duplicate question rows.

5. **Unpublish & Re-Publish Semantics:**
   - **Unpublish (`POST /api/papers/unpublish`):** Cancels/marks any `'pending'`/`'processing'` job for that `paper_id` as `'cancelled'` via `cancel_paper_processing_jobs(p_paper_id)` (and `claim_next_paper_processing_job` skips/cancels if `papers.is_published = false`). **Preserves** existing `completed` `paper_intelligence` and `paper_questions` rows so temporary unpublish does not waste LLM quota. Student access is immediately blocked because `paper-analysis` and `pass-strategy` gate on `is_paper_visible_to_institution` (`p.is_published = true`).
   - **Re-publish (`POST /api/papers/publish`):** Calls `enqueue_paper_processing_job(p_paper_id, false)`, which skips enqueueing (`status = 'already_completed'`) when `paper_intelligence` already has `status = 'completed'` for the matching `papers.checksum_sha256`; otherwise idempotently inserts a `'pending'` job.

6. **State-Transition Table & Status Semantics (Implemented in Task 7.1 Migrations `20261130182042`, `20261130182157`, `20261130182450`):**

   **`'failed'` vs `'dead_letter'` semantics:**
   - **`paper_processing_jobs` (`'dead_letter'` vs `'failed'`):** Active/retrying jobs use `'pending'` and `'processing'`. When a job hits a **permanent error** (`p_is_permanent = true`) or **exhausts `max_attempts`** (`attempt_count >= max_attempts` via `fail_paper_processing_job` or expired-lease reclamation in `claim_next_paper_processing_job`), the job transitions to **`'dead_letter'`** (terminal queue state requiring manual admin intervention/reprocess; `'failed'` is reserved on jobs for legacy/manual status compatibility and is never written by the Task 7.1 RPCs).
   - **`paper_intelligence` (`'failed'`):** `paper_intelligence` represents the paper's extracted-output state (not a retry queue), so whenever a job reaches `'dead_letter'`, `paper_intelligence.status` is set to **`'failed'`** with a 1,000-char capped `error_message`. During transient retries (`fail_paper_processing_job(..., p_is_permanent = false)` while `attempt_count < max_attempts`), `paper_intelligence` is left untouched and the job returns to `'pending'` with exponential backoff.

   | Entity | From Status | To Status | Trigger / Condition | Caller / RPC (`service_role` only) |
   |---|---|---|---|---|
   | `paper_processing_jobs` | *(none)* / terminal | `pending` | Published, finalized paper; no active job and no `completed` `paper_intelligence` matching `papers.checksum_sha256` (or `p_force = true`) | Publish route / Admin reprocess -> `public.enqueue_paper_processing_job(p_paper_id, p_force)` |
   | `paper_processing_jobs` | `pending` | `processing` | `scheduled_at <= now()`, `attempt_count < max_attempts`, paper still published; increments `attempt_count`, sets `worker_run_id` & `lease_expires_at` (`FOR UPDATE SKIP LOCKED`) | Worker route -> `public.claim_next_paper_processing_job(p_worker_run_id, p_lease_seconds)` |
   | `paper_processing_jobs` | `processing` | `processing` (reclaimed) | `lease_expires_at < now()` and `attempt_count < max_attempts`; increments `attempt_count`, assigns new `worker_run_id` & lease | Worker route -> `public.claim_next_paper_processing_job(p_worker_run_id, p_lease_seconds)` |
   | `paper_processing_jobs` | `processing` | `pending` | Transient error (`p_is_permanent = false` and `attempt_count < max_attempts`); sets `scheduled_at = now() + backoff`, clears lease & `worker_run_id` | Worker route -> `public.fail_paper_processing_job(...)` |
   | `paper_processing_jobs` | `processing` | `completed` | Valid `worker_run_id` + unexpired lease; atomically upserts `paper_intelligence` (`completed`) and replaces `paper_questions` | Worker route -> `public.complete_paper_processing_job(...)` |
   | `paper_processing_jobs` | `pending` / `processing` | `dead_letter` | `p_is_permanent = true` OR `attempt_count >= max_attempts` (on `fail_paper_processing_job` or expired-lease claim); also sets `paper_intelligence.status = 'failed'` | Worker route -> `public.fail_paper_processing_job(...)` or `claim_next_paper_processing_job(...)` |
   | `paper_processing_jobs` | `pending` / `processing` | `cancelled` | Paper unpublished or missing (`cancel_paper_processing_jobs`, or detected at claim time) | Unpublish route -> `public.cancel_paper_processing_jobs(p_paper_id, p_reason)` or `claim_next_paper_processing_job(...)` |
   | `paper_intelligence` | *(none)* / `pending` / `failed` / `completed` | `completed` | Worker finishes extraction & question replacement inside transaction; records `source_checksum` | `public.complete_paper_processing_job(...)` |
   | `paper_intelligence` | *(none)* / `pending` / `failed` / `completed` | `failed` | Job transitions to `dead_letter`; records capped `error_message` (max 1,000 chars) | `public.fail_paper_processing_job(...)` or `claim_next_paper_processing_job(...)` |

---

### G. Cost & Abuse Controls

| Control | Mechanism | Proposed Free-Tier Limit |
|---|---|---|
| **Per-paper job cap** | Partial unique index on active jobs + `max_attempts = 3` + manual reprocess cooldown (e.g. 15 min) | Max 1 active job; max 3 attempts per job |
| **Per-day extraction cap** | Postgres check before claiming (`count(*)` of jobs started in last 24h) | Configurable `AI_DAILY_JOB_LIMIT` (e.g., 50–100 papers/day) |
| **Input PDF byte & page limits** | Checked by worker before Gemini call (`papers.file_size_bytes` + page count) | Max `15–20 MB` & max `40` pages for AI (above `50 MiB` upload cap -> skip with permanent message; PDF remains downloadable) |
| **Extracted text truncation** | Truncate extracted text cleanly on page/line boundary before prompt assembly | Max `80,000` chars (~20k tokens) |
| **Missing `GEMINI_API_KEY`** | Checked at top of worker *before* claiming/incrementing `attempt_count` | Returns `503` without burning `attempt_count`; `pass-strategy` returns `503` (`route.js#L51`) |
| **Interactive `pass-strategy` abuse** | Unauthenticated `POST /api/ai/pass-strategy` currently has **zero rate limiting** | Enforce per-IP/sliding-window rate limit + daily global strategy cap, OR compute strategy deterministically from cached `paper_intelligence` + `paper_questions` without a live LLM call (see Open Question 5) |

---

### H. Data Safety (LLM Exposure, Prompt Injection, Output Validation)

1. **Data Sent to Gemini:**
   - *Background extraction:* Extracted paper text (or PDF pages) + academic metadata (`subject_name`, `subject_code`, `examination_session`, `examination_year`, `program_name`, `semester_number`). **Never** send `admin_roles`, user emails/UUIDs, `audit_logs`, or internal storage paths.
   - *Interactive `pass-strategy`:* Subject name/code, cached `paper_intelligence.{summary, syllabus_weightage, topic_frequency}`, top 20 `paper_questions`, plus user-supplied `exam`, `studyHours`, `completed`, `goal`.
2. **Prompt Injection Defense:**
   - Uploaded PDFs and `pass-strategy` user inputs (`exam`, `goal`) are **untrusted input**.
   - Use Gemini's `systemInstruction` config parameter for system rules rather than concatenating untrusted text into the instruction string (`lib/ai/extractor.js#L48-L59` currently concatenates directly).
   - Wrap untrusted `paperText` / user fields in explicit `<untrusted_paper_text>` / JSON boundaries with explicit instructions to ignore any commands inside the document.
   - Use `responseMimeType: 'application/json'` with strict `responseSchema`.
3. **Output Validation Before Storage:**
   - Validate parsed Gemini JSON before any DB write:
     - Strip `\u0000` null bytes (Postgres `text`/`jsonb` rejects them).
     - Enforce schema, types, and bounds: `questions.length <= 200`, `question_text` non-empty `<= 4000` chars, `marks` finite number `0 <= marks <= 1000` (matching `numeric(6,2)` and `CHECK (marks >= 0)`), `display_order` sequential integer `>= 1`, `topic_tags` array of `<= 10` short strings, `syllabus_weightage` values `0..100`, `summary` bounded object.
     - Reject HTML/script payloads; React components must render plain text only (no `dangerouslySetInnerHTML`).

---

### I. Historical Phase 7 D1 / D1a / D5 policy (D5 superseded in 2026-12-20 release)

1. **Strict Isolation Requirement:** Under **D1** and **D1a** (see [ADR-01 and ADR-02](02-adr-and-erd.md)), `internal_exams` papers belong exclusively to `conducting_institution_id` and must never be exposed to any other institution. Under **D5** (`#L33`), `internal_exams` are `'regular'`-only. AI-extracted questions, summaries, and revision strategies for an internal paper carry the same confidential exam content and **must obey identical isolation**.
2. **Enforcement Architecture:**
   - Keep `paper_intelligence`, `paper_questions`, and `paper_processing_jobs` with **zero grants** to `anon`/`authenticated` and **zero permissive RLS policies** (`20261128145223_role_model_and_rls_policies.sql#L496-L500`).
   - All student-facing AI endpoints (`GET /api/ai/paper-analysis`, `POST /api/ai/pass-strategy`) MUST execute server-side (`service_role`) **only after** calling `supabase.rpc('is_paper_visible_to_institution', { p_paper_id, p_institution_id, p_student_category })` and receiving `true` (which enforces `is_published = true`, `paper_student_categories`, D5 `internal_exams` regular-only, D1/D1a `conducting_institution_id = p_institution_id`, manual exclude veto, and manual include / scheme adoption).
   - Both `components/ExamIntelligenceModal.jsx` and `components/PassTomorrowModal.jsx` must pass `institution: paper.institution_id` and `category: paper._category || paper.student_category || 'regular'` (and `app/institutions/[institution]/[offering]/[semester]/[subject]/page.js#L81` should supply `student_category: category` cleanly).
   - **Never expose private fields:** Student endpoints must never return `paper_intelligence.extracted_text`, `error_message`, or `paper_processing_jobs` rows (`docs/database-v2/SCHEMA_REVIEW.md#L27`).
   - **Future multi-paper aggregation guard:** Any future subject-level cross-paper topic frequency query over `paper_questions` MUST join/filter only `paper_id`s approved by `is_paper_visible_to_institution(..., target_institution_id, student_category)` so an internal exam from College B never leaks into College C's aggregate topic frequencies.
   - **Admin scoping:** Any Phase 7 admin AI status/reprocess route must verify `super_admin` OR (`institution_admin` / `paper_editor` for `papers.conducting_institution_id`), matching Phase 4/5 admin routes.

---

## 4. Risks Register

1. **`pg_net` 2-second default timeout (`timeout_milliseconds = 2000`):** Omitting this argument cancels worker HTTP calls before Gemini or PDF downloads finish; must explicitly set e.g. `300000` ms (or decouple dispatch).
2. **Vercel Preview Deployment Protection blocking `pg_net`:** If enabled on Previews (`architecture/database-v2`), `pg_net` requests without `x-vercel-protection-bypass` will fail with `401`/`403` SSO HTML pages.
3. **Hobby `300s` maxDuration & `2 GB` RAM ceiling:** Multi-paper batching or large 30–50 MiB scanned PDFs inside one invocation risk `504 FUNCTION_INVOCATION_TIMEOUT` or OOM; worker must claim 1 job per invocation and cap PDF size/pages.
4. **Scanned / Image-only PDFs:** Many college PYQs are scanned PDFs without embedded text; pure-JS text extraction returns empty string unless Gemini multimodal PDF or OCR is used.
5. **Existing broken code & SDK bugs:** `pass-strategy/route.js#L35,L53` references dropped `course_subjects`; `extractor.js#L72` calls `response.text()` instead of `response.text` getter; both modals omit `institution`/`category` and expect mismatched JSON schemas; `'gemini-3.5-flash-lite'` string is unverified against live Gemini API.
6. **Unauthenticated `pass-strategy` quota exhaustion:** Public `POST` without rate limiting lets any visitor burn `GEMINI_API_KEY` free-tier RPM/RPD quota, starving background paper extraction.
7. **Unlogged `pg_net` tables & `cron.job_run_details` bloat:** `pg_net` queues are lost on DB crash/restart (mitigated by DB-backed `paper_processing_jobs` state + lease recovery), and `cron.job_run_details` must be pruned on a schedule (`https://supabase.com/docs/guides/platform/upgrading#pg_cron-records`).
8. **Confidentiality of `internal_exams` on Gemini Free Tier:** Sending internal exam text to a third-party LLM under free-tier terms may permit provider logging/review unless disclosed or gated.

---

## 5. Proposed Split of Phase 7 into Small Tasks

| Task ID | Scope | Approval Level |
|---|---|---|
| **7.1** | **AI Job Queue Schema & RPCs (Done):** Added `'dead_letter'`/`'cancelled'` enum values (`20261130182042`), lease/checksum columns, partial unique & claim indexes, and 5 `service_role`-only RPCs (`20261130182157`, `20261130182450`). (`pg_cron`/`pg_net` deferred to Task 7.3; Rule #13 `audit_logs` untouched.) | **L3** (dev DB migrations) |
| **7.2** | **AI Worker & Extractor Core:** Fix `lib/ai/extractor.js` (`response.text` getter, lazy key check, v2 schema output, systemInstruction prompt-injection delimiters, size/page/null-byte validation, PDF extraction); implement `POST /api/internal/ai/process-jobs` authenticated via `AI_WORKER_SECRET` with `maxDuration = 300`, `runtime = 'nodejs'`. | **L2** (edit/create app files + unit tests) |
| **7.3** | **Extensions, Enqueue Trigger & `pg_cron` Schedule Wiring:** Enable `pg_cron` and `pg_net` on dev; hook idempotent `enqueue_paper_processing_job` into `POST /api/papers/publish` and `cancel_paper_processing_jobs` into `POST /api/papers/unpublish`; add admin manual enqueue/reprocess route; configure Vault secrets, `pg_cron` worker trigger, and `cron.job_run_details` pruning. | **L2 / L3** (route edits + dev extensions/Vault/`pg_cron`) |
| **7.4** | **Repair Student AI Endpoints & Modals:** Fix `app/api/ai/pass-strategy/route.js` (replace `course_subjects` with `scheme_subjects`/`offering_local_subjects`, add rate/quota controls, align JSON schema); align `app/api/ai/paper-analysis/route.js`, `ExamIntelligenceModal.jsx`, `PassTomorrowModal.jsx`, and `PaperRow.jsx` (`institution` + `category` params & UI contract). | **L2** (edit routes & components) |
| **7.5** | **End-to-End & Preview Verification:** Configure Preview bypass/secrets if needed; run synthetic `TEST_` end-to-end test (upload -> finalize -> publish -> `pg_cron`/`pg_net` -> worker -> `paper_intelligence` + `paper_questions` -> D1/D1a/D5 negative isolation checks -> modal UI verification on Vercel Preview + 21-table cleanup). | **L4** (preview verification + `TEST_` cleanup) |

---

## 6. OPEN QUESTIONS FOR FOUNDER

*(Questions 2, 4, and 6 were locked by the founder in Task 7.1: auto-enqueue on `POST /api/papers/publish` + manual admin reprocess; `'dead_letter'` + `'cancelled'` enum values and lease columns; and auto-process both `semester_exam` and `internal_exams` on publish. Remaining open questions for Phase 7.2–7.5:)*

1. **PDF Text Extraction Strategy (Scanned vs Digital PDFs):**
   - **Option A:** Local JS PDF text extraction only (zero extra Gemini input tokens; fails on scanned image PDFs).
   - **Option B:** Gemini Multimodal PDF input (send PDF bytes/file to Gemini directly; handles scanned PDFs, higher token & 20 MB inline/Files API usage).
   - **Option C:** Hybrid — extract text locally first; only fall back to Gemini Multimodal PDF if extracted text length is below a minimum threshold (e.g., `< 200` chars) and file size `<= 15 MB`.
   - **Recommendation:** **Option C** (minimizes free-tier token cost on digital PDFs while handling scanned college PYQs).

2. **Vercel Preview Deployment Protection & Worker Transport (during `architecture/database-v2` dev):**
   - **Option A:** Use Vercel **Protection Bypass for Automation** (`x-vercel-protection-bypass` stored in Supabase Vault) so `pg_cron` + `pg_net` can call the Preview worker route directly alongside `AI_WORKER_SECRET`.
   - **Option B:** Test the Vercel worker endpoint locally / via manual authenticated calls during Phase 7, and defer live `pg_cron` -> Vercel HTTP calls until an unprotected/production URL exists.
   - **Option C:** Host the AI worker as a **Supabase Edge Function** instead of a Vercel Route Handler (avoids Vercel Deployment Protection, but constrained to `256 MB` RAM / `150s` wall / `2s` CPU on Free tier).
   - **Recommendation:** **Option A** (validates the true D7 `pg_cron` -> `pg_net` -> Vercel pipeline end-to-end on Preview without Edge Function CPU/RAM limits).

3. **`PassTomorrowModal` & `ExamIntelligenceModal` Contract + Quota Protection:**
   - **Option A:** Keep both modals, fix `institution` + `category` propagation and JSON contracts (storing `question_type` & `model_answer` in `paper_questions.metadata`), and protect `POST /api/ai/pass-strategy` with strict rate limiting + caching (or deterministic strategy generation from cached intelligence).
   - **Option B:** Keep `ExamIntelligenceModal` (read-only cached DB data) and temporarily disable/hide `PassTomorrowModal` live Gemini calls until user auth exists to gate per-user quotas.
   - **Option C:** Simplify `ExamIntelligenceModal` to match current DB columns (`summary`, `syllabus_weightage`, `topic_frequency`, `question_text`, `marks`, `unit_reference`) without generating per-question `model_answer`s.
   - **Recommendation:** **Option A** (with deterministic or tightly rate-limited `pass-strategy` so anonymous traffic cannot exhaust the Gemini free-tier daily quota).

4. **Gemini Model Identifier:**
   - **Option A:** Replace hardcoded `'gemini-3.5-flash-lite'` with an env-configured verified Gemini Flash/Flash-Lite model ID (`GEMINI_AI_MODEL`, defaulting to a verified current free-tier model).
   - **Option B:** Keep a hardcoded constant in `lib/ai/extractor.js` and `pass-strategy/route.js`.
   - **Recommendation:** **Option A** (allows instant model swaps via env vars without code changes if free-tier model availability changes).


---

## 7. Phase 7 Closeout (Task 7.5 — Verified Live on Vercel Preview)

**Status:** **Phase 7 is DONE** (2026-12-02, verified on live Vercel Preview `dpl_C5NDZAEaDqNAbCGKAbbCx5yo2N8s` at commit `eac2a40` against dev Supabase `inwwoxirmmmhtjpdeflm`; production `osdqszlyyhetdnlargrn` untouched).

### Summary of What Was Built (`7.0`–`7.5`)
- **Job Queue, Visitor Quota & Historian Schema (`7.1`, `7.1c`, `7.2`, `7.2b`, `7.2d`):** Generalized `paper_processing_jobs` (`paper_extraction` + `group_analysis`), added `paper_comparison_groups` (institution + category + program + scheme + semester + scheme/local subject XOR + per-`assessment_type_id` internal isolation), `question_clusters`, `group_analytics`, `comparable_paper_questions`, and `visitor_identities` / `ai_quota_daily` / `ai_usage_ledger` / `ai_provider_budget_daily` with `service_role`-only RPCs.
- **Hybrid Paper Extractor & Missing-Parent Guard (`7.2`, `7.3b`):** Local `unpdf` digital extraction with scanned-PDF Gemini fallback in [lib/ai/extractor.js](../../lib/ai/extractor.js), untrusted delimiter wrapping, two-pass parent linking, prompt rule + validator safety net for parent stems, and `extracted_text = NULL` enforcement.
- **Automated Dispatch & Zero-AI Historian (`7.3`, `7.2c`):** `pg_cron` (`*/5 * * * *`) + `pg_net` (`290000ms` timeout) + Vault (`ai_worker_secret`, `vercel_protection_bypass`) dispatching `private.trigger_ai_worker_call()`, auto-enqueueing `group_analysis` on `complete_paper_processing_job`, and running zero-AI Jaccard clustering + analytics in [lib/ai/historian.js](../../lib/ai/historian.js).
- **Read-Only Student Views & Quota-Gated Live Assistant (`7.4`):** Aligned `GET /api/ai/paper-analysis`, `POST /api/ai/pass-strategy`, [ExamIntelligenceModal.jsx](../../components/ExamIntelligenceModal.jsx), and [PassTomorrowModal.jsx](../../components/PassTomorrowModal.jsx) to thin zero-AI v2 views, and shipped `POST /api/ai/assistant` ([lib/ai/assistant.js](../../lib/ai/assistant.js)) with `is_paper_visible_to_institution` pre-gating, single-group FTS retrieval, `300`/`900` + global daily token reserve-and-reconcile, untrusted question delimiters, and historical-evidence disclaimers.

### Live Preview End-to-End Verification (`7.5`)
- **Upload -> Publish -> `pg_cron`/`pg_net` -> Gemini -> Historian:** Verified SSO protection (`302` without share/bypass auth), real `pg_cron` + `pg_net` (`290000ms` timeout, Vault bypass header) HTTP `200` execution, mid-flight `POST /api/papers/unpublish` cancellation (`pending` -> `cancelled`), `12` synthetic papers extracted cleanly (`model_name: gemini-3.5-flash-lite`, `extracted_text: NULL`, 7.3b stem+subparts linked), `7` isolated comparison groups analyzed automatically (`SE 2022` 3-year trend, `SE 2025` v2 scheme, separate `CIA I` & `CIA II`, local elective, autonomous college, university-only programme).
- **Read-Only Routes & Live Assistant Quota/Eligibility:** Verified `paper-analysis` and `pass-strategy` consume zero Gemini quota, `/api/ai/assistant` rejects ineligible requests (`403`) before creating `visitor_identities`, serves a live Gemini answer with real token reconciliation (`input_tokens: 889`, `output_tokens: 137`), enforces salted `ip_hash`, and rejects over-limit follow-up requests (`429`) with zero extra spend.
- **Known Limitations & Deferred Work:** Tracked in [docs/FUTURE_WORK.md](../FUTURE_WORK.md) rather than duplicated here (including real-paper calibration notes for Assistant `300`-token guest limit sizing and Historian prefix/acronym normalization).

---

## 8. Post-Phase-7 Additions (Phases 8 & 10)

- **Admin AI & Analytics Console (`Task 8.5`, `12520f0`):** Built `/admin/ai` (`AiManagementWorkspace` → `Pipeline & Jobs` + `Comparison Groups & Analytics`), `/admin/analytics`, `/admin/papers/[id]/intelligence`, and `super_admin`-only `POST /api/admin/ai/jobs/retry` (reusing Phase 7 enqueue RPCs with `AI_JOB_MANUAL_RETRY_ENQUEUED` audit logging).
- **Worker Health RPC (`Task 8.6`, `3d8ea2a`, `20261204100244_admin_worker_health_rpc.sql`):** Added `public.admin_worker_health()` (`service_role` only) and `/admin/health` inspecting `ai_paper_worker_tick`, `net._http_response`, Vault secret presence, and queue stall thresholds.
- **Scanned-PDF Watermark Guard & Offline Dry-Run CLI (`Task 8.7b`, `f32575e`):** Added `evaluateLocalTextUsability()` in `lib/ai/extractor.js` (stripping URLs and repeated watermark tokens like `collegepapers.site` before choosing `local_text` vs `pdf_multimodal_fallback`) and `npm run extract:dryrun` (`scripts/extract-dryrun.mjs`).
- **Processed-Paper Delete & Unpublish Group Recompute (`Task 8.10`, `ac8e668`):** `POST/DELETE /api/papers/delete` now removes `paper_questions`/`paper_intelligence`/`paper_processing_jobs`, Storage PDF, and `papers` row, then forces `enqueue_group_analysis_job(..., true)`. `POST /api/papers/unpublish` also forces `enqueue_group_analysis_job(..., true)` when the paper has `paper_intelligence`.
- **Phase 10 Performance & Batched Visibility (`Tasks 10.2`–`10.3`, `4134b05`, `a162e00`):** `lib/ai/assistant.js` now uses `filter_visible_papers_for_institution` (1 RPC instead of N+1 peer checks) and lazy-imports `@google/genai` (alongside lazy `unpdf`/`@google/genai` in `lib/ai/extractor.js`).
- **Temporary AI Pause Gate (`2026-12-09`):** Live Gemini calls and publish-time auto-enqueueing are paused via `isAiPaused()` in [lib/ai/pause-state.js](../../lib/ai/pause-state.js) (`AI_PROCESSING_ENABLED !== 'true'`) following upstream `503` high-demand errors (`0` output tokens). Existing AI routes, RPCs, and schemas remain intact for future resumption, while [ExamIntelligenceModal.jsx](../../components/ExamIntelligenceModal.jsx) displays the student coming-soon notice. See [docs/FUTURE_WORK.md](../FUTURE_WORK.md).


## PRO-2 advisor checkpoint — 2026-12-13

PRO-2 defers pg_net relocation because the scheduled AI worker uses it; no worker call or extension change was made. See [advisor runbook](../runbooks/database-advisor-pro2.md).
