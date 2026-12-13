import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertSafeDeleteManifest,
  isTestEmail,
  isTestNamedRecord,
  isTestStoragePath,
} from '../../scripts/lib/safe-test-cleanup.mjs';
import {
  canWriteGlobalCurriculum,
  canWriteInstitutionCurriculum,
  evaluateAdoptionEditRisk,
  evaluateAssessmentTypeEditRisk,
  evaluateLocalSubjectEditRisk,
  evaluateOfferingEditRisk,
  evaluateProgramEditRisk,
  evaluateSafeCatalogueDelete,
  evaluateSchemeEditRisk,
  evaluateSchemeSubjectEditRisk,
  resolveCurriculumInstitutionScope,
} from '../../lib/admin/institution-guards.js';

const INST_1 = '11111111-1111-4111-8111-111111111111';
const INST_2 = '22222222-2222-4222-8222-222222222222';
const PROG_1 = '33333333-3333-4333-8333-333333333333';
const AUTH_USER_1 = '44444444-4444-4444-8444-444444444444';

test('assertSafeDeleteManifest aborts loudly if any non-TEST_ row is targeted', () => {
  assert.throws(
    () =>
      assertSafeDeleteManifest({
        institutions: [{ id: INST_1, name: 'Pandit Ravishankar Shukla University', code: 'prsu' }],
      }),
    /SAFE CLEANUP ABORTED/
  );

  assert.throws(
    () =>
      assertSafeDeleteManifest({
        users: [{ id: AUTH_USER_1, email: 'founder@collegepapers.site' }],
      }),
    /SAFE CLEANUP ABORTED/
  );

  assert.throws(
    () =>
      assertSafeDeleteManifest({
        users: [{ id: AUTH_USER_1, email: 'test_admin_1@example.com' }],
        adminRoles: [
          {
            id: '55555555-5555-4555-8555-555555555555',
            user_id: '99999999-9999-4999-8999-999999999999',
            institution_id: null,
          },
        ],
      }),
    /SAFE CLEANUP ABORTED/
  );

  assert.throws(
    () =>
      assertSafeDeleteManifest({
        storagePaths: ['question-papers/prsu/bca/real-paper.pdf'],
      }),
    /SAFE CLEANUP ABORTED/
  );
  assert.equal(
    evaluateSafeCatalogueDelete({
      entityLabel: 'academic scheme',
      existing: { id: 's1', name: 'Scheme A' },
      dependencies: { semesters: 2, papers: 1 },
      confirmName: 'Scheme A',
    }).status,
    409
  );
  assert.equal(
    evaluateSafeCatalogueDelete({
      entityLabel: 'academic scheme',
      existing: { id: 's1', name: 'Scheme A' },
      dependencies: { semesters: 0, papers: 0 },
      confirmName: 'wrong',
    }).status,
    400
  );
  assert.equal(
    evaluateSafeCatalogueDelete({
      entityLabel: 'academic scheme',
      existing: { id: 's1', name: 'Scheme A' },
      dependencies: { semesters: 0, papers: 0 },
      confirmName: 'Scheme A',
    }).allowed,
    true
  );
});

