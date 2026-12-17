'use client';

import {
  MAX_PDF_SIZE_BYTES,
  previewCanonicalStoragePath,
  validateSessionIncludesYear,
} from '../../../../lib/admin/paper-guards.js';

/**
 * Resolves available academic programs for a selected conducting institution.
 * Includes programs from active offerings at the institution, plus programs of schemes
 * where the institution is the authority_institution_id (for university-level semester exams).
 */
export function getAvailableProgramsForInstitution({
  institutionId,
  programs = [],
  offerings = [],
  schemes = [],
}) {
  if (!institutionId) return [];
  const offProgramIds = new Set(
    offerings
      .filter((o) => o.institution_id === institutionId && o.is_active !== false)
      .map((o) => o.academic_program_id)
  );
  const authProgramIds = new Set(
    schemes
      .filter((s) => s.authority_institution_id === institutionId && s.is_active !== false)
      .map((s) => s.academic_program_id)
  );
  const allowedIds = new Set([...offProgramIds, ...authProgramIds]);
  return programs.filter((p) => allowedIds.has(p.id));
}

/**
 * Resolves schemes available for (institutionId, programId):
 * - Schemes adopted by this institution's offerings for the program, OR
 * - Schemes owned by this institution (authority_institution_id) for semester exams.
 */
export function getAvailableSchemesForSelection({
  institutionId,
  programId,
  schemes = [],
  offerings = [],
  adoptions = [],
}) {
  if (!institutionId || !programId) return [];

  const matchingOfferingIds = new Set(
    offerings
      .filter(
        (o) =>
          o.institution_id === institutionId &&
          o.academic_program_id === programId &&
          o.is_active !== false
      )
      .map((o) => o.id)
  );

  const adoptedSchemeIds = new Set(
    adoptions
      .filter((a) => matchingOfferingIds.has(a.institution_course_offering_id))
      .map((a) => a.academic_scheme_id)
  );

  return schemes.filter(
    (s) =>
      s.is_active !== false && s.academic_program_id === programId &&
      (adoptedSchemeIds.has(s.id) || s.authority_institution_id === institutionId)
  );
}

/**
 * Resolves semesters belonging to the selected scheme.
 */
export function getAvailableSemestersForScheme({ schemeId, semesters = [] }) {
  if (!schemeId) return [];
  return semesters
    .filter((s) => s.academic_scheme_id === schemeId)
    .sort((a, b) => Number(a.semester_number || 0) - Number(b.semester_number || 0));
}

/**
 * Surfaces both shared scheme_subjects and this institution's offering_local_subjects
 * for the selected (institutionId, programId, schemeId, semesterId).
 */
export function getAvailableSubjectsForSelection({
  institutionId,
  programId,
  schemeId,
  semesterId,
  schemeSubjects = [],
  localSubjects = [],
  offerings = [],
  adoptions = [],
}) {
  if (!institutionId || !programId || !schemeId || !semesterId) return [];

  const schemeItems = schemeSubjects
    .filter((s) => s.is_active !== false && s.academic_scheme_id === schemeId && s.semester_id === semesterId)
    .map((s) => ({
      value: `scheme:${s.id}`,
      kind: 'scheme',
      id: s.id,
      subject_code: s.subject_code,
      subject_name: s.subject_name,
      is_active: s.is_active,
      label: `${s.subject_name} (${s.subject_code}) — Scheme Subject`,
    }));

  const adoptedOfferingIds = new Set(
    adoptions
      .filter((a) => a.academic_scheme_id === schemeId)
      .map((a) => a.institution_course_offering_id)
  );

  const matchingOfferingIds = new Set(
    offerings
      .filter(
        (o) =>
          o.institution_id === institutionId &&
          o.academic_program_id === programId &&
          adoptedOfferingIds.has(o.id)
      )
      .map((o) => o.id)
  );

  const localItems = localSubjects
    .filter(
      (ls) =>
        ls.is_active !== false && ls.semester_id === semesterId &&
        matchingOfferingIds.has(ls.institution_course_offering_id)
    )
    .map((ls) => ({
      value: `local:${ls.id}`,
      kind: 'local',
      id: ls.id,
      subject_code: ls.subject_code,
      subject_name: ls.subject_name,
      is_active: ls.is_active,
      label: `${ls.subject_name} (${ls.subject_code}) — Local Elective`,
    }));

  return [...schemeItems, ...localItems];
}

