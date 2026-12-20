# CollegePapers Database v2: Architecture Decision Records & Target ERD

> **Current schema checkpoint.** The ADRs and ERD explain the design. Use the checked-in migrations for exact schema, and the [handover](../HANDOVER.md) for project identities. Both active environments have applied Main/ATKT migrations through `20261220075330`, with a matching 878-object application fingerprint. Historical plans below do not authorize schema changes.

**Document:** `docs/architecture/02-adr-and-erd.md`  
**Approval Level:** L2 (Documentation only)  
**Original Baseline Date:** 2026-11-26 (`Task 1.1`) · **Schema & ERD Reconciled:** 2026-12-07 (`Task D.1` against what was then the V2 test project, now production)

**Status:** Approved design, with 38 public tables and one public view verified on 2026-12-14. The observed 24 private leaves are a point-in-time count that changes with scheduling and retention.

**Predecessor Document:** `docs/architecture/01-v2-gap-analysis.md`  
**Target Implementation Strategy:** Option B (Clean Replacement Baseline Series)

---

## Executive Overview

This document formalizes the architectural blueprint for the clean rebuild of the CollegePapers database (v2 baseline). Following the comprehensive findings of the Gap Analysis (`01-v2-gap-analysis.md`) and binding founder decisions, this architecture addresses foundational limitations in the academic data model:
1. **D1 & D1a (Internal Exam Isolation):** Internal papers are strictly owned by their conducting institution, and cross-institution visibility is barred at the **database engine level** via triggers and composite invariants.
2. **D3 (Authority-Owned Schemes & Shared Subjects):** Curricula and subjects are owned once by the awarding authority (`scheme_subjects`), eliminating per-college subject copying.
3. **D4 & Ambiguity 1 (Batch-Range Scheme Adoptions):** Course offerings adopt schemes across non-overlapping batch ranges (`offering_scheme_adoptions`), governed by PostgreSQL `btree_gist` exclusion constraints.
4. **D5 (superseded 2026-12-20):** Each paper has a Main/ATKT variant. The public archive uses academic visibility without a visitor category gate.
5. **Ambiguity 2 (Local Elective Extensions):** Standard subjects remain shared, while colleges can register localized elective extensions (`offering_local_subjects`).
6. **Ambiguity 3 (Autonomy Transition):** Sequential affiliation history and autonomy succession are supported in `institution_relationships` using date-range exclusion constraints.

---

## 1. Architecture Decision Records (ADRs)

### ADR-01: D1 — Strict Per-Institution Ownership & Isolation of Internal Examination Papers

- **Status:** **Accepted (Binding Founder Decision)**
- **Context:**
  Universities conduct semester examination papers that are shared across all affiliated colleges teaching that curriculum. Conversely, internal examinations (unit tests, terminal exams, CIA I/II) are drafted and conducted by individual colleges for their own enrolled students. Internal papers must never be shared up, down, or sideways between colleges or universities.
- **Options Considered:**
  1. *Option A (Flat Visibility Engine):* Model internal exams as ordinary papers and rely on application-level filtering or manual exclusion lists.
  2. *Option B (Separate Internal Paper Table):* Create an entirely distinct table for internal papers separate from semester papers.
  3. *Option C (Unified Entity with Conducting Authority & Category Invariant):* Retain a single `papers` table, but introduce an explicit `conducting_institution_id` distinct from degree-awarding authorities, paired with assessment type ownership.
- **Decision:**
  **Adopt Option C.** Every row in `papers` must record `conducting_institution_id uuid not null references institutions(id)`. For internal exams, the conducting institution is the teaching college; for semester exams, it is the examining university/authority. `assessment_types` are strictly owned per institution (`institution_id`).
- **Consequences:**
  - Enables clean normalization while maintaining a unified schema for question papers.
  - Automatically isolates internal examination papers to the conducting institution's offerings.

---

### ADR-02: D1a — Database-Enforced Immutability & Overrides Block on Internal Papers

- **Status:** **Accepted (Binding Founder Decision)**
- **Context:**
  Business rule D1a states: *"Admin overrides may NEVER push an internal-exam paper to a different institution. This must be enforced in the database, not just in application code."* The gap analysis proved that in the existing schema, an admin or script using `service_role` could insert a manual `include` record into `paper_institution_visibility`, causing the visibility resolver to leak an internal paper to external institutions.
- **Options Considered:**
  1. *Option A (Application Validation Layer):* Enforce the restriction in server actions / API route middleware before writing to the database.
  2. *Option B (Read-Time RPC Guard Only):* Let invalid rows exist in the table, but filter them out inside `is_paper_visible_to_institution`.
  3. *Option C (Multi-Layer Database-Enforced Invariants):* Enforce the rule at the PostgreSQL engine level using `BEFORE INSERT OR UPDATE` triggers, check constraints, and resolver hard blocks.
- **Decision:**
  **Adopt Option C.** D1a is a **DATABASE-ENFORCED invariant**. The exact mechanisms are:
  1. **Visibility Overrides Guard (`trg_d1a_paper_visibility_guard`):** A `BEFORE INSERT OR UPDATE` trigger on `paper_institution_visibility` that executes:
     ```sql
     IF (SELECT category_code FROM examination_categories ec
         JOIN papers p ON p.examination_category_id = ec.id
         WHERE p.id = NEW.paper_id) = 'internal_exams'
        AND NEW.institution_id <> (SELECT conducting_institution_id FROM papers WHERE id = NEW.paper_id) THEN
       RAISE EXCEPTION 'D1a Invariant Violation: Internal examination papers cannot have visibility records outside their conducting institution (paper %, target %)', NEW.paper_id, NEW.institution_id;
     END IF;
     ```
  2. **Assessment Type Ownership Integrity (`trg_papers_internal_assessment_guard`):** A `BEFORE INSERT OR UPDATE` trigger on `papers` verifying that if `examination_category = 'internal_exams'`:
     - `assessment_type_id` is NOT NULL.
     - `assessment_types.institution_id = papers.conducting_institution_id`.
     - If `offering_local_subject_id` is set, the subject's offering belongs to `papers.conducting_institution_id`.
  3. **Resolver Fail-Safe:** Inside `is_paper_visible_to_institution`, an explicit check aborts and returns `FALSE` if `ec.category_code = 'internal_exams' AND p_institution_id <> p.conducting_institution_id`, before evaluating any manual include branches.
- **Consequences:**
  - Even a super_admin or rogue SQL script cannot force an internal paper into an external institution's catalogue.
  - Zero possibility of data corruption or accidental cross-college exposure.

---

### ADR-03: D3 — Authority-Owned Shared Schemes & Scheme Subjects

- **Status:** **Accepted (Binding Founder Decision)**
- **Context:**
  In the baseline v2 schema, `course_subjects` contained `institution_course_offering_id`, forcing every affiliated college to replicate identical subject definitions. For 50 colleges offering the same university BCA curriculum, subjects like "Computer Fundamentals" had to be inserted 50 times.
- **Options Considered:**
  1. *Option A (Status Quo with Deduplication View):* Keep subjects under offerings and deduplicate via ETL.
  2. *Option B (Shared Scheme Subjects):* Re-key subjects directly to `academic_schemes` (`scheme_subjects`), so they belong to the curriculum authority.
