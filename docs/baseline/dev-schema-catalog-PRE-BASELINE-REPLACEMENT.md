> [!WARNING]
> **HISTORICAL SNAPSHOT** — this describes the legacy v2 schema as it existed before the clean baseline replacement in Task 1.3 (2026-11-27). It does NOT reflect the current schema. See the 21-table design in docs/architecture/02-adr-and-erd.md for the current structure.

# Live Dev Database Schema Catalog

**Project Reference:** `inwwoxirmmmhtjpdeflm` (Development Database)
**Generated:** 2026-11-26 (Task 0.5 live audit)
**Total Public Tables:** 20

## Public Tables Overview

| Table Name | Columns | Constraints | Indexes | Triggers | RLS Enabled | Anon Access |
|---|---|---|---|---|---|---|
| `academic_programs` | 9 | 10 | 2 | 1 | Yes (unforced) | SELECT |
| `academic_schemes` | 10 | 11 | 3 | 0 | Yes (unforced) | SELECT |
| `admin_roles` | 4 | 10 | 2 | 0 | Yes (unforced) | None |
| `assessment_types` | 8 | 17 | 3 | 1 | Yes (unforced) | SELECT |
| `audit_logs` | 9 | 7 | 5 | 0 | Yes (unforced) | None |
| `bookmarks` | 3 | 7 | 2 | 0 | Yes (unforced) | None |
| `course_subjects` | 11 | 18 | 3 | 1 | Yes (unforced) | SELECT |
| `examination_categories` | 8 | 13 | 3 | 0 | Yes (unforced) | SELECT |
| `examination_schemes` | 7 | 13 | 3 | 0 | Yes (unforced) | SELECT |
| `institution_course_offerings` | 14 | 23 | 7 | 1 | Yes (unforced) | SELECT |
| `institution_relationships` | 7 | 13 | 3 | 0 | Yes (unforced) | SELECT |
| `institutions` | 14 | 13 | 2 | 1 | Yes (unforced) | SELECT |
| `paper_institution_visibility` | 8 | 12 | 3 | 1 | Yes (unforced) | None |
| `paper_intelligence` | 14 | 8 | 2 | 1 | Yes (unforced) | None |
| `paper_processing_jobs` | 10 | 10 | 3 | 1 | Yes (unforced) | None |
| `paper_questions` | 12 | 11 | 2 | 0 | Yes (unforced) | None |
| `paper_student_categories` | 3 | 6 | 1 | 0 | Yes (unforced) | None |
| `papers` | 25 | 35 | 11 | 3 | Yes (unforced) | None |
| `profiles` | 5 | 5 | 1 | 1 | Yes (unforced) | None |
| `semesters` | 6 | 14 | 4 | 0 | Yes (unforced) | SELECT |

---

## Table Definitions

### `academic_programs`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `code` | `text` | `text` | NO | `` |
| `name` | `text` | `text` | NO | `` |
| `award_name` | `text` | `text` | YES | `` |
| `degree_level` | `text` | `text` | YES | `` |
| `description` | `text` | `text` | YES | `` |
| `is_active` | `boolean` | `bool` | NO | `true` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_17747_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_17747_2_not_null` | CHECK | `` | `` |  | `code IS NOT NULL` |
| `2200_17747_3_not_null` | CHECK | `` | `` |  | `name IS NOT NULL` |
| `2200_17747_7_not_null` | CHECK | `` | `` |  | `is_active IS NOT NULL` |
| `2200_17747_8_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `2200_17747_9_not_null` | CHECK | `` | `` |  | `updated_at IS NOT NULL` |
| `academic_programs_code_format` | CHECK | `` | `` |  | `((code = lower(code)) AND (code ~ '^[a-z0-9][a-z0-9_-]*$'::text))` |
| `academic_programs_code_key` | UNIQUE | `code` | `` |  | `` |
| `academic_programs_name_nonempty` | CHECK | `` | `` |  | `(length(TRIM(BOTH FROM name)) > 0)` |
| `academic_programs_pkey` | PRIMARY KEY | `id` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `academic_programs_code_key` | `CREATE UNIQUE INDEX academic_programs_code_key ON public.academic_programs USING btree (code)` |
| `academic_programs_pkey` | `CREATE UNIQUE INDEX academic_programs_pkey ON public.academic_programs USING btree (id)` |

#### Triggers
| Trigger Name | Timing | Manipulation | Statement |
|---|---|---|---|
| `set_updated_at` | BEFORE | UPDATE | `EXECUTE FUNCTION set_updated_at()` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `public_read_active_programs` | `{anon,authenticated}` | SELECT | `is_active` | `` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `anon` | SELECT |
| `authenticated` | SELECT |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `academic_schemes`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `code` | `text` | `text` | NO | `` |
| `name` | `text` | `text` | NO | `` |
| `description` | `text` | `text` | YES | `` |
| `authority_institution_id` | `uuid` | `uuid` | YES | `` |
| `effective_from` | `date` | `date` | YES | `` |
| `effective_until` | `date` | `date` | YES | `` |
| `metadata` | `jsonb` | `jsonb` | NO | `'{}'::jsonb` |
| `is_active` | `boolean` | `bool` | NO | `true` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_17762_10_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `2200_17762_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_17762_2_not_null` | CHECK | `` | `` |  | `code IS NOT NULL` |
| `2200_17762_3_not_null` | CHECK | `` | `` |  | `name IS NOT NULL` |
| `2200_17762_8_not_null` | CHECK | `` | `` |  | `metadata IS NOT NULL` |
| `2200_17762_9_not_null` | CHECK | `` | `` |  | `is_active IS NOT NULL` |
| `academic_schemes_authority_institution_id_fkey` | FOREIGN KEY | `authority_institution_id` | `institutions.id` | RESTRICT | `` |
| `academic_schemes_code_format` | CHECK | `` | `` |  | `((code = lower(code)) AND (code ~ '^[a-z0-9][a-z0-9_-]*$'::text))` |
| `academic_schemes_code_key` | UNIQUE | `code` | `` |  | `` |
| `academic_schemes_dates` | CHECK | `` | `` |  | `((effective_until IS NULL) OR (effective_from IS NULL) OR (effective_until >= effective_from))` |
| `academic_schemes_pkey` | PRIMARY KEY | `id` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `academic_schemes_authority_idx` | `CREATE INDEX academic_schemes_authority_idx ON public.academic_schemes USING btree (authority_institution_id)` |
| `academic_schemes_code_key` | `CREATE UNIQUE INDEX academic_schemes_code_key ON public.academic_schemes USING btree (code)` |
| `academic_schemes_pkey` | `CREATE UNIQUE INDEX academic_schemes_pkey ON public.academic_schemes USING btree (id)` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `public_read_active_schemes` | `{anon,authenticated}` | SELECT | `is_active` | `` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `anon` | SELECT |
| `authenticated` | SELECT |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `admin_roles`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `user_id` | `uuid` | `uuid` | NO | `` |
| `institution_id` | `uuid` | `uuid` | NO | `` |
| `role` | `text` | `text` | NO | `` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_18067_1_not_null` | CHECK | `` | `` |  | `user_id IS NOT NULL` |
| `2200_18067_2_not_null` | CHECK | `` | `` |  | `institution_id IS NOT NULL` |
| `2200_18067_3_not_null` | CHECK | `` | `` |  | `role IS NOT NULL` |
| `2200_18067_4_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `admin_roles_institution_id_fkey` | FOREIGN KEY | `institution_id` | `institutions.id` | CASCADE | `` |
| `admin_roles_pkey` | PRIMARY KEY | `user_id` | `` |  | `` |
| `admin_roles_pkey` | PRIMARY KEY | `role` | `` |  | `` |
| `admin_roles_pkey` | PRIMARY KEY | `institution_id` | `` |  | `` |
| `admin_roles_role_check` | CHECK | `` | `` |  | `(role = ANY (ARRAY['super_admin'::text, 'institution_admin'::text, 'paper_editor'::text]))` |
| `admin_roles_user_id_fkey` | FOREIGN KEY | `user_id` | `` | CASCADE | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `admin_roles_institution_idx` | `CREATE INDEX admin_roles_institution_idx ON public.admin_roles USING btree (institution_id)` |
| `admin_roles_pkey` | `CREATE UNIQUE INDEX admin_roles_pkey ON public.admin_roles USING btree (user_id, institution_id, role)` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `admins_read_admin_roles` | `{authenticated}` | SELECT | `(EXISTS ( SELECT 1
   FROM admin_roles ar
  WHERE ((ar.user_id = ( SELECT auth.uid() AS uid)) AND (ar.role = 'super_admin'::text))))` | `` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `assessment_types`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `examination_category_id` | `uuid` | `uuid` | NO | `` |