export function getAvailableAssessmentTypesForInstitution({
  institutionId,
  assessmentTypes = [],
}) {
  if (!institutionId) return [];
  return assessmentTypes.filter(
    (at) => at.institution_id === institutionId && at.is_active !== false
  );
}

/**
 * Uploads a File object directly to a Supabase signed upload URL with real progress callbacks.
 */
export function uploadFileToSignedUrl(signedUrl, file, onProgress) {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('cacheControl', '3600');
    formData.append('', file);

    if (typeof XMLHttpRequest === 'undefined') {
      fetch(signedUrl, {
        method: 'PUT',
        headers: { 'x-upsert': 'false' },
        body: formData,
      })
        .then(async (res) => {
          if (!res.ok) {
            const text = await res.text().catch(() => '');
            throw new Error(`Storage upload failed (${res.status}): ${text || res.statusText}`);
          }
          onProgress?.(100);
          resolve();
        })
        .catch(reject);
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open('PUT', signedUrl, true);
    xhr.setRequestHeader('x-upsert', 'false');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress?.(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        let message = `Storage upload failed (${xhr.status})`;
        try {
          const parsed = JSON.parse(xhr.responseText);
          message = parsed?.message || parsed?.error || message;
        } catch {
          if (xhr.responseText) message = `${message}: ${xhr.responseText}`;
        }
        reject(new Error(message));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error uploading PDF to signed storage URL.'));
    };

    xhr.send(formData);
  });
}

export async function requestPaperUploadIntent({
  file, conductingInstitutionId, examinationCategoryId, assessmentTypeId, academicProgramId,
  academicSchemeId, semesterId, schemeSubjectId, offeringLocalSubjectId,
  examinationYear, examinationSession, title, studentCategories, clientUploadId, checkOnly = false,
}) {
  const response = await fetch('/api/upload/intent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conducting_institution_id: conductingInstitutionId,
      examination_category_id: examinationCategoryId,
      assessment_type_id: assessmentTypeId || null,
      academic_program_id: academicProgramId,
      academic_scheme_id: academicSchemeId,
      semester_id: semesterId,
      scheme_subject_id: schemeSubjectId || null,
      offering_local_subject_id: offeringLocalSubjectId || null,
      examination_year: examinationYear,
      examination_session: examinationSession,
      title: typeof title === 'string' && title.trim() ? title.trim() : null,
      original_filename: file.name,
      file_size_bytes: file.size,
      student_categories: studentCategories,
      client_upload_id: clientUploadId,
      check_only: checkOnly,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || (checkOnly ? !data.success : !data.paper_id || !data.signed_url)) {
    const error = new Error(data.error || `Could not check upload details (${response.status}).`);
    if (response.status === 409 && data.code === 'PAPER_INTENT_DUPLICATE_NO_WRITE') {
      error.code = data.code;
      error.existingPaperId = data.existing_paper_id;
    }
    throw error;
  }
  return data;
}

/**
 * Single canonical upload + finalize + optional publish pipeline shared by BOTH
 * Single Paper Upload and Bulk Paper Upload.
 * Retains the original draft when an upload is interrupted.
 */
