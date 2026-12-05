import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canRoleManageInstitutionPaper,
  evaluatePaperDeletionSafety,
  extractYearFromFilename,
  formatSessionWithYear,
  validatePaperHierarchySelection,
  validateSessionIncludesYear,
  validateStudentCategoriesForExam,
} from '../lib/admin/paper-guards.js';

const INST_A = '11111111-1111-4111-8111-111111111111';
const INST_B = '22222222-2222-4222-8222-222222222222';
const PROG_1 = '33333333-3333-4333-8333-333333333333';
const PROG_2 = '44444444-4444-4444-8444-444444444444';
const SCH_1 = '55555555-5555-4555-8555-555555555555';
const SCH_2 = '66666666-6666-4666-8666-666666666666';
const SEM_1 = '77777777-7777-4777-8777-777777777777';
const SEM_2 = '88888888-8888-4888-8888-888888888888';
const CAT_SEM = '99999999-9999-4999-8999-999999999999';
const CAT_INT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

test('validateSessionIncludesYear enforces year presence and rejects mismatches', () => {
  assert.equal(validateSessionIncludesYear('May-June', 2025).valid, false);
  assert.equal(validateSessionIncludesYear('Winter 2024', 2025).valid, false);
  assert.equal(validateSessionIncludesYear('Winter 20250', 2025).valid, false);
  assert.equal(validateSessionIncludesYear('', 2025).valid, false);
  assert.equal(validateSessionIncludesYear('Winter 2025', 1800).valid, false);

  assert.equal(validateSessionIncludesYear('May-June 2025', 2025).valid, true);
  assert.equal(validateSessionIncludesYear('Winter-2026', 2026).valid, true);
  assert.equal(validateSessionIncludesYear('Winter-2026-Dup', 2026).valid, true);
  assert.equal(validateSessionIncludesYear('2026', 2026).valid, true);
});

test('extractYearFromFilename and formatSessionWithYear prefill multi-year bulk items cleanly', () => {
  assert.equal(extractYearFromFilename('CS301_May_2023.pdf'), 2023);
  assert.equal(extractYearFromFilename('algo-2019-setA.pdf'), 2019);
  assert.equal(extractYearFromFilename('no-year-file.pdf'), null);

  assert.equal(formatSessionWithYear('Winter', 2024), 'Winter 2024');
  assert.equal(formatSessionWithYear('May-June 2023', 2024), 'May-June 2024');
  assert.equal(formatSessionWithYear('Winter 2024', 2024), 'Winter 2024');
});

test('canRoleManageInstitutionPaper enforces 3-tier access for super_admin, institution_admin, and paper_editor', () => {
  assert.equal(canRoleManageInstitutionPaper({ status: 'authorized', role: 'super_admin', institutionId: null }, INST_A), true);
  assert.equal(canRoleManageInstitutionPaper({ status: 'authorized', role: 'institution_admin', institutionId: INST_A }, INST_A), true);
  assert.equal(canRoleManageInstitutionPaper({ status: 'authorized', role: 'institution_admin', institutionId: INST_A }, INST_B), false);
  assert.equal(canRoleManageInstitutionPaper({ status: 'authorized', role: 'paper_editor', institutionId: INST_A }, INST_A), true);
  assert.equal(canRoleManageInstitutionPaper({ status: 'authorized', role: 'paper_editor', institutionId: INST_A }, INST_B), false);

  assert.equal(
    canRoleManageInstitutionPaper([{ role: 'paper_editor', institution_id: INST_A, is_active: true }], INST_A),
    true
  );
  assert.equal(
    canRoleManageInstitutionPaper([{ role: 'paper_editor', institution_id: INST_A, is_active: true }], INST_B),
    false
  );
});

test('validateStudentCategoriesForExam enforces Decision D5 regular-only invariant for internal_exams', () => {
  const okSem = validateStudentCategoriesForExam(['regular', 'private', 'regular'], 'semester_exam');
  assert.equal(okSem.valid, true);
  assert.deepEqual(okSem.categories, ['regular', 'private']);

  const badInt = validateStudentCategoriesForExam(['regular', 'private'], 'internal_exams');
  assert.equal(badInt.valid, false);
  assert.match(badInt.error, /Internal examination papers cannot have Private/);

  const okInt = validateStudentCategoriesForExam(['regular'], 'internal_exams');
  assert.equal(okInt.valid, true);
});