test('assertSafeDeleteManifest succeeds when every targeted entity has TEST_ ownership', () => {
  assert.equal(
    isTestNamedRecord({ name: 'TEST_University', code: 'test-univ' }),
    true
  );
  assert.equal(isTestEmail('test_admin_123@example.com'), true);
  assert.equal(isTestEmail('founder@collegepapers.site'), false);
  assert.equal(isTestStoragePath('question-papers/test-univ/p.pdf'), true);

  assert.equal(
    assertSafeDeleteManifest({
      supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co',
      institutions: [{ id: INST_1, name: 'TEST_Univ', code: 'test-univ' }],
      programs: [{ id: PROG_1, name: 'TEST_BCA', code: 'test-bca' }],
      schemes: [
        {
          id: '66666666-6666-4666-8666-666666666666',
          name: 'TEST_Scheme',
          code: 'test-sch',
          authority_institution_id: INST_1,
          academic_program_id: PROG_1,
        },
      ],
      users: [{ id: AUTH_USER_1, email: 'test_admin_1@example.com' }],
      adminRoles: [
        {
          id: '77777777-7777-4777-8777-777777777777',
          user_id: AUTH_USER_1,
          institution_id: INST_1,
        },
      ],
      papers: [
        {
          id: '88888888-8888-4888-8888-888888888888',
          original_filename: 'TEST_paper.pdf',
          conducting_institution_id: INST_1,
        },
      ],
      storagePaths: ['question-papers/test-univ/test-bca/p.pdf'],
    }),
    true
  );
  assert.equal(
    evaluateSafeCatalogueDelete({
      entityLabel: 'academic scheme',
      existing: { id: 's1', name: 'Scheme A' },
      dependencies: { semesters: 2, papers: 1 },
      confirmName: 'Scheme A',
    }).status,
    409
  );
  assert.equal(
    evaluateSafeCatalogueDelete({
      entityLabel: 'academic scheme',
      existing: { id: 's1', name: 'Scheme A' },
      dependencies: { semesters: 0, papers: 0 },
      confirmName: 'wrong',
    }).status,
    400
  );
  assert.equal(
    evaluateSafeCatalogueDelete({
      entityLabel: 'academic scheme',
      existing: { id: 's1', name: 'Scheme A' },
      dependencies: { semesters: 0, papers: 0 },
      confirmName: 'Scheme A',
    }).allowed,
    true
  );
});

test('curriculum permission & scoping helpers enforce ownership boundaries', () => {
  const superSess = { status: 'authorized', role: 'super_admin', institutionId: null };
  const instSess = { status: 'authorized', role: 'institution_admin', institutionId: INST_1 };
  const editorSess = { status: 'authorized', role: 'paper_editor', institutionId: INST_1 };

  assert.equal(canWriteGlobalCurriculum(superSess), true);
  assert.equal(canWriteGlobalCurriculum(instSess), false);
  assert.equal(canWriteGlobalCurriculum(editorSess), false);

  assert.equal(canWriteInstitutionCurriculum(superSess, INST_2), true);
  assert.equal(canWriteInstitutionCurriculum(instSess, INST_1), true);
  assert.equal(canWriteInstitutionCurriculum(instSess, INST_2), false);
  assert.equal(canWriteInstitutionCurriculum(editorSess, INST_1), false);

  assert.equal(resolveCurriculumInstitutionScope(instSess, INST_2).allowed, false);
  assert.equal(resolveCurriculumInstitutionScope(editorSess, INST_2).allowed, false);

  const editorScope = resolveCurriculumInstitutionScope(editorSess, null);
  assert.equal(editorScope.allowed, true);
  assert.equal(editorScope.institutionId, INST_1);
  assert.equal(editorScope.canWriteGlobal, false);
  assert.equal(editorScope.canWriteInstitutionOwned, false);
  assert.equal(
    evaluateSafeCatalogueDelete({
      entityLabel: 'academic scheme',
      existing: { id: 's1', name: 'Scheme A' },
      dependencies: { semesters: 2, papers: 1 },
      confirmName: 'Scheme A',
    }).status,
    409
  );
  assert.equal(
    evaluateSafeCatalogueDelete({
      entityLabel: 'academic scheme',
      existing: { id: 's1', name: 'Scheme A' },
      dependencies: { semesters: 0, papers: 0 },
      confirmName: 'wrong',
    }).status,
    400
  );
  assert.equal(
    evaluateSafeCatalogueDelete({
      entityLabel: 'academic scheme',
      existing: { id: 's1', name: 'Scheme A' },
      dependencies: { semesters: 0, papers: 0 },
      confirmName: 'Scheme A',
    }).allowed,
    true
  );
});