export async function uploadSinglePaperPipeline({
  file,
  conductingInstitutionId,
  examinationCategoryId,
  assessmentTypeId = null,
  academicProgramId,
  academicSchemeId,
  semesterId,
  schemeSubjectId = null,
  offeringLocalSubjectId = null,
  examinationYear,
  examinationSession,
  studentCategories = ['regular'],
  title = '',
  publishNow = false,
  clientUploadId = null,
  onStageChange = null,
  onPaperId = null,
  onIntent = null,
  onUploadProgress = null,
}) {
  if (!file) {
    throw new Error('No PDF file selected.');
  }
  if (!String(file.name || '').toLowerCase().endsWith('.pdf')) {
    throw new Error(`File '${file.name}' must have a .pdf extension.`);
  }
  if (file.size === 0) {
    throw new Error(`File '${file.name}' is empty (0 bytes).`);
  }
  if (file.size > MAX_PDF_SIZE_BYTES) {
    throw new Error(
      `File '${file.name}' exceeds the 50 MiB limit (${(file.size / (1024 * 1024)).toFixed(1)} MiB).`
    );
  }

  const sessionCheck = validateSessionIncludesYear(examinationSession, examinationYear);
  if (!sessionCheck.valid) {
    throw new Error(sessionCheck.error);
  }

  onStageChange?.('creating_intent');
  const intentData = await requestPaperUploadIntent({
    file, conductingInstitutionId, examinationCategoryId, assessmentTypeId, academicProgramId,
    academicSchemeId, semesterId, schemeSubjectId, offeringLocalSubjectId,
    examinationYear: sessionCheck.year, examinationSession: sessionCheck.session,
    title, studentCategories, clientUploadId,
  });

  const paperId = intentData.paper_id;
  onPaperId?.(paperId);
  onIntent?.({ paperId, signedUrl: intentData.signed_url });
  let finalizeDispatched = false;
  let finalized = false;

  try {
    onStageChange?.('uploading');
    await uploadFileToSignedUrl(intentData.signed_url, file, onUploadProgress);

    onStageChange?.('finalizing');
    finalizeDispatched = true;
    const finalizeRes = await fetch('/api/upload/finalize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: paperId }),
    });
    const finalizeData = await finalizeRes.json().catch(() => ({}));
    if (!finalizeRes.ok || !finalizeData?.success) {
      throw new Error(finalizeData?.error || `Finalize failed (${finalizeRes.status}).`);
    }

    finalized = true;
    let finalPaper = finalizeData.paper;
    let aiJob = null;

    if (publishNow) {
      onStageChange?.('publishing');
      const pubRes = await fetch('/api/papers/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paper_id: paperId }),
      });
      const pubData = await pubRes.json().catch(() => ({}));
      if (!pubRes.ok || !pubData?.success) {
        throw new Error(pubData?.error || `Publish failed (${pubRes.status}).`);
      }
      finalPaper = pubData.paper;
      aiJob = pubData.ai_job || null;
    }

    onStageChange?.('done');
    return {
      paper: finalPaper,
      aiJob,
      published: Boolean(publishNow),
    };
  } catch (err) {
    // A finalization request may have committed even if its response was lost.
    if (finalizeDispatched && !finalized) {
      const message = err instanceof Error ? err.message : 'Finalization could not be confirmed.';
      throw new Error(`${message} Check the existing paper in Papers before retrying.`);
    }
    throw err;
  }
}

export function computeStoragePathPreview({
  conductingInstitution,
  program,
  scheme,
  semester,
  subject,
  categoryCode,
  session,
  assessmentType,
}) {
  if (!conductingInstitution || !program || !scheme || !semester || !subject) return '';
  const authorityCode =
    categoryCode === 'internal_exams'
      ? conductingInstitution.code
      : scheme.authority?.code || conductingInstitution.code;
  return previewCanonicalStoragePath({
    authorityCode,
    programCode: program.code,
    schemeCode: scheme.code,
    semesterNumber: semester.semester_number,
    subjectCode: subject.subject_code,
    categoryCode: categoryCode || 'semester_exam',
    session: session || 'session-year',
    assessmentCode: categoryCode === 'internal_exams' ? assessmentType?.code || 'assessment' : null,
  });
}
