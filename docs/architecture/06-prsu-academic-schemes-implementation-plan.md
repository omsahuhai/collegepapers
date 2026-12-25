# PRSU academic scheme integration — implementation plan

**Status: In progress — Development deployed and verified on 25 December 2026. Founder testing pending.**

Research and planning checkpoint: 22 December 2026. The analysis is based on the recorded production release at `9148dfd`, the corresponding source and migrations, the project handover and the verified [PRSU academic scheme research](../prsu/README.md). Production and development must be re-audited before execution. Implementation is on the single feature branch `codex/prsu-academic-schemes`. The production gate remains Step 20.

## 1. Current system analysis

CollegePapers already models academic programmes, authority-owned academic schemes, semesters, shared scheme subjects, offering-local subjects and institutional adoptions by admission-batch range. The existing structure can support the expanded catalogue through targeted changes.

| Capability | Current support | Required change |
|---|---|---|
| Multiple academic programmes | Supported | Register additional verified programmes |
| Multiple schemes per programme | Supported in database | Improve student navigation and scheme identification |
| Admission batch ranges | Supported | Establish verified transition rules |
| NEP and CBCS classification | Partial | Store both as independent framework attributes |
| Four-year UG programmes | Structurally supported | Add verified semesters VII and VIII |
| PG semester programmes | Structurally supported | Add programme-specific curricula |
| Five-year integrated programmes | Structurally supported | Support ten-semester curricula |
| Annual Part I, II, III programmes | Partial | Introduce annual academic periods and examinations |
| PhD coursework | Partial | Introduce research coursework periods |
| Course categories such as AEC, GE and VAC | Partial | Standardize classification |
| Main and ATKT | Supported | Preserve existing behaviour |
| SEO across multiple schemes | Incomplete | Introduce scheme-aware URL resolution |
| Administrative source verification | Missing | Associate schemes with official regulations and syllabi |

## 2. Principal gaps

### 2.1 NEP and CBCS identification

Historical records indicate that BCA uses a scheme identified as `cbcs-2024`, while BCom uses `nep-2020`. The research establishes that NEP and CBCS can coexist in programme-specific curricula.

| Attribute | BCA | BCom |
|---|---|---|
| Academic programme | BCA | BCom |
| National policy | NEP 2020 | NEP 2020 |
| Academic mechanism | CBCS | CBCS |
| Curriculum framework | Chhattisgarh CCFUP | Chhattisgarh CCFUP |
| Governing ordinance | 210 | 210 |
| Governing regulation | 221 | 221 |
| Admission cohort | 2024 onward, as verified | 2024 onward, as verified |
| Curriculum | BCA-specific | BCom-specific |

Check existing records against actual approved syllabi before correcting their classification. See the [handover](../HANDOVER.md) and [UG research](../prsu/ug-nep-cbcs.md).

### 2.2 Multiple academic schemes in the student funnel

The database allows an institution to adopt multiple schemes for the same programme. The public catalogue currently combines subjects from those schemes and identifies semesters using a numerical value.

For example, BCA under CBCS 2022 and BCA under NEP 2024 may both have a Semester III subject with the same name or code. The current subject resolver can select the first matching subject, potentially exposing the wrong archive.

Resolve this architectural gap before expanding the catalogue.

Relevant source files include [catalogue.js](../../lib/data/catalogue.js), [SEO route resolution](../../lib/seo/shared.mjs) and the [academic offering page](../../app/institutions/[institution]/[offering]/page.js). Inspect the latest released source when beginning implementation because the original local checkout may be behind the remote release.

### 2.3 Semester-specific assumptions

Semester-specific assumptions exist throughout database relationships, student navigation, admin curriculum management, single and bulk uploads, download filenames, SEO metadata and sitemaps, bookmarks and sharing, and AI comparison groups.

Generalize this concept to an **academic period**.

## 3. Proposed academic architecture

