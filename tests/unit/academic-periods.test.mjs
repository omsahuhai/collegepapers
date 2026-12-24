import test from 'node:test';
import assert from 'node:assert/strict';
import { academicPeriods, resolveAcademicPeriod, schemeChoices, subjectsInPeriod } from '../../lib/academic-periods.mjs';
import { academicPath, findSubject, safeSubjectSlug } from '../../lib/seo/shared.mjs';

const adoption = (id, legacy, current) => ({
  academic_scheme_id: id, uses_legacy_routes: legacy, is_current: current,
  academic_schemes: { id, code: id, name: id },
});
const subject = (id, scheme, kind, key) => ({
  id, subject_code: 'TEST_CODE', subject_name: 'TEST_Name',
  semester: { id: 'period-' + id, academic_scheme_id: scheme, semester_number: 3, period_kind: kind, period_key: key },
});
const offering = {
  adoptions: [adoption('test-old', true, false), adoption('test-new', false, true), adoption('test-annual', false, false)],
  subjects: [
    subject('old', 'test-old', 'semester', '3'),
    subject('new', 'test-new', 'semester', '3'),
    subject('annual', 'test-annual', 'annual_part', 'part-3'),
    subject('unrelated', 'test-other', 'semester', '3'),
  ],
};

test('a legacy URL stays pinned after a new adoption with the same course code', () => {
  assert.equal(academicPeriods(offering).length, 3);
  assert.equal(schemeChoices(offering)[0].code, 'test-new');
  const old = resolveAcademicPeriod(offering, '3');
  const recent = resolveAcademicPeriod(offering, '3', 'test-new');
  assert.equal(findSubject(offering, 3, 'TEST_CODE').id, 'old');
  assert.equal(findSubject(offering, recent, 'TEST_CODE').id, 'new');
  assert.equal(safeSubjectSlug(offering, old, offering.subjects[0]), 'TEST_CODE');
  assert.equal(academicPath('test-college','test-course',recent,offering.subjects[1]),
    '/institutions/test-college/test-course/scheme/test-new/3/TEST_CODE');
  assert.equal(resolveAcademicPeriod(offering, '3', 'test-other'), null);
  assert.equal(resolveAcademicPeriod(offering, '3', 'test-annual'), null);
  assert.equal(resolveAcademicPeriod(offering, 'part-3', 'test-annual').kind, 'annual_part');
  assert.equal(resolveAcademicPeriod(offering, '3', 'test-old'), null);
});

test('local electives use the period scheme and repeated adoption windows do not duplicate choices', () => {
  const local = { ...offering.subjects[1], id: 'local', is_local: true, subject_code: 'TEST_LOCAL' };
  const mixed = { ...offering, subjects: [...offering.subjects, local], adoptions: [...offering.adoptions, adoption('test-new', false, false)] };
  assert.equal(schemeChoices(mixed).length, 3);
  assert.equal(subjectsInPeriod(mixed,resolveAcademicPeriod(mixed,'3','test-new')).length,2);
  assert.equal(findSubject(mixed,3,'TEST_LOCAL'),null);
});

test('back navigation and breadcrumbs retain the selected curriculum and academic period', async () => {
  const { getBackUrl, getBreadcrumbSteps } = await import('../../lib/navigation.js');
  const period = resolveAcademicPeriod(offering, 'part-3', 'test-annual');
  const context = {
    university: 'test-college', courseRecord: { code: 'test-course' },
    selectedSemester: 'Part III', semesterNumber: 3, selectedSubject: 'TEST_Name', period,
  };
  const expected = '/institutions/test-college/test-course/scheme/test-annual/part-3';
  assert.equal(getBackUrl(context), expected);
  assert.equal(getBreadcrumbSteps(context).at(-2).href, expected);
  assert.equal(getBackUrl({ ...context, period: null }), '/institutions/test-college/test-course/3');
});
