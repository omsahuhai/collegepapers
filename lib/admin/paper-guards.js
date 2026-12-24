import { externalExamCode, periodStorageKey } from '../academic-periods.mjs';
export const PAPER_MANAGEMENT_ROLES = ['super_admin', 'institution_admin', 'paper_editor'];
export const ALLOWED_STUDENT_CATEGORIES = ['regular', 'private'];
export const MAX_PDF_SIZE_BYTES = 52428800; // 50 MiB

/**
 * Normalizes a string into a storage-path-safe slug (mirrors lib/papers-storage.js).
 */
export function normalizePathSlug(str = '') {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_]/g, '')
    .replace(/-+/g, '-');
}

/**
 * Validates that examination_year is in [1900, 2200] and examination_session
 * explicitly includes that 4-digit year (preventing canonical storage path 409 collisions).
 */
export function validateSessionIncludesYear(examinationSession, examinationYear) {
  const examYear = Number(examinationYear);
  if (!Number.isInteger(examYear) || examYear < 1900 || examYear > 2200) {
    return {
      valid: false,
      error: "Field 'examination_year' must be an integer between 1900 and 2200.",
    };
  }

  if (typeof examinationSession !== 'string' || examinationSession.trim().length === 0) {
    return {
      valid: false,
      error: "Field 'examination_session' is required.",
    };
  }

  const trimmed = examinationSession.trim();
  const yearPattern = new RegExp(`(^|[^0-9])${examYear}([^0-9]|$)`);
  if (!yearPattern.test(trimmed)) {
    return {
      valid: false,
      error: `Examination session '${trimmed}' must include the examination year '${examYear}' (e.g., 'May-June ${examYear}' or 'Winter-${examYear}'). Canonical PDF storage paths are keyed by session, so omitting the year causes 409 path collisions across years.`,
    };
  }

  return {
    valid: true,
    year: examYear,
    session: trimmed,
  };
}

/**
 * Extracts a plausible 4-digit examination year (1990-2099) from a PDF filename for bulk prefill.
 */
export function extractYearFromFilename(filename = '') {
  const base = String(filename || '').replace(/\.pdf$/i, '');
  const match = base.match(/(?:^|[^0-9])(199[0-9]|20[0-9]{2})(?:[^0-9]|$)/);
  return match ? Number(match[1]) : null;
}

/**
 * Formats a session label with the given year unless it already contains that year.
 */
export function formatSessionWithYear(sessionPattern = 'Winter', year) {
  const cleanYear = Number(year);
  const base = String(sessionPattern || 'Winter').trim() || 'Winter';
  if (!Number.isInteger(cleanYear) || cleanYear < 1900 || cleanYear > 2200) {
    return base;
  }
  const yearPattern = new RegExp(`(^|[^0-9])${cleanYear}([^0-9]|$)`);
  if (yearPattern.test(base)) {
    return base;
  }
  // Strip any stale 4-digit year suffix before appending the new year
  const stripped = base.replace(/[\s_-]+(19\d{2}|20\d{2})$/, '').trim() || 'Winter';
  return `${stripped} ${cleanYear}`;
}

/**
 * Checks whether an authenticated admin role set or normalized session can manage papers
 * for the given conducting_institution_id.
 */
export function canRoleManageInstitutionPaper(rolesOrSession, targetInstitutionId) {
  if (!targetInstitutionId) return false;

  if (Array.isArray(rolesOrSession)) {
    if (rolesOrSession.some((r) => r.role === 'super_admin' && r.is_active !== false)) {
      return true;
    }
    return rolesOrSession.some(
      (r) =>
        r.is_active !== false &&
        (r.role === 'institution_admin' || r.role === 'paper_editor') &&
        r.institution_id === targetInstitutionId
    );
  }

  const session = rolesOrSession;
  if (!session || session.status !== 'authorized') return false;
  if (session.role === 'super_admin') return true;
  if (session.role === 'institution_admin' || session.role === 'paper_editor') {
    return Boolean(session.institutionId && session.institutionId === targetInstitutionId);
  }
  return false;
}

/**
 * Normalizes and validates student eligibility categories against examination category rules (D5).
 */