```mermaid
flowchart TD
    A[University / Academic Authority] --> B[Academic Programme]
    B --> C[Academic Scheme Version]
    C --> D[Academic Period]
    D --> E[Subject or Course]
    E --> F[Question Paper]

    G[College Offering] --> H[Scheme Adoption and Batch Range]
    H --> C

    C --> I[Policy and Credit Framework]
    C --> J[Ordinances, Regulations and Syllabi]

    F --> K[Examination Type]
    F --> L[Examination Session]
    F --> M[Main or ATKT]
```

| Programme | Period type | Periods |
|---|---|---|
| NEP UG | Semester | I–VIII |
| PG CBCS | Semester | I–IV, or as prescribed |
| Integrated BCom–MCom | Semester | I–X |
| ITEP | Semester | I–VIII |
| Integrated MSc | Semester | I–X |
| Annual UG | Annual part | I–III |
| PhD | Research coursework | As prescribed |

Support doctoral coursework and applicable examination papers. Research supervision, thesis submission and degree administration are outside the feature.

## 4. Student experience

### One scheme

Keep the existing short funnel.

**University → College → BCA → Semester III → Subject → Papers**

Show applicable scheme context beside the programme heading where useful.

### Multiple schemes

Present scheme selection only when necessary to distinguish available curricula.

```text
Bachelor of Science

Select your academic scheme

┌───────────────────────────────┐
│ NEP 2020                      │
│ 2024 onward                   │
│ Semester system               │
└───────────────────────────────┘

┌───────────────────────────────┐
│ Annual Scheme                 │
│ Earlier admission batches    │
│ Part I, II and III            │
└───────────────────────────────┘
```

The December 22 release hides scheme labels on student pages. Keep that design for a single scheme, with a choice only for multiple curricula. The displayed admission-batch ranges must reflect verified applicability. Once selected, show the relevant semesters or annual parts.

### Final subject archive

Preserve the current subject archive design.

**Environmental Studies**

`NEP 2020 · Semester III · AEC-01`

| All exam types ▾ | All years ▾ |
|---|---|

**CIA 1**

- Environmental Studies CIA - 1 2025
- Environmental Studies CIA - 1 2026

**Semester Exam**

- Environmental Studies Semester Exam 2025
- **ATKT** Environmental Studies Semester Exam 2025

Papers load by default, filters remain optional, and scheme context comes from navigation.

## 5. Step-by-step implementation

Follow the steps in order. Verify the specified gate before advancing to another phase. If evidence requires expanding the feature scope, surface the concrete dependency and obtain a decision before implementing that expansion.

### Phase 1 — Audit and establish the baseline

#### Step 01 — Inventory the existing system

- [x] Record every existing programme, scheme, subject, academic period and institutional adoption.
- [x] Compare production and development database schemas.
- [x] Record all existing paper UUIDs, PDF checksums, publication states and academic relationships.
- [x] Record existing sitemap URLs and shared-link behaviour.
- [x] Establish the application test baseline.
- [x] Identify every code dependency on semester-specific behaviour.

The 24 December baseline is recorded in [Handover](../HANDOVER.md). Private evidence is stored in the ignored `.pipeline/prsu/` directory, including the per-environment inventory, dependency list, share paths, sitemap and baseline logs.

**Verification gate:** Complete baseline inventory and confirmed implementation starting point.

#### Step 02 — Prepare the verified PRSU scheme catalogue

- [x] Create a classification manifest for FYUGP under Ordinance 210 and Regulation 221, earlier NEP undergraduate schemes, PG CBCS, integrated commerce, ITEP, integrated MSc, legacy annual programmes, professional and vocational schemes, and doctoral coursework.
- [x] Record programme, applicable batch, academic authority, governing documents and evidence status for each entry.
- [x] Leave unresolved programme rules pending further research. Use the [source and conflict register](../prsu/sources-and-conflicts.md) to identify unverified items.

**Verified:** [Catalogue classification manifest](../prsu/catalogue-manifest.md) covers the scheme families and validates 29 source IDs. Unverified programme and college details are held for review.

### Phase 2 — Extend the database

