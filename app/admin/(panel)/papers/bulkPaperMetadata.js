import { examCategoriesForPeriod } from '../../../../lib/academic-periods.mjs';
import { isPaperVariant } from '../../../../lib/paper-variant.js';
import {
  getAvailableAssessmentTypesForInstitution,
  getAvailableProgramsForInstitution,
  getAvailableSchemesForSelection,
  getAvailableSemestersForScheme,
  getAvailableSubjectsForSelection,
} from './paperUploadClient.js';
import {
  formatSessionWithYear, MAX_PDF_SIZE_BYTES, validatePaperHierarchySelection,
  validateSessionIncludesYear,
} from '../../../../lib/admin/paper-guards.js';

const romans = 'i ii iii iv v vi vii viii ix x xi xii'.split(' ');
const ordinal = (number) => number + (number % 100 >= 11 && number % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[number % 10] || 'th'));
const exams = {
  semester_exam: ['semester exam', 'end semester', 'end sem', 'ese', 'university exam'],
  annual_exam: ['annual exam', 'annual examination', 'annual part'],
  coursework_exam: ['coursework exam', 'coursework examination'],
  internal_exams: ['internal', 'internal exam', 'cia', 'midterm', 'mid term', 'sessional'],
};

export function bulkOptions(data, row) {
  const context = { ...data, ...row };
  const courseOfferings = data.offerings.filter((item) =>
    item.is_active !== false && item.institution_id === row.institutionId && item.academic_program_id === row.programId);
  const adoptedOfferings = courseOfferings.filter((item) =>
    data.adoptions.some((adoption) => adoption.institution_course_offering_id === item.id && adoption.academic_scheme_id === row.schemeId));
  return {
    institutionId: data.scopedInstitutions.filter((item) => item.is_active !== false),
    programId: getAvailableProgramsForInstitution(context),
    schemeId: getAvailableSchemesForSelection(context),
    semesterId: getAvailableSemestersForScheme(context),
    subjectValue: getAvailableSubjectsForSelection(context),
    categoryId: examCategoriesForPeriod(data.examinationCategories, data.semesters.find(s => s.id === row.semesterId)),
    assessmentTypeId: getAvailableAssessmentTypesForInstitution(context).filter((item) => item.examination_category_id === row.categoryId),
    courseOfferings,
    adoptedOfferings,
  };
}

export function optionValue(item) {
  return item.value || item.id;
}

export function selectedOption(options, row, field) {
  return options[field].find((item) => optionValue(item) === row[field]);
}

function tokens(value) {
  return String(value || '').normalize('NFKD').toLowerCase().replace(/\p{Mark}/gu, '')
    .match(/[a-z]+|[0-9]+/g) || [];
}

function matches(words, name) {
  let target = tokens(name);
  if (target.length > 1 && romans.includes(target.at(-1))) {
    target = [...target.slice(0, -1), String(romans.indexOf(target.at(-1)) + 1)];
  }
  if (!target.length) return false;
  const text = target.join('');
  if (text.length < 2) return false;
  return words.some((_, start) => {
    let span = '';
    for (const word of words.slice(start)) {
      const next = /^\d+$/.test(target.at(-1)) && romans.includes(word)
        ? String(romans.indexOf(word) + 1) : word;
      span += next;
      if (span === text) return true;
      if (!text.startsWith(span)) return false;
    }
    return false;
  });
}

function uniqueMatch(options, words, aliases) {
  const matched = options.filter((item) => aliases(item).some((alias) => matches(words, alias)));
  return matched.length === 1 ? optionValue(matched[0]) : '';
}

function named({ code, name, short_name, award_name }) {
  const initials = tokens(name).map((word) => word[0]).join('');
  return [code, name, short_name, award_name, initials.length >= 3 ? initials : ''];
}