| `institution_id` | `uuid` | `uuid` | NO | `` |
| `code` | `text` | `text` | NO | `` |
| `name` | `text` | `text` | NO | `` |
| `display_order` | `smallint` | `int2` | NO | `1` |
| `is_active` | `boolean` | `bool` | NO | `true` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_17912_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_17912_2_not_null` | CHECK | `` | `` |  | `examination_category_id IS NOT NULL` |
| `2200_17912_3_not_null` | CHECK | `` | `` |  | `institution_id IS NOT NULL` |
| `2200_17912_4_not_null` | CHECK | `` | `` |  | `code IS NOT NULL` |
| `2200_17912_5_not_null` | CHECK | `` | `` |  | `name IS NOT NULL` |
| `2200_17912_6_not_null` | CHECK | `` | `` |  | `display_order IS NOT NULL` |
| `2200_17912_7_not_null` | CHECK | `` | `` |  | `is_active IS NOT NULL` |
| `2200_17912_8_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `assessment_types_code_nonempty` | CHECK | `` | `` |  | `(length(TRIM(BOTH FROM code)) > 0)` |
| `assessment_types_examination_category_id_fkey` | FOREIGN KEY | `examination_category_id` | `examination_categories.id` | RESTRICT | `` |
| `assessment_types_institution_id_fkey` | FOREIGN KEY | `institution_id` | `institutions.id` | RESTRICT | `` |
| `assessment_types_name_nonempty` | CHECK | `` | `` |  | `(length(TRIM(BOTH FROM name)) > 0)` |
| `assessment_types_order_positive` | CHECK | `` | `` |  | `(display_order > 0)` |
| `assessment_types_pkey` | PRIMARY KEY | `id` | `` |  | `` |
| `assessment_types_unique` | UNIQUE | `examination_category_id` | `` |  | `` |
| `assessment_types_unique` | UNIQUE | `institution_id` | `` |  | `` |
| `assessment_types_unique` | UNIQUE | `code` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `assessment_types_institution_idx` | `CREATE INDEX assessment_types_institution_idx ON public.assessment_types USING btree (institution_id)` |
| `assessment_types_pkey` | `CREATE UNIQUE INDEX assessment_types_pkey ON public.assessment_types USING btree (id)` |
| `assessment_types_unique` | `CREATE UNIQUE INDEX assessment_types_unique ON public.assessment_types USING btree (examination_category_id, institution_id, code)` |

#### Triggers
| Trigger Name | Timing | Manipulation | Statement |
|---|---|---|---|
| `set_updated_at` | BEFORE | UPDATE | `EXECUTE FUNCTION set_updated_at()` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `public_read_active_assessment_types` | `{anon,authenticated}` | SELECT | `is_active` | `` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `anon` | SELECT |
| `authenticated` | SELECT |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `audit_logs`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `bigint` | `int8` | NO | `` |
| `actor_user_id` | `uuid` | `uuid` | YES | `` |
| `institution_id` | `uuid` | `uuid` | YES | `` |
| `action` | `text` | `text` | NO | `` |
| `entity_type` | `text` | `text` | NO | `` |
| `entity_id` | `uuid` | `uuid` | YES | `` |
| `before_data` | `jsonb` | `jsonb` | YES | `` |
| `after_data` | `jsonb` | `jsonb` | YES | `` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_18087_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_18087_4_not_null` | CHECK | `` | `` |  | `action IS NOT NULL` |
| `2200_18087_5_not_null` | CHECK | `` | `` |  | `entity_type IS NOT NULL` |
| `2200_18087_9_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `audit_logs_actor_user_id_fkey` | FOREIGN KEY | `actor_user_id` | `` | SET NULL | `` |
| `audit_logs_institution_id_fkey` | FOREIGN KEY | `institution_id` | `institutions.id` | SET NULL | `` |
| `audit_logs_pkey` | PRIMARY KEY | `id` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `audit_logs_actor_user_idx` | `CREATE INDEX audit_logs_actor_user_idx ON public.audit_logs USING btree (actor_user_id)` |
| `audit_logs_created_at_idx` | `CREATE INDEX audit_logs_created_at_idx ON public.audit_logs USING btree (created_at DESC)` |
| `audit_logs_entity_idx` | `CREATE INDEX audit_logs_entity_idx ON public.audit_logs USING btree (entity_type, entity_id)` |
| `audit_logs_institution_idx` | `CREATE INDEX audit_logs_institution_idx ON public.audit_logs USING btree (institution_id)` |
| `audit_logs_pkey` | `CREATE UNIQUE INDEX audit_logs_pkey ON public.audit_logs USING btree (id)` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `super_admin_read_audit_logs` | `{authenticated}` | SELECT | `(EXISTS ( SELECT 1
   FROM admin_roles ar
  WHERE ((ar.user_id = ( SELECT auth.uid() AS uid)) AND (ar.role = 'super_admin'::text))))` | `` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `bookmarks`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `user_id` | `uuid` | `uuid` | NO | `` |
