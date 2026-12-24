import test from 'node:test';
import assert from 'node:assert/strict';
import { editBulkMetadata, suggestBulkMetadata, validateBulkRow } from '../../app/admin/(panel)/papers/bulkPaperMetadata.js';

const catalogue = {
  scopedInstitutions: [{ id: 'u', code: 'TEST-U', short_name: 'TESTU' }],
  programs: [{ id: 'bca', code: 'BCA' }, { id: 'bcom', code: 'BCOM' }],
  offerings: [{ id: 'off', institution_id: 'u', academic_program_id: 'bcom' }],
  adoptions: [{ institution_course_offering_id: 'off', academic_scheme_id: 'com' }],
  schemes: [
    { id: 'comp', code: 'NEP', academic_program_id: 'bca', authority_institution_id: 'u' },
    { id: 'com', code: 'CBCS', academic_program_id: 'bcom', authority_institution_id: 'u' },
  ],
  semesters: [
    { id: 'two', academic_scheme_id: 'comp', semester_number: 2 },
    { id: 'three', academic_scheme_id: 'com', semester_number: 3 },
  ],
  schemeSubjects: [
    { id: 'ds', subject_code: 'CS-102', subject_name: 'Data Structures', academic_scheme_id: 'comp', semester_id: 'two' },
    { id: 'ac', subject_code: 'BC-301', subject_name: 'Financial Accounting', academic_scheme_id: 'com', semester_id: 'three' },
  ],
  localSubjects: [],
  examinationCategories: [
    { id: 'external', category_code: 'semester_exam' },
    { id: 'internal', category_code: 'internal_exams' },
  ],
  assessmentTypes: [{ id: 'cia2', institution_id: 'u', examination_category_id: 'internal', code: 'CIA2', name: 'CIA II' }],
};

test('mixed BCA and B.Com filenames resolve independently to catalogue records', () => {
  const external = suggestBulkMetadata(catalogue, 'TESTU_B.C.A_NEp_Sem-II_CS102_ESE_Nov-Dec_2026.pdf');
  assert.deepEqual(external, {
    institutionId: 'u', programId: 'bca', schemeId: 'comp', semesterId: 'two', subjectValue: 'scheme:ds',
    categoryId: 'external', assessmentTypeId: '', examYear: '2026', examSession: 'Nov-Dec 2026',
  });
  const filename = 'TESTU-B.Com-CBCS-3rd Semester-BC301-CIA-II-Winter2025.pdf';
  const internal = suggestBulkMetadata(catalogue, filename);
  assert.equal(internal.programId, 'bcom');
  assert.equal(internal.semesterId, 'three');
  assert.equal(internal.subjectValue, 'scheme:ac');
  assert.equal(internal.categoryId, 'internal');
  assert.equal(internal.assessmentTypeId, 'cia2');
  assert.equal(internal.paperVariant, undefined);
  assert.match(validateBulkRow(catalogue, { ...internal, file: { size: 100, name: filename } }).error, /Main or ATKT/);
  for (const paperVariant of ['main', 'atkt']) {
    const valid = validateBulkRow(catalogue, { ...internal, paperVariant, file: { size: 100, name: filename } });
    assert.equal(valid.assessmentTypeId, 'cia2');
    assert.equal(valid.paperVariant, paperVariant);
  }
});

test('ambiguous subjects, missing records and academic year ranges require review', () => {
  const extra = { ...catalogue.schemeSubjects[0], id: 'other', subject_code: 'CS999' };
  const data = { ...catalogue, schemeSubjects: [...catalogue.schemeSubjects, extra] };
  const row = suggestBulkMetadata(data, 'TESTU BCA Sem II Data Structures ESE Winter 2025-26.pdf');
  assert.equal(row.subjectValue, '');
  assert.equal(row.examYear, undefined);
  assert.equal(row.examSession, undefined);
  const missing = suggestBulkMetadata(catalogue, 'TESTU BCA Sem IX CS102 Winter 2026.pdf');
  assert.equal(missing.semesterId, '');
  assert.equal(missing.categoryId, '');
  assert.equal(missing.subjectValue, '');
});

test('a shared metadata edit invalidates dependent choices and retains the explicitly selected variant', () => {
  const row = suggestBulkMetadata(catalogue, 'TESTU Bcom sem3 BC301 CIA II Winter 2026.pdf');
  const edited = editBulkMetadata(catalogue, row, { programId: 'bca', paperVariant: 'atkt' });
  assert.equal(edited.schemeId, '');
  assert.equal(edited.semesterId, '');
  assert.equal(edited.subjectValue, '');
  assert.equal(edited.paperVariant, 'atkt');
});

test('annual and coursework suggestions use the selected scheme and require an explicit variant', () => {
  for (const [period_kind, category_code, filename] of [
    ['annual_part', 'annual_exam', 'TESTU BCA NEP Annual Part II CS102 ATKT Winter 2026.pdf'],
    ['coursework', 'coursework_exam', 'TESTU BCA NEP Coursework II CS102 Coursework Exam Winter 2026.pdf'],
  ]) {
    const data = {
      ...catalogue,
      semesters: [{ ...catalogue.semesters[0], period_kind }],
      examinationCategories: [...catalogue.examinationCategories, { id: 'new', category_code }],
    };
    const row = suggestBulkMetadata(data, filename);
    assert.equal(row.semesterId, 'two');
    assert.equal(row.categoryId, 'new');
    assert.equal(row.paperVariant, undefined);
    assert.equal(Boolean(row.atktHint), filename.includes('ATKT'));
    const file = { name: filename, size: 100 };
    assert.match(validateBulkRow(data, { ...row, file }).error, /Main or ATKT/);
    assert.equal(validateBulkRow(data, { ...row, file, paperVariant: 'main' }).examinationCategoryId, 'new');
    assert.equal(validateBulkRow(data, { ...row, file, paperVariant: 'main', categoryId: 'external' }).error, 'Review missing academic details.');
  }
});