test('validatePaperHierarchySelection rejects crafted mismatched combinations', () => {
  const base = {
    conductingInstitution: { id: INST_A, code: 'inst-a' },
    program: { id: PROG_1, code: 'bca' },
    scheme: { id: SCH_1, academic_program_id: PROG_1, authority_institution_id: INST_A },
    semester: { id: SEM_1, academic_scheme_id: SCH_1 },
    schemeSubject: { id: 'sub-1', academic_scheme_id: SCH_1, semester_id: SEM_1 },
    category: { id: CAT_SEM, category_code: 'semester_exam' },
    hasInstitutionSchemeAdoption: true,
  };

  assert.equal(validatePaperHierarchySelection(base).valid, true);

  // Scheme belongs to wrong program
  assert.equal(
    validatePaperHierarchySelection({
      ...base,
      scheme: { ...base.scheme, academic_program_id: PROG_2 },
    }).valid,
    false
  );

  // Semester belongs to wrong scheme
  assert.equal(
    validatePaperHierarchySelection({
      ...base,
      semester: { id: SEM_2, academic_scheme_id: SCH_2 },
    }).valid,
    false
  );

  // Subject belongs to wrong scheme/semester
  assert.equal(
    validatePaperHierarchySelection({
      ...base,
      schemeSubject: { id: 'sub-1', academic_scheme_id: SCH_1, semester_id: SEM_2 },
    }).valid,
    false
  );

  // Local subject from another institution
  assert.equal(
    validatePaperHierarchySelection({
      ...base,
      schemeSubject: null,
      localSubject: {
        id: 'loc-1',
        semester_id: SEM_1,
        offering: { institution_id: INST_B, academic_program_id: PROG_1 },
        offeringAdoptedScheme: true,
      },
    }).valid,
    false
  );

  // Internal exam missing assessment type or wrong institution
  assert.equal(
    validatePaperHierarchySelection({
      ...base,
      category: { id: CAT_INT, category_code: 'internal_exams' },
      assessmentType: null,
    }).valid,
    false
  );
  assert.equal(
    validatePaperHierarchySelection({
      ...base,
      category: { id: CAT_INT, category_code: 'internal_exams' },
      assessmentType: { id: 'at-1', institution_id: INST_B, examination_category_id: CAT_INT },
    }).valid,
    false
  );

  // Semester exam with assessment type rejected
  assert.equal(
    validatePaperHierarchySelection({
      ...base,
      assessmentType: { id: 'at-1', institution_id: INST_A, examination_category_id: CAT_INT },
    }).valid,
    false
  );
});

test('evaluatePaperDeletionSafety blocks processed or published papers and allows unprocessed drafts', () => {
  const blockedProcessed = evaluatePaperDeletionSafety({
    paper: { id: 'p1', is_published: false },
    hasIntelligence: true,
    activeOrCompletedJobCount: 0,
  });
  assert.equal(blockedProcessed.allowed, false);
  assert.equal(blockedProcessed.status, 409);
  assert.equal(blockedProcessed.reason, 'ai_processed');

  const blockedActiveJob = evaluatePaperDeletionSafety({
    paper: { id: 'p1', is_published: false },
    hasIntelligence: false,
    activeOrCompletedJobCount: 1,
  });
  assert.equal(blockedActiveJob.allowed, false);
  assert.equal(blockedActiveJob.reason, 'ai_processed');

  const blockedPublished = evaluatePaperDeletionSafety({
    paper: { id: 'p1', is_published: true },
    hasIntelligence: false,
    activeOrCompletedJobCount: 0,
  });
  assert.equal(blockedPublished.allowed, false);
  assert.equal(blockedPublished.reason, 'still_published');

  const safeDraft = evaluatePaperDeletionSafety({
    paper: { id: 'p1', is_published: false },
    hasIntelligence: false,
    activeOrCompletedJobCount: 0,
  });
  assert.equal(safeDraft.allowed, true);
});