| `paper_id` | `uuid` | `uuid` | NO | `` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_18051_1_not_null` | CHECK | `` | `` |  | `user_id IS NOT NULL` |
| `2200_18051_2_not_null` | CHECK | `` | `` |  | `paper_id IS NOT NULL` |
| `2200_18051_3_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `bookmarks_paper_id_fkey` | FOREIGN KEY | `paper_id` | `papers.id` | CASCADE | `` |
| `bookmarks_pkey` | PRIMARY KEY | `paper_id` | `` |  | `` |
| `bookmarks_pkey` | PRIMARY KEY | `user_id` | `` |  | `` |
| `bookmarks_user_id_fkey` | FOREIGN KEY | `user_id` | `` | CASCADE | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `bookmarks_paper_idx` | `CREATE INDEX bookmarks_paper_idx ON public.bookmarks USING btree (paper_id)` |
| `bookmarks_pkey` | `CREATE UNIQUE INDEX bookmarks_pkey ON public.bookmarks USING btree (user_id, paper_id)` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `users_manage_own_bookmarks` | `{authenticated}` | ALL | `(user_id = ( SELECT auth.uid() AS uid))` | `(user_id = ( SELECT auth.uid() AS uid))` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `authenticated` | DELETE, INSERT, SELECT |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `course_subjects`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `institution_course_offering_id` | `uuid` | `uuid` | NO | `` |
| `semester_id` | `uuid` | `uuid` | NO | `` |
| `subject_code` | `text` | `text` | NO | `` |
| `subject_name` | `text` | `text` | NO | `` |
| `subject_type` | `text` | `text` | YES | `` |
| `credits` | `numeric` | `numeric` | YES | `` |
| `syllabus_unit_count` | `smallint` | `int2` | YES | `` |
| `is_active` | `boolean` | `bool` | NO | `true` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_17843_10_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `2200_17843_11_not_null` | CHECK | `` | `` |  | `updated_at IS NOT NULL` |
| `2200_17843_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_17843_2_not_null` | CHECK | `` | `` |  | `institution_course_offering_id IS NOT NULL` |
| `2200_17843_3_not_null` | CHECK | `` | `` |  | `semester_id IS NOT NULL` |
| `2200_17843_4_not_null` | CHECK | `` | `` |  | `subject_code IS NOT NULL` |
| `2200_17843_5_not_null` | CHECK | `` | `` |  | `subject_name IS NOT NULL` |
| `2200_17843_9_not_null` | CHECK | `` | `` |  | `is_active IS NOT NULL` |
| `course_subjects_code_nonempty` | CHECK | `` | `` |  | `(length(TRIM(BOTH FROM subject_code)) > 0)` |
| `course_subjects_credits` | CHECK | `` | `` |  | `((credits IS NULL) OR (credits >= (0)::numeric))` |
| `course_subjects_institution_course_offering_id_fkey` | FOREIGN KEY | `institution_course_offering_id` | `institution_course_offerings.id` | RESTRICT | `` |
| `course_subjects_name_nonempty` | CHECK | `` | `` |  | `(length(TRIM(BOTH FROM subject_name)) > 0)` |
| `course_subjects_pkey` | PRIMARY KEY | `id` | `` |  | `` |
| `course_subjects_semester_id_fkey` | FOREIGN KEY | `semester_id` | `semesters.id` | RESTRICT | `` |
| `course_subjects_unique` | UNIQUE | `institution_course_offering_id` | `` |  | `` |
| `course_subjects_unique` | UNIQUE | `semester_id` | `` |  | `` |
| `course_subjects_unique` | UNIQUE | `subject_code` | `` |  | `` |
| `course_subjects_units` | CHECK | `` | `` |  | `((syllabus_unit_count IS NULL) OR (syllabus_unit_count >= 0))` |

#### Indexes
| Index Name | Definition |
|---|---|
| `course_subjects_pkey` | `CREATE UNIQUE INDEX course_subjects_pkey ON public.course_subjects USING btree (id)` |
| `course_subjects_semester_idx` | `CREATE INDEX course_subjects_semester_idx ON public.course_subjects USING btree (semester_id)` |
| `course_subjects_unique` | `CREATE UNIQUE INDEX course_subjects_unique ON public.course_subjects USING btree (institution_course_offering_id, semester_id, subject_code)` |

#### Triggers
| Trigger Name | Timing | Manipulation | Statement |
|---|---|---|---|
| `set_updated_at` | BEFORE | UPDATE | `EXECUTE FUNCTION set_updated_at()` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `public_read_active_subjects` | `{anon,authenticated}` | SELECT | `(is_active AND (EXISTS ( SELECT 1
   FROM institution_course_offerings o
  WHERE ((o.id = course_subjects.institution_course_offering_id) AND o.is_active))))` | `` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `anon` | SELECT |
| `authenticated` | SELECT |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `examination_categories`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `examination_scheme_id` | `uuid` | `uuid` | NO | `` |
| `category_code` | `USER-DEFINED` | `examination_category_code` | NO | `` |
| `display_name` | `text` | `text` | NO | `` |
| `description` | `text` | `text` | YES | `` |
| `is_active` | `boolean` | `bool` | NO | `true` |
| `display_order` | `smallint` | `int2` | NO | `1` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_17892_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_17892_2_not_null` | CHECK | `` | `` |  | `examination_scheme_id IS NOT NULL` |
| `2200_17892_3_not_null` | CHECK | `` | `` |  | `category_code IS NOT NULL` |
| `2200_17892_4_not_null` | CHECK | `` | `` |  | `display_name IS NOT NULL` |
| `2200_17892_6_not_null` | CHECK | `` | `` |  | `is_active IS NOT NULL` |
| `2200_17892_7_not_null` | CHECK | `` | `` |  | `display_order IS NOT NULL` |
| `2200_17892_8_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `examination_categories_examination_scheme_id_fkey` | FOREIGN KEY | `examination_scheme_id` | `examination_schemes.id` | RESTRICT | `` |
| `examination_categories_label` | CHECK | `` | `` |  | `(((category_code = 'semester_exam'::examination_category_code) AND (display_name = 'Semester Exam'::text)) OR ((category_code = 'internal_exams'::examination_category_code) AND (display_name = 'Internal Exams'::text)))` |
| `examination_categories_order_positive` | CHECK | `` | `` |  | `(display_order > 0)` |
| `examination_categories_pkey` | PRIMARY KEY | `id` | `` |  | `` |
| `examination_categories_unique` | UNIQUE | `examination_scheme_id` | `` |  | `` |
| `examination_categories_unique` | UNIQUE | `category_code` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `examination_categories_pkey` | `CREATE UNIQUE INDEX examination_categories_pkey ON public.examination_categories USING btree (id)` |
| `examination_categories_scheme_idx` | `CREATE INDEX examination_categories_scheme_idx ON public.examination_categories USING btree (examination_scheme_id)` |
| `examination_categories_unique` | `CREATE UNIQUE INDEX examination_categories_unique ON public.examination_categories USING btree (examination_scheme_id, category_code)` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `public_read_exam_categories` | `{anon,authenticated}` | SELECT | `(is_active AND (EXISTS ( SELECT 1
   FROM examination_schemes s
  WHERE ((s.id = examination_categories.examination_scheme_id) AND s.is_active))))` | `` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `anon` | SELECT |