- **Decision:**
  **Adopt Option B.** Create `scheme_subjects` with foreign keys to `academic_schemes(id)` and `semesters(id)`. Subjects are defined once by the curriculum authority (e.g. University). All offerings adopting the scheme automatically inherit all scheme subjects.
- **Consequences:**
  - Eliminates thousands of redundant subject rows.
  - Updating subject names, credits, or unit counts at the scheme level updates the catalogue across all affiliated colleges instantly.

---

### ADR-04: D4 — Historical Scheme Discovery for Course Offerings

- **Status:** **Accepted (Binding Founder Decision)**
- **Context:**
  When a curriculum is revised (e.g. Scheme 2018 to Scheme 2023), students in senior batches or repeating past subjects need to browse and download papers from previously adopted schemes. Storing a single scalar `academic_scheme_id` on the offering causes past papers to disappear upon scheme upgrade.
- **Options Considered:**
  1. *Option A (Duplicate Offerings):* Create new offering rows for each curriculum revision (e.g. `bca-2018`, `bca-2023`).
  2. *Option B (Adoption Junction Entity):* Decouple scheme adoption from the course offering into `offering_scheme_adoptions`.
- **Decision:**
  **Adopt Option B.** An offering represents the permanent institutional programme (e.g. BCA at College B). Scheme adoptions are recorded in `offering_scheme_adoptions (institution_course_offering_id, academic_scheme_id, batch_start, batch_end)`. The visibility resolver and navigation queries locate papers across **any scheme ever adopted** by that offering, ordering current-scheme papers first.
- **Consequences:**
  - Preserves a clean, single-card student navigation funnel.
  - Fully implements D4 without data fragmentation.

---

### ADR-05: D5 — Self-Declared Student Eligibility & Server-Side Enforcement (superseded)

- **Status:** Superseded on 2026-12-20 by ADR-05A. The original decision is preserved below as historical rationale.
- **Context:**
  Regular and Private are student eligibility categories, not examination categories. A Semester Exam may be open to Regular and Private students, whereas Internal Exams are strictly Regular-only. Students browse without mandatory login and self-declare their category.
- **Options Considered:**
  1. *Option A (Mandatory Authentication):* Require all users to sign up and assign an immutable student category to their profile.
  2. *Option B (Client-Side Filtering):* Download all papers to the client and filter by category in React.
  3. *Option C (Self-Declared Query Context + Server-Enforced Invariants):* Students select their category in the UI; server-side APIs validate eligibility against `paper_student_categories`. Database triggers reject invalid categories at write time.
- **Decision:**
  **Adopt Option C.** Students self-declare their category (`regular` or `private`). The server passes this to `is_paper_visible_to_institution`. At the database write level, a trigger on `paper_student_categories` raises an exception if `student_category = 'private'` is inserted for an `internal_exams` paper.
- **Consequences:**
  - Preserves the fast, frictionless guest visitor experience.
  - Eliminates the risk of private students accessing internal assessments.

---

### ADR-05A — Main and ATKT paper variants (Accepted and released 2026-12-20)

Regular and Non-College students receive the same papers. Either may sit a later attempt, often with the Main cohort. Classify only the issued PDF. Every new paper explicitly selects `main` (standard question paper) or `atkt` (separately issued ATKT paper). Its printed academic semester and catalogue scope determine placement. All published academically relevant papers are visible in the subject archive. Main has no badge, ATKT has a badge, and year/exam type filters are independent. The server uses service-only `is_paper_visible_to_institution(uuid, uuid)` and `filter_visible_papers_for_institution(uuid[], uuid)`. Academic and institutional restrictions (D1/D1a/D3/D4), private Storage and publication checks continue.

`papers.paper_variant` is a scalar constrained to `main`/`atkt` and temporarily nullable for additive recovery compatibility. New uploads reserve variant-specific destinations; identical PDFs remain duplicates across variants. The existing legacy membership, old RPC signatures and compatibility writer are retained during the recovery window and retired only after the separately verified cleanup. Legacy category URLs, share tokens and bookmarks continue to resolve independent of visitor category. See the [implementation plan](05-main-atkt-implementation-plan.md).

---

### ADR-06: Ambiguity 1 — Strict Non-Overlapping Batch Ranges via `btree_gist` Exclusion Constraints

- **Status:** **Accepted (Resolved by Founder)**
- **Context:**
  How should an offering adopt multiple schemes across admission cohorts? Overlapping batch years for the same offering create ambiguity in curriculum resolution.
- **Options Considered:**
  1. *Option 1 (Approved):* Strict non-overlapping batch ranges per offering, enforced via a `btree_gist` exclusion constraint.
  2. *Option 2:* Permissive overlapping batch ranges.
  3. *Option 3:* Unbounded adoption list without batch years.
- **Decision:**
  **Adopt Option 1.** The `offering_scheme_adoptions` table stores `batch_start integer` and `batch_end integer`. A generated column `batch_range int4range` is defined as `int4range(batch_start, coalesce(batch_end + 1, 2201), '[)')`. An exclusion constraint enforces:
  ```sql
  CONSTRAINT offering_scheme_adoptions_no_overlap
  EXCLUDE USING gist (institution_course_offering_id WITH =, batch_range WITH &&)
  ```
- **Consequences:**
  - Requires `CREATE EXTENSION IF NOT EXISTS btree_gist;` (confirmed available in Supabase).
  - Mathematically guarantees that any student admission year maps to exactly one curriculum scheme for an offering.

---

### ADR-07: Ambiguity 2 — Authority Base + Local Elective Extensions

- **Status:** **Accepted (Resolved by Founder)**
- **Context:**
  Affiliated colleges generally follow the university curriculum, but may offer college-specific electives or specialized skill subjects not part of the common university scheme.
- **Options Considered:**
  1. *Option 1:* Strict authority-owned subjects only; no college-level subjects permitted.
  2. *Option 2 (Approved):* Authority Base + Local Extension. Shared subjects stay in `scheme_subjects`. A new table `offering_local_subjects` allows a college offering to register local elective subjects.
  3. *Option 3:* Display aliases only.
- **Decision:**
  **Adopt Option 2.** Implement `scheme_subjects` for authority curricula and `offering_local_subjects` for college-specific electives. In `papers`, a subject reference can point to either `scheme_subject_id` or `offering_local_subject_id`, governed by a check constraint `papers_subject_xor`.
- **Consequences:**
  - Affiliated colleges can conduct internal or elective exams on college-specific subjects.
  - Shared university curricula remain untouched and standardized.

---

### ADR-08: Ambiguity 3 — Autonomous Successor Relationship for Historical Paper Visibility

- **Status:** **Accepted (Resolved by Founder)**
- **Context:**
  When an affiliated college gains autonomy, it leaves the university's academic authority and defines its own schemes. However, its students must continue to access past university question papers conducted during the years it was affiliated.
