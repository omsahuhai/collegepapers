# CollegePapers Database v2: Architecture Decision Records & Target ERD

**Document:** `docs/architecture/02-adr-and-erd.md`  
**Approval Level:** L2 (Documentation only)  
**Date:** 2026-11-26  
**Status:** Approved Design Baseline  
**Predecessor Document:** `docs/architecture/01-v2-gap-analysis.md`  
**Target Implementation Strategy:** Option B (Clean Replacement Baseline Series)

---

## Executive Overview

This document formalizes the architectural blueprint for the clean rebuild of the CollegePapers database (v2 baseline). Following the comprehensive findings of the Gap Analysis (`01-v2-gap-analysis.md`) and binding founder decisions, this architecture addresses foundational limitations in the academic data model:
1. **D1 & D1a (Internal Exam Isolation):** Internal papers are strictly owned by their conducting institution, and cross-institution visibility is barred at the **database engine level** via triggers and composite invariants.
2. **D3 (Authority-Owned Schemes & Shared Subjects):** Curricula and subjects are owned once by the awarding authority (`scheme_subjects`), eliminating per-college subject copying.
3. **D4 & Ambiguity 1 (Batch-Range Scheme Adoptions):** Course offerings adopt schemes across non-overlapping batch ranges (`offering_scheme_adoptions`), governed by PostgreSQL `btree_gist` exclusion constraints.
4. **D5 (Self-Declared Eligibility):** Regular/Private student eligibility is declared at request time, while the database prevents invalid pairings (e.g. Private internal exams).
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

### ADR-05: D5 — Self-Declared Student Eligibility & Server-Side Enforcement

- **Status:** **Accepted (Binding Founder Decision)**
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

## 2. Complete Target Mermaid ERD

```mermaid
erDiagram
    institutions ||--o{ institution_relationships : "parent_or_child"
    institutions ||--o{ institution_course_offerings : "teaches"
    institutions ||--o{ academic_schemes : "governs_authority"
    institutions ||--o{ assessment_types : "owns"
    institutions ||--o{ papers : "conducts"
    institutions ||--o{ paper_institution_visibility : "overrides_target"
    institutions ||--o{ admin_roles : "scoped_to"
    institutions ||--o{ audit_logs : "audits_target"

    academic_programs ||--o{ institution_course_offerings : "defines_program"
    academic_programs ||--o{ academic_schemes : "defines_curriculum"
    academic_programs ||--o{ papers : "academic_context"

    academic_schemes ||--o{ semesters : "contains"
    academic_schemes ||--o{ scheme_subjects : "defines_shared_subjects"
    academic_schemes ||--o{ offering_scheme_adoptions : "adopted_in"
    academic_schemes ||--o{ papers : "curriculum_context"

    semesters ||--o{ scheme_subjects : "curriculum_semester"
    semesters ||--o{ offering_local_subjects : "local_semester"
    semesters ||--o{ papers : "exam_semester"

    institution_course_offerings ||--o{ offering_scheme_adoptions : "adopts_schemes"
    institution_course_offerings ||--o{ offering_local_subjects : "registers_local_subjects"

    scheme_subjects ||--o{ papers : "examined_in_shared"
    offering_local_subjects ||--o{ papers : "examined_in_local"

    examination_categories ||--o{ assessment_types : "categorizes"
    examination_categories ||--o{ papers : "exam_category"

    assessment_types ||--o{ papers : "internal_assessment_type"

    papers ||--o{ paper_student_categories : "eligible_categories"
    papers ||--o{ paper_institution_visibility : "visibility_overrides"
    papers ||--o{ bookmarks : "saved_by_users"
    papers ||--o{ paper_intelligence : "ai_analysis"
    papers ||--o{ paper_processing_jobs : "ai_job_queue"

    paper_intelligence ||--o{ paper_questions : "structured_questions"

    auth_users ||--o{ profiles : "user_profile"
    auth_users ||--o{ bookmarks : "user_bookmarks"
    auth_users ||--o{ admin_roles : "user_admin_roles"
    auth_users ||--o{ audit_logs : "actor_audit_events"
    auth_users ||--o{ paper_institution_visibility : "created_by_admin"
```

---

## 3. Comprehensive Table Dictionary