| `authenticated` | SELECT |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `examination_schemes`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `authority_institution_id` | `uuid` | `uuid` | NO | `` |
| `academic_scheme_id` | `uuid` | `uuid` | NO | `` |
| `name` | `text` | `text` | NO | `` |
| `code` | `text` | `text` | NO | `` |
| `is_active` | `boolean` | `bool` | NO | `true` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_17870_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_17870_2_not_null` | CHECK | `` | `` |  | `authority_institution_id IS NOT NULL` |
| `2200_17870_3_not_null` | CHECK | `` | `` |  | `academic_scheme_id IS NOT NULL` |
| `2200_17870_4_not_null` | CHECK | `` | `` |  | `name IS NOT NULL` |
| `2200_17870_5_not_null` | CHECK | `` | `` |  | `code IS NOT NULL` |
| `2200_17870_6_not_null` | CHECK | `` | `` |  | `is_active IS NOT NULL` |
| `2200_17870_7_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `examination_schemes_academic_scheme_id_fkey` | FOREIGN KEY | `academic_scheme_id` | `academic_schemes.id` | RESTRICT | `` |
| `examination_schemes_authority_institution_id_fkey` | FOREIGN KEY | `authority_institution_id` | `institutions.id` | RESTRICT | `` |
| `examination_schemes_pkey` | PRIMARY KEY | `id` | `` |  | `` |
| `examination_schemes_unique` | UNIQUE | `authority_institution_id` | `` |  | `` |
| `examination_schemes_unique` | UNIQUE | `academic_scheme_id` | `` |  | `` |
| `examination_schemes_unique` | UNIQUE | `code` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `examination_schemes_pkey` | `CREATE UNIQUE INDEX examination_schemes_pkey ON public.examination_schemes USING btree (id)` |
| `examination_schemes_scheme_idx` | `CREATE INDEX examination_schemes_scheme_idx ON public.examination_schemes USING btree (academic_scheme_id)` |
| `examination_schemes_unique` | `CREATE UNIQUE INDEX examination_schemes_unique ON public.examination_schemes USING btree (authority_institution_id, academic_scheme_id, code)` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `public_read_active_exam_schemes` | `{anon,authenticated}` | SELECT | `is_active` | `` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `anon` | SELECT |
| `authenticated` | SELECT |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `institution_course_offerings`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `institution_id` | `uuid` | `uuid` | NO | `` |
| `academic_program_id` | `uuid` | `uuid` | NO | `` |
| `awarding_institution_id` | `uuid` | `uuid` | NO | `` |
| `examination_authority_id` | `uuid` | `uuid` | NO | `` |
| `academic_scheme_id` | `uuid` | `uuid` | NO | `` |
| `role` | `USER-DEFINED` | `offering_role` | NO | `'teaching_institution'::offering_role` |
| `code` | `text` | `text` | NO | `` |
| `display_name` | `text` | `text` | YES | `` |
| `admission_year_start` | `integer` | `int4` | YES | `` |
| `admission_year_end` | `integer` | `int4` | YES | `` |
| `is_active` | `boolean` | `bool` | NO | `true` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_17782_12_not_null` | CHECK | `` | `` |  | `is_active IS NOT NULL` |
| `2200_17782_13_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `2200_17782_14_not_null` | CHECK | `` | `` |  | `updated_at IS NOT NULL` |
| `2200_17782_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_17782_2_not_null` | CHECK | `` | `` |  | `institution_id IS NOT NULL` |
| `2200_17782_3_not_null` | CHECK | `` | `` |  | `academic_program_id IS NOT NULL` |
| `2200_17782_4_not_null` | CHECK | `` | `` |  | `awarding_institution_id IS NOT NULL` |
| `2200_17782_5_not_null` | CHECK | `` | `` |  | `examination_authority_id IS NOT NULL` |
| `2200_17782_6_not_null` | CHECK | `` | `` |  | `academic_scheme_id IS NOT NULL` |
| `2200_17782_7_not_null` | CHECK | `` | `` |  | `role IS NOT NULL` |
| `2200_17782_8_not_null` | CHECK | `` | `` |  | `code IS NOT NULL` |
| `institution_course_offerings_academic_program_id_fkey` | FOREIGN KEY | `academic_program_id` | `academic_programs.id` | RESTRICT | `` |
| `institution_course_offerings_academic_scheme_id_fkey` | FOREIGN KEY | `academic_scheme_id` | `academic_schemes.id` | RESTRICT | `` |
| `institution_course_offerings_awarding_institution_id_fkey` | FOREIGN KEY | `awarding_institution_id` | `institutions.id` | RESTRICT | `` |
| `institution_course_offerings_examination_authority_id_fkey` | FOREIGN KEY | `examination_authority_id` | `institutions.id` | RESTRICT | `` |
| `institution_course_offerings_institution_id_fkey` | FOREIGN KEY | `institution_id` | `institutions.id` | RESTRICT | `` |
| `institution_course_offerings_pkey` | PRIMARY KEY | `id` | `` |  | `` |
| `offering_code_format` | CHECK | `` | `` |  | `((code = lower(code)) AND (code ~ '^[a-z0-9][a-z0-9_-]*$'::text))` |
| `offering_unique` | UNIQUE | `code` | `` |  | `` |
| `offering_unique` | UNIQUE | `institution_id` | `` |  | `` |
| `offering_unique` | UNIQUE | `academic_program_id` | `` |  | `` |
| `offering_unique` | UNIQUE | `academic_scheme_id` | `` |  | `` |
| `offering_years` | CHECK | `` | `` |  | `((admission_year_end IS NULL) OR (admission_year_start IS NULL) OR (admission_year_end >= admission_year_start))` |

#### Indexes
| Index Name | Definition |
|---|---|
| `institution_course_offerings_active_idx` | `CREATE INDEX institution_course_offerings_active_idx ON public.institution_course_offerings USING btree (institution_id, is_active)` |
| `institution_course_offerings_authority_idx` | `CREATE INDEX institution_course_offerings_authority_idx ON public.institution_course_offerings USING btree (examination_authority_id)` |
| `institution_course_offerings_pkey` | `CREATE UNIQUE INDEX institution_course_offerings_pkey ON public.institution_course_offerings USING btree (id)` |
| `institution_course_offerings_program_idx` | `CREATE INDEX institution_course_offerings_program_idx ON public.institution_course_offerings USING btree (academic_program_id)` |
| `offering_unique` | `CREATE UNIQUE INDEX offering_unique ON public.institution_course_offerings USING btree (institution_id, academic_program_id, academic_scheme_id, code)` |
| `offerings_academic_scheme_idx` | `CREATE INDEX offerings_academic_scheme_idx ON public.institution_course_offerings USING btree (academic_scheme_id)` |
| `offerings_awarding_institution_idx` | `CREATE INDEX offerings_awarding_institution_idx ON public.institution_course_offerings USING btree (awarding_institution_id)` |

#### Triggers
| Trigger Name | Timing | Manipulation | Statement |
|---|---|---|---|
| `set_updated_at` | BEFORE | UPDATE | `EXECUTE FUNCTION set_updated_at()` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `public_read_active_offerings` | `{anon,authenticated}` | SELECT | `(is_active AND (EXISTS ( SELECT 1
   FROM institutions i
  WHERE ((i.id = institution_course_offerings.institution_id) AND i.is_active))))` | `` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `anon` | SELECT |