- **Options Considered:**
  1. *Option 1:* Manual inclusion overrides for past university papers.
  2. *Option 2:* Ad-hoc queries on old offering codes.
  3. *Option 3 (Approved):* Autonomous Successor Relationship in `institution_relationships` with date-range exclusion constraints.
- **Decision:**
  **Adopt Option 3.** Add `'autonomous_successor_of'` to `institution_relationship_type`. Redesign `institution_relationships` with `valid_period daterange` and a `btree_gist` exclusion constraint:
  ```sql
  CONSTRAINT institution_relationships_no_overlap
  EXCLUDE USING gist (parent_institution_id WITH =, child_institution_id WITH =, relationship_type WITH =, valid_period WITH &&)
  ```
  The visibility resolver inspects successor relationships: if College E is an autonomous successor of University A, students at College E inherit read access to University A's semester papers for schemes adopted prior to autonomy.
- **Consequences:**
  - Seamlessly solves Scenario 6 with zero manual admin intervention.
  - Supports full historical tracking of college autonomy transitions over time.

---

## 2. Complete Current Mermaid ERD (38 `public` Tables + 1 View)

> Reconciled on 2026-12-07 (`Task D.1`) directly against live dev Supabase `inwwoxirmmmhtjpdeflm` (`Phases 1`–`10`). `analytics_events` is a `RANGE`-partitioned parent table in `public` whose weekly child partitions live in schema `private` (`analytics_events_p_YYYYMMDD`).

```mermaid
erDiagram
    institutions ||--o{ institution_relationships : "parent_or_child"
    institutions ||--o{ institution_course_offerings : "teaches"
    institutions ||--o{ academic_schemes : "governs_authority"
    institutions ||--o{ assessment_types : "owns"
    institutions ||--o{ papers : "conducts"
    institutions ||--o{ paper_comparison_groups : "conducts_group"
    institutions ||--o{ paper_institution_visibility : "overrides_target"
    institutions ||--o{ admin_roles : "scoped_to"
    institutions ||--o{ audit_logs : "audits_target"

    academic_programs ||--o{ institution_course_offerings : "defines_program"
    academic_programs ||--o{ academic_schemes : "defines_curriculum"
    academic_programs ||--o{ papers : "academic_context"
    academic_programs ||--o{ paper_comparison_groups : "group_program"

    academic_schemes ||--o{ semesters : "contains"
    academic_schemes ||--o{ scheme_subjects : "defines_shared_subjects"
    academic_schemes ||--o{ offering_scheme_adoptions : "adopted_in"
    academic_schemes ||--o{ papers : "curriculum_context"
    academic_schemes ||--o{ paper_comparison_groups : "group_scheme"

    semesters ||--o{ scheme_subjects : "curriculum_semester"
    semesters ||--o{ offering_local_subjects : "local_semester"
    semesters ||--o{ papers : "exam_semester"
    semesters ||--o{ paper_comparison_groups : "group_semester"

    institution_course_offerings ||--o{ offering_scheme_adoptions : "adopts_schemes"
    institution_course_offerings ||--o{ offering_local_subjects : "registers_local_subjects"

    scheme_subjects ||--o{ papers : "examined_in_shared"
    offering_local_subjects ||--o{ papers : "examined_in_local"
    scheme_subjects ||--o{ paper_comparison_groups : "group_shared_subject"
    offering_local_subjects ||--o{ paper_comparison_groups : "group_local_subject"

    examination_categories ||--o{ assessment_types : "categorizes"
    examination_categories ||--o{ papers : "exam_category"
    examination_categories ||--o{ paper_comparison_groups : "group_exam_category"

    assessment_types ||--o{ papers : "internal_assessment_type"
    assessment_types ||--o{ paper_comparison_groups : "group_internal_assessment"

    papers ||--o{ paper_student_categories : "eligible_categories"
    papers ||--o{ paper_institution_visibility : "visibility_overrides"
    papers ||--o{ bookmarks : "saved_by_users"
    papers ||--o| paper_intelligence : "ai_analysis"
    papers ||--o{ paper_processing_jobs : "paper_extraction_jobs"

    paper_intelligence ||--o{ paper_questions : "structured_questions"
    paper_questions ||--o{ paper_questions : "parent_subquestions"

    paper_comparison_groups ||--o{ paper_processing_jobs : "group_analysis_jobs"
    paper_comparison_groups ||--o{ question_clusters : "topic_clusters"
    paper_comparison_groups ||--o| group_analytics : "computed_trends"
    question_clusters ||--o{ paper_questions : "clustered_questions"

    visitor_identities ||--o{ ai_quota_daily : "daily_quota"
    visitor_identities ||--o{ ai_usage_ledger : "usage_ledger"
    ai_quota_daily ||--o{ ai_usage_ledger : "ledger_entries"
    visitor_identities ||--o| visitor_consents : "privacy_consents"
    visitor_identities ||--o| analytics_ingest_rate_limits : "ingest_rate_window"
    visitor_identities ||--o{ analytics_events : "partitioned_events"
    visitor_identities ||--o{ marketing_leads : "consent_gated_leads"

    auth_users ||--o| profiles : "user_profile"
    auth_users ||--o{ bookmarks : "user_bookmarks"
    auth_users ||--o| admin_roles : "admin_role"
    auth_users ||--o{ audit_logs : "actor_audit_events"
    auth_users ||--o{ paper_institution_visibility : "created_by_admin"
```

---

## 3. Comprehensive Table, View & Enum Dictionary (Live `inwwoxirmmmhtjpdeflm`)

### Enumerated Types (`public`)
- `ai_job_type`: `'paper_extraction'`, `'group_analysis'`
- `ai_request_status`: `'reserved'`, `'completed'`, `'failed'`, `'cancelled'`
- `examination_category_code`: `'semester_exam'`, `'internal_exams'`
- `institution_relationship_type`: `'affiliated_to'`, `'constituent_of'`, `'partner_of'`, `'autonomous_successor_of'`
- `institution_type`: `'university'`, `'affiliated_college'`, `'autonomous_college'`
- `paper_processing_status`: `'pending'`, `'processing'`, `'completed'`, `'failed'`, `'dead_letter'`, `'cancelled'`
- `student_category_code`: `'regular'`, `'private'`
- `visibility_decision`: `'include'`, `'exclude'`
- `visibility_source`: `'automatic'`, `'manual'`

### 1. `institutions`
- **Purpose:** Primary registry for all academic entities (universities, affiliated colleges, autonomous colleges).
- **Columns:** `id uuid PK DEFAULT gen_random_uuid()`, `code text NOT NULL UNIQUE`, `name text NOT NULL`, `institution_type public.institution_type NOT NULL`, `short_name text`, `logo_url text`, `website_url text`, `address text`, `district text`, `state text NOT NULL DEFAULT 'Chhattisgarh'`, `country_code bpchar(2) NOT NULL DEFAULT 'IN'`, `is_active boolean NOT NULL DEFAULT true`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Constraints:** `institutions_code_format` (`code = lower(code) AND code ~ '^[a-z0-9][a-z0-9_-]*$'`), `institutions_name_nonempty`.

