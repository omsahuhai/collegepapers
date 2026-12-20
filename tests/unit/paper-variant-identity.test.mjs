import test from 'node:test';
import assert from 'node:assert/strict';
import { isPaperVariant } from '../../lib/paper-variant.js';
import { buildCanonicalStoragePath, buildPaperReservationId, findExistingPaperForVariant } from '../../lib/paper-storage-identity.js';
import { buildPaperDownloadFilename } from '../../lib/paper-download-filename.js';

const details = {
  authorityCode: 'PRSU', programCode: 'BCA', schemeCode: 'CBCS-2024',
  semesterNumber: 3, subjectCode: 'AEC-01', categoryCode: 'semester_exam',
  session: 'Dec-Jan 2025-26',
};

test('variant selection is explicit and scalar', () => {
  for (const variant of ['main', 'atkt']) assert.equal(isPaperVariant(variant), true);
  for (const variant of [null, undefined, '', 'regular', 'private', 'ATKT', ['main'], ['main', 'atkt']]) {
    assert.equal(isPaperVariant(variant), false);
    assert.throws(() => buildCanonicalStoragePath({ ...details, paperVariant: variant }), /valid paper variant/);
  }
});

test('Main and ATKT reserve separate identities and destinations while same variant retries converge', () => {
  const main = { ...details, paperVariant: 'main' };
  const atkt = { ...details, paperVariant: 'atkt' };
  assert.equal(buildCanonicalStoragePath(main), 'question-papers/prsu/bca/cbcs-2024/semester-3/aec-01/semester-exam/main/dec-jan-2025-26.pdf');
  assert.equal(buildCanonicalStoragePath(atkt), 'question-papers/prsu/bca/cbcs-2024/semester-3/aec-01/semester-exam/atkt/dec-jan-2025-26.pdf');
  assert.notEqual(buildPaperReservationId('papers', main), buildPaperReservationId('papers', atkt));
  assert.equal(buildPaperReservationId('papers', main), buildPaperReservationId('papers', { ...main, session: 'DEC JAN 2025 26' }));
  assert.equal(buildCanonicalStoragePath({ ...atkt, categoryCode: 'internal_exams', assessmentCode: 'CIA-2' }), 'question-papers/prsu/bca/cbcs-2024/semester-3/aec-01/internal-exams/atkt/dec-jan-2025-26/cia-2.pdf');
});

test('only ATKT gets a distinct attachment filename', () => {
  const paper = { scheme_subject: { subject_name: 'Environmental Studies' }, semester: { semester_number: 3 }, academic_program: { code: 'BCA' }, examination_category: { category_code: 'semester_exam' }, examination_year: 2025 };
  assert.equal(buildPaperDownloadFilename({ ...paper, paper_variant: 'main' }), 'Environmental_Studies_Sem-3_Semester_Exam_BCA_2025.pdf');
  assert.equal(buildPaperDownloadFilename({ ...paper, paper_variant: 'atkt' }), 'Environmental_Studies_Sem-3_Semester_Exam_BCA_2025_ATKT.pdf');
});


test('same-variant duplicates include legacy paths; another variant or session does not collide', () => {
  const main = { id: 'main-existing', examination_session: 'DEC JAN 2025-26', paper_variant: 'main' };
  const atkt = { id: 'atkt-existing', examination_session: 'Dec-Jan 2025-26', paper_variant: 'atkt' };
  assert.equal(findExistingPaperForVariant([main], { ...details, paperVariant: 'atkt' }), undefined);
  assert.equal(findExistingPaperForVariant([atkt, main], { ...details, paperVariant: 'main' }), main);
  assert.equal(findExistingPaperForVariant([atkt], { ...details, paperVariant: 'atkt' }), atkt);
  assert.equal(findExistingPaperForVariant([main], { ...details, session: 'May-June 2026', paperVariant: 'main' }), undefined);
  const legacy = { id: 'unclassified-old-draft', examination_session: details.session, paper_variant: null };
  assert.equal(findExistingPaperForVariant([legacy], { ...details, paperVariant: 'atkt' }), legacy);
});