| `authenticated` | SELECT |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `institution_relationships`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `parent_institution_id` | `uuid` | `uuid` | NO | `` |
| `child_institution_id` | `uuid` | `uuid` | NO | `` |
| `relationship_type` | `USER-DEFINED` | `institution_relationship_type` | NO | `` |
| `valid_from` | `date` | `date` | YES | `` |
| `valid_until` | `date` | `date` | YES | `` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_17726_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_17726_2_not_null` | CHECK | `` | `` |  | `parent_institution_id IS NOT NULL` |
| `2200_17726_3_not_null` | CHECK | `` | `` |  | `child_institution_id IS NOT NULL` |
| `2200_17726_4_not_null` | CHECK | `` | `` |  | `relationship_type IS NOT NULL` |
| `2200_17726_7_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `institution_relationships_child_institution_id_fkey` | FOREIGN KEY | `child_institution_id` | `institutions.id` | RESTRICT | `` |
| `institution_relationships_dates` | CHECK | `` | `` |  | `((valid_until IS NULL) OR (valid_from IS NULL) OR (valid_until >= valid_from))` |
| `institution_relationships_no_self` | CHECK | `` | `` |  | `(parent_institution_id <> child_institution_id)` |
| `institution_relationships_parent_institution_id_fkey` | FOREIGN KEY | `parent_institution_id` | `institutions.id` | RESTRICT | `` |
| `institution_relationships_pkey` | PRIMARY KEY | `id` | `` |  | `` |
| `institution_relationships_unique` | UNIQUE | `relationship_type` | `` |  | `` |
| `institution_relationships_unique` | UNIQUE | `child_institution_id` | `` |  | `` |
| `institution_relationships_unique` | UNIQUE | `parent_institution_id` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `institution_relationships_child_idx` | `CREATE INDEX institution_relationships_child_idx ON public.institution_relationships USING btree (child_institution_id)` |
| `institution_relationships_pkey` | `CREATE UNIQUE INDEX institution_relationships_pkey ON public.institution_relationships USING btree (id)` |
| `institution_relationships_unique` | `CREATE UNIQUE INDEX institution_relationships_unique ON public.institution_relationships USING btree (parent_institution_id, child_institution_id, relationship_type)` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `public_read_institution_relationships` | `{anon,authenticated}` | SELECT | `((EXISTS ( SELECT 1
   FROM institutions i
  WHERE ((i.id = institution_relationships.parent_institution_id) AND i.is_active))) AND (EXISTS ( SELECT 1
   FROM institutions i
  WHERE ((i.id = institution_relationships.child_institution_id) AND i.is_active))))` | `` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `anon` | SELECT |
| `authenticated` | SELECT |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `institutions`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `code` | `text` | `text` | NO | `` |
| `name` | `text` | `text` | NO | `` |
| `institution_type` | `USER-DEFINED` | `institution_type` | NO | `` |
| `short_name` | `text` | `text` | YES | `` |
| `logo_url` | `text` | `text` | YES | `` |
| `website_url` | `text` | `text` | YES | `` |
| `address` | `text` | `text` | YES | `` |
| `district` | `text` | `text` | YES | `` |
| `state` | `text` | `text` | NO | `'Chhattisgarh'::text` |
| `country_code` | `character` | `bpchar` | NO | `'IN'::bpchar` |
| `is_active` | `boolean` | `bool` | NO | `true` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_17709_10_not_null` | CHECK | `` | `` |  | `state IS NOT NULL` |
| `2200_17709_11_not_null` | CHECK | `` | `` |  | `country_code IS NOT NULL` |
| `2200_17709_12_not_null` | CHECK | `` | `` |  | `is_active IS NOT NULL` |
| `2200_17709_13_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `2200_17709_14_not_null` | CHECK | `` | `` |  | `updated_at IS NOT NULL` |
| `2200_17709_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_17709_2_not_null` | CHECK | `` | `` |  | `code IS NOT NULL` |
| `2200_17709_3_not_null` | CHECK | `` | `` |  | `name IS NOT NULL` |
| `2200_17709_4_not_null` | CHECK | `` | `` |  | `institution_type IS NOT NULL` |
| `institutions_code_format` | CHECK | `` | `` |  | `((code = lower(code)) AND (code ~ '^[a-z0-9][a-z0-9_-]*$'::text))` |
| `institutions_code_key` | UNIQUE | `code` | `` |  | `` |
| `institutions_name_nonempty` | CHECK | `` | `` |  | `(length(TRIM(BOTH FROM name)) > 0)` |
| `institutions_pkey` | PRIMARY KEY | `id` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `institutions_code_key` | `CREATE UNIQUE INDEX institutions_code_key ON public.institutions USING btree (code)` |
| `institutions_pkey` | `CREATE UNIQUE INDEX institutions_pkey ON public.institutions USING btree (id)` |

#### Triggers
| Trigger Name | Timing | Manipulation | Statement |
|---|---|---|---|
| `set_updated_at` | BEFORE | UPDATE | `EXECUTE FUNCTION set_updated_at()` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `public_read_active_institutions` | `{anon,authenticated}` | SELECT | `is_active` | `` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `anon` | SELECT |
| `authenticated` | SELECT |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `paper_institution_visibility`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `paper_id` | `uuid` | `uuid` | NO | `` |
| `institution_id` | `uuid` | `uuid` | NO | `` |
| `source` | `USER-DEFINED` | `visibility_source` | NO | `` |
| `decision` | `USER-DEFINED` | `visibility_decision` | NO | `` |
| `reason` | `text` | `text` | YES | `` |
| `created_by` | `uuid` | `uuid` | YES | `` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_18013_1_not_null` | CHECK | `` | `` |  | `paper_id IS NOT NULL` |
| `2200_18013_2_not_null` | CHECK | `` | `` |  | `institution_id IS NOT NULL` |
| `2200_18013_3_not_null` | CHECK | `` | `` |  | `source IS NOT NULL` |
| `2200_18013_4_not_null` | CHECK | `` | `` |  | `decision IS NOT NULL` |
| `2200_18013_7_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `2200_18013_8_not_null` | CHECK | `` | `` |  | `updated_at IS NOT NULL` |
| `paper_institution_visibility_created_by_fkey` | FOREIGN KEY | `created_by` | `` | SET NULL | `` |
| `paper_institution_visibility_institution_id_fkey` | FOREIGN KEY | `institution_id` | `institutions.id` | CASCADE | `` |
| `paper_institution_visibility_paper_id_fkey` | FOREIGN KEY | `paper_id` | `papers.id` | CASCADE | `` |
| `paper_institution_visibility_pkey` | PRIMARY KEY | `institution_id` | `` |  | `` |
| `paper_institution_visibility_pkey` | PRIMARY KEY | `source` | `` |  | `` |
| `paper_institution_visibility_pkey` | PRIMARY KEY | `paper_id` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `paper_institution_visibility_pkey` | `CREATE UNIQUE INDEX paper_institution_visibility_pkey ON public.paper_institution_visibility USING btree (paper_id, institution_id, source)` |
| `paper_visibility_created_by_idx` | `CREATE INDEX paper_visibility_created_by_idx ON public.paper_institution_visibility USING btree (created_by)` |
| `paper_visibility_institution_idx` | `CREATE INDEX paper_visibility_institution_idx ON public.paper_institution_visibility USING btree (institution_id, decision)` |

