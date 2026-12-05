# Pilot Onboarding Playbook (1 University + 1 Course, < 50 Papers)

This guide walks you through adding your **first real university, course, subjects, and PDFs** using the Admin Panel (`/admin`). You do **not** need to touch Supabase SQL or code.

---

## 1. Before You Start (2-Minute Checklist)

1. **Open `/admin/login`** on your Vercel Preview URL and sign in with your `super_admin` account.
2. **Check the environment badge** at the top of the Admin Panel: it must say **`DEVELOPMENT`**.
3. **Check System Health (`/admin/health`)**: verify `ai_paper_worker_tick` is active and there are no stuck jobs.
4. **Know your PDF limits before uploading:**
   - **Upload limit:** `50 MiB` max per PDF (`%PDF-` header required, duplicate SHA-256 files are blocked).
   - **AI extraction limit:** Keep pilot PDFs **under `15 MiB` and `40 pages`** (with up to `80,000` extracted text characters). PDFs between `15 MiB` and `50 MiB` will upload and publish, but **AI extraction will fail** on them.
   - **Scanned / image-only PDFs:** Scanned PDFs automatically fall back to Gemini multimodal vision (`pdf_multimodal_fallback`), even if the PDF contains a clickable `"collegepapers.site"` watermark/URL text layer (URLs and repeated watermarks are stripped before deciding).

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
   - Do **not** bulk-upload yet — keep the JSON path printed at the bottom (`backups/dryrun/...json`) and send it to us so we can tune the extraction prompt before batch upload.

---

## 2. Step-by-Step Setup Order in `/admin`

Follow this exact order so every dropdown in the next step is populated:

### Step A — Create the University (and College, if affiliated)
1. Go to **`Institutions`** (`/admin/institutions`).
2. Click **`+ Add Institution`** to open **Guided Create Institution**.
3. Fill in the university details (for example: `Permanent Code Slug *` in lowercase like `prsu`, Name, Type = `university`, State, Country).
4. *(Skip if autonomous college)* If you are onboarding an affiliated college under that university:
   - Create the college via **`+ Add Institution`** (Type = `affiliated_college`).
   - Click **`+ Add Relationship`** to link parent university → child college (`affiliated_to`, with `valid_from`).

### Step B — Create Program, Scheme, Semesters & Subjects
1. Go to **`Curriculum`** (`/admin/curriculum`), tab **`Programs & Schemes`**.
2. Click **`+ Add Program`** (e.g. `bca`, `BCA`).
3. Click **`+ Add Scheme`** under that university + program (e.g. `nep-2023`, batch start year).
4. On that scheme row, click **`Semesters & Subjects`** to open the inspector:
   - Add the semesters you need (Semester 1, 2, ...).
   - Click **`+ Add Scheme Subject`** to add each shared subject (`subject_code`, `subject_name`).

### Step C — Create Course Offering & Adopt the Scheme
1. Switch to the **`Offerings, Adoptions & Local Subjects`** tab in `/admin/curriculum`.
2. Click **`+ Add Course Offering`** for the teaching institution + program.
3. Click **`Adoptions & Local`** on that offering:
   - Click **`+ Adopt Existing Scheme`** and link the scheme + batch range (e.g., `2023` onward).
   - *(Optional)* If this college has local electives not in the shared scheme, click **`+ Add Local Subject`**.
4. *(Only if uploading Internal Exams)* Switch to the **`Assessment Types`** tab and click **`+ Add Assessment Type`** (e.g., `Assessment Code *`: `ct1`, `Display Name *`: `Class Test 1`).

---

## 3. Canary Upload First (3–5 Real Papers)

Do **not** bulk-upload all 50 papers at once. Start with **3 to 5 papers** using **`Papers`** (`/admin/papers`) → **`Upload Single Paper`**:

1. **Step 1 (`1: Institution & Subject`):** Pick Institution → Program → Scheme → Semester → Subject.
2. **Step 2 (`2: Exam, Session & Eligibility`):**
   - Pick `semester_exam` (or `internal_exams` + Assessment Type).
   - **Important:** `Examination Session` **must include the 4-digit year** (e.g. `Nov-Dec 2024`, not just `Nov-Dec`), otherwise the server will reject it.
   - Select student eligibility (`regular` / `private` — `internal_exams` allows `regular` only).
3. **Step 3 (`3: PDF Upload & Review`):** Choose your PDF and click **`Upload & Publish Now`** (so AI extraction is automatically queued).

**Wait ~5–15 minutes** (the background worker `ai_paper_worker_tick` runs every 5 minutes and processes **1 job per tick**), then verify your canary batch before uploading the rest!

---

## 4. Bulk Upload the Remaining Papers (< 50 Total)

Once your 3–5 canary papers look good:

1. Go to **`Papers`** (`/admin/papers`) → **`Bulk Upload (Multiple PDFs)`**.
2. **Step 1 (`1: Shared Metadata`):** Pick Institution, Program, Scheme, Semester, Subject, Exam Category, and default session pattern.
3. **Step 2 (`2: Select PDFs & Per-File Year/Session`):** Click **`Select Multiple PDFs →`**. The wizard auto-detects 4-digit years from filenames when present; double-check each file's `Examination Session` includes the 4-digit year.
4. **Step 3 (`3: Upload Progress & Summary`):** Click **`Start Upload (N file(s))`**. If any single file fails, fix it and click **`Retry Failed Files (N)`** — other files are unaffected.
5. **Timing expectation:** Because `ai_paper_worker_tick` processes **1 job every 5 minutes**, 30 papers will take roughly **2.5 hours** to finish AI extraction + comparison-group analytics automatically. You can close the browser; it runs in the background.

---

## 5. Verification Checklist

After uploading and waiting for the queue to drain:

1. **AI Queue (`/admin/ai`):** Confirm pending/processing drops to `0` and check for any `dead_letter` failures.
2. **Per-Paper Intelligence (`/admin/papers/[id]/intelligence`):** Open a processed paper (via `Manage Papers` → **`View AI Intelligence`**) and confirm questions, sub-questions (`Q.1(a)/(b)`), marks, and summary look accurate.
3. **Analytics (`/admin/analytics`):** Check `Comparison Groups & Analytics` once 2+ papers exist for the same subject.
4. **System Health (`/admin/health`):** Confirm `pg_cron` ticks are healthy and no jobs are stuck.
5. **Public Student Portal (`/`):** Open `/` in an incognito window, navigate University → College (if applicable) → Offering → Semester → Subject, and verify the papers appear, preview, and download.

---

## 6. Do / Don't Rules

- **DO** run `npm run export:catalogue -- --with-files` from your terminal after onboarding to save a local backup in `backups/`.
- **DON'T** run automated test suites (`scripts/test-task-*.mjs`) while real `paper_processing_jobs` are pending or processing (the new test guard will block it).
- **DON'T** touch production Supabase (`osdqszlyyhetdnlargrn`) or `main` branch.

---

## 7. Send Me This (Pilot Feedback List)

After your pilot run, send back:
1. Any paper IDs where AI extraction missed questions, merged sub-questions, or failed (`dead_letter` error message from `/admin/ai`).
2. Whether any scanned / image-only PDFs were tested and how they performed.
3. Any confusing labels, slow screens, or workflow friction in `/admin`.