### 1. `institutions`
- **Purpose:** Primary registry for all academic entities (universities, affiliated colleges, autonomous colleges).
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `code text NOT NULL UNIQUE CHECK (code = lower(code) AND code ~ '^[a-z0-9][a-z0-9_-]*$')`
  - `name text NOT NULL CHECK (length(trim(name)) > 0)`
  - `institution_type public.institution_type NOT NULL` (`university`, `affiliated_college`, `autonomous_college`)
  - `short_name text`, `logo_url text`, `website_url text`, `address text`, `district text`, `state text NOT NULL DEFAULT 'Chhattisgarh'`, `country_code char(2) NOT NULL DEFAULT 'IN'`
  - `is_active boolean NOT NULL DEFAULT true`
  - `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (code)`
  - Index on `(state, district)` for funnel filtering.

### 2. `institution_relationships`
- **Purpose:** Models time-bound affiliations, partnerships, and autonomous succession between institutions.
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `parent_institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT`
  - `child_institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT`
  - `relationship_type public.institution_relationship_type NOT NULL` (`affiliated_to`, `constituent_of`, `partner_of`, `autonomous_successor_of`)
  - `valid_from date NOT NULL`
  - `valid_until date`
  - `valid_period daterange GENERATED ALWAYS AS (daterange(valid_from, coalesce(valid_until, 'infinity'::date), '[)')) STORED`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `CHECK (parent_institution_id <> child_institution_id)`
  - `CHECK (valid_until IS NULL OR valid_until >= valid_from)`
  - `EXCLUDE USING gist (parent_institution_id WITH =, child_institution_id WITH =, relationship_type WITH =, valid_period WITH &&)`

### 3. `academic_programs`
- **Purpose:** Canonical degree programmes (e.g. BCA, BBA, B.Sc. Computer Science).
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `code text NOT NULL UNIQUE CHECK (code = lower(code) AND code ~ '^[a-z0-9][a-z0-9_-]*$')`
  - `name text NOT NULL CHECK (length(trim(name)) > 0)`
  - `award_name text`, `degree_level text`, `description text`, `is_active boolean NOT NULL DEFAULT true`
  - `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (code)`

### 4. `academic_schemes`
- **Purpose:** Authority-governed curriculum frameworks (e.g. CBCS-2018, NEP-2020) for a degree programme.
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `code text NOT NULL UNIQUE CHECK (code = lower(code) AND code ~ '^[a-z0-9][a-z0-9_-]*$')`
  - `name text NOT NULL CHECK (length(trim(name)) > 0)`
  - `description text`
  - `authority_institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT`
  - `academic_program_id uuid NOT NULL REFERENCES academic_programs(id) ON DELETE RESTRICT`
  - `effective_batch_start integer NOT NULL CHECK (effective_batch_start BETWEEN 1900 AND 2200)`
  - `effective_batch_end integer CHECK (effective_batch_end IS NULL OR effective_batch_end >= effective_batch_start)`
  - `is_active boolean NOT NULL DEFAULT true`
  - `metadata jsonb NOT NULL DEFAULT '{}'::jsonb`
  - `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (code)`
  - Index on `(authority_institution_id, academic_program_id)`

### 5. `semesters`
- **Purpose:** Sequential academic semesters defined under an authority's academic scheme.
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `academic_scheme_id uuid NOT NULL REFERENCES academic_schemes(id) ON DELETE RESTRICT`
  - `semester_number smallint NOT NULL CHECK (semester_number > 0)`
  - `name text NOT NULL` (e.g. 'Semester 1')
  - `display_order smallint NOT NULL CHECK (display_order > 0)`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (academic_scheme_id, semester_number)`
  - `UNIQUE (academic_scheme_id, display_order)`

### 6. `scheme_subjects` (Replaces old `course_subjects`)
- **Purpose:** Canonical shared subjects defined by the curriculum authority under an academic scheme.
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `academic_scheme_id uuid NOT NULL REFERENCES academic_schemes(id) ON DELETE RESTRICT`
  - `semester_id uuid NOT NULL REFERENCES semesters(id) ON DELETE RESTRICT`
  - `subject_code text NOT NULL CHECK (length(trim(subject_code)) > 0)`
  - `subject_name text NOT NULL CHECK (length(trim(subject_name)) > 0)`
  - `subject_type text` (e.g. 'core', 'practical', 'discipline_elective')
  - `credits numeric(5,2) CHECK (credits IS NULL OR credits >= 0)`
  - `syllabus_unit_count smallint CHECK (syllabus_unit_count IS NULL OR syllabus_unit_count >= 0)`
  - `is_active boolean NOT NULL DEFAULT true`
  - `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (academic_scheme_id, semester_id, subject_code)`
  - Index on `(academic_scheme_id, semester_id)`

### 7. `institution_course_offerings`
- **Purpose:** Institutional entity representing a teaching college's offering of an academic programme.
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT` (Teaching Institution)
  - `academic_program_id uuid NOT NULL REFERENCES academic_programs(id) ON DELETE RESTRICT`
  - `awarding_institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT` (Degree Awarder)
  - `examination_authority_id uuid NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT` (Exam Authority)
  - `code text NOT NULL CHECK (code = lower(code) AND code ~ '^[a-z0-9][a-z0-9_-]*$')`
  - `display_name text`
  - `is_active boolean NOT NULL DEFAULT true`
  - `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (institution_id, academic_program_id, code)`
  - Index on `(institution_id, is_active)`