#### Step 03 — Expand academic scheme metadata

- [x] Reuse the existing `academic_schemes` table.
- [x] Add structured support for the following attributes, preserving the existing scheme UUID and programme relationship as primary identity.

| Attribute | Example |
|---|---|
| Scheme display name | NEP 2020 |
| Policy framework | NEP 2020 |
| Credit mechanism | CBCS |
| Curriculum framework | Chhattisgarh CCFUP |
| Governing ordinance | 210 |
| Governing regulation | 221 |
| Effective batch | 2024 |
| Normal duration | 4 years |
| Maximum duration | 7 years |
| Source documents | Official PRSU notifications |
| Verification status | Verified |

Distinct programme-specific curricula may share the same framework display name.

#### Step 04 — Generalize academic periods

- [x] Extend existing semester records with a period type and stable period identifier.
- [x] Retain the existing table and foreign keys during the first release to preserve paper relationships and minimize migration complexity.

| Period type | Number | Display name | URL identifier |
|---|---:|---|---|
| Semester | 3 | Semester III | `3` |
| Annual part | 3 | Part III | `part-3` |
| Research coursework | 1 | Coursework | `coursework-1` |

#### Step 05 — Extend examination categories

The current database has two fixed categories, Semester Exam and Internal Exams.

- [x] Add Annual Exam and Coursework Exam where applicable.
- [x] Review database constraints, permissions and upload validation that assume every external examination is a semester examination.
- [x] Keep Main and ATKT as independent paper classifications.

#### Step 06 — Standardize course categories

- [x] Support verified categories including DSC (Discipline Specific Core), DSE (Discipline Specific Elective), GE (Generic Elective), AEC (Ability Enhancement Course), SEC (Skill Enhancement Course), VAC (Value Addition Course), and internship and research components.
- [x] Store credits where applicable. Leave credit values empty for marks-based curricula where appropriate.

**Phase 2 verification:** Five local migrations passed the disposable PostgreSQL checks for the new constraints, existing paper identity, historical visibility, internal isolation and Main/ATKT. See the [schema review](../database-v2/SCHEMA_REVIEW.md). Hosted migration remains gated by Steps 19–20.

### Phase 3 — Migrate the existing academic catalogue

#### Step 07 — Reconcile BCA and BCom

- [x] Compare current records with official PRSU syllabi.
- [x] Correct framework attributes where evidence confirms applicability.
- [x] Review existing admission-batch ranges.
- [x] Preserve existing scheme, semester, subject and paper UUIDs wherever possible.
- [x] Review semesters VII and VIII against approved programme-specific curricula.

#### Step 08 — Support historical scheme transitions

- [x] Reuse the existing `offering_scheme_adoptions` relationship.

| Programme | Scheme | Admission batches |
|---|---|---|
| BSc | Legacy Annual | Verified historical range |
| BSc | NEP FYUGP | Verified newer range |

- [x] Preserve the database's existing protection against overlapping batch adoptions within an offering.
- [x] Keep historical papers discoverable after admissions to their scheme have ended.
- [x] If different curricula genuinely apply to the same admission batch within one offering, confirm the institutional rule before changing the adoption constraint.

**Verified:** The local reconciliation preserves all academic identities and historical visibility, and pins numeric routes to the original scheme. The [manifest](../prsu/catalogue-manifest.md) records unresolved cohort and subject facts. No new college adoption was inferred.

### Phase 4 — Scheme-aware navigation and SEO

#### Step 09 — Implement accurate catalogue resolution

- [x] Resolve subjects using the institution and offering, academic scheme, academic period and subject identity.
- [x] Use exact database relationships to distinguish identical subject names or codes across schemes.

#### Step 10 — Update student navigation

- [x] Introduce conditional scheme selection, presenting the current scheme first and historical schemes below it.
- [x] Automatically select the scheme when only one applies.
- [x] Use the applicable semester, annual part or coursework label.
- [x] Preserve mobile navigation, breadcrumbs and saved-paper behaviour.

