> [!NOTE]
> **HISTORICAL TASK 1.0 ANALYSIS (2026-11-26):** This document captures the pre-replacement gap analysis of the initial 20-table v2 prototype (`20261105000100`–`20261105000500`). Its recommended **Option B (Clean Replacement Baseline)** and resolutions to **Ambiguities 1–3** were adopted and implemented in Tasks `1.1`–`1.5`. For the current live schema and architecture, see [docs/architecture/02-adr-and-erd.md](02-adr-and-erd.md) and [docs/HANDOVER.md](../HANDOVER.md).

# CollegePapers Database v2 Gap Analysis

**Document:** `docs/architecture/01-v2-gap-analysis.md`  
**Approval Level:** L2 (Documentation only)  
**Date:** 2026-11-26  
**Status:** Complete Analysis  
**Ground Truth Sources:**  
- `backend-requirements.md` (Founder's Requirements Document)
- `docs/baseline/dev-schema-catalog-PRE-BASELINE-REPLACEMENT.md` (Live Schema Catalog on Dev `inwwoxirmmmhtjpdeflm`)
- `supabase/migrations/` (Migrations 1 through 5)

---

## Executive Summary

The database v2 schema represents a substantial improvement in domain separation over the legacy system, establishing distinct entities for institutions, offerings, academic schemes, examination categories, student eligibility, and AI processing queues. Furthermore, Data API access hardening (Migration 4) and server-mediated read protection are successfully implemented and verified.

However, a rigorous gap analysis against the founder's binding requirements and decisions (**D1, D1a, D3, D4, D5**) reveals critical architectural flaws in the current relational model:
1. **Subjects are copied per college offering:** `course_subjects` is keyed to `institution_course_offering_id` rather than a shared academic scheme, directly contradicting **D3**.
2. **Offerings are restricted to a single scheme:** `institution_course_offerings` has a single scalar `academic_scheme_id`, making batch-range scheme adoption (**D3**) and historical scheme discovery (**D4**) impossible to represent without fragmenting the UI funnel.
3. **D1a is completely unenforced in the database:** Neither `papers` nor `paper_institution_visibility` possesses constraints or triggers preventing internal-exam papers from being visible or manually overridden to outside institutions. In fact, the current visibility RPC automatically exposes internal papers to other colleges sharing the same degree programme, and accepts manual inclusion overrides for external institutions.
4. **Invalid student categories can be persisted:** `paper_student_categories` accepts `('private')` for internal-exam papers without database rejection, relying solely on read-time RPC filtering.

Because this branch has **never touched production** and the development database currently holds **zero operational data**, these structural defects can be resolved decisively and with near-zero risk.

---

## 1. Requirement-Trace Matrix (Sections 1–10 of `backend-requirements.md`)

| Requirement Section | Scope Summary | Current Schema Status | Table & Column Evidence | Architectural Gap / Finding |
|---|---|---|---|---|
| **1. Centralized PYQ Platform Hierarchy** | Multi-institution, multi-programme discovery: Institution → Programme → Scheme → Semester → Subject → Exam Category → Session → Student Category. | **PARTIAL** | `institutions`, `academic_programs`, `academic_schemes`, `semesters`, `course_subjects`, `examination_categories`, `papers.examination_year`, `paper_student_categories`. | Hierarchy tables exist, but `course_subjects` is bound to a single offering rather than a scheme. A student cannot traverse subjects across multiple schemes adopted by the same offering. |
| **2. Academic Data Model** | Support universities, affiliated colleges, autonomous colleges, university-only programmes, multi-scheme adoptions, batch ranges, no per-college subject copying. | **NOT MET** | `course_subjects.institution_course_offering_id` (`20261105000100_initial_collegepapers_v2.sql#L90`), `institution_course_offerings.academic_scheme_id` (`#L66`), `institution_relationships_unique` (`#L36`). | **Major violation:** Subjects are duplicated per offering. Offerings are locked to one scheme. Affiliation unique constraint forbids multiple historical affiliation intervals. Institution type is an immutable enum. |
| **3. Exam Categories & Student Eligibility** | Semester Exam vs. Internal Exams. Internal has institution assessment types (CIA I/II). Regular vs. Private is student eligibility. Internal is Regular-only. Backend-enforced. | **PARTIAL** | `examination_categories.category_code` (`#L115`), `assessment_types.institution_id` (`#L129`), `paper_student_categories.student_category` (`#L167`), `is_paper_visible_to_institution` (`20261105000500...#L123`). | Categories and assessment types exist. **Gap:** Database does not prevent inserting `('private')` into `paper_student_categories` for internal exams. `validate_paper_academic_consistency()` fails to verify that `assessment_types.institution_id` matches the conducting institution. |
| **4. Paper Storage & Visibility** | One canonical record & file. Private storage bucket. Predictable paths. Signed URLs. Institution visibility with manual include/exclude. D1a: no internal leakage. | **PARTIAL** | `papers.storage_bucket`, `papers.storage_path`, `papers.checksum_sha256`, `paper_institution_visibility`, `is_paper_visible_to_institution`. | Storage metadata is well-formed. **Critical Gap (D1a):** `paper_institution_visibility` has no check or trigger blocking manual `include` of an internal paper to external colleges. No signed-URL minting RPC exists yet. |
| **5. Authorization & Administration** | Secure by design. RLS enabled. Server-side auth. Role-based admin for institutions/papers/visibility. Audit logs. Data API hardened. | **PARTIAL** | `admin_roles`, `audit_logs`, `supabase/migrations/20261105000400_harden_public_data_api_grants.sql`. | Data API is hardened (anon has SELECT on 10 catalog tables only; 0 grants on sensitive tables). RLS is enabled on all 20 tables. **Gap:** RLS policies on `papers`, `admin_roles`, `audit_logs` are empty; no automated DB triggers populate `audit_logs`. |
| **6. AI-Powered Features** | Structured questions, repeated topics, study strategies, background processing queue, retries, cost controls. | **PARTIAL** | `paper_intelligence`, `paper_questions`, `paper_processing_jobs`. | Tables and queues are well-structured in PostgreSQL. **Gap:** Next.js API routes (`app/api/ai/*`) currently run synchronously via `@google/genai` rather than using the background job tables. |
| **7. UI/UX Preservation** | Preserve branding, homepage, navigation, cards, theme toggle, Saved PYQs, preview, download without visual redesign. | **PARTIAL** | Frontend components (`components/funnel/*`, `components/PaperRow.jsx`). | Frontend contracts expect property names (`academic_year`, `branch`, `scheme`) that do not directly match database-v2 column names. Requires transformation adapters. |
| **8. Technology & Infrastructure** | Next.js, Supabase PostgreSQL, Supabase Auth, Storage, Vercel Previews, Git migrations, dev/prod isolation. | **MET** | `scripts/assert-dev-env.mjs`, Vercel preview pipeline, Supabase dev project `inwwoxirmmmhtjpdeflm`. | Environment guard active and verified; build clean; dev/prod separation enforced. |
| **9. Phased Migration & Testing** | 11-step process: inspect, design, dev env, migrations, APIs, UI preservation, scenario tests, preview, cutover. | **PARTIAL** | Tasks 0.1, 0.3, 0.5, 0.6 complete; Task 1.0 in progress. | Verification and gap analysis actively executing according to the engineering plan. |
| **10. Cost & Engineering Rigor** | Free tier, no paid add-ons, efficient queries, documentation, repeatable migrations, automated tests. | **MET** | Dev stack runs within Supabase free tier, Vercel Hobby, Gemini free tier. Zero paid dependencies. | Unit tests added (`node:test`); clean repeatable migrations. |

---

## 2. Table-by-Table Architectural Audit (All 20 Tables)

### Summary Table

| # | Table Name | Verdict | Primary Reason | Affected Columns / Invariants |
|---|---|---|---|---|
| 1 | `institutions` | **ALTER** | Type is immutable enum; cannot track changes in autonomy over time. | `institution_type` |
| 2 | `institution_relationships` | **ALTER** | Unique constraint prevents multiple chronological intervals for same pair. | `constraint institution_relationships_unique` |
| 3 | `academic_programs` | **KEEP** | Normalized, canonical degree representation. | None |
| 4 | `institution_course_offerings` | **REPLACE / MAJOR ALTER** | **Conflicts with D3 & D4.** Single scheme per offering; no batch ranges. | `academic_scheme_id`, `admission_year_start`, `admission_year_end` |
| 5 | `semesters` | **ALTER** | Belongs to academic scheme; ensure scheme ownership is preserved. | `academic_scheme_id` |
| 6 | `course_subjects` | **REPLACE / MAJOR ALTER** | **Conflicts with D3.** Keyed by offering ID, forcing subject duplication. | `institution_course_offering_id` → Re-key to `academic_scheme_id` |
| 7 | `academic_schemes` | **ALTER** | Needs batch validity and explicit authority ownership. | Add batch validity metadata |
| 8 | `examination_schemes` | **ALTER** | Authority role unclear between university and affiliated colleges. | Clarify `authority_institution_id` scope |
| 9 | `examination_categories` | **KEEP** | Cleanly normalizes `'semester_exam'` vs `'internal_exams'`. | None |
| 10 | `assessment_types` | **ALTER** | **D1/D1a vulnerability.** Institution ownership not cross-checked on papers. | Enforce check against paper conducting institution |
| 11 | `papers` | **MAJOR ALTER** | **Direct D1/D1a flaw.** Lacks `conducting_institution_id`; storage flattened. | Add `conducting_institution_id`, separate file entity |
| 12 | `paper_institution_visibility` | **MAJOR ALTER** | **Direct D1a flaw.** Allows manual `include` of internal papers to outside institutions. | Add check constraint/trigger blocking internal overrides |
| 13 | `paper_student_categories` | **ALTER** | Allows storing Private eligibility on internal papers. | Add check/trigger blocking `private` on internal exams |
| 14 | `paper_questions` | **KEEP** | Well-normalized question representation. | None |
| 15 | `paper_intelligence` | **KEEP** | Good model-traceable container for AI output. | None |
| 16 | `paper_processing_jobs` | **KEEP** | Resilient background queue pattern with retry tracking. | None |
| 17 | `profiles` | **KEEP** | Standard Supabase auth profile extension. | None |
| 18 | `admin_roles` | **ALTER** | Missing database-level RLS policies for mutation safety. | Add RLS policies |
| 19 | `bookmarks` | **KEEP** | Simple and correct `(user_id, paper_id)` user state. | None |
| 20 | `audit_logs` | **ALTER** | Exists as a table but has no automated trigger hooks. | Add mutation triggers |

---

### Detailed Findings for Items 2a through 2g

#### 2a. Keying of `course_subjects` (Per-College Copying vs. Shared Scheme)
- **Status:** **Keyed to Offering (Per-College Copying).**
- **Actual Column Definitions (`supabase/migrations/20261105000100_initial_collegepapers_v2.sql#L88-L101`):**
  ```sql
  create table public.course_subjects (
    id uuid primary key default gen_random_uuid(),
    institution_course_offering_id uuid not null references public.institution_course_offerings(id) on delete restrict,
    semester_id uuid not null references public.semesters(id) on delete restrict,
    subject_code text not null,
    subject_name text not null,
    subject_type text,
    credits numeric(5,2),
    syllabus_unit_count smallint,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint course_subjects_unique unique (institution_course_offering_id,semester_id,subject_code)
  );
  ```
- **Finding:** `course_subjects` contains a direct foreign key to `institution_course_offerings(id)`. It does NOT reference a shared academic scheme. If 40 affiliated colleges offer the same university BCA curriculum, every single subject (e.g. "Computer Fundamentals", "Data Structures") must be inserted 40 separate times into `course_subjects`. This directly contradicts **D3**.

#### 2b. Scheme Adoption on `institution_course_offerings` vs. Batch Ranges (D3 & D4 Conflict)
- **Status:** **Single Scalar Scheme ID (Direct Conflict with D3 & D4).**
- **Actual Column Definitions (`#L60-L75`):**
  ```sql
  create table public.institution_course_offerings (
    id uuid primary key default gen_random_uuid(),
    institution_id uuid not null references public.institutions(id) on delete restrict,
    academic_program_id uuid not null references public.academic_programs(id) on delete restrict,
    awarding_institution_id uuid not null references public.institutions(id) on delete restrict,
    examination_authority_id uuid not null references public.institutions(id) on delete restrict,
    academic_scheme_id uuid not null references public.academic_schemes(id) on delete restrict,
    ...
    admission_year_start integer,
    admission_year_end integer,
    constraint offering_unique unique (institution_id,academic_program_id,academic_scheme_id,code)
  );
  ```
- **Concrete Conflict:**
  1. **Conflict with D3:** An offering can point to only ONE `academic_scheme_id` at any time. When a university transitions from "Scheme 2018" to "Scheme 2023", an affiliated college's offering cannot adopt both schemes for distinct admission batch ranges. To represent both, the college must create two completely separate offering records, changing the offering `code` (e.g., `bca-2018` vs `bca-2023`), which fractures the student navigation funnel.
  2. **Conflict with D4:** D4 dictates that an institution sees papers from ANY scheme it has ever adopted. When an offering's `academic_scheme_id` is updated to a new scheme, `is_paper_visible_to_institution` (which checks `o.academic_scheme_id = p.academic_scheme_id`) immediately hides all past papers from the previously adopted scheme.

#### 2c. Affiliation Representation in `institution_relationships`
- **Status:** **Time-bound by dates, but rigid against re-affiliation or status evolution.**
- **Actual Column Definitions (`#L29-L38`):**
  ```sql
  create table public.institution_relationships (
    id uuid primary key default gen_random_uuid(),
    parent_institution_id uuid not null references public.institutions(id) on delete restrict,
    child_institution_id uuid not null references public.institutions(id) on delete restrict,
    relationship_type public.institution_relationship_type not null,
    valid_from date,
    valid_until date,
    created_at timestamptz not null default now(),
    constraint institution_relationships_no_self check (parent_institution_id <> child_institution_id),
    constraint institution_relationships_unique unique (parent_institution_id,child_institution_id,relationship_type),
    constraint institution_relationships_dates check (valid_until is null or valid_from is null or valid_until >= valid_from)
  );
  ```
- **Finding:** While `valid_from` and `valid_until` support date ranges, the unique constraint `(parent_institution_id, child_institution_id, relationship_type)` prohibits recording multiple non-contiguous affiliation periods for the same pair. Furthermore, `institutions.institution_type` is an immutable enum (`university`, `affiliated_college`, `autonomous_college`). If an affiliated college becomes autonomous, updating its type invalidates historical context, because autonomy is modeled as a static entity attribute rather than a state over time.

#### 2d. `assessment_types` Institution Ownership & The D1/D1a Test
- **Status:** **Institution column exists on `assessment_types`, but validation is completely absent on `papers`.**
- **Actual Column Definitions & Trigger Code:**
  In `assessment_types` (`#L126-L136`):
  ```sql
  institution_id uuid not null references public.institutions(id) on delete restrict
  ```
  In `papers` (`#L138-L149`):
  ```sql
  assessment_type_id uuid references public.assessment_types(id) on delete restrict,
  examination_authority_id uuid not null references public.institutions(id) on delete restrict
  ```
  In `validate_paper_academic_consistency()` (`20261105000500...#L74-L80`):
  ```sql
  if new.assessment_type_id is not null and not exists (
    select 1 from public.assessment_types at
    where at.id = new.assessment_type_id
      and at.examination_category_id = new.examination_category_id
  ) then
    raise exception 'Paper assessment type must belong to its examination category';
  end if;
  ```
- **Direct D1/D1a Test:** What happens today if College B inserts an internal paper and specifies an `assessment_type_id` belonging to College C?
  - **Result:** **The database accepts the insert without error!**
  - The consistency trigger only checks that `at.examination_category_id = new.examination_category_id`. It **never checks** `at.institution_id`. College B can create internal papers tagged with College C's assessment types.

#### 2e. `paper_institution_visibility` and Database Enforcement of D1a
- **Status:** **Database-level enforcement is completely absent; D1a is purely an application convention.**
- **Actual Column Definitions (`20261105000100...#L172-L179`):**
  ```sql
  create table public.paper_institution_visibility (
    paper_id uuid not null references public.papers(id) on delete cascade,
    institution_id uuid not null references public.institutions(id) on delete cascade,
    source public.visibility_source not null,
    decision public.visibility_decision not null,
    reason text,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (paper_id,institution_id,source)
  );
  ```
- **Direct D1a Test:** Could the database currently block a rogue `INSERT` that tries to grant cross-institution visibility to an internal paper?
  - **Plain Answer:** **NO.**
  - There are zero check constraints and zero triggers on `paper_institution_visibility`.
  - If someone executes:
    ```sql
    INSERT INTO paper_institution_visibility (paper_id, institution_id, source, decision)
    VALUES ('<college_b_internal_paper_id>', '<college_c_id>', 'manual', 'include');
    ```
    The insert succeeds. When `is_paper_visible_to_institution` runs, lines 133–140 evaluate that manual `include` to **TRUE**, publishing College B's internal paper to College C.

#### 2f. `paper_student_categories` vs. `examination_categories`
- **Status:** **Database allows invalid pairings; checked only at read time in RPC.**
- **Actual Table Definition (`#L165-L170`):**
  ```sql
  create table public.paper_student_categories (
    paper_id uuid not null references public.papers(id) on delete cascade,
    student_category public.student_category_code not null,
    created_at timestamptz not null default now(),
    primary key (paper_id,student_category)
  );
  ```
- **Finding:** A user can insert `(internal_paper_id, 'private')` into `paper_student_categories` without any database error. The table has no foreign key or trigger checking `papers.examination_category_id`. The constraint is only checked when `is_paper_visible_to_institution` is invoked (`#L123: and not (ec.category_code = 'internal_exams' and p_student_category = 'private')`). The database permits corrupt data to be stored.

#### 2g. One-Paper-One-File Canonical Relationship
- **Status:** **One file per paper enforced by NOT NULL column, but tightly coupled and missing storage integrity.**
- **Actual Column Definitions (`#L149-L161`):**
  ```sql
  storage_bucket text not null default 'papers',
  storage_path text not null,
  original_filename text,
  mime_type text not null default 'application/pdf',
  file_size_bytes bigint,
  checksum_sha256 text,
  constraint papers_storage_unique unique (storage_bucket,storage_path)
  ```
- **Finding:** Because `storage_path` is a `NOT NULL` column with a `UNIQUE` constraint on the `papers` table, a paper cannot possess more than one file. However:
  1. A paper record cannot exist in draft state without a storage path (requires dummy strings).
  2. Physical files in Supabase Storage (`storage.objects`) have no foreign key relationship to `papers`.
  3. Academic paper metadata and physical file storage metadata are flattened onto a single table, preventing future asset re-ingestion or multi-resolution PDF handling without schema migration.

---

## 3. Dissection of `is_paper_visible_to_institution`

### Plain English Translation of Current RPC Logic

```
FUNCTION is_paper_visible_to_institution(p_paper_id, p_institution_id, p_student_category):
  RETURN TRUE if and only if:
    1. Paper exists, ID = p_paper_id, and is_published = TRUE.
    2. Target institution exists, ID = p_institution_id, and is_active = TRUE.
    3. Paper has a declared eligibility record matching p_student_category.
    4. Paper is NOT (Internal Exams AND student category is Private).
    5. There is NO manual EXCLUDE override for (p_paper_id, p_institution_id).
    6. AND EITHER:
         A) [Manual Include]: A manual INCLUDE record exists for (p_paper_id, p_institution_id).
         OR
         B) [Automatic Match]: Target institution has an active course offering that matches:
              - offering.academic_program_id = paper.academic_program_id
              - offering.academic_scheme_id = paper.academic_scheme_id
              - offering.awarding_institution_id = paper.examination_authority_id
              - offering.examination_authority_id = paper.examination_authority_id
              - AND target institution has an active course_subject whose:
                  - semester_id = paper.semester_id
                  - subject_code = paper's course_subject.subject_code
```

### Line-by-Line Evaluation Against Founder Decisions

| Decision | Verdict | Line Reference | Abstract Example & Concrete Flaw |
|---|---|---|---|
| **D1: Internal papers visible ONLY to owning institution** | **FAILS** | Lines 141–158 (Automatic Branch) | **Example:** University A, College B, College C. Both colleges offer BCA under Scheme X with Exam Authority University A. College B uploads an internal paper. College C queries `is_paper_visible_to_institution(internal_paper_id, College_C, 'regular')`. Because Branch B checks program, scheme, authority, and subject code, but **never checks whether category is internal**, Branch B evaluates to **TRUE**! College C sees College B's internal exam paper. |
| **D1a: Overrides may NEVER push internal papers to other institutions** | **FAILS** | Lines 133–140 (Manual Include Branch) | **Example:** Admin creates manual include for College C on College B's internal paper. Branch A checks `source = 'manual' and decision = 'include'`. It contains **no check** against internal exams. Branch A returns **TRUE**. D1a is completely violated. |
| **D3: Offerings adopt schemes for batch ranges; no per-college subjects** | **FAILS** | Line 144–146, 151 | **Example:** Line 151 requires `o.academic_scheme_id = p.academic_scheme_id`. When College B adopts a revised scheme, `o.academic_scheme_id` points to the new scheme. All previous scheme papers immediately evaluate to **FALSE**. Furthermore, lines 144–146 require joining `course_subjects` on `o.id`, enforcing duplicated subjects. |
| **D4: Institution sees papers from ANY scheme EVER adopted** | **FAILS** | Line 151 | **Example:** College B adopted Scheme 2018, then Scheme 2023. An offering row holds only one scheme. Papers from Scheme 2018 fail line 151 and are hidden from College B's students. |
| **D5: Regular/Private self-declared; server enforces rules** | **PASSES** | Lines 120–123 | **Example:** Function takes `p_student_category`, verifies presence in `paper_student_categories`, and explicitly rejects `p_student_category = 'private'` when `category_code = 'internal_exams'`. |

---

## 4. Scenario Walkthroughs on Current Schema

### Scenario 1: Affiliated colleges sharing a university semester paper
- **Context:** University A conducts BCA Semester 1 exam under Scheme X. College B and College C are affiliated colleges.
- **Evaluation:** **PASS** (with high data-entry redundancy).
- **Evidence:** If College B and College C each configure an offering with `academic_program_id = BCA`, `academic_scheme_id = Scheme X`, and `examination_authority_id = University A`, and each copies the subject into their local `course_subjects`, Branch B evaluates to `true` for both institutions.

### Scenario 2: Autonomous college with its own scheme
- **Context:** Autonomous College D awards its own degrees, defines Scheme Auto-1, and conducts its own semester exams.
- **Evaluation:** **PASS**.
- **Evidence:** College D is both teaching institution, awarding institution, and examination authority on its offering. Papers uploaded by College D match its offering. Other colleges do not list College D as their examination authority, so papers remain isolated to College D.

### Scenario 3: University-only programme
- **Context:** University A offers M.Sc. Data Science on campus. No affiliated colleges offer it.
- **Evaluation:** **PASS**.
- **Evidence:** Only University A has an offering record for this programme. For any affiliated college, `o.institution_id = target_id` yields zero offerings, preventing paper leakage.

### Scenario 4: Curriculum revision with different batches on different schemes
- **Context:** BCA revised from Scheme 2018 to Scheme 2023. A 2021 batch student needs Scheme 2018 papers; a 2024 batch student needs Scheme 2023 papers.
- **Evaluation:** **CANNOT REPRESENT**.
- **Evidence:** `institution_course_offerings` has a single `academic_scheme_id` foreign key (`20261105000100...#L66`). The table cannot represent multiple scheme adoptions for one offering. Updating the scheme breaks past papers (`#L151`). Creating a second offering row requires a different `code` (`#L74`), breaking frontend navigation where a single BCA course card is expected.

### Scenario 5: Internal paper strictly confined to owning institution (Critical D1/D1a)
- **Context:** College B conducts "Internal Test 1" for its BCA students. College C offers the same BCA program.
- **Evaluation:** **FAIL**.
- **Evidence:**
  1. `papers` lacks an `owner_institution_id` column; it only has `examination_authority_id` (which is University A).
  2. Branch B of `is_paper_visible_to_institution` automatically returns `true` for College C because College C matches programme, scheme, and authority.
  3. A manual `include` record for College C is permitted by `paper_institution_visibility` and returns `true` via Branch A.

### Scenario 6: College was affiliated, became autonomous, must retain old papers (D4)
- **Context:** College E was affiliated to University A under Scheme 2015 until 2021. In 2022, College E became autonomous with Scheme Auto-2022. Students must retain access to University A's Scheme 2015 papers.
- **Evaluation:** **CANNOT REPRESENT**.
- **Evidence:** College E's offering now points to `examination_authority_id = College E` and `academic_scheme_id = Auto-2022`. Querying past 2015 papers fails line 151 (scheme mismatch) and line 153 (authority mismatch). Because historical scheme adoptions are not modeled, access is permanently lost.

---

## 5. Architectural Options & Recommendations

### Option A: Corrective Migrations Layered on Baseline (Migrations 6–8)
- **Step List:**
  1. *Migration 6:* Create `offering_scheme_adoptions` table; alter `course_subjects` to reference `academic_schemes(id)` instead of offerings; alter `papers` to add `conducting_institution_id uuid not null references institutions(id)`.
  2. *Migration 7:* Add `BEFORE INSERT OR UPDATE` trigger on `paper_institution_visibility` raising an exception if an internal paper is assigned to an external institution.
  3. *Migration 8:* Replace `is_paper_visible_to_institution` to query `offering_scheme_adoptions` and isolate internal exams.
- **Risks & Impact:**
  - Carries schema debt: columns like `institution_course_offerings.academic_scheme_id` and `course_subjects.institution_course_offering_id` must be dropped or deprecated.
  - Foreign key constraints from Migration 1, 3, and 5 become tangled with drops and alters.
  - Migration replay history becomes messy and harder to maintain.

### Option B: Clean Replacement Baseline Series (Migrations 1–3)
- **Step List:**
  1. Reset development database migrations (dev DB is completely empty with 0 production rows).
  2. Author a unified, clean `20261105000100_initial_collegepapers_v2.sql` containing:
     - Shared `course_subjects` referencing `academic_schemes(id)`.
     - `offering_scheme_adoptions` linking offerings to schemes across batch ranges.
     - `conducting_institution_id` on `papers`.
     - Declarative constraints and D1a enforcement triggers.
  3. Retain the proven Data API grants hardening (`20261105000200_harden_public_data_api_grants.sql`).
  4. Retain and update the visibility resolver (`20261105000300_paper_visibility_resolver.sql`).
- **Risks & Impact:**
  - **Zero production risk:** This branch has never been merged or deployed to production.
  - Eliminates migration clutter and ensures declarative constraints are native to the schema.
  - Generates a production-ready baseline that is simple to audit and maintain.

### Architectural Recommendation (Opinion)
**Strongly recommend Option B (Clean Replacement Baseline Series).**  
Because the development database is clean, contains zero operational rows, and has never touched production, layering corrective `ALTER TABLE` and `DROP COLUMN` migrations introduces needless technical debt. A clean replacement establishes a solid, normalized academic model that adheres to all founder decisions from day one.

---

## 6. Proposed Target ERD & Business Rule Placement

### Proposed Target ERD (Mermaid)

```mermaid
erDiagram
    institutions ||--o{ institution_relationships : "parent/child"
    institutions ||--o{ institution_course_offerings : "teaches"
    institutions ||--o{ academic_schemes : "governs authority"
    institutions ||--o{ assessment_types : "owns"
    institutions ||--o{ papers : "conducts"

    academic_programs ||--o{ institution_course_offerings : "curriculum for"
    academic_programs ||--o{ academic_schemes : "defines structure"

    academic_schemes ||--o{ semesters : "contains"
    academic_schemes ||--o{ course_subjects : "defines subjects"
    academic_schemes ||--o{ offering_scheme_adoptions : "adopted in"

    institution_course_offerings ||--o{ offering_scheme_adoptions : "adopts schemes"

    semesters ||--o{ course_subjects : "organizes"
    course_subjects ||--o{ papers : "examined in"

    examination_categories ||--o{ assessment_types : "categorizes"
    examination_categories ||--o{ papers : "exam type"
    assessment_types ||--o{ papers : "internal assessment"

    papers ||--o{ paper_student_categories : "eligibility"
    papers ||--o{ paper_institution_visibility : "overrides"
    papers ||--o{ paper_intelligence : "analyzed by"
    paper_intelligence ||--o{ paper_questions : "extracts"
```

### Explicit Rule Placement Matrix

#### A. Database-Enforced Rules (Constraints & Triggers)
1. **D1a Hard Guarantee (Trigger on `paper_institution_visibility`):**
   ```sql
   -- BEFORE INSERT OR UPDATE ON paper_institution_visibility
   IF (SELECT category_code FROM examination_categories ec JOIN papers p ON p.examination_category_id = ec.id WHERE p.id = NEW.paper_id) = 'internal_exams'
      AND NEW.institution_id <> (SELECT conducting_institution_id FROM papers WHERE id = NEW.paper_id) THEN
     RAISE EXCEPTION 'D1a Violation: Internal-exam papers may NEVER be made visible to outside institutions';
   END IF;
   ```
2. **Assessment Type Institution Ownership (Check / Trigger on `papers`):**
   - For internal papers, `papers.assessment_type_id` must reference an assessment type where `assessment_types.institution_id = papers.conducting_institution_id`.
3. **Internal Exams Regular-Only (Trigger on `paper_student_categories`):**
   - Rejects insert of `student_category = 'private'` if the parent paper's category is `'internal_exams'`.
4. **Shared Scheme Subjects (Composite Foreign Key):**
   - `course_subjects` references `(academic_scheme_id, semester_id)` with `UNIQUE(academic_scheme_id, semester_id, subject_code)`.

#### B. Server-Enforced Rules (RPC / Application Layer)
1. **D5 Student Declaration:** The API reads self-declared `student_category` from client request parameters and passes it to the visibility RPC.
2. **D4 Scheme Ordering:** The query layers current-scheme papers first, followed by historical-scheme papers ordered by examination session descending.
3. **Storage Security:** Verification of publication status and execution of visibility RPC prior to issuing short-lived signed URLs.
4. **AI Pipeline Orchestration:** Background job polling, retry counters, and LLM token usage tracking.

---

## 7. Open Ambiguities for Founder Decision

### Ambiguity 1: Multiple Scheme Adoption Overlap in Offerings
- **Context:** When an offering transitions from Scheme A to Scheme B, how should admission batches be recorded?
- **Option 1 (Strict Non-Overlapping Ranges):** Each adoption specifies `admission_batch_start` and `admission_batch_end` (e.g. 2018–2022, 2023–Current).
- **Option 2 (Permissive Overlap):** Multiple schemes can be active concurrently for the same offering to support carry-forward or lateral-entry students.
- **Option 3 (Simple Adoption List):** Offerings maintain a simple list of adopted schemes without storing specific batch years, relying on paper examination sessions for chronological sorting.

### Ambiguity 2: College-Specific Electives and Subject Variants
- **Context:** Some affiliated colleges offer localized electives or alternate subject codes not shared by the university at large.
- **Option 1 (Strict Authority-Owned):** All subjects must be defined under the university's academic scheme; colleges cannot create custom subjects.
- **Option 2 (Authority Base + Local Extension):** Schemes define core subjects; offerings can add offering-specific elective subjects linked to the offering.
- **Option 3 (Subject Aliases):** Subjects remain scheme-owned, but offerings can define local display aliases for specific subjects.

### Ambiguity 3: Autonomous College Historical University Papers Discovery
- **Context:** When an affiliated college becomes autonomous, how should students discover pre-autonomy university papers?
- **Option 1 (Adoption History Link):** The autonomous offering records past adoptions of the university scheme, and the visibility resolver automatically includes those schemes.
- **Option 2 (Autonomous Successor Relationship):** An explicit relationship type `'autonomous_successor_of'` links the college to the university, granting inherit-visibility of university papers up to the autonomy cutoff year.
- **Option 3 (Manual Admin Curated Overrides):** Autonomous college administrators manually curate past university papers using explicit inclusion lists.
