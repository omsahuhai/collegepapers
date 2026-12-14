import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPaperDownloadFilename } from '../../lib/paper-download-filename.js';

test('buildPaperDownloadFilename formats internal assessment papers as Subject_Sem-N_Assessment_Course_Year.pdf', () => {
  const filename = buildPaperDownloadFilename({
    examination_session: 'Sep-Oct 2026',
    examination_year: 2026,
    examination_category: { category_code: 'internal_exams', display_name: 'Internal Exams' },
    assessment_type: { code: 'cia-1', name: 'CIA I' },
    academic_program: { code: 'bca', name: 'Bachelor of Computer Applications' },
    semester: { semester_number: 1 },
    scheme_subject: { subject_code: 'CASE-01', subject_name: 'Cyber Security and Cyber Law' },
  });

  assert.equal(filename, 'Cyber_Security_and_Cyber_Law_Sem-1_CIA-1_BCA_2026.pdf');
});

test('buildPaperDownloadFilename formats semester exam papers as Subject_Sem-N_Semester_Exam_Course_Year.pdf', () => {
  const filename = buildPaperDownloadFilename({
    examination_session: 'Winter 2026',
    examination_year: 2026,
    examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
    assessment_type: null,
    academic_program: { code: 'bca' },
    semester: { semester_number: 2 },
    offering_local_subject: { subject_code: 'CS-201', subject_name: 'Data Structure' },
  });

  assert.equal(filename, 'Data_Structure_Sem-2_Semester_Exam_BCA_2026.pdf');
});

test('buildPaperDownloadFilename falls back cleanly when optional metadata is missing', () => {
  assert.equal(
    buildPaperDownloadFilename({
      examination_session: 'May-June 2024',
      examination_category: { category_code: 'semester_exam' },
      scheme_subject: { subject_code: 'BCA-101', subject_name: 'Programming in C' },
    }),
    'Programming_in_C_Semester_Exam_2024.pdf'
  );

  assert.equal(
    buildPaperDownloadFilename({
      examination_year: 2024,
      academic_program: { code: 'bcom' },
      scheme_subject: { subject_name: 'Accounting' },
    }),
    'Accounting_BCOM_2024.pdf'
  );

  assert.equal(buildPaperDownloadFilename({}), 'question-paper.pdf');
});