### 8. `offering_scheme_adoptions` (New Entity)
- **Purpose:** Maps an offering to authority schemes across non-overlapping admission batch cohorts (D3 & Ambiguity 1).
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `institution_course_offering_id uuid NOT NULL REFERENCES institution_course_offerings(id) ON DELETE CASCADE`
  - `academic_scheme_id uuid NOT NULL REFERENCES academic_schemes(id) ON DELETE RESTRICT`
  - `batch_start integer NOT NULL CHECK (batch_start BETWEEN 1900 AND 2200)`
  - `batch_end integer CHECK (batch_end IS NULL OR batch_end >= batch_start)`
  - `batch_range int4range GENERATED ALWAYS AS (int4range(batch_start, coalesce(batch_end + 1, 2201), '[)')) STORED`
  - `is_current boolean NOT NULL DEFAULT false`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `EXCLUDE USING gist (institution_course_offering_id WITH =, batch_range WITH &&)`
  - Index on `(institution_course_offering_id, academic_scheme_id)`

### 9. `offering_local_subjects` (New Entity)
- **Purpose:** College-specific elective subjects registered by an offering outside the shared scheme (Ambiguity 2).
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `institution_course_offering_id uuid NOT NULL REFERENCES institution_course_offerings(id) ON DELETE CASCADE`
  - `semester_id uuid NOT NULL REFERENCES semesters(id) ON DELETE RESTRICT`
  - `subject_code text NOT NULL CHECK (length(trim(subject_code)) > 0)`
  - `subject_name text NOT NULL CHECK (length(trim(subject_name)) > 0)`
  - `subject_type text NOT NULL DEFAULT 'local_elective'`
  - `credits numeric(5,2)`
  - `is_active boolean NOT NULL DEFAULT true`
  - `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (institution_course_offering_id, semester_id, subject_code)`

### 10. `examination_categories`
- **Purpose:** Controlled taxonomy of exam types: Semester Exam vs. Internal Exams.
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `category_code public.examination_category_code NOT NULL UNIQUE` (`semester_exam`, `internal_exams`)
  - `display_name text NOT NULL`
  - `description text`
  - `display_order smallint NOT NULL DEFAULT 1`
  - `is_active boolean NOT NULL DEFAULT true`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (category_code)`
  - `CHECK ((category_code = 'semester_exam' AND display_name = 'Semester Exam') OR (category_code = 'internal_exams' AND display_name = 'Internal Exams'))`

### 11. `assessment_types`
- **Purpose:** Institution-configured internal assessment milestones (e.g. CIA I, CIA II, Pre-University Test).
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `examination_category_id uuid NOT NULL REFERENCES examination_categories(id) ON DELETE RESTRICT`
  - `institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT`
  - `code text NOT NULL CHECK (length(trim(code)) > 0)`
  - `name text NOT NULL CHECK (length(trim(name)) > 0)`
  - `display_order smallint NOT NULL DEFAULT 1`
  - `is_active boolean NOT NULL DEFAULT true`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (examination_category_id, institution_id, code)`

