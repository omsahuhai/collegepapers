/**
 * Sanitizes a single filename component while preserving letters, digits, hyphens, and underscores.
 */
function sanitizeFilenamePart(value) {
  if (value === undefined || value === null) return '';
  return String(value)
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Resolves the exam/assessment prefix (e.g. CIA-1 for internal assessments, Semester_Exam for semester exams).
 */
function resolveExamLabel(paper) {
  if (paper?.assessment_type?.code) {
    return String(paper.assessment_type.code).trim().toUpperCase();
  }
  if (paper?.assessment_type?.name) {
    return String(paper.assessment_type.name).trim();
  }
  if (paper?.examination_category?.display_name) {
    return String(paper.examination_category.display_name).trim();
  }
  if (paper?.examination_category?.category_code === 'internal_exams') {
    return 'Internal_Exam';
  }
  if (paper?.examination_category?.category_code === 'semester_exam') {
    return 'Semester_Exam';
  }
  return '';
}

/**
 * Resolves the 4-digit examination year (falling back to session string if needed).
 */
function resolveYearLabel(paper) {
  if (paper?.examination_year !== undefined && paper?.examination_year !== null && paper.examination_year !== '') {
    return String(paper.examination_year).trim();
  }
  const session = String(paper?.examination_session || '').trim();
  const yearMatch = session.match(/\b(19\d{2}|20\d{2}|21\d{2})\b/);
  if (yearMatch) return yearMatch[1];
  return session;
}

/**
 * Resolves the semester label (e.g. Sem-2).
 */
function resolveSemesterLabel(paper) {
  const semNumRaw = paper?.semester?.semester_number;
  if (semNumRaw === undefined || semNumRaw === null || semNumRaw === '') return '';
  const semNum = sanitizeFilenamePart(semNumRaw);
  if (paper.semester.period_kind === 'annual_part') return `Part-${semNum}`;
  if (paper.semester.period_kind === 'coursework') return `Coursework-${semNum}`;
  return semNum ? `Sem-${semNum}` : '';
}

/**
 * Resolves the uppercase course/program code (e.g. BCA).
 */
function resolveCourseLabel(paper) {
  const program = paper?.academic_program || paper?.program;
  if (!program) return '';
  return sanitizeFilenamePart(
    program.code ? String(program.code).toUpperCase() : program.name || ''
  );
}

/**
 * Builds the clean student download attachment filename in the format:
 * <Subject>_Sem-<Semester>_<ExamOrAssessment>_<Course>_<Year>.pdf
 * Example (Semester Exam): Data_Structure_Sem-2_Semester_Exam_BCA_2026.pdf
 * Example (Internal Exam): Cyber_Security_and_Cyber_Law_Sem-1_CIA-1_BCA_2026.pdf
 */
export function buildPaperDownloadFilename(paper) {
  const subjectPart =
    paper?.scheme_subject?.subject_name ||
    paper?.offering_local_subject?.subject_name ||
    paper?.title ||
    paper?.scheme_subject?.subject_code ||
    paper?.offering_local_subject?.subject_code ||
    '';
  const semesterPart = resolveSemesterLabel(paper);
  const examPart = resolveExamLabel(paper);
  const coursePart = resolveCourseLabel(paper);
  const yearPart = resolveYearLabel(paper);

  const parts = [subjectPart, semesterPart, examPart, coursePart, yearPart, paper?.paper_variant === 'atkt' ? 'ATKT' : '']
    .map(sanitizeFilenamePart)
    .filter(Boolean);

  return `${parts.join('_') || 'question-paper'}.pdf`;
}
