import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPaperDownloadFilename } from '../lib/paper-download-filename.js';

test('buildPaperDownloadFilename formats internal assessment papers as Assessment_Subject_Year_Course-Sem_INSTITUTION.pdf', () => {
  const filename = buildPaperDownloadFilename({
    examination_session: 'Sep-Oct 2026',
    examination_year: 2026,
    examination_category: { category_code: 'internal_exams', display_name: 'Internal Exams' },
    assessment_type: { code: 'cia-1', name: 'CIA I' },
    academic_program: { code: 'bca', name: 'Bachelor of Computer Applications' },
    semester: { semester_number: 3 },
    conducting_institution: { code: 'sagemmc' },
    scheme_subject: { subject_code: 'CASE-01', subject_name: 'Cyber Security and Cyber Law' },
  });

  assert.equal(filename, 'CIA-1_Cyber_Security_and_Cyber_Law_2026_BCA-3_SAGEMMC.pdf');
});

test('buildPaperDownloadFilename formats semester exam papers with display_name, local subject, course-sem, and university code', () => {
  const filename = buildPaperDownloadFilename({
    examination_session: 'Winter 2025',
    examination_year: 2025,
    examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
    assessment_type: null,
    academic_program: { code: 'bca' },
    semester: { semester_number: 2 },
    conducting_institution: { code: 'prsu' },
    offering_local_subject: { subject_code: 'CS-301', subject_name: 'Data Structures & Algorithms' },
  });

  assert.equal(filename, 'Semester_Exam_Data_Structures_Algorithms_2025_BCA-2_PRSU.pdf');
});

test('buildPaperDownloadFilename falls back cleanly when optional metadata is missing', () => {
  assert.equal(
    buildPaperDownloadFilename({
      examination_session: 'May-June 2024',
      examination_category: { category_code: 'semester_exam' },
      scheme_subject: { subject_code: 'BCA-101', subject_name: 'Programming in C' },
    }),
    'Semester_Exam_Programming_in_C_2024.pdf'
  );

  assert.equal(
    buildPaperDownloadFilename({
      examination_year: 2024,
      academic_program: { code: 'bcom' },
      scheme_subject: { subject_name: 'Accounting' },
    }),
    'Accounting_2024_BCOM.pdf'
  );

  assert.equal(buildPaperDownloadFilename({}), 'question-paper.pdf');
});