#### Step 11 — Introduce scheme-aware URLs

- [x] Protect existing indexed URLs, for example:

```text
/institutions/sagemmc/bca/3/AEC-01
```

New curricula can use explicit scheme paths. These examples are proposed URL patterns.

```text
/institutions/college/bsc/scheme/annual/part-3/subject-code
/institutions/college/bsc/scheme/nep-2024/3/subject-code
```

- [x] Keep existing URLs associated with their original academic context as new schemes are adopted.
- [x] Give each archive one canonical URL.
- [x] Update server-rendered paper listings, page titles and descriptions, breadcrumb structured data, sitemap discovery, cache invalidation, shared links and bookmark resolution.

**Verified:** The loopback fixture passed 333 existing crawler checks and 26 programme-specific checks. Browser navigation passed at 360 and 1440 pixels. Single-scheme programmes skip selection. Historical numeric routes stay pinned and new adoptions use explicit scheme and period keys. The actual production sitemap must be compared again during release.

### Phase 5 — Upgrade the admin panel

#### Step 12 — Academic scheme management

- [x] Extend existing curriculum management to support programme selection, scheme version, policy and academic framework, admission-batch applicability, ordinance/regulation references, period type, source verification, course categories and credits.

#### Step 13 — Single paper upload

- [x] Adapt the existing workflow so choices depend on the selected academic scheme.

**Conducting institution → Programme → Scheme → Academic period → Subject → Exam type → Session → Main/ATKT → PDF**

#### Step 14 — Intelligent bulk upload

- [x] Extend metadata suggestions to recognize verified printed and filename patterns, including Semester III, Sem 3, Part III, Annual Part 2, Coursework, CIA I, ESE and ATKT.
- [x] Require per-file admin review for ambiguous scheme, examination-session and subject matches before publication.

#### Step 15 — Protect shared university papers

- [x] Continue storing university-issued papers under their governing academic authority so eligible affiliated colleges can discover them.
- [x] If evidence establishes that the same question paper serves multiple separate programmes or curriculum subjects, review whether the current single-subject paper relationship requires extension. Obtain a decision on that architectural change.

**Local verification:** Scheme and subject validation, period-specific upload options, reservation paths, filenames, bulk hints and shared-paper visibility passed. The full authenticated lifecycle is part of the disposable fixture gate before deployment. No cross-programme paper mapping was established by a matching title or code.

### Phase 6 — Introduce PRSU schemes systematically

#### Step 16 — Populate verified schemes

| Priority | Scheme group | Reason |
|---:|---|---|
| 1 | Existing BCA and BCom NEP | Correct current catalogue first |
| 2 | BA, BSc, BBA, BSc Home Science | Extend common FYUGP framework |
| 3 | Legacy annual schemes | Support historical papers and continuing cohorts |
| 4 | MA, MSc, MCom | Extend postgraduate coverage |
| 5 | Integrated programmes | Support longer and specialized curricula |
| 6 | ITEP and professional programmes | Apply dedicated programme rules |
| 7 | Doctoral coursework | Support applicable research coursework papers |

- [x] Use verified programme-specific syllabi for actual programme and subject records.
- [x] Record real institutional offerings separately. A university's ownership of a curriculum does not establish that the university or every affiliated college teaches it.

**Verified:** The local catalogue migration recorded supported programme-level facts and the MSc Environmental Science programme grid. The [manifest](../prsu/catalogue-manifest.md) lists parked records and the evidence needed to add them. Existing institutional relationships and paper IDs were preserved. No new offerings were inferred.

### Phase 7 — Protect existing features and data

#### Step 17 — Review dependent systems

- [x] Ensure compatibility with Saved PYQs, PDF downloads and filenames, WhatsApp sharing, admin search and filters, audit logs, AI extraction and comparison groups, analytics and data exports.
- [x] Keep comparison groups distinct by subject, curriculum and assessment type, preventing annual and semester papers across schemes from being grouped accidentally.
- [x] Keep the AI pipeline in its currently paused state.