#### Triggers
| Trigger Name | Timing | Manipulation | Statement |
|---|---|---|---|
| `set_updated_at` | BEFORE | UPDATE | `EXECUTE FUNCTION set_updated_at()` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `paper_intelligence`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `paper_id` | `uuid` | `uuid` | NO | `` |
| `status` | `USER-DEFINED` | `paper_processing_status` | NO | `'pending'::paper_processing_status` |
| `extracted_text` | `text` | `text` | YES | `` |
| `summary` | `jsonb` | `jsonb` | YES | `` |
| `syllabus_weightage` | `jsonb` | `jsonb` | YES | `` |
| `topic_frequency` | `jsonb` | `jsonb` | YES | `` |
| `model_provider` | `text` | `text` | YES | `` |
| `model_name` | `text` | `text` | YES | `` |
| `prompt_version` | `text` | `text` | YES | `` |
| `error_message` | `text` | `text` | YES | `` |
| `processed_at` | `timestamp with time zone` | `timestamptz` | YES | `` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_18105_13_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `2200_18105_14_not_null` | CHECK | `` | `` |  | `updated_at IS NOT NULL` |
| `2200_18105_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_18105_2_not_null` | CHECK | `` | `` |  | `paper_id IS NOT NULL` |
| `2200_18105_3_not_null` | CHECK | `` | `` |  | `status IS NOT NULL` |
| `paper_intelligence_paper_id_fkey` | FOREIGN KEY | `paper_id` | `papers.id` | CASCADE | `` |
| `paper_intelligence_paper_id_key` | UNIQUE | `paper_id` | `` |  | `` |
| `paper_intelligence_pkey` | PRIMARY KEY | `id` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `paper_intelligence_paper_id_key` | `CREATE UNIQUE INDEX paper_intelligence_paper_id_key ON public.paper_intelligence USING btree (paper_id)` |
| `paper_intelligence_pkey` | `CREATE UNIQUE INDEX paper_intelligence_pkey ON public.paper_intelligence USING btree (id)` |