test('curriculum risk guards block unsafe edits and require confirmation on published/adopted entities', () => {
  assert.equal(
    evaluateProgramEditRisk({
      existing: { id: PROG_1, code: 'bca', is_active: true },
      updates: { code: 'bba' },
      dependencies: {},
    }).status,
    409
  );

  const schemeBase = {
    id: 'sch-1',
    code: 'cbcs',
    academic_program_id: PROG_1,
    authority_institution_id: INST_1,
    effective_batch_start: 2022,
    effective_batch_end: null,
    is_active: true,
  };
  assert.equal(
    evaluateSchemeEditRisk({
      existing: schemeBase,
      updates: { authority_institution_id: INST_2 },
      dependencies: { adoptions: 1 },
    }).status,
    409
  );
  const unconfirmedSchemeDeact = evaluateSchemeEditRisk({
    existing: schemeBase,
    updates: { is_active: false },
    dependencies: { adoptions: 1, publishedPapers: 2 },
    confirmRiskyChange: false,
  });
  assert.equal(unconfirmedSchemeDeact.status, 409);
  assert.equal(unconfirmedSchemeDeact.requiresConfirmation, true);
  assert.equal(
    evaluateSchemeEditRisk({
      existing: schemeBase,
      updates: { is_active: false },
      dependencies: { adoptions: 1, publishedPapers: 2 },
      confirmRiskyChange: true,
    }).allowed,
    true
  );

  assert.equal(
    evaluateSchemeSubjectEditRisk({
      existing: { id: 's1', subject_code: 'CS101', semester_id: 'sem1', is_active: true },
      updates: { subject_code: 'CS102' },
      dependencies: { comparisonGroups: 1 },
    }).status,
    409
  );

  assert.equal(
    evaluateOfferingEditRisk({
      existing: { id: 'o1', code: 'bca', institution_id: INST_1, academic_program_id: PROG_1, is_active: true },
      updates: { code: 'mca' },
      dependencies: {},
    }).status,
    409
  );

  assert.equal(
    evaluateAdoptionEditRisk({
      existing: { id: 'a1', academic_scheme_id: 'sch-1', institution_course_offering_id: 'o1', batch_start: 2022, batch_end: null },
      updates: { academic_scheme_id: 'sch-2' },
      dependencies: {},
    }).status,
    409
  );

  assert.equal(
    evaluateLocalSubjectEditRisk({
      existing: { id: 'ls1', subject_code: 'LOC1', semester_id: 'sem1', is_active: true },
      updates: { subject_code: 'LOC2' },
      dependencies: { totalPapers: 1 },
    }).status,
    409
  );

  const atExisting = {
    id: 'at1',
    code: 'cia-1',
    institution_id: INST_1,
    examination_category_id: 'cat-int',
    name: 'CIA I',
    is_active: true,
  };
  const atRenameBlocked = evaluateAssessmentTypeEditRisk({
    existing: atExisting,
    updates: { name: 'CIA 1 Renamed' },
    dependencies: { publishedPapers: 1, comparisonGroups: 1 },
    confirmRiskyChange: false,
  });
  assert.equal(atRenameBlocked.status, 409);
  assert.equal(atRenameBlocked.requiresConfirmation, true);
  assert.equal(
    evaluateAssessmentTypeEditRisk({
      existing: atExisting,
      updates: { name: 'CIA 1 Renamed' },
      dependencies: { publishedPapers: 1, comparisonGroups: 1 },
      confirmRiskyChange: true,
    }).allowed,
    true
  );
  assert.equal(
    evaluateSafeCatalogueDelete({
      entityLabel: 'academic scheme',
      existing: { id: 's1', name: 'Scheme A' },
      dependencies: { semesters: 2, papers: 1 },
      confirmName: 'Scheme A',
    }).status,
    409
  );
  assert.equal(
    evaluateSafeCatalogueDelete({
      entityLabel: 'academic scheme',
      existing: { id: 's1', name: 'Scheme A' },
      dependencies: { semesters: 0, papers: 0 },
      confirmName: 'wrong',
    }).status,
    400
  );
  assert.equal(
    evaluateSafeCatalogueDelete({
      entityLabel: 'academic scheme',
      existing: { id: 's1', name: 'Scheme A' },
      dependencies: { semesters: 0, papers: 0 },
      confirmName: 'Scheme A',
    }).allowed,
    true
  );
});