### 2. `institution_relationships`
- **Purpose:** Models time-bound affiliations, constituent/partner links, and autonomous succession between institutions.
- **Columns:** `id uuid PK`, `parent_institution_id uuid NOT NULL -> institutions(id) ON DELETE RESTRICT`, `child_institution_id uuid NOT NULL -> institutions(id) ON DELETE RESTRICT`, `relationship_type public.institution_relationship_type NOT NULL`, `valid_from date NOT NULL`, `valid_until date`, `valid_period daterange GENERATED ALWAYS AS (daterange(valid_from, coalesce(valid_until, 'infinity'::date), '[)')) STORED`, `created_at timestamptz NOT NULL`.
- **Constraints:** `institution_relationships_no_self`, `institution_relationships_dates` (`valid_until IS NULL OR valid_until > valid_from`, hardened in migration `20261127072425`), `institution_relationships_no_overlap` (`EXCLUDE USING gist` on `(parent_institution_id, child_institution_id, relationship_type, valid_period)`).

### 3. `academic_programs`
- **Purpose:** Canonical degree programmes (e.g., BCA, BBA, B.Sc.).
- **Columns:** `id uuid PK`, `code text NOT NULL UNIQUE`, `name text NOT NULL`, `award_name text`, `degree_level text`, `description text`, `is_active boolean NOT NULL DEFAULT true`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Constraints:** `academic_programs_code_format`, `academic_programs_name_nonempty`.

### 4. `academic_schemes`
- **Purpose:** Authority-governed curriculum frameworks (e.g., CBCS, NEP-2023) for a degree programme.
- **Columns:** `id uuid PK`, `code text NOT NULL UNIQUE`, `name text NOT NULL`, `description text`, `authority_institution_id uuid NOT NULL -> institutions(id) ON DELETE RESTRICT`, `academic_program_id uuid NOT NULL -> academic_programs(id) ON DELETE RESTRICT`, `effective_batch_start int4 NOT NULL`, `effective_batch_end int4`, `is_active boolean NOT NULL DEFAULT true`, `metadata jsonb NOT NULL`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Constraints:** `academic_schemes_code_format`, `academic_schemes_name_nonempty`, `effective_batch_start BETWEEN 1900 AND 2200`, `effective_batch_end IS NULL OR effective_batch_end >= effective_batch_start`.

### 5. `semesters`
- **Purpose:** Sequential academic semesters defined under an authority's academic scheme.
- **Columns:** `id uuid PK`, `academic_scheme_id uuid NOT NULL -> academic_schemes(id) ON DELETE RESTRICT`, `semester_number int2 NOT NULL`, `name text NOT NULL`, `display_order int2 NOT NULL`, `created_at timestamptz NOT NULL`.
- **Constraints:** `UNIQUE (academic_scheme_id, semester_number)`, `UNIQUE (academic_scheme_id, display_order)`, positive checks on `semester_number` and `display_order`.

### 6. `scheme_subjects`
- **Purpose:** Canonical shared subjects defined by the curriculum authority under an academic scheme (ADR-03).
- **Columns:** `id uuid PK`, `academic_scheme_id uuid NOT NULL -> academic_schemes(id) ON DELETE RESTRICT`, `semester_id uuid NOT NULL -> semesters(id) ON DELETE RESTRICT`, `subject_code text NOT NULL`, `subject_name text NOT NULL`, `subject_type text`, `credits numeric`, `syllabus_unit_count int2`, `is_active boolean NOT NULL DEFAULT true`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Constraints:** `UNIQUE (academic_scheme_id, semester_id, subject_code)`, non-empty `subject_code`/`subject_name`, non-negative `credits`/`syllabus_unit_count`.

### 7. `institution_course_offerings`
- **Purpose:** Teaching institution's offering of an academic programme (with explicit awarding and examination authorities).
- **Columns:** `id uuid PK`, `institution_id uuid NOT NULL -> institutions(id)`, `academic_program_id uuid NOT NULL -> academic_programs(id)`, `awarding_institution_id uuid NOT NULL -> institutions(id)`, `examination_authority_id uuid NOT NULL -> institutions(id)`, `code text NOT NULL`, `display_name text`, `is_active boolean NOT NULL DEFAULT true`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Constraints:** `UNIQUE (institution_id, academic_program_id, code)`, `offerings_code_format`.

### 8. `offering_scheme_adoptions`
- **Purpose:** Maps an offering to authority schemes across non-overlapping admission batch cohorts (ADR-04, ADR-06).
- **Columns:** `id uuid PK`, `institution_course_offering_id uuid NOT NULL -> institution_course_offerings(id) ON DELETE CASCADE`, `academic_scheme_id uuid NOT NULL -> academic_schemes(id) ON DELETE RESTRICT`, `batch_start int4 NOT NULL`, `batch_end int4`, `batch_range int4range GENERATED ALWAYS AS (int4range(batch_start, coalesce(batch_end + 1, 2201), '[)')) STORED`, `is_current boolean NOT NULL DEFAULT false`, `created_at timestamptz NOT NULL`.
- **Constraints:** `offering_scheme_adoptions_no_overlap` (`EXCLUDE USING gist`), batch checks (`1900..2200`, `batch_end >= batch_start`), trigger `trg_offering_scheme_adoptions_program_guard` (enforces scheme ↔ offering `academic_program_id` match).

### 9. `offering_local_subjects`
- **Purpose:** College-specific elective subjects registered by an offering outside the shared scheme (ADR-07).
- **Columns:** `id uuid PK`, `institution_course_offering_id uuid NOT NULL -> institution_course_offerings(id) ON DELETE CASCADE`, `semester_id uuid NOT NULL -> semesters(id) ON DELETE RESTRICT`, `subject_code text NOT NULL`, `subject_name text NOT NULL`, `subject_type text NOT NULL DEFAULT 'local_elective'`, `credits numeric`, `is_active boolean NOT NULL DEFAULT true`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Constraints:** `UNIQUE (institution_course_offering_id, semester_id, subject_code)`.

### 10. `examination_categories`
- **Purpose:** Controlled 2-row taxonomy (`'semester_exam'` → `'Semester Exam'`, `'internal_exams'` → `'Internal Exams'`).
- **Columns:** `id uuid PK`, `category_code public.examination_category_code NOT NULL UNIQUE`, `display_name text NOT NULL`, `description text`, `display_order int2 NOT NULL`, `is_active boolean NOT NULL`, `created_at timestamptz NOT NULL`.

### 11. `assessment_types`
- **Purpose:** Institution-configured internal assessment milestones (e.g., CIA I, Class Test 1).
- **Columns:** `id uuid PK`, `examination_category_id uuid NOT NULL -> examination_categories(id)`, `institution_id uuid NOT NULL -> institutions(id)`, `code text NOT NULL`, `name text NOT NULL`, `display_order int2 NOT NULL`, `is_active boolean NOT NULL`, `created_at timestamptz NOT NULL`.
- **Constraints:** `UNIQUE (examination_category_id, institution_id, code)`.