### 12. `papers` (Redesigned with explicit conducting authority)
- **Purpose:** Canonical academic question paper metadata and physical storage binding.
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `conducting_institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT` (Owner/author institution)
  - `examination_category_id uuid NOT NULL REFERENCES examination_categories(id) ON DELETE RESTRICT`
  - `assessment_type_id uuid REFERENCES assessment_types(id) ON DELETE RESTRICT`
  - `academic_program_id uuid NOT NULL REFERENCES academic_programs(id) ON DELETE RESTRICT`
  - `academic_scheme_id uuid NOT NULL REFERENCES academic_schemes(id) ON DELETE RESTRICT`
  - `semester_id uuid NOT NULL REFERENCES semesters(id) ON DELETE RESTRICT`
  - `scheme_subject_id uuid REFERENCES scheme_subjects(id) ON DELETE RESTRICT`
  - `offering_local_subject_id uuid REFERENCES offering_local_subjects(id) ON DELETE RESTRICT`
  - `examination_session text NOT NULL` (e.g. 'Winter 2024')
  - `examination_year smallint NOT NULL CHECK (examination_year BETWEEN 1900 AND 2200)`
  - `title text`
  - `storage_bucket text NOT NULL DEFAULT 'papers'`
  - `storage_path text NOT NULL`
  - `original_filename text`
  - `mime_type text NOT NULL DEFAULT 'application/pdf' CHECK (mime_type = 'application/pdf')`
  - `file_size_bytes bigint CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0)`
  - `checksum_sha256 text CHECK (checksum_sha256 IS NULL OR checksum_sha256 ~ '^[a-f0-9]{64}$')`
  - `page_count smallint CHECK (page_count IS NULL OR page_count > 0)`
  - `download_count bigint NOT NULL DEFAULT 0 CHECK (download_count >= 0)`
  - `is_published boolean NOT NULL DEFAULT false`
  - `published_at timestamptz`
  - `metadata jsonb NOT NULL DEFAULT '{}'::jsonb`
  - `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (storage_bucket, storage_path)`
  - `CHECK ((scheme_subject_id IS NOT NULL AND offering_local_subject_id IS NULL) OR (scheme_subject_id IS NULL AND offering_local_subject_id IS NOT NULL))`
  - `CHECK (NOT is_published OR published_at IS NOT NULL)`
  - Index on `(academic_program_id, academic_scheme_id, semester_id)`
  - Index on `(conducting_institution_id, examination_category_id)`

### 13. `paper_student_categories`
- **Purpose:** Explicit student eligibility whitelist per paper (Regular, Private).
- **Columns:**
  - `paper_id uuid NOT NULL REFERENCES papers(id) ON DELETE CASCADE`
  - `student_category public.student_category_code NOT NULL` (`regular`, `private`)
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `PRIMARY KEY (paper_id, student_category)`
  - Trigger `trg_paper_student_category_guard` rejects insert of `'private'` if paper is an internal exam.

### 14. `paper_institution_visibility`
- **Purpose:** Explicit administrative overrides (include/exclude) per paper and institution.
- **Columns:**
  - `paper_id uuid NOT NULL REFERENCES papers(id) ON DELETE CASCADE`
  - `institution_id uuid NOT NULL REFERENCES institutions(id) ON DELETE CASCADE`
  - `source public.visibility_source NOT NULL` (`automatic`, `manual`)
  - `decision public.visibility_decision NOT NULL` (`include`, `exclude`)
  - `reason text`
  - `created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL`
  - `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `PRIMARY KEY (paper_id, institution_id, source)`
  - Trigger `trg_d1a_paper_visibility_guard` rejects any manual record where paper is internal exam and `institution_id <> paper.conducting_institution_id`.

### 15. `profiles`
- **Purpose:** Public profile metadata for authenticated users.
- **Columns:**
  - `id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`
  - `display_name text`, `avatar_url text`
  - `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`

### 16. `admin_roles`
- **Purpose:** Role-based access control assignments for administrative operations.
- **Columns:**
  - `user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
  - `institution_id uuid REFERENCES institutions(id) ON DELETE CASCADE` (Null for super_admin)
  - `role text NOT NULL CHECK (role IN ('super_admin', 'institution_admin', 'paper_editor'))`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `UNIQUE (user_id, institution_id, role)`

### 17. `bookmarks`
- **Purpose:** User-saved question papers (Saved PYQs).
- **Columns:**
  - `user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
  - `paper_id uuid NOT NULL REFERENCES papers(id) ON DELETE CASCADE`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- **Constraints & Indexes:**
  - `PRIMARY KEY (user_id, paper_id)`

### 18. `audit_logs`
- **Purpose:** Append-only security audit trail for administrative mutations.
- **Columns:**
  - `id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
  - `actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL`
  - `institution_id uuid REFERENCES institutions(id) ON DELETE SET NULL`
  - `action text NOT NULL`, `entity_type text NOT NULL`, `entity_id uuid`
  - `before_data jsonb`, `after_data jsonb`
  - `created_at timestamptz NOT NULL DEFAULT now()`

### 19. `paper_intelligence`
- **Purpose:** Stores structured AI analysis, extracted text, and exam weightage per paper.
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `paper_id uuid NOT NULL UNIQUE REFERENCES papers(id) ON DELETE CASCADE`
  - `status public.paper_processing_status NOT NULL DEFAULT 'pending'`
  - `extracted_text text`, `summary jsonb`, `syllabus_weightage jsonb`, `topic_frequency jsonb`
  - `model_provider text`, `model_name text`, `prompt_version text`, `error_message text`
  - `processed_at timestamptz`
  - `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`

