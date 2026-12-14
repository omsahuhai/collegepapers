# Pilot Onboarding Playbook (1 University + 1 Course, < 50 Papers)

> **Current environment rule:** Real academic content belongs only in production (`inwwoxirmmmhtjpdeflm`). Rehearse with fictional TEST_ data on protected `dev.collegepapers.site` (`ezbssbftfoxedcgshpjn`), never production copies. AI remains paused. Skip historical worker, extraction and provider verification steps for routine onboarding. Use the existing production admin upload flow for real papers. See [Handover](HANDOVER.md) for the current release. Code releases and migrations require founder approval.

This guide walks you through adding your **first real university, course, subjects, and PDFs** using the Admin Panel (`/admin`). You do **not** need to touch Supabase SQL or code.

---

## 1. Before You Start (2-Minute Checklist)

1. **Open `https://www.collegepapers.site/admin/login`** for real onboarding, or the protected development hostname for fictional rehearsal, and sign in with your `super_admin` account.
2. **Check the environment badge** at the top of the Admin Panel: it must say **`PRODUCTION`** for real onboarding or **`DEVELOPMENT`** for fictional rehearsal.
3. **Understand the 3-Tab Top Navigation (`Task 8.9`):** The Admin Panel top bar has **3 primary tabs**:
   - **`Dashboard`** (`/admin`) — KPIs, Attention Queue, and quick-link buttons (`Edit Catalogue & Papers`, `AI Management`, `Papers Console`, `Audit Logs`, `My Account`, plus `Admins & Roles` and `System Health` for `super_admin`).
   - **`Edit`** (`/admin/edit`) — Guided drill-down workspace (`Institution -> Offering -> Semester -> Subject -> Papers`) with direct links to `/admin/institutions` and `/admin/curriculum`, `"View as student"` links, and embedded **`+ Upload Single Paper`**.
   - **`AI Management`** (`/admin/ai`) — Two tabs: **`Pipeline & Jobs`** (`/admin/ai`) and **`Comparison Groups & Analytics`** (`/admin/analytics`).
4. **Check System Health (`Dashboard` → `System Health`, `/admin/health`):** Confirm the intended environment and preserved AI pause; do not start the worker.
5. **Know your PDF limits before uploading:**
   - **Upload limit:** `50 MiB` max per PDF (`%PDF-` header required, duplicate SHA-256 files are blocked).
   - **PDF cleanup:** Finalization removes document properties and standard XMP metadata from new uploads. Use an unencrypted PDF and inspect the finished paper. Previously finalized papers are unchanged.
   - **AI extraction limit:** Keep pilot PDFs **under `15 MiB` and `40 pages`** (with up to `80,000` extracted text characters). PDFs between `15 MiB` and `50 MiB` will upload and publish, but **AI extraction will fail** on them.
   - **Scanned / image-only PDFs:** Scanned PDFs automatically fall back to Gemini multimodal vision (`pdf_multimodal_fallback`), even if the PDF contains a clickable `"collegepapers.site"` watermark/URL text layer (URLs and repeated watermarks are stripped before deciding).

