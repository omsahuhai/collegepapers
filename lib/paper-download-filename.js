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
 * Resolves the compact course-semester label (e.g. BCA-3).
 */
function resolveCourseSemesterLabel(paper) {
  const program = paper?.academic_program || paper?.program;
  const courseCode = sanitizeFilenamePart(
    program?.code ? String(program.code).toUpperCase() : program?.name || ''
  );
  const semNumRaw = paper?.semester?.semester_number;
  const semNum =
    semNumRaw !== undefined && semNumRaw !== null && semNumRaw !== ''
      ? sanitizeFilenamePart(semNumRaw)
      : '';

  if (courseCode && semNum) return `${courseCode}-${semNum}`;
  if (courseCode) return courseCode;
  if (semNum) return `Sem-${semNum}`;
  return '';
}

/**
 * Builds the clean student download attachment filename in the format:
 * <ExamOrAssessment>_<Subject>_<Year>_<Course>-<Semester>_<InstitutionCode>.pdf
 * Example: CIA-1_Cyber_Security_and_Cyber_Law_2026_BCA-3_SAGEMMC.pdf
 */
export function buildPaperDownloadFilename(paper) {
  const examPart = resolveExamLabel(paper);
  const subjectPart =
    paper?.scheme_subject?.subject_name ||
    paper?.offering_local_subject?.subject_name ||
    paper?.title ||
    paper?.scheme_subject?.subject_code ||
    paper?.offering_local_subject?.subject_code ||
    '';
  const yearPart = resolveYearLabel(paper);
  const courseSemesterPart = resolveCourseSemesterLabel(paper);
  const institutionPart = paper?.conducting_institution?.code
    ? String(paper.conducting_institution.code).trim().toUpperCase()
    : '';

  const parts = [examPart, subjectPart, yearPart, courseSemesterPart, institutionPart]
    .map(sanitizeFilenamePart)
    .filter(Boolean);

  return `${parts.join('_') || 'question-paper'}.pdf`;
}