### 12. `papers`
- **Purpose:** Canonical academic question paper metadata and private Storage binding (26 columns).
- **Columns:** `id uuid PK`, `conducting_institution_id uuid NOT NULL -> institutions(id)`, `examination_category_id uuid NOT NULL -> examination_categories(id)`, `assessment_type_id uuid -> assessment_types(id)`, `academic_program_id uuid NOT NULL -> academic_programs(id)`, `academic_scheme_id uuid NOT NULL -> academic_schemes(id)`, `semester_id uuid NOT NULL -> semesters(id)`, `scheme_subject_id uuid -> scheme_subjects(id)`, `offering_local_subject_id uuid -> offering_local_subjects(id)`, `examination_session text NOT NULL`, `examination_year int2 NOT NULL`, `title text`, `storage_bucket text NOT NULL`, `storage_path text NOT NULL`, `original_filename text`, `mime_type text NOT NULL`, `file_size_bytes int8`, `checksum_sha256 text`, `page_count int2`, `download_count int8 NOT NULL`, `is_published boolean NOT NULL`, `published_at timestamptz`, `metadata jsonb NOT NULL`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`, `paper_variant text` (temporarily nullable).
- **Constraints & Triggers:** `papers_paper_variant_valid` (`main`/`atkt`), `UNIQUE (storage_bucket, storage_path)`, `papers_subject_xor`, `papers_publication_timestamp`, `papers_pdf_mime`, `papers_checksum_sha256_check`, triggers `trg_papers_internal_assessment_guard` and `validate_paper_academic_consistency`.

### 13. `paper_student_categories`
- **Purpose:** Legacy student eligibility whitelist (`regular`, `private`), retained for recovery compatibility.
- **Columns:** `paper_id uuid NOT NULL -> papers(id) ON DELETE CASCADE`, `student_category public.student_category_code NOT NULL`, `created_at timestamptz NOT NULL`.
- **Constraints & Triggers:** `PRIMARY KEY (paper_id, student_category)`, `trg_paper_student_category_guard` (rejects `'private'` on `internal_exams`).

### 14. `paper_institution_visibility`
- **Purpose:** Explicit administrative overrides (`include`/`exclude`) per paper and institution.
- **Columns:** `paper_id uuid NOT NULL -> papers(id) ON DELETE CASCADE`, `institution_id uuid NOT NULL -> institutions(id) ON DELETE CASCADE`, `source public.visibility_source NOT NULL`, `decision public.visibility_decision NOT NULL`, `reason text`, `created_by uuid`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Constraints & Triggers:** `PRIMARY KEY (paper_id, institution_id, source)`, `trg_d1a_paper_visibility_guard`.

### 15. `profiles`
- **Purpose:** Public profile metadata for Supabase Auth users.
- **Columns:** `id uuid PK -> auth.users(id) ON DELETE CASCADE`, `display_name text`, `avatar_url text`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.

### 16. `admin_roles` *(Extended in Task `8.2`, `20261203093120`)*
- **Purpose:** Single-row-per-admin RBAC assignments with soft revocation and last-`super_admin` protection.
- **Columns:** `id uuid PK`, `user_id uuid NOT NULL UNIQUE -> auth.users(id) ON DELETE CASCADE`, `institution_id uuid -> institutions(id) ON DELETE CASCADE`, `role text NOT NULL` (`'super_admin' | 'institution_admin' | 'paper_editor'`), `is_active boolean NOT NULL`, `created_by uuid -> auth.users(id) ON DELETE SET NULL`, `revoked_at timestamptz`, `revoked_by uuid -> auth.users(id) ON DELETE SET NULL`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Constraints & Triggers:** `admin_roles_role_institution_scope_check`, `admin_roles_active_revoked_consistency_check`, `trg_admin_roles_last_super_admin_guard`.

### 17. `bookmarks`
- **Purpose:** Authenticated user-saved question papers (Decision D2 Stage 2 deferred sync).
- **Columns:** `user_id uuid NOT NULL -> auth.users(id) ON DELETE CASCADE`, `paper_id uuid NOT NULL -> papers(id) ON DELETE CASCADE`, `created_at timestamptz NOT NULL`. `PRIMARY KEY (user_id, paper_id)`.

### 18. `audit_logs`
- **Purpose:** Append-only immutable security audit trail for administrative mutations (Rule #13).
- **Columns:** `id bigint GENERATED ALWAYS AS IDENTITY PK`, `actor_user_id uuid`, `institution_id uuid`, `action text NOT NULL`, `entity_type text NOT NULL`, `entity_id uuid`, `before_data jsonb`, `after_data jsonb`, `created_at timestamptz NOT NULL`.
- **Triggers:** `trg_audit_logs_no_update_delete`, `trg_audit_logs_no_truncate`.

### 19. `paper_intelligence` *(Extended in Task `7.2`, `20261201131533`)*
- **Purpose:** Server-only AI extraction metadata, summary, `syllabus_weightage`, and `topic_frequency` per paper (`extracted_text` kept `NULL`).
- **Columns:** `id uuid PK`, `paper_id uuid NOT NULL UNIQUE -> papers(id) ON DELETE CASCADE`, `status public.paper_processing_status NOT NULL`, `extracted_text text`, `summary jsonb`, `syllabus_weightage jsonb`, `topic_frequency jsonb`, `model_provider text`, `model_name text`, `prompt_version text`, `error_message text`, `processed_at timestamptz`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`, `source_checksum text`, `schema_version int4 NOT NULL`, `document_quality jsonb`.

### 20. `paper_questions` *(Extended in Tasks `7.2` & `7.2b`, `20261201131533`, `20261201175509`)*
- **Purpose:** Server-only hierarchical extracted questions with parent/sub-question links, OR-groups, confidence, and cluster references.
- **Columns:** `id uuid PK`, `paper_intelligence_id uuid NOT NULL -> paper_intelligence(id) ON DELETE CASCADE`, `parent_question_id uuid -> paper_questions(id) ON DELETE CASCADE`, `or_group_id uuid`, `question_cluster_id uuid -> question_clusters(id) ON DELETE SET NULL`, `question_number text`, `question_text text NOT NULL`, `normalized_text text`, `marks numeric`, `section_label text`, `unit_reference text`, `topic_tags text[] NOT NULL`, `display_order int4 NOT NULL`, `question_type text`, `confidence numeric`, `extra_data jsonb NOT NULL`, `metadata jsonb NOT NULL`, `created_at timestamptz NOT NULL`.
- **Constraints & Triggers:** `paper_questions_no_self_parent`, `paper_questions_confidence_range`, `paper_questions_marks_check`, `paper_questions_display_order_check`, `trg_paper_questions_parent_guard`.

### 21. `paper_processing_jobs` *(Extended in Tasks `7.1` & `7.2b`, `20261130182157`, `20261201175509`)*
- **Purpose:** Server-only generalized background job queue supporting both `paper_extraction` and `group_analysis`.
- **Columns:** `id uuid PK`, `job_type public.ai_job_type NOT NULL`, `paper_id uuid -> papers(id) ON DELETE CASCADE`, `target_comparison_group_id uuid -> paper_comparison_groups(id) ON DELETE CASCADE`, `status public.paper_processing_status NOT NULL`, `attempt_count int2 NOT NULL`, `max_attempts int2 NOT NULL`, `scheduled_at timestamptz NOT NULL`, `started_at timestamptz`, `finished_at timestamptz`, `lease_expires_at timestamptz`, `worker_run_id uuid`, `source_checksum text`, `error_message text`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Constraints:** `paper_processing_jobs_target_check` (XOR between `paper_id` for `paper_extraction` and `target_comparison_group_id` for `group_analysis`), plus partial unique indexes preventing duplicate active jobs.