export function validateStudentCategoriesForExam(studentCategories, categoryCode) {
  const rawList =
    Array.isArray(studentCategories) && studentCategories.length > 0
      ? studentCategories
      : ['regular'];

  const normalized = [];
  const seen = new Set();
  for (const item of rawList) {
    const code = String(item || '').trim().toLowerCase();
    if (!ALLOWED_STUDENT_CATEGORIES.includes(code)) {
      return {
        valid: false,
        error: `Invalid student category '${code}'. Allowed values are 'regular' and 'private'.`,
      };
    }
    if (!seen.has(code)) {
      seen.add(code);
      normalized.push(code);
    }
  }

  if (normalized.length === 0) {
    return {
      valid: false,
      error: 'At least one student eligibility category (regular or private) is required.',
    };
  }

  if (categoryCode === 'internal_exams' && normalized.includes('private')) {
    return {
      valid: false,
      error:
        'Category Invariant Violation: Internal examination papers cannot have Private student eligibility.',
    };
  }

  return { valid: true, categories: normalized };
}

/**
 * Validates cross-entity academic hierarchy consistency for a paper upload request.
 * Pure check on loaded DB entities so API routes return clean 400 errors instead of 500s.
 */
export function validatePaperHierarchySelection({
  conductingInstitution,
  program,
  scheme,
  semester,
  schemeSubject = null,
  localSubject = null,
  category,
  assessmentType = null,
  hasInstitutionSchemeAdoption = false,
}) {
  if (!conductingInstitution) {
    return { valid: false, status: 400, error: 'conducting_institution_id not found.' };
  }
  if (!program) {
    return { valid: false, status: 400, error: 'academic_program_id not found.' };
  }
  if (!scheme) {
    return { valid: false, status: 400, error: 'academic_scheme_id not found.' };
  }
  if (scheme.academic_program_id !== program.id) {
    return {
      valid: false,
      status: 400,
      error: 'Selected academic scheme does not belong to the selected academic program.',
    };
  }
  if (!semester) {
    return { valid: false, status: 400, error: 'semester_id not found.' };
  }
  if (semester.academic_scheme_id !== scheme.id) {
    return {
      valid: false,
      status: 400,
      error: 'Selected semester does not belong to the selected academic scheme.',
    };
  }
  if (!category) {
    return { valid: false, status: 400, error: 'examination_category_id not found.' };
  }

  const examCode = externalExamCode(semester.period_kind);
  if (!examCode || (category.category_code !== 'internal_exams' && category.category_code !== examCode)) {
    return { valid: false, status: 400, error: 'Exam type does not match the academic period.' };
  }
  const isAuthorityExamFallback =
    category.category_code === examCode &&
    scheme.authority_institution_id === conductingInstitution.id;

  if (!hasInstitutionSchemeAdoption && !isAuthorityExamFallback) {
    return {
      valid: false,
      status: 400,
      error:
        'Selected academic scheme has not been adopted by any course offering of the conducting institution.',
    };
  }

  if (schemeSubject && localSubject) {
    return {
      valid: false,
      status: 400,
      error: 'Exactly one of scheme_subject_id or offering_local_subject_id must be provided.',
    };
  }
  if (!schemeSubject && !localSubject) {
    return {
      valid: false,
      status: 400,
      error: 'Selected subject was not found.',
    };
  }

  if (schemeSubject) {
    if (
      schemeSubject.academic_scheme_id !== scheme.id ||
      schemeSubject.semester_id !== semester.id
    ) {
      return {
        valid: false,
        status: 400,
        error: 'Selected scheme subject does not belong to the selected scheme and semester.',
      };
    }
  }

  if (localSubject) {
    if (localSubject.semester_id !== semester.id) {
      return {
        valid: false,
        status: 400,
        error: 'Selected local subject does not belong to the selected semester.',
      };
    }
    const offeringInstId = localSubject.offering?.institution_id;
    const offeringProgId = localSubject.offering?.academic_program_id;
    if (offeringInstId !== conductingInstitution.id) {
      return {
        valid: false,
        status: 400,
        error: 'Selected local subject does not belong to the conducting institution.',
      };
    }
    if (offeringProgId !== program.id) {
      return {
        valid: false,
        status: 400,
        error: 'Selected local subject does not belong to the selected academic program.',
      };
    }
    if (!localSubject.offeringAdoptedScheme) {
      return {
        valid: false,
        status: 400,
        error:
          'Selected local subject offering has not adopted the selected academic scheme.',
      };
    }
  }

  if (category.category_code === 'internal_exams') {
    if (!assessmentType) {
      return {
        valid: false,
        status: 400,
        error: 'Internal examination papers require a valid assessment_type_id.',
      };
    }
    if (assessmentType.institution_id !== conductingInstitution.id) {
      return {
        valid: false,
        status: 400,
        error: 'assessment_type does not belong to the conducting institution.',
      };
    }
    if (assessmentType.examination_category_id !== category.id) {
      return {
        valid: false,
        status: 400,
        error: 'assessment_type does not belong to the internal_exams category.',
      };
    }
  } else if (assessmentType) {
    return {
      valid: false,
      status: 400,
      error: 'External examination papers cannot have an assessment_type_id.',
    };
  }

  return { valid: true };
}