Once the SEP-01 feature flags have been applied and deployed to the authorized Preview, check **Dashboard → Feature Flags → Previous-year Papers** before testing the student archive or downloads. The flags apply to one Supabase project. AI Paper Intelligence and Pass Strategy control read-only student endpoints, and live Gemini calls still require the independent processing enablement. See the [feature flag controls](runbooks/admin-panel-reference.md#feature-flags-prepared-in-sep-01).

---

## Step 0: Dry-Run Every PDF First (Before Uploading)

Preview what the AI will extract **without touching the database or uploading anything**:

1. **Put your pilot PDFs inside `local-samples/`** at the repo root (`mkdir -p local-samples`).
   - **NEVER commit real PDFs** or move them outside `local-samples/`. Both `local-samples/` and `backups/dryrun/` are gitignored.
2. **Optional zero-cost local check (no Gemini call):**
   ```bash
   npm run extract:dryrun -- local-samples/my-paper.pdf --no-gemini
   ```
   Confirms file size/page limits (`<= 15 MiB`, `<= 40 pages`) and whether it chooses `pdf_multimodal_fallback` or `local_text`.
3. **Full AI preview (one Gemini call, zero DB writes):**
   ```bash
   npm run extract:dryrun -- local-samples/my-paper.pdf
   ```
   Requires `GEMINI_API_KEY` and `GEMINI_AI_MODEL` in `.env` or `.env.local`. Saves the raw output JSON to `backups/dryrun/<filename>-<timestamp>.json`.
4. **How to read the output:**
   - **1. FILE & 2. LOCAL TEXT & 3. MODE CHOSEN:** For phone-photo scans (even with `"collegepapers.site"` link text), verify `Usable: NO` and `MODE CHOSEN: pdf_multimodal_fallback`.
   - **4. GEMINI & 5. VALIDATION:** Confirm `Status: OK` and check `synthesized_parents` (`0` is best).
   - **6. QUESTION TREE:** Inspect exact `question_text`, indentation for sub-questions (`1(a)`, `1(b)`), `[OR-1]` group tags, MCQ options, and any `[LOW CONFIDENCE < 0.8]` flags.
   - **7. DOCUMENT QUALITY & 8. MARKS CHECK:** Confirm `Extracted sum (OR counted once)` matches the paper's true maximum marks.
5. **If the question tree looks wrong:**
   - Do **not** upload remaining papers yet — keep the JSON path printed at the bottom (`backups/dryrun/...json`) and send it to us so we can tune the extraction prompt before uploading the full batch.

---

## 2. Step-by-Step Setup Order in `/admin`

Follow this exact order so every dropdown in the next step is populated. *(Because the top nav bar only shows `Dashboard`, `Edit`, and `AI Management`, open `/admin/institutions` and `/admin/curriculum` via the links inside `Edit` `/admin/edit`, or navigate directly by URL.)*

### Step A — Create the University (and College, if affiliated)
1. Go to **`Edit`** (`/admin/edit`) and click the link to **`/admin/institutions`** (Institutions Manager).
2. Click **`+ Add Institution`** to open **Guided Create Institution**.
3. Fill in the university details (for example: `Permanent Code Slug *` in lowercase like `prsu`, Name, Type = `university`, State, Country).
4. *(Skip if autonomous college)* If you are onboarding an affiliated college under that university:
   - Create the college via **`+ Add Institution`** (Type = `affiliated_college`).
   - Click **`+ Add Relationship`** to link parent university → child college (`affiliated_to`, with `valid_from`).

### Step B — Create Program, Scheme, Semesters & Subjects
1. From **`Edit`** (`/admin/edit`), click the link to **`/admin/curriculum`** (Curriculum Console), tab **`Programs & Schemes`**.
2. Click **`+ Add Program`** (e.g. `bca`, `BCA`).
3. Click **`+ Add Scheme`** under that university + program (e.g. `nep-2023`, batch start year).
4. On that scheme row, click **`Semesters & Subjects`** to open the inspector:
   - Add the semesters you need (Semester 1, 2, ...).
   - Click **`+ Add Scheme Subject`** to add each shared subject (`subject_code`, `subject_name`).

### Step C — Create Course Offering & Adopt the Scheme
*(You can do this either in `/admin/curriculum` below, or directly inside **`Edit`** `/admin/edit` at the institution level via Adopt Existing Program & Scheme.)*
1. Switch to the **`Offerings, Adoptions & Local Subjects`** tab in `/admin/curriculum`.
2. Click **`+ Add Course Offering`** for the teaching institution + program.
3. Click **`Adoptions & Local`** on that offering:
   - Click **`+ Adopt Existing Scheme`** and link the scheme + batch range (e.g., `2023` onward).
   - *(Optional)* If this college has local electives not in the shared scheme, click **`+ Add Local Subject`**.
4. *(Only if uploading Internal Exams)* Switch to the **`Assessment Types`** tab and click **`+ Add Assessment Type`** (e.g., `Assessment Code *`: `ct1`, `Display Name *`: `Class Test 1`).

---

## 3. Upload Pilot Papers (`Upload Single Paper`)

Start with **3 to 5 canary papers** using **`Dashboard`** → **`Papers Console`** (`/admin/papers`) → **`Upload Single Paper`** (or via **`Edit`** `/admin/edit` → drill into Subject → **`+ Upload Single Paper`**), verify they process cleanly, and then upload the remaining pilot papers through the same single-paper guided wizard:

1. **Step 1 (`1: Institution & Subject`):** Pick Institution → Program → Scheme → Semester → Subject.
2. **Step 2 (`2: Exam, Session & Eligibility`):**
   - Pick `semester_exam` (or `internal_exams` + Assessment Type).
   - **Important:** `Examination Session` **must include the 4-digit year** (e.g. `Nov-Dec 2024`, not just `Nov-Dec`), otherwise the server will reject it.
   - Select student eligibility (`regular` / `private` — `internal_exams` allows `regular` only).
3. **Step 3 (`3: PDF Upload & Review`):** Choose your PDF and click **`Upload & Publish Now`** (so AI extraction is automatically queued).

**Timing expectation:** Wait ~5–15 minutes after your canary batch before uploading the rest. Because `ai_paper_worker_tick` runs every 5 minutes and processes **1 job per tick**, 30 papers take roughly **2.5 hours** to finish AI extraction + comparison-group analytics automatically. You can close the browser; it runs in the background.

---

## 4. Verification Checklist

After uploading and waiting for the queue to drain:

1. **AI Queue (`AI Management` → `Pipeline & Jobs`, `/admin/ai`):** Confirm pending/processing drops to `0` and check for any `dead_letter` failures.
2. **Per-Paper Intelligence (`/admin/papers/[id]/intelligence`):** Open a processed paper (via `Papers Console` → `Manage Papers` → **`View AI Intelligence`**, or directly from the subject list in `/admin/edit`) and confirm questions, sub-questions (`Q.1(a)/(b)`), marks, and summary look accurate.
3. **Analytics (`AI Management` → `Comparison Groups & Analytics`, `/admin/analytics`):** Check comparison group analytics once 2+ papers exist for the same subject.
4. **System Health (`Dashboard` → `System Health`, `/admin/health`):** Confirm `pg_cron` ticks are healthy and no jobs are stuck.
5. **Public Student Portal (`/`):** Open `/` in an incognito window, navigate University → College (if applicable) → Offering → Semester → Subject, and verify the papers appear, preview, and download.

---

## 5. Do / Don't Rules

- **DO** retain private verified backups; use the cutover runbook for authorized production backup. `export:catalogue` is guarded for development only.
- **DON'T** run automated test suites (`tests/integration/*.mjs`) while real `paper_processing_jobs` are pending or processing (the new test guard will block it).
- **DON'T** run tests against production `inwwoxirmmmhtjpdeflm` or legacy `osdqszlyyhetdnlargrn`, copy real data into dev, or release `main` without approval.

---

## 6. Send Me This (Pilot Feedback List)

After your pilot run, send back:
1. Any paper IDs where AI extraction missed questions, merged sub-questions, or failed (`dead_letter` error message from `/admin/ai`).
2. Whether any scanned / image-only PDFs were tested and how they performed.
3. Any confusing labels, slow screens, or workflow friction in `/admin`.