### 22. `paper_comparison_groups` *(Tasks `7.2b` & `7.2d`, `20261201175509`, `20261202094709`)*
- **Purpose:** Server-only comparison buckets across exam years, isolating institution, exam category, program, scheme, semester, `scheme_subject_id` XOR `offering_local_subject_id`, and `assessment_type_id` (required for `internal_exams`, `NULL` for `semester_exam`).
- **Columns:** `id uuid PK`, `conducting_institution_id uuid NOT NULL -> institutions(id)`, `examination_category_id uuid NOT NULL -> examination_categories(id)`, `academic_program_id uuid NOT NULL -> academic_programs(id)`, `academic_scheme_id uuid NOT NULL -> academic_schemes(id)`, `semester_id uuid NOT NULL -> semesters(id)`, `scheme_subject_id uuid -> scheme_subjects(id)`, `offering_local_subject_id uuid -> offering_local_subjects(id)`, `assessment_type_id uuid -> assessment_types(id)`, `needs_recompute boolean NOT NULL`, `last_computed_at timestamptz`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Constraints & Triggers:** `paper_comparison_groups_subject_xor`, `trg_paper_comparison_groups_assessment_type_guard`.

### 23. `question_clusters` *(Task `7.2b`, `20261201175509`)*
- **Purpose:** Server-only deterministic Jaccard (`0.65`) topic clusters computed by `lib/ai/historian.js` within a comparison group (replaced on recompute).
- **Columns:** `id uuid PK`, `comparison_group_id uuid NOT NULL -> paper_comparison_groups(id) ON DELETE CASCADE`, `representative_question_text text`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.

### 24. `group_analytics` *(Task `7.2b`, `20261201175509`)*
- **Purpose:** Server-only computed `topic_frequency`, `marks_distribution`, `year_trends`, and `pattern_changes` JSONB per comparison group.
- **Columns:** `id uuid PK`, `comparison_group_id uuid NOT NULL UNIQUE -> paper_comparison_groups(id) ON DELETE CASCADE`, `schema_version int4 NOT NULL`, `topic_frequency jsonb NOT NULL`, `marks_distribution jsonb NOT NULL`, `year_trends jsonb NOT NULL`, `pattern_changes jsonb NOT NULL`, `computed_at timestamptz`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.

### 25. `visitor_identities` *(Task `7.1c`, `20261201125813`)*
- **Purpose:** Server-only anonymous/linkable visitor identity (`cp_visitor_id` cookie) shared across AI quota, analytics events, consents, and leads.
- **Columns:** `id uuid PK`, `linked_account_id uuid`, `ip_hash text`, `created_at timestamptz NOT NULL`, `last_seen_at timestamptz NOT NULL`.

### 26. `ai_quota_daily` *(Task `7.1c`, `20261201125813`)*
- **Purpose:** Server-only per-visitor daily AI token quota (`300` guest / `900` linked).
- **Columns:** `id uuid PK`, `visitor_identity_id uuid NOT NULL -> visitor_identities(id) ON DELETE CASCADE`, `quota_date date NOT NULL`, `limit_tokens int4 NOT NULL`, `tokens_reserved int4 NOT NULL`, `tokens_used int4 NOT NULL`, `updated_at timestamptz NOT NULL`. `UNIQUE (visitor_identity_id, quota_date)`, `tokens_used <= tokens_reserved`.

### 27. `ai_usage_ledger` *(Task `7.1c`, `20261201125813`)*
- **Purpose:** Server-only per-request Assistant reservation & reconciliation log (`reserved` → `completed`/`failed`/`cancelled`).
- **Columns:** `id uuid PK`, `visitor_identity_id uuid NOT NULL -> visitor_identities(id) ON DELETE CASCADE`, `quota_daily_id uuid NOT NULL -> ai_quota_daily(id) ON DELETE CASCADE`, `status public.ai_request_status NOT NULL`, `tokens_reserved int4 NOT NULL`, `input_tokens int4`, `output_tokens int4`, `error_message text`, `created_at timestamptz NOT NULL`, `completed_at timestamptz`.

### 28. `ai_provider_budget_daily` *(Task `7.1c`, `20261201125813`)*
- **Purpose:** Server-only global daily Gemini token spend tracker enforcing `AI_GLOBAL_DAILY_TOKEN_BUDGET`.
- **Columns:** `id uuid PK`, `budget_date date NOT NULL UNIQUE`, `tokens_used int4 NOT NULL`, `updated_at timestamptz NOT NULL`.

### 29. `analytics_events` + `private.analytics_events_p_YYYYMMDD` *(Task `9.1`, `20261206064739`)*
- **Purpose:** Server-only `RANGE`-partitioned (`created_at`) weekly event log (IST Mondays). Currently 7 child partitions live in schema `private` (`analytics_events_p_20261123` through `analytics_events_p_20270104`).
- **Columns:** `id uuid NOT NULL`, `visitor_identity_id uuid NOT NULL -> visitor_identities(id) ON DELETE CASCADE`, `event_type text NOT NULL` (`page_view | click | search`), `target_type text` (`<= 64`), `target_ref_id uuid` (loose UUID, no FK), `target_label text` (`<= 160`), `page_path text NOT NULL` (`1..500`), `search_query text` (`<= 300`), `created_at timestamptz NOT NULL`. `PRIMARY KEY (id, created_at)`.
- **Triggers:** `trg_analytics_events_scrub_pii` (on parent & each child partition).

### 30. `analytics_ingest_rate_limits` *(Task `9.1`, `20261206064739`)*
- **Purpose:** Server-only 1-minute per-visitor ingest counter (`120` events/min cap).
- **Columns:** `visitor_identity_id uuid PK -> visitor_identities(id) ON DELETE CASCADE`, `window_minute timestamptz NOT NULL`, `event_count int4 NOT NULL`.

### 31. `analytics_partition_registry` *(Task `9.1`, `20261206064739`)*
- **Purpose:** Server-only registry tracking weekly `private.analytics_events_p_*` partition windows and `dropped_at`.
- **Columns:** `partition_name text PK`, `schema_name text NOT NULL`, `start_date date NOT NULL`, `end_date date NOT NULL`, `range_start timestamptz NOT NULL`, `range_end timestamptz NOT NULL`, `created_at timestamptz NOT NULL`, `dropped_at timestamptz`.

### 32. `analytics_rollup_runs` *(Task `9.1`, `20261206064739`)*
- **Purpose:** Server-only daily IST rollup execution audit (`completed` / `failed`), required before partition retention drops.
- **Columns:** `rollup_date date PK`, `status text NOT NULL`, `interaction_event_count int4 NOT NULL`, `search_event_count int4 NOT NULL`, `suppressed_search_terms int4 NOT NULL`, `rolled_up_at timestamptz NOT NULL`, `error_message text`.