### 20. `paper_questions`
- **Purpose:** Fine-grained question extraction with tags, marks, and unit references.
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `paper_intelligence_id uuid NOT NULL REFERENCES paper_intelligence(id) ON DELETE CASCADE`
  - `question_number text`, `question_text text NOT NULL`, `normalized_text text`
  - `marks numeric(6,2) CHECK (marks IS NULL OR marks >= 0)`
  - `section_label text`, `unit_reference text`, `topic_tags text[] NOT NULL DEFAULT '{}'`, `display_order integer NOT NULL DEFAULT 1 CHECK (display_order > 0)`
  - `metadata jsonb NOT NULL DEFAULT '{}'::jsonb`
  - `created_at timestamptz NOT NULL DEFAULT now()`

### 21. `paper_processing_jobs`
- **Purpose:** Decoupled background queue for asynchronous AI document processing.
- **Columns:**
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `paper_id uuid NOT NULL REFERENCES papers(id) ON DELETE CASCADE`
  - `status public.paper_processing_status NOT NULL DEFAULT 'pending'`
  - `attempt_count smallint NOT NULL DEFAULT 0 CHECK (attempt_count >= 0)`
  - `scheduled_at timestamptz NOT NULL DEFAULT now()`, `started_at timestamptz`, `finished_at timestamptz`, `error_message text`
  - `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`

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
| **Internal Exams Regular-Only** | **Database (Engine Level)** | `BEFORE INSERT OR UPDATE` trigger on `paper_student_categories` rejecting `('private')` for internal exam papers. |
| **Batch Range Non-Overlap** | **Database (Engine Level)** | `EXCLUDE USING gist (institution_course_offering_id WITH =, batch_range WITH &&)` on `offering_scheme_adoptions`. |
| **Affiliation Period Non-Overlap** | **Database (Engine Level)** | `EXCLUDE USING gist (parent_institution_id WITH =, child_institution_id WITH =, relationship_type WITH =, valid_period WITH &&)` on `institution_relationships`. |
| **Shared Subject Integrity** | **Database (Engine Level)** | `UNIQUE (academic_scheme_id, semester_id, subject_code)` on `scheme_subjects`. |
| **Subject Reference Mutual Exclusion** | **Database (Engine Level)** | `CHECK ((scheme_subject_id IS NOT NULL AND offering_local_subject_id IS NULL) OR (scheme_subject_id IS NULL AND offering_local_subject_id IS NOT NULL))` on `papers`. |
| **Paper Storage Uniqueness** | **Database (Engine Level)** | `UNIQUE (storage_bucket, storage_path)` on `papers`. |
| **D5 Student Declaration Handling** | **Server (Application Layer)** | Next.js route reads self-declared `student_category` query parameter and passes it to visibility resolver. |
| **D4 Scheme Sorting** | **Server (Application Layer)** | SQL query sorts current-scheme papers first, followed by historical adopted schemes ordered by `examination_year DESC`. |
| **Signed Download URL Minting** | **Server (Application Layer)** | Next.js API checks `is_paper_visible_to_institution` using service-role before calling Supabase Storage `createSignedUrl`. |
| **AI Job Orchestration** | **Server (Application Layer)** | Asynchronous worker processes `paper_processing_jobs`, invokes Gemini API, and writes structured outputs to `paper_intelligence`. |

---

## 6. Remaining Open Questions for the Founder

1. **Storage Key Layout for Local Electives:**
   - Standard shared papers use the path:  
     `question-papers/{authority-code}/{program-code}/{scheme-code}/semester-{n}/{subject-code}/semester-exam/{session}.pdf`
   - For college-specific local electives (`offering_local_subjects`), should the path prefix use the teaching college's code instead of the authority code?  
     *Recommendation:* Yes, use `question-papers/{college-code}/{program-code}/{scheme-code}/semester-{n}/{subject-code}/...` to keep storage paths clean and partitioned.
2. **UI Funnel Display Names:**
   - In the course selection step of the funnel, should the UI display `academic_programs.name` (e.g. "Bachelor of Computer Applications") or `institution_course_offerings.display_name` (e.g. "BCA (Shift 1)") when both are present?  
     *Recommendation:* Display `academic_programs.name` as primary title, and `display_name` as an optional secondary badge if distinct.
3. **Role Scoping for Local Electives:**
   - Can an `institution_admin` create local elective subjects in `offering_local_subjects` directly, while only `super_admin` can create `scheme_subjects`?  
     *Recommendation:* Yes, allow `institution_admin` to manage their own college's `offering_local_subjects` without needing super-admin intervention.