**Verified:** Admin period links, comparison group labels, shared URLs and archived paper references use the resolved academic period. Existing comparison keys retain scheme, period and examination identity. The paused worker still requires explicit activation. Focused archive, sharing, academic validation and AI tests passed.

### Phase 8 — Comprehensive verification

#### Step 18 — Test the minimum acceptance matrix

| Scenario | Expected result |
|---|---|
| Existing BCA Semester III | Same papers and working URLs |
| NEP Semester VIII | Correct period and subjects |
| Legacy BSc Part III | Annual papers with correct labels |
| MSc Semester IV | Correct postgraduate archive |
| Integrated BCom–MCom Semester X | Correct subjects and papers |
| PhD coursework | Appropriate coursework navigation |
| Identical subjects in two schemes | Correctly distinguished |
| Main and ATKT papers | Both visible with correct classification |
| Historical scheme | Remains accessible |
| Old bookmark or shared link | Resolves correctly |
| Unpublished paper | Excluded from public pages |
| College-specific internal paper | Existing institutional isolation retained |
| Same university paper across affiliated colleges | Correct academic visibility |
| Mobile and desktop | Usable navigation with no unnecessary steps |

- [x] Run focused tests after every phase.
- [x] Run the complete applicable unit, integration, browser and SEO test suites.
- [x] Follow [testing and real-data safety](../runbooks/testing-and-real-data-safety.md); use disposable fixtures for mutation tests.

**Verification:** Lint, build, 286 unit tests, 333 existing and 26 multi-scheme HTTP checks, 29 partition checks, 12 flag and failure checks, desktop and mobile navigation and the [disposable Supabase fixture](https://github.com/omsahuhai/collegepapers/actions/runs/51599816983) passed. The fixture exercised annual and coursework publishing and downloads. See the [handover](../HANDOVER.md) for hosted evidence. The programme-specific examples in the matrix are acceptance targets, with some curricula still awaiting verified offerings and papers.

### Phase 9 — Development and production release

#### Step 19 — Development deployment

- [x] Work on a dedicated feature branch.
- [x] Rehearse migrations in an isolated fixture database.
- [x] Apply verified changes to Development.
- [x] Deploy to `dev.collegepapers.site`.
- [x] Verify the hosted candidate and protected access.
- [ ] Complete founder testing.

**Verified:** [Development release](https://github.com/omsahuhai/collegepapers/actions/runs/51600321296) passed. Founder testing remains open. Step 20 requires separate production approval.

#### Step 20 — Production preparation and release

Execute only following founder production approval.

- [ ] Create and verify fresh database and Storage backups.
- [ ] Prepare a production-specific migration manifest.
- [ ] Rehearse migration and recovery.
- [ ] Verify all existing paper UUIDs, PDF checksums and sitemap URLs.
- [ ] Promote the reviewed release through the protected production workflow.
- [ ] Perform post-deployment verification.

Use the current [production and development cutover runbook](../runbooks/production-development-cutover.md) and [handover](../HANDOVER.md) to establish the actual baseline and release gates.

**Verification gate:** Production inventory, storage integrity, existing links, publication and visibility state, new scheme paths, SEO and recovery checks have passed.

## 6. Scope boundaries and execution policy

The feature supports identified PRSU academic scheme structures for discovering, managing and downloading question papers. Full student administration, attendance tracking, credit accumulation, eligibility calculation, CGPA calculation and academic progression management remain academic reference material.

The existing Main/ATKT feature is the baseline. Its separately deferred cleanup and AI activation are outside this plan.

During implementation, surface any requirement to expand scope, including unsupported source-driven paper mappings or stronger changes to existing identity/visibility semantics. Unknown academic rules remain `UNVERIFIED` until confirmed by primary evidence.

Implement the scheme architecture first, then populate verified programme-specific curricula incrementally. This provides a reusable foundation for other universities while preserving the fast student experience, existing URLs and Main/ATKT behaviour.

Checkmarks record steps verified on the feature branch. Hosted changes require their own release gates.