### 33. `daily_interaction_rollups` *(Task `9.1`, `20261206064739`)*
- **Purpose:** Server-only permanent daily aggregate interaction counts powering Dashboard `User Analytics` (`Task 9.2`).
- **Columns:** `id uuid PK`, `rollup_date date NOT NULL`, `event_type text NOT NULL`, `target_type text`, `target_ref_id uuid`, `target_label text`, `institution_id uuid`, `hit_count int4 NOT NULL`, `distinct_visitor_count int4 NOT NULL`, `updated_at timestamptz NOT NULL`. `UNIQUE NULLS NOT DISTINCT (rollup_date, event_type, target_type, target_ref_id, target_label, institution_id)`.

### 34. `daily_search_term_rollups` *(Task `9.1`, `20261206064739`)*
- **Purpose:** Server-only permanent daily aggregate search terms with k-anonymity `< 3` distinct visitors folded into `'other'` (`is_suppressed_bucket = true`).
- **Columns:** `id uuid PK`, `rollup_date date NOT NULL`, `normalized_term text NOT NULL`, `hit_count int4 NOT NULL`, `distinct_visitor_count int4 NOT NULL`, `is_suppressed_bucket boolean NOT NULL`, `updated_at timestamptz NOT NULL`. `UNIQUE (rollup_date, normalized_term)`.

### 35. `visitor_consents` *(Task `9.1`, `20261206064739`)*
- **Purpose:** Server-only per-visitor granular consent timestamps (`analytics`, `ai_conversation_processing`, `marketing_third_party`).
- **Columns:** `visitor_identity_id uuid PK -> visitor_identities(id) ON DELETE CASCADE`, `analytics_granted_at timestamptz`, `analytics_revoked_at timestamptz`, `ai_conversation_processing_granted_at timestamptz`, `ai_conversation_processing_revoked_at timestamptz`, `marketing_third_party_granted_at timestamptz`, `marketing_third_party_revoked_at timestamptz`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.

### 36. `marketing_leads` *(Task `9.1`, `20261206064739`)*
- **Purpose:** Server-only consent-gated marketing leads table (currently empty schema, no UI wiring yet).
- **Columns:** `id uuid PK`, `visitor_identity_id uuid NOT NULL -> visitor_identities(id) ON DELETE CASCADE`, `full_name text`, `email text`, `phone text`, `source_context text`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- **Triggers:** `trg_marketing_leads_consent_guard` (rejects writes unless active `marketing_third_party` consent exists in `visitor_consents`).

### 37. `user_profiles` *(Task `9.1`, `20261206064739`)*
- **Purpose:** Server-only empty student profile schema prepared for future student auth/personalization (loose academic IDs so catalogue deletes are never blocked).
- **Columns:** `id uuid PK`, `linked_account_id uuid`, `full_name text`, `email text`, `phone text`, `institution_id uuid`, `academic_program_id uuid`, `semester_number int4`, `student_category public.student_category_code`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.

### 38. `app_settings` *(Task `9.2`, `20261206110744`)*
- **Purpose:** Server-only runtime SQL key-value configuration (seeded with `retention_days = '21'`, read by `drop_expired_analytics_partitions()`).
- **Columns:** `key text PK`, `value text NOT NULL`, `updated_at timestamptz NOT NULL`.

### View: `public.comparable_paper_questions` *(Task `7.2b`)*
- **Purpose:** Excludes synthesized/container stem parent questions (`COALESCE(extra_data->>'synthesized', 'false') <> 'true'` and not `(marks IS NULL AND EXISTS child)`) for Historian clustering and cross-year Assistant FTS retrieval.

---

---

## 4. Scenario Walkthroughs on Redesigned Architecture

### Scenario 1: Affiliated colleges sharing a university semester paper
- **Context:** University A conducts Semester 1 exam for BCA under Scheme 2023. College B and College C are affiliated colleges.
- **Walkthrough:**
  1. University A creates `scheme_subjects` for Scheme 2023 once.
  2. College B and College C create offerings for BCA and register adoptions in `offering_scheme_adoptions` for Scheme 2023. Neither college copies subjects.
  3. University A uploads a paper with `conducting_institution_id = University A`, `category = 'semester_exam'`, and `scheme_subject_id = BCA-101`.
  4. Students at College B and College C query the catalog:
     - The visibility resolver checks `offering_scheme_adoptions` for College B and College C. Both have active adoptions of Scheme 2023.
     - `is_paper_visible_to_institution` evaluates to **TRUE** for both.
- **Result:** **PASS** (Zero duplicate subjects in the database; seamless discovery).

### Scenario 2: Autonomous college with its own scheme
- **Context:** College D is autonomous, awards its own degrees, and creates Scheme Auto-2023.
- **Walkthrough:**
  1. College D registers Scheme Auto-2023 with `authority_institution_id = College D`.
  2. College D creates its own `scheme_subjects` under Auto-2023.
  3. College D's offering adopts Auto-2023.
  4. College D uploads papers with `conducting_institution_id = College D`.
  5. Outside colleges (e.g. College B) have offerings adopting University A schemes, never Auto-2023.
  6. The resolver returns **FALSE** for any outside institution.
- **Result:** **PASS** (Completely self-contained autonomous curriculum).

### Scenario 3: University-only programme
- **Context:** University A offers M.Sc. Data Science directly on campus. No affiliated colleges offer it.
- **Walkthrough:**
  1. University A creates an offering where `institution_id = University A` and `examination_authority_id = University A`.
  2. No affiliated college has an offering record for this programme.
  3. Papers uploaded for this programme have `conducting_institution_id = University A`.
  4. Any affiliated college querying this programme finds zero adopted offerings, returning **FALSE**.
- **Result:** **PASS** (Zero risk of leakage to affiliated colleges).

### Scenario 4: Curriculum revision across admission batches (D3 & Ambiguity 1)
- **Context:** BCA at College B adopts Scheme 2018 for batches 2018–2022, and Scheme 2023 for batches 2023–Current.
- **Walkthrough:**
  1. College B has a single offering for BCA (`code = 'bca'`).
  2. `offering_scheme_adoptions` contains two rows:
     - Row 1: `academic_scheme_id = Scheme 2018`, `batch_start = 2018, batch_end = 2022` (`batch_range = [2018, 2023)`).
     - Row 2: `academic_scheme_id = Scheme 2023`, `batch_start = 2023, batch_end = NULL` (`batch_range = [2023, 2201)`).
  3. The `btree_gist` exclusion constraint verifies `batch_range` non-overlap.
  4. When a 2021 batch student browses, the resolver matches Scheme 2018. When a 2024 batch student browses, it matches Scheme 2023.
  5. In the UI funnel, D4 is satisfied: both schemes appear under the single BCA card, current scheme first.
- **Result:** **PASS** (Solved without duplicating offering rows or breaking the navigation funnel).