#### Triggers
| Trigger Name | Timing | Manipulation | Statement |
|---|---|---|---|
| `set_updated_at` | BEFORE | UPDATE | `EXECUTE FUNCTION set_updated_at()` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `paper_processing_jobs`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `paper_id` | `uuid` | `uuid` | NO | `` |
| `status` | `USER-DEFINED` | `paper_processing_status` | NO | `'pending'::paper_processing_status` |
| `attempt_count` | `smallint` | `int2` | NO | `0` |
| `scheduled_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |
| `started_at` | `timestamp with time zone` | `timestamptz` | YES | `` |
| `finished_at` | `timestamp with time zone` | `timestamptz` | YES | `` |
| `error_message` | `text` | `text` | YES | `` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_18142_10_not_null` | CHECK | `` | `` |  | `updated_at IS NOT NULL` |
| `2200_18142_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_18142_2_not_null` | CHECK | `` | `` |  | `paper_id IS NOT NULL` |
| `2200_18142_3_not_null` | CHECK | `` | `` |  | `status IS NOT NULL` |
| `2200_18142_4_not_null` | CHECK | `` | `` |  | `attempt_count IS NOT NULL` |
| `2200_18142_5_not_null` | CHECK | `` | `` |  | `scheduled_at IS NOT NULL` |
| `2200_18142_9_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `paper_processing_attempt_nonnegative` | CHECK | `` | `` |  | `(attempt_count >= 0)` |
| `paper_processing_jobs_paper_id_fkey` | FOREIGN KEY | `paper_id` | `papers.id` | CASCADE | `` |
| `paper_processing_jobs_pkey` | PRIMARY KEY | `id` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `paper_processing_jobs_paper_idx` | `CREATE INDEX paper_processing_jobs_paper_idx ON public.paper_processing_jobs USING btree (paper_id)` |
| `paper_processing_jobs_pkey` | `CREATE UNIQUE INDEX paper_processing_jobs_pkey ON public.paper_processing_jobs USING btree (id)` |
| `paper_processing_jobs_status_schedule_idx` | `CREATE INDEX paper_processing_jobs_status_schedule_idx ON public.paper_processing_jobs USING btree (status, scheduled_at)` |

#### Triggers
| Trigger Name | Timing | Manipulation | Statement |
|---|---|---|---|
| `set_updated_at` | BEFORE | UPDATE | `EXECUTE FUNCTION set_updated_at()` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `paper_questions`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `paper_intelligence_id` | `uuid` | `uuid` | NO | `` |
| `question_number` | `text` | `text` | YES | `` |
| `question_text` | `text` | `text` | NO | `` |
| `normalized_text` | `text` | `text` | YES | `` |
| `marks` | `numeric` | `numeric` | YES | `` |
| `section_label` | `text` | `text` | YES | `` |
| `unit_reference` | `text` | `text` | YES | `` |
| `topic_tags` | `ARRAY` | `_text` | NO | `'{}'::text[]` |
| `display_order` | `integer` | `int4` | NO | `1` |
| `metadata` | `jsonb` | `jsonb` | NO | `'{}'::jsonb` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_18123_10_not_null` | CHECK | `` | `` |  | `display_order IS NOT NULL` |
| `2200_18123_11_not_null` | CHECK | `` | `` |  | `metadata IS NOT NULL` |
| `2200_18123_12_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `2200_18123_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_18123_2_not_null` | CHECK | `` | `` |  | `paper_intelligence_id IS NOT NULL` |
| `2200_18123_4_not_null` | CHECK | `` | `` |  | `question_text IS NOT NULL` |
| `2200_18123_9_not_null` | CHECK | `` | `` |  | `topic_tags IS NOT NULL` |
| `paper_questions_marks_nonnegative` | CHECK | `` | `` |  | `((marks IS NULL) OR (marks >= (0)::numeric))` |
| `paper_questions_order_positive` | CHECK | `` | `` |  | `(display_order > 0)` |
| `paper_questions_paper_intelligence_id_fkey` | FOREIGN KEY | `paper_intelligence_id` | `paper_intelligence.id` | CASCADE | `` |
| `paper_questions_pkey` | PRIMARY KEY | `id` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `paper_questions_intelligence_order_idx` | `CREATE INDEX paper_questions_intelligence_order_idx ON public.paper_questions USING btree (paper_intelligence_id, display_order)` |
| `paper_questions_pkey` | `CREATE UNIQUE INDEX paper_questions_pkey ON public.paper_questions USING btree (id)` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `paper_student_categories`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `paper_id` | `uuid` | `uuid` | NO | `` |
| `student_category` | `USER-DEFINED` | `student_category_code` | NO | `` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_18002_1_not_null` | CHECK | `` | `` |  | `paper_id IS NOT NULL` |
| `2200_18002_2_not_null` | CHECK | `` | `` |  | `student_category IS NOT NULL` |
| `2200_18002_3_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `paper_student_categories_paper_id_fkey` | FOREIGN KEY | `paper_id` | `papers.id` | CASCADE | `` |
| `paper_student_categories_pkey` | PRIMARY KEY | `paper_id` | `` |  | `` |
| `paper_student_categories_pkey` | PRIMARY KEY | `student_category` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `paper_student_categories_pkey` | `CREATE UNIQUE INDEX paper_student_categories_pkey ON public.paper_student_categories USING btree (paper_id, student_category)` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `papers`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `examination_scheme_id` | `uuid` | `uuid` | NO | `` |
| `examination_category_id` | `uuid` | `uuid` | NO | `` |
| `assessment_type_id` | `uuid` | `uuid` | YES | `` |
| `examination_authority_id` | `uuid` | `uuid` | NO | `` |
| `academic_program_id` | `uuid` | `uuid` | NO | `` |
| `academic_scheme_id` | `uuid` | `uuid` | NO | `` |
| `semester_id` | `uuid` | `uuid` | NO | `` |
| `course_subject_id` | `uuid` | `uuid` | NO | `` |
| `examination_session` | `text` | `text` | NO | `` |
| `examination_year` | `smallint` | `int2` | YES | `` |
| `title` | `text` | `text` | YES | `` |
| `storage_bucket` | `text` | `text` | NO | `'papers'::text` |
| `storage_path` | `text` | `text` | NO | `` |
| `original_filename` | `text` | `text` | YES | `` |
| `mime_type` | `text` | `text` | NO | `'application/pdf'::text` |
| `file_size_bytes` | `bigint` | `int8` | YES | `` |
| `checksum_sha256` | `text` | `text` | YES | `` |
| `page_count` | `smallint` | `int2` | YES | `` |
| `download_count` | `bigint` | `int8` | NO | `0` |
| `is_published` | `boolean` | `bool` | NO | `false` |
| `published_at` | `timestamp with time zone` | `timestamptz` | YES | `` |
| `metadata` | `jsonb` | `jsonb` | NO | `'{}'::jsonb` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_17938_10_not_null` | CHECK | `` | `` |  | `examination_session IS NOT NULL` |
| `2200_17938_13_not_null` | CHECK | `` | `` |  | `storage_bucket IS NOT NULL` |
| `2200_17938_14_not_null` | CHECK | `` | `` |  | `storage_path IS NOT NULL` |
| `2200_17938_16_not_null` | CHECK | `` | `` |  | `mime_type IS NOT NULL` |
| `2200_17938_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_17938_20_not_null` | CHECK | `` | `` |  | `download_count IS NOT NULL` |
| `2200_17938_21_not_null` | CHECK | `` | `` |  | `is_published IS NOT NULL` |
| `2200_17938_23_not_null` | CHECK | `` | `` |  | `metadata IS NOT NULL` |
| `2200_17938_24_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `2200_17938_25_not_null` | CHECK | `` | `` |  | `updated_at IS NOT NULL` |
| `2200_17938_2_not_null` | CHECK | `` | `` |  | `examination_scheme_id IS NOT NULL` |
| `2200_17938_3_not_null` | CHECK | `` | `` |  | `examination_category_id IS NOT NULL` |
| `2200_17938_5_not_null` | CHECK | `` | `` |  | `examination_authority_id IS NOT NULL` |
| `2200_17938_6_not_null` | CHECK | `` | `` |  | `academic_program_id IS NOT NULL` |
| `2200_17938_7_not_null` | CHECK | `` | `` |  | `academic_scheme_id IS NOT NULL` |
| `2200_17938_8_not_null` | CHECK | `` | `` |  | `semester_id IS NOT NULL` |
| `2200_17938_9_not_null` | CHECK | `` | `` |  | `course_subject_id IS NOT NULL` |
| `papers_academic_program_id_fkey` | FOREIGN KEY | `academic_program_id` | `academic_programs.id` | RESTRICT | `` |
| `papers_academic_scheme_id_fkey` | FOREIGN KEY | `academic_scheme_id` | `academic_schemes.id` | RESTRICT | `` |
| `papers_assessment_type_id_fkey` | FOREIGN KEY | `assessment_type_id` | `assessment_types.id` | RESTRICT | `` |
| `papers_checksum_format` | CHECK | `` | `` |  | `((checksum_sha256 IS NULL) OR (checksum_sha256 ~ '^[a-f0-9]{64}$'::text))` |
| `papers_course_subject_id_fkey` | FOREIGN KEY | `course_subject_id` | `course_subjects.id` | RESTRICT | `` |
| `papers_download_count_nonnegative` | CHECK | `` | `` |  | `(download_count >= 0)` |
| `papers_examination_authority_id_fkey` | FOREIGN KEY | `examination_authority_id` | `institutions.id` | RESTRICT | `` |
| `papers_examination_category_id_fkey` | FOREIGN KEY | `examination_category_id` | `examination_categories.id` | RESTRICT | `` |
| `papers_examination_scheme_id_fkey` | FOREIGN KEY | `examination_scheme_id` | `examination_schemes.id` | RESTRICT | `` |
| `papers_file_size_nonnegative` | CHECK | `` | `` |  | `((file_size_bytes IS NULL) OR (file_size_bytes >= 0))` |
| `papers_page_count_positive` | CHECK | `` | `` |  | `((page_count IS NULL) OR (page_count > 0))` |
| `papers_pdf_mime` | CHECK | `` | `` |  | `(mime_type = 'application/pdf'::text)` |
| `papers_pkey` | PRIMARY KEY | `id` | `` |  | `` |
| `papers_publication_timestamp` | CHECK | `` | `` |  | `((NOT is_published) OR (published_at IS NOT NULL))` |
| `papers_semester_id_fkey` | FOREIGN KEY | `semester_id` | `semesters.id` | RESTRICT | `` |
| `papers_storage_unique` | UNIQUE | `storage_path` | `` |  | `` |
| `papers_storage_unique` | UNIQUE | `storage_bucket` | `` |  | `` |
| `papers_year_range` | CHECK | `` | `` |  | `((examination_year IS NULL) OR ((examination_year >= 1900) AND (examination_year <= 2200)))` |

#### Indexes
| Index Name | Definition |
|---|---|
| `papers_academic_scheme_idx` | `CREATE INDEX papers_academic_scheme_idx ON public.papers USING btree (academic_scheme_id)` |
| `papers_assessment_type_idx` | `CREATE INDEX papers_assessment_type_idx ON public.papers USING btree (assessment_type_id)` |
| `papers_authority_year_idx` | `CREATE INDEX papers_authority_year_idx ON public.papers USING btree (examination_authority_id, examination_year DESC)` |
| `papers_category_subject_session_idx` | `CREATE INDEX papers_category_subject_session_idx ON public.papers USING btree (examination_category_id, course_subject_id, examination_session)` |
| `papers_pkey` | `CREATE UNIQUE INDEX papers_pkey ON public.papers USING btree (id)` |
| `papers_program_idx` | `CREATE INDEX papers_program_idx ON public.papers USING btree (academic_program_id)` |
| `papers_published_idx` | `CREATE INDEX papers_published_idx ON public.papers USING btree (created_at DESC) WHERE is_published` |
| `papers_scheme_idx` | `CREATE INDEX papers_scheme_idx ON public.papers USING btree (examination_scheme_id)` |
| `papers_semester_idx` | `CREATE INDEX papers_semester_idx ON public.papers USING btree (semester_id)` |
| `papers_storage_unique` | `CREATE UNIQUE INDEX papers_storage_unique ON public.papers USING btree (storage_bucket, storage_path)` |
| `papers_subject_idx` | `CREATE INDEX papers_subject_idx ON public.papers USING btree (course_subject_id)` |

#### Triggers
| Trigger Name | Timing | Manipulation | Statement |
|---|---|---|---|
| `set_updated_at` | BEFORE | UPDATE | `EXECUTE FUNCTION set_updated_at()` |
| `validate_paper_academic_consistency` | BEFORE | UPDATE | `EXECUTE FUNCTION validate_paper_academic_consistency()` |
| `validate_paper_academic_consistency` | BEFORE | INSERT | `EXECUTE FUNCTION validate_paper_academic_consistency()` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `profiles`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `` |
| `display_name` | `text` | `text` | YES | `` |
| `avatar_url` | `text` | `text` | YES | `` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_18037_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_18037_4_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `2200_18037_5_not_null` | CHECK | `` | `` |  | `updated_at IS NOT NULL` |
| `profiles_id_fkey` | FOREIGN KEY | `id` | `` | CASCADE | `` |
| `profiles_pkey` | PRIMARY KEY | `id` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `profiles_pkey` | `CREATE UNIQUE INDEX profiles_pkey ON public.profiles USING btree (id)` |

#### Triggers
| Trigger Name | Timing | Manipulation | Statement |
|---|---|---|---|
| `set_updated_at` | BEFORE | UPDATE | `EXECUTE FUNCTION set_updated_at()` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `users_insert_own_profile` | `{authenticated}` | INSERT | `` | `(id = ( SELECT auth.uid() AS uid))` |
| `users_read_own_profile` | `{authenticated}` | SELECT | `(id = ( SELECT auth.uid() AS uid))` | `` |
| `users_update_own_profile` | `{authenticated}` | UPDATE | `(id = ( SELECT auth.uid() AS uid))` | `(id = ( SELECT auth.uid() AS uid))` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `authenticated` | INSERT, SELECT, UPDATE |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### `semesters`

#### Columns
| Column | Type | UDT | Nullable | Default |
|---|---|---|---|---|
| `id` | `uuid` | `uuid` | NO | `gen_random_uuid()` |
| `academic_scheme_id` | `uuid` | `uuid` | NO | `` |
| `semester_number` | `smallint` | `int2` | NO | `` |
| `name` | `text` | `text` | NO | `` |
| `display_order` | `smallint` | `int2` | NO | `` |
| `created_at` | `timestamp with time zone` | `timestamptz` | NO | `now()` |

#### Constraints
| Constraint Name | Type | Column | Foreign Table.Column | On Delete | Check Clause |
|---|---|---|---|---|---|
| `2200_17823_1_not_null` | CHECK | `` | `` |  | `id IS NOT NULL` |
| `2200_17823_2_not_null` | CHECK | `` | `` |  | `academic_scheme_id IS NOT NULL` |
| `2200_17823_3_not_null` | CHECK | `` | `` |  | `semester_number IS NOT NULL` |
| `2200_17823_4_not_null` | CHECK | `` | `` |  | `name IS NOT NULL` |
| `2200_17823_5_not_null` | CHECK | `` | `` |  | `display_order IS NOT NULL` |
| `2200_17823_6_not_null` | CHECK | `` | `` |  | `created_at IS NOT NULL` |
| `semesters_academic_scheme_id_fkey` | FOREIGN KEY | `academic_scheme_id` | `academic_schemes.id` | RESTRICT | `` |
| `semesters_number_positive` | CHECK | `` | `` |  | `(semester_number > 0)` |
| `semesters_order_positive` | CHECK | `` | `` |  | `(display_order > 0)` |
| `semesters_pkey` | PRIMARY KEY | `id` | `` |  | `` |
| `semesters_scheme_number_unique` | UNIQUE | `academic_scheme_id` | `` |  | `` |
| `semesters_scheme_number_unique` | UNIQUE | `semester_number` | `` |  | `` |
| `semesters_scheme_order_unique` | UNIQUE | `display_order` | `` |  | `` |
| `semesters_scheme_order_unique` | UNIQUE | `academic_scheme_id` | `` |  | `` |

#### Indexes
| Index Name | Definition |
|---|---|
| `semesters_pkey` | `CREATE UNIQUE INDEX semesters_pkey ON public.semesters USING btree (id)` |
| `semesters_scheme_idx` | `CREATE INDEX semesters_scheme_idx ON public.semesters USING btree (academic_scheme_id)` |
| `semesters_scheme_number_unique` | `CREATE UNIQUE INDEX semesters_scheme_number_unique ON public.semesters USING btree (academic_scheme_id, semester_number)` |
| `semesters_scheme_order_unique` | `CREATE UNIQUE INDEX semesters_scheme_order_unique ON public.semesters USING btree (academic_scheme_id, display_order)` |

#### Row Level Security Policies
| Policy Name | Roles | Command | Using (Qual) | With Check |
|---|---|---|---|---|
| `public_read_semesters` | `{anon,authenticated}` | SELECT | `true` | `` |

#### Table Privileges
| Grantee | Privileges |
|---|---|
| `anon` | SELECT |
| `authenticated` | SELECT |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

---

## Enums

| Enum Name | Allowed Values |
|---|---|
| `examination_category_code` | '{', 's', 'e', 'm', 'e', 's', 't', 'e', 'r', '_', 'e', 'x', 'a', 'm', ',', 'i', 'n', 't', 'e', 'r', 'n', 'a', 'l', '_', 'e', 'x', 'a', 'm', 's', '}' |
| `institution_relationship_type` | '{', 'a', 'f', 'f', 'i', 'l', 'i', 'a', 't', 'e', 'd', '_', 't', 'o', ',', 'c', 'o', 'n', 's', 't', 'i', 't', 'u', 'e', 'n', 't', '_', 'o', 'f', ',', 'p', 'a', 'r', 't', 'n', 'e', 'r', '_', 'o', 'f', '}' |
| `institution_type` | '{', 'u', 'n', 'i', 'v', 'e', 'r', 's', 'i', 't', 'y', ',', 'a', 'f', 'f', 'i', 'l', 'i', 'a', 't', 'e', 'd', '_', 'c', 'o', 'l', 'l', 'e', 'g', 'e', ',', 'a', 'u', 't', 'o', 'n', 'o', 'm', 'o', 'u', 's', '_', 'c', 'o', 'l', 'l', 'e', 'g', 'e', '}' |
| `offering_role` | '{', 'a', 'w', 'a', 'r', 'd', 'i', 'n', 'g', '_', 'a', 'u', 't', 'h', 'o', 'r', 'i', 't', 'y', ',', 't', 'e', 'a', 'c', 'h', 'i', 'n', 'g', '_', 'i', 'n', 's', 't', 'i', 't', 'u', 't', 'i', 'o', 'n', '}' |
| `paper_processing_status` | '{', 'p', 'e', 'n', 'd', 'i', 'n', 'g', ',', 'p', 'r', 'o', 'c', 'e', 's', 's', 'i', 'n', 'g', ',', 'c', 'o', 'm', 'p', 'l', 'e', 't', 'e', 'd', ',', 'f', 'a', 'i', 'l', 'e', 'd', '}' |
| `student_category_code` | '{', 'r', 'e', 'g', 'u', 'l', 'a', 'r', ',', 'p', 'r', 'i', 'v', 'a', 't', 'e', '}' |
| `visibility_decision` | '{', 'i', 'n', 'c', 'l', 'u', 'd', 'e', ',', 'e', 'x', 'c', 'l', 'u', 'd', 'e', '}' |
| `visibility_source` | '{', 'a', 'u', 't', 'o', 'm', 'a', 't', 'i', 'c', ',', 'm', 'a', 'n', 'u', 'a', 'l', '}' |

---

## Database Functions

| Function Name | Arguments | Return Type | Security Definer | Search Path Config | ACL / Grants |
|---|---|---|---|---|---|
| `is_paper_visible_to_institution` | `p_paper_id uuid, p_institution_id uuid, p_student_category student_category_code` | `boolean` | Yes | `['search_path=""']` | `{postgres=X/postgres,service_role=X/postgres}` |
| `set_updated_at` | `` | `trigger` | No | `['search_path=""']` | `{postgres=X/postgres,service_role=X/postgres}` |
| `validate_paper_academic_consistency` | `` | `trigger` | No | `['search_path=""']` | `{postgres=X/postgres,service_role=X/postgres}` |