/**
 * Evaluates whether hard-deleting a paper row is allowed (Task 8.10: processed and
 * published papers are now safely deletable with comparison group cleanup + recompute,
 * guarded by exact typed-name confirmation when requested).
 */
export function evaluatePaperDeletionSafety({
  paper,
  confirmName = undefined,
}) {
  if (!paper) {
    return { allowed: false, status: 404, reason: 'not_found', error: 'Paper not found.' };
  }

  if (confirmName !== undefined) {
    const expected = String(
      paper.title || paper.original_filename || paper.storage_path?.split('/').pop() || paper.id
    ).trim();
    if (String(confirmName || '').trim() !== expected) {
      return {
        allowed: false,
        status: 400,
        reason: 'confirm_name_mismatch',
        expectedName: expected,
        error: `Confirmation required: type exact paper name "${expected}" to permanently delete.`,
      };
    }
  }

  return { allowed: true, reason: null, error: null };
}

/**
 * Parses paper deletion parameters from either a JSON body (POST or DELETE-with-body)
 * or URL query parameters (proxy-safe DELETE without a request body).
 */
export async function parsePaperDeleteRequest(request) {
  const { searchParams } = new URL(request.url, 'http://localhost');
  let body = {};
  const rawBody = typeof request.text === 'function' ? await request.text() : '';

  if (rawBody.trim().length > 0) {
    try {
      const parsed = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, status: 400, error: 'Invalid JSON request body.' };
      }
      body = parsed;
    } catch {
      return { ok: false, status: 400, error: 'Invalid JSON request body.' };
    }
  } else if (request.method !== 'DELETE' && !searchParams.has('paper_id')) {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }

  const hasBodyConfirm = Object.prototype.hasOwnProperty.call(body, 'confirm');
  const hasBodyConfirmName = Object.prototype.hasOwnProperty.call(body, 'confirm_name');

  const paper_id = body.paper_id ?? searchParams.get('paper_id') ?? undefined;
  const confirm = hasBodyConfirm
    ? body.confirm === true
    : searchParams.get('confirm') === 'true';
  const confirm_name = hasBodyConfirmName
    ? body.confirm_name
    : searchParams.has('confirm_name')
      ? searchParams.get('confirm_name')
      : undefined;

  return {
    ok: true,
    paper_id,
    confirm,
    confirm_name,
  };
}

/**
 * Client/server preview of the canonical storage path built by lib/papers-storage.js.
 */
export function previewCanonicalStoragePath({
  authorityCode,
  programCode,
  schemeCode,
  semesterNumber,
  periodKind,
  subjectCode,
  categoryCode,
  session,
  assessmentCode = null,
}) {
  const authSeg = normalizePathSlug(authorityCode || 'univ');
  const progSeg = normalizePathSlug(programCode || 'prog');
  const schemeSeg = normalizePathSlug(schemeCode || 'scheme');
  const semSeg = periodStorageKey(periodKind, semesterNumber || 1);
  const subjSeg = normalizePathSlug(subjectCode || 'subject');
  const catSeg = (categoryCode || 'semester_exam').replaceAll('_', '-');
  const sessionSeg = normalizePathSlug(session || 'archive');

  const filename = assessmentCode
    ? `${sessionSeg}/${normalizePathSlug(assessmentCode)}.pdf`
    : `${sessionSeg}.pdf`;

  return `question-papers/${authSeg}/${progSeg}/${schemeSeg}/${semSeg}/${subjSeg}/${catSeg}/${filename}`;
}