### Scenario 5: Internal paper strictly confined to owning institution (Critical D1 & D1a)
- **Context:** College B conducts "Internal Test 1" for BCA students. College C offers the same university BCA programme.
- **Walkthrough:**
  1. College B creates an assessment type "Internal Test 1" in `assessment_types` with `institution_id = College B`.
  2. College B uploads an internal paper:
     - `conducting_institution_id = College B`
     - `examination_category_id = 'internal_exams'`
     - `assessment_type_id = "Internal Test 1"`
  3. Trigger `trg_papers_internal_assessment_guard` validates that `assessment_type.institution_id == College B`.
  4. **The D1a Attack Test:** A rogue admin executes:
     ```sql
     INSERT INTO paper_institution_visibility (paper_id, institution_id, source, decision)
     VALUES ('<college_b_internal_paper>', '<college_c_id>', 'manual', 'include');
     ```
     Trigger `trg_d1a_paper_visibility_guard` fires, detects `category = 'internal_exams'` and `institution_id <> College B`, and **immediately aborts the transaction with an exception**.
  5. When College C calls `is_paper_visible_to_institution`, the resolver's fail-safe checks `category = 'internal_exams' AND p_institution_id <> p.conducting_institution_id` and immediately returns **FALSE**.
- **Result:** **PASS** (100% database-enforced; zero possibility of external visibility).

### Scenario 6: College was affiliated, became autonomous, must retain old papers (D4 & Ambiguity 3)
- **Context:** College E was affiliated to University A under Scheme 2015 until June 2022. In July 2022, College E became autonomous with Scheme Auto-2022. Students must retain access to University A's Scheme 2015 papers.
- **Walkthrough:**
  1. `institution_relationships` stores sequential records:
     - `parent = University A, child = College E, type = 'affiliated_to', valid_from = '2015-07-01', valid_until = '2022-06-30'`
     - `parent = University A, child = College E, type = 'autonomous_successor_of', valid_from = '2022-07-01', valid_until = NULL`
  2. The `btree_gist` constraint validates that the date ranges do not overlap.
  3. College E's offering records historical adoption of Scheme 2015 (`batch_start = 2015, batch_end = 2021`) and current adoption of Scheme Auto-2022 (`batch_start = 2022`).
  4. The visibility resolver checks `autonomous_successor_of`: College E retains automatic read access to University A's semester exam papers conducted under Scheme 2015.
- **Result:** **PASS** (Historical visibility preserved natively).

---

## 5. Division of Responsibility: Database Invariants vs. Server Code

| Rule / Invariant | Enforcement Tier | Exact Mechanism |
|---|---|---|
| **D1a Hard Guarantee** | **Database (Engine Level)** | `BEFORE INSERT OR UPDATE` trigger on `paper_institution_visibility` rejecting external visibility records for internal papers. |
| **Internal Assessment Ownership** | **Database (Engine Level)** | `BEFORE INSERT OR UPDATE` trigger on `papers` verifying `assessment_types.institution_id == papers.conducting_institution_id`. |
| **Legacy internal eligibility** | **Database (Engine Level)** | `trg_paper_student_category_guard` remains for compatibility writes. Active paper visibility uses institution scope. |
| **Batch Range Non-Overlap** | **Database (Engine Level)** | `EXCLUDE USING gist (institution_course_offering_id WITH =, batch_range WITH &&)` on `offering_scheme_adoptions`. |
| **Affiliation Period Non-Overlap** | **Database (Engine Level)** | `EXCLUDE USING gist (parent_institution_id WITH =, child_institution_id WITH =, relationship_type WITH =, valid_period WITH &&)` on `institution_relationships`. |
| **Shared Subject Integrity** | **Database (Engine Level)** | `UNIQUE (academic_scheme_id, semester_id, subject_code)` on `scheme_subjects`. |
| **Subject Reference Mutual Exclusion** | **Database (Engine Level)** | `CHECK ((scheme_subject_id IS NOT NULL AND offering_local_subject_id IS NULL) OR (scheme_subject_id IS NULL AND offering_local_subject_id IS NOT NULL))` on `papers`. |
| **Paper Storage Uniqueness** | **Database (Engine Level)** | `UNIQUE (storage_bucket, storage_path)` on `papers`. |
| **Paper variants and public visibility** | **Server + database** | Admin selection is explicit and scalar. Public visibility uses paper and institution IDs; old category query values are compatibility syntax. |
| **D4 Scheme Sorting** | **Server (Application Layer)** | SQL query sorts current-scheme papers first, followed by historical adopted schemes ordered by `examination_year DESC`. |
| **Signed Download URL Minting** | **Server (Application Layer)** | Next.js API checks `is_paper_visible_to_institution` using service-role before calling Supabase Storage `createSignedUrl` (`60s` TTL). |
| **AI Job Orchestration & Historian** | **Database (`pg_cron`/`pg_net`/Vault) + Server** | `pg_cron` (`ai_paper_worker_tick`, `*/5 * * * *`) invokes `/api/internal/ai/process-jobs` via `pg_net` (`290000ms` timeout); `complete_paper_processing_job` auto-enqueues zero-AI `group_analysis`; `trg_paper_questions_parent_guard` and `trg_paper_comparison_groups_assessment_type_guard` enforce structural invariants. |
| **Append-Only Audit Trail & Last Super-Admin** | **Database (Engine Level)** | `trg_audit_logs_no_update_delete`, `trg_audit_logs_no_truncate`, and `trg_admin_roles_last_super_admin_guard`. |
| **Analytics PII Scrubbing & Consent Gate** | **Database (Engine Level) + Server** | `POST /api/analytics/events` (`120`/min cap) + DB trigger `trg_analytics_events_scrub_pii` (`private.scrub_analytics_search_query`); `trg_marketing_leads_consent_guard` blocks leads without active `marketing_third_party` consent; pure-SQL `pg_cron` daily IST rollups (`< 3` visitor `'other'` suppression) and `app_settings.retention_days` (`21`) partition retention. |

---

## 6. Historical Open Questions from Task 1.1 (Resolved)

All three open questions originally raised in Task `1.1` (`2026-11-26`) have been resolved and implemented (see `docs/HANDOVER.md` §2):
1. **Storage Key Layout for Local Electives:** Resolved in Task `1.2` — uses the conducting/authority institution code (`question-papers/{code}/{program-code}/{scheme-code}/semester-{n}/{subject-code}/...`).
2. **UI Funnel Display Names:** Resolved in Task `1.2` / `6.1` — primary offering display title uses `institution_course_offerings.display_name` (falling back to `academic_programs.name`).
3. **Role Scoping for Local Electives:** Resolved in Task `1.2` / `3.1` / `5.2` / `8.3b` — `institution_admin` manages `offering_local_subjects` for their assigned institution, while `super_admin` manages shared `scheme_subjects`.


## PRO-2 advisor checkpoint — 2026-12-13 (historical)

PRO-2 development-only advisor migrations wrap the six self-owned policies in initplans, enable RLS on private analytics partitions including future partitions, add selected FK indexes, and restrict trigger function EXECUTE. A forward follow-up checks that an existing private analytics leaf is attached and already protected before deciding whether to run the RLS ALTER, avoiding a recurring exclusive lock on the normal daily ensure path. New leaves still receive RLS atomically. Production remains unchanged; see [advisor runbook](../runbooks/database-advisor-pro2.md).
