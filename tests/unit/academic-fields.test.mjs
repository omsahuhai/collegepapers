import test from 'node:test';
import assert from 'node:assert/strict';
import { periodLabel, validCourseCategory, validateSchemeFields } from '../../lib/admin/academic-fields.mjs';

test('scheme evidence validates documents, duration and partial edits', () => {
  const source = { kind: 'ordinance', reference: 'TEST_1', title: 'TEST_Ordinance', url: 'https://example.test/one' };
  const input = { policy_framework: 'TEST_Policy', credit_mechanism: 'TEST_Credits', normal_duration_years: 4,
    max_duration_years: 7, source_documents: [source], verification_status: 'verified' };
  assert.deepEqual(validateSchemeFields(input).data, input);
  assert.ok(validateSchemeFields({ verification_status: 'verified' }).error);
  assert.ok(validateSchemeFields({ source_documents: [] }, input).error);
  assert.ok(validateSchemeFields({ max_duration_years: 3 }, input).error);
  assert.ok(validateSchemeFields({ source_documents: [{ ...source, url: 'javascript:alert(1)' }] }).error);
  assert.ok(validateSchemeFields({ source_documents: [{ ...source, url: 'https://user:pass@example.test' }] }).error);
  assert.deepEqual(validateSchemeFields({ name: 'TEST_Name' }, input).data, {});
});

test('academic period labels and categories are independent of assessment and variant', () => {
  assert.equal(periodLabel('annual_part', 3), 'Part III');
  assert.equal(periodLabel('coursework', 1), 'Coursework');
  assert.equal(periodLabel('semester', 10), 'Semester 10');
  assert.equal(validCourseCategory('VAC'), true);
  assert.equal(validCourseCategory(null), true);
  assert.equal(validCourseCategory('ATKT'), false);
  assert.equal(validCourseCategory('CIA'), false);
});

test('external exams require the period type and authority, with distinct storage and download labels', async () => {
  const { validatePaperHierarchySelection } = await import('../../lib/admin/paper-guards.js');
  const { buildCanonicalStoragePath, buildPaperReservationId } = await import('../../lib/paper-storage-identity.js');
  const { buildPaperDownloadFilename } = await import('../../lib/paper-download-filename.js');
  const { examCategoriesForPeriod } = await import('../../lib/academic-periods.mjs');
  const categories = ['internal_exams', 'semester_exam', 'annual_exam', 'coursework_exam'].map(category_code => ({ category_code }));
  const ids = new Set();
  for (const [period_kind, category_code, segment, label] of [
    ['semester','semester_exam','semester-1','Sem-1'],
    ['annual_part','annual_exam','part-1','Part-1'],
    ['coursework','coursework_exam','coursework-1','Coursework-1'],
  ]) {
    const semester = { id: 'test-period', academic_scheme_id: 'test-scheme', period_kind, semester_number: 1 };
    const context = {
      conductingInstitution: { id: 'test-authority' }, program: { id: 'test-program' },
      scheme: { id: 'test-scheme', authority_institution_id: 'test-authority', academic_program_id: 'test-program' },
      semester, schemeSubject: { academic_scheme_id: 'test-scheme', semester_id: 'test-period' },
      category: { category_code },
    };
    assert.equal(validatePaperHierarchySelection(context).valid, true);
    assert.equal(validatePaperHierarchySelection({ ...context, conductingInstitution: { id: 'other' } }).valid, false);
    assert.equal(validatePaperHierarchySelection({ ...context, category: { category_code: 'internal_exams' } }).valid, false);
    assert.deepEqual(examCategoriesForPeriod(categories, semester).map(c=>c.category_code), ['internal_exams',category_code]);
    for (const category of categories.filter(c=>c.category_code !== category_code)) {
      assert.equal(validatePaperHierarchySelection({ ...context, category }).valid, false);
    }
    const path = { authorityCode: 'TEST', programCode: 'TEST', schemeCode: 'TEST', subjectCode: 'TEST', semesterNumber: 1,
      categoryCode: category_code, periodKind: period_kind, session: 'TEST_2026', paperVariant: 'main' };
    assert.ok(buildCanonicalStoragePath(path).includes('/'+segment+'/test/'+category_code.replaceAll('_','-')+'/main/'));
    ids.add(buildPaperReservationId('papers',path));
    assert.ok(buildPaperDownloadFilename({ semester, title: 'TEST', examination_year: 2026 }).includes(label));
  }
  assert.equal(ids.size, 3);
});