export function suggestBulkMetadata(data, filename, defaults = {}) {
  const words = tokens(filename.replace(/\.pdf$/i, ''));
  const row = { ...defaults };
  if (words.includes('atkt')) row.atktHint = true;
  const set = (field, aliases, fallback) => {
    if (row[field]) return;
    const options = bulkOptions(data, row)[field];
    row[field] = uniqueMatch(options, words, aliases) || (fallback && options.length === 1 ? optionValue(options[0]) : '');
  };
  set('institutionId', named, Boolean(data.scopedInstitutionId));
  set('programId', named);
  set('schemeId', named, true);
  set('semesterId', (semester) => {
    const number = Number(semester.semester_number);
    const stems = semester.period_kind === 'annual_part' ? ['part', 'annual part']
      : semester.period_kind === 'coursework' ? ['coursework'] : ['semester', 'sem'];
    return [semester.name, ...stems.flatMap((stem) => [stem + ' ' + number, number + ' ' + stem, ordinal(number) + ' ' + stem,
      romans[number - 1] ? romans[number - 1] + ' ' + stem : ''])];
  });
  set('subjectValue', (subject) => named({ code: subject.subject_code, name: subject.subject_name }));
  set('categoryId', (category) => [category.display_name, ...(exams[category.category_code] || [])]);
  set('assessmentTypeId', named);
  const years = [...new Set(words.filter((word) => /^(19\d{2}|20\d{2}|21\d{2}|2200)$/.test(word)))];
  const compactRange = /(?:19|20|21)\d{2}\s*[-–/]\s*\d{2}(?!\d)/.test(filename);
  if (!row.examYear && !compactRange && years.length === 1) row.examYear = years[0];
  const sessions = ['May-June', 'Nov-Dec', 'Winter', 'Summer', 'Spring', 'Autumn', 'Monsoon']
    .filter((session) => matches(words, session) || (session === 'Nov-Dec' && matches(words, 'November December')));
  if (!row.examSession && row.examYear && sessions.length === 1) row.examSession = formatSessionWithYear(sessions[0], row.examYear);
  return row;
}

export function editBulkMetadata(data, row, patch) {
  const next = { ...row, ...patch };
  const fields = ['institutionId', 'programId', 'schemeId', 'semesterId', 'subjectValue', 'categoryId', 'assessmentTypeId'];
  for (const field of fields) {
    if (next[field] && !selectedOption(bulkOptions(data, next), next, field)) next[field] = '';
  }
  return next;
}

export function validateBulkRow(data, row) {
  if (!row.file || !/\.pdf$/i.test(row.file.name) || row.file.size <= 0 || row.file.size > MAX_PDF_SIZE_BYTES) {
    return { error: 'Choose a non-empty PDF up to 50 MiB.' };
  }
  const options = bulkOptions(data, row);
  const institution = selectedOption(options, row, 'institutionId');
  const program = selectedOption(options, row, 'programId');
  const scheme = selectedOption(options, row, 'schemeId');
  const semester = selectedOption(options, row, 'semesterId');
  const subject = selectedOption(options, row, 'subjectValue');
  const category = selectedOption(options, row, 'categoryId');
  const internal = category?.category_code === 'internal_exams';
  const assessment = internal ? selectedOption(options, row, 'assessmentTypeId') : null;
  if (!institution || !program || !scheme || !semester || !subject || !category || (internal && !assessment)) {
    return { error: 'Review missing academic details.' };
  }
  const hierarchy = validatePaperHierarchySelection({
    conductingInstitution: institution, program, scheme, semester, category, assessmentType: assessment,
    schemeSubject: subject.kind === 'scheme' ? { ...subject, academic_scheme_id: scheme.id, semester_id: semester.id } : null,
    localSubject: subject.kind === 'local' ? { ...subject, semester_id: semester.id,
      offering: { institution_id: institution.id, academic_program_id: program.id }, offeringAdoptedScheme: true } : null,
    hasInstitutionSchemeAdoption: options.adoptedOfferings.length > 0,
  });
  if (!hierarchy.valid) return { error: hierarchy.error };
  const session = validateSessionIncludesYear(row.examSession, row.examYear);
  if (!session.valid) return { error: 'Enter a session that includes the four-digit examination year.' };
  if (!isPaperVariant(row.paperVariant)) return { error: 'Choose Main or ATKT for this paper.' };

  return {
    file: row.file,
    conductingInstitutionId: institution.id,
    examinationCategoryId: category.id,
    assessmentTypeId: assessment?.id,
    academicProgramId: program.id,
    academicSchemeId: scheme.id,
    semesterId: semester.id,
    schemeSubjectId: subject.kind === 'scheme' ? subject.id : null,
    offeringLocalSubjectId: subject.kind === 'local' ? subject.id : null,
    paperVariant: row.paperVariant,
    examinationYear: session.year,
    examinationSession: session.session,
  };
}
