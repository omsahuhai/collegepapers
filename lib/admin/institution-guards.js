export const INSTITUTION_TYPES = [
  'university',
  'affiliated_college',
  'autonomous_college',
];

export const RELATIONSHIP_TYPES = [
  'affiliated_to',
  'constituent_of',
  'partner_of',
  'autonomous_successor_of',
];

/**
 * Evaluates server-side structural safety for institution edits.
 * Hard-blocks mutations that would corrupt student catalogue discovery,
 * storage keys, authority schemes, or published paper visibility.
 */
export function evaluateInstitutionEditRisk({
  existing,
  updates,
  dependencies,
  confirmRiskyChange = false,
}) {
  if (!existing) {
    return { allowed: false, status: 404, error: 'Institution not found.' };
  }

  if (
    updates.code !== undefined &&
    String(updates.code).trim().toLowerCase() !== existing.code
  ) {
    return {
      allowed: false,
      status: 409,
      error:
        'Institution code cannot be changed after creation because storage paths, public URLs, and saved bookmarks depend on it.',
    };
  }

  const nextType = updates.institution_type;
  const isTypeChange =
    nextType !== undefined && nextType !== existing.institution_type;

  if (isTypeChange) {
    if ((dependencies?.publishedPapers || 0) > 0) {
      return {
        allowed: false,
        status: 409,
        error: `Cannot change institution_type while ${dependencies.publishedPapers} published paper(s) exist for this institution. Changing type alters public catalogue routing and breaks discovery.`,
      };
    }

    if (existing.institution_type === 'university') {
      const blockers = [];
      if ((dependencies?.authoritySchemes || 0) > 0) {
        blockers.push(`${dependencies.authoritySchemes} academic scheme(s)`);
      }
      if ((dependencies?.parentRelationships || 0) > 0) {
        blockers.push(`${dependencies.parentRelationships} parent relationship(s)`);
      }
      if ((dependencies?.awardingOrExamOfferings || 0) > 0) {
        blockers.push(
          `${dependencies.awardingOrExamOfferings} awarding/exam authority offering(s)`
        );
      }
      if (blockers.length > 0) {
        return {
          allowed: false,
          status: 409,
          error: `Cannot change university type while ${blockers.join(', ')} reference this institution.`,
        };
      }
    }

    if (
      existing.institution_type === 'affiliated_college' &&
      (dependencies?.activeChildAffiliations || 0) > 0
    ) {
      return {
        allowed: false,
        status: 409,
        error: `End ${dependencies.activeChildAffiliations} active 'affiliated_to' relationship(s) before changing an affiliated college to ${nextType}.`,
      };
    }
  }

  const isDeactivating =
    updates.is_active === false && existing.is_active === true;

  if (isDeactivating && (dependencies?.publishedPapers || 0) > 0 && !confirmRiskyChange) {
    return {
      allowed: false,
      status: 409,
      requiresConfirmation: true,
      error: `Deactivating an institution with ${dependencies.publishedPapers} published paper(s) immediately hides it and its papers from the public portal. Explicit confirmation is required.`,
    };
  }

  return { allowed: true };
}

export const CURRICULUM_READ_ROLES = ['super_admin', 'institution_admin', 'paper_editor'];
export const CURRICULUM_GLOBAL_WRITE_ROLES = ['super_admin'];
export const CURRICULUM_INSTITUTION_WRITE_ROLES = ['super_admin', 'institution_admin'];

export function canWriteGlobalCurriculum(session) {
  return Boolean(session && session.status === 'authorized' && session.role === 'super_admin');
}

export function canWriteInstitutionCurriculum(session, targetInstitutionId) {
  if (!session || session.status !== 'authorized') return false;
  if (session.role === 'super_admin') return Boolean(targetInstitutionId);
  if (session.role === 'institution_admin') {
    return Boolean(session.institutionId && session.institutionId === targetInstitutionId);
  }
  return false;
}

export function resolveCurriculumInstitutionScope(session, requestedInstitutionId = null) {
  if (!session || session.status !== 'authorized') {
    return { allowed: false, status: 401, error: 'Authentication required.' };
  }
  if (!CURRICULUM_READ_ROLES.includes(session.role)) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Insufficient administrative privileges.',
    };
  }
  if (session.role === 'super_admin') {
    return {
      allowed: true,
      institutionId: requestedInstitutionId || null,
      canWriteGlobal: true,
      canWriteInstitutionOwned: true,
    };
  }
  if (!session.institutionId) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Missing institution scope.',
    };
  }
  if (requestedInstitutionId && requestedInstitutionId !== session.institutionId) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Insufficient administrative privileges for this institution.',
    };
  }
  return {
    allowed: true,
    institutionId: session.institutionId,
    canWriteGlobal: false,
    canWriteInstitutionOwned: session.role === 'institution_admin',
  };
}

export function evaluateProgramEditRisk({
  existing,
  updates,
  dependencies,
  confirmRiskyChange = false,
}) {
  if (!existing) {
    return { allowed: false, status: 404, error: 'Academic program not found.' };
  }
  if (
    updates.code !== undefined &&
    String(updates.code).trim().toLowerCase() !== existing.code
  ) {
    return {
      allowed: false,
      status: 409,
      error:
        'Program code cannot be changed after creation because storage paths and public URLs depend on it.',
    };
  }

  const isDeactivating = updates.is_active === false && existing.is_active === true;
  const affectedCount =
    (dependencies?.schemes || 0) +
    (dependencies?.offerings || 0) +
    (dependencies?.publishedPapers || 0);
  if (isDeactivating && affectedCount > 0 && !confirmRiskyChange) {
    return {
      allowed: false,
      status: 409,
      requiresConfirmation: true,
      error: `Deactivating this program affects ${dependencies?.schemes || 0} scheme(s), ${dependencies?.offerings || 0} offering(s), and ${dependencies?.publishedPapers || 0} published paper(s). Explicit confirmation is required.`,
    };
  }

  return { allowed: true };
}

export function evaluateSchemeEditRisk({
  existing,
  updates,
  dependencies,
  confirmRiskyChange = false,
}) {
  if (!existing) {
    return { allowed: false, status: 404, error: 'Academic scheme not found.' };
  }
  if (
    updates.code !== undefined &&
    String(updates.code).trim().toLowerCase() !== existing.code
  ) {
    return {
      allowed: false,
      status: 409,
      error:
        'Scheme code cannot be changed after creation because storage paths and bookmarks depend on it.',
    };
  }
  if (
    updates.academic_program_id !== undefined &&
    updates.academic_program_id !== existing.academic_program_id
  ) {
    return {
      allowed: false,
      status: 409,
      error:
        'Academic program cannot be changed on an existing scheme because offering adoptions and papers enforce program alignment.',
    };
  }

  const hasStructuralLinks =
    (dependencies?.adoptions || 0) > 0 ||
    (dependencies?.publishedPapers || 0) > 0 ||
    (dependencies?.totalPapers || 0) > 0 ||
    (dependencies?.comparisonGroups || 0) > 0;

  if (
    updates.authority_institution_id !== undefined &&
    updates.authority_institution_id !== existing.authority_institution_id &&
    hasStructuralLinks
  ) {
    return {
      allowed: false,
      status: 409,
      error: `Cannot reassign authority institution while ${dependencies?.adoptions || 0} adoption(s), ${dependencies?.totalPapers || 0} paper(s), or ${dependencies?.comparisonGroups || 0} comparison group(s) reference this scheme.`,
    };
  }

  const isDeactivating = updates.is_active === false && existing.is_active === true;
  const startIncreased =
    updates.effective_batch_start !== undefined &&
    Number(updates.effective_batch_start) > existing.effective_batch_start;
  const endNarrowed =
    updates.effective_batch_end !== undefined &&
    updates.effective_batch_end !== null &&
    (existing.effective_batch_end === null ||
      Number(updates.effective_batch_end) < existing.effective_batch_end);

  if ((isDeactivating || startIncreased || endNarrowed) && hasStructuralLinks && !confirmRiskyChange) {
    return {
      allowed: false,
      status: 409,
      requiresConfirmation: true,
      error: `This edit affects a scheme with ${dependencies?.adoptions || 0} college adoption(s), ${dependencies?.publishedPapers || 0} published paper(s), and ${dependencies?.comparisonGroups || 0} AI comparison group(s). Explicit confirmation is required.`,
    };
  }

  return { allowed: true };
}

export function evaluateSchemeSubjectEditRisk({
  existing,
  updates,
  dependencies,
  confirmRiskyChange = false,
}) {
  if (!existing) {
    return { allowed: false, status: 404, error: 'Scheme subject not found.' };
  }
  const paperOrGroupCount =
    (dependencies?.publishedPapers || 0) +
    (dependencies?.totalPapers || 0) +
    (dependencies?.comparisonGroups || 0);

  if (
    updates.subject_code !== undefined &&
    String(updates.subject_code).trim() !== existing.subject_code &&
    paperOrGroupCount > 0
  ) {
    return {
      allowed: false,
      status: 409,
      error: `Cannot change subject_code while ${dependencies?.totalPapers || 0} paper(s) or ${dependencies?.comparisonGroups || 0} comparison group(s) depend on it.`,
    };
  }
  if (
    updates.semester_id !== undefined &&
    updates.semester_id !== existing.semester_id &&
    paperOrGroupCount > 0
  ) {
    return {
      allowed: false,
      status: 409,
      error: `Cannot move subject to another semester while ${dependencies?.totalPapers || 0} paper(s) or ${dependencies?.comparisonGroups || 0} comparison group(s) depend on it.`,
    };
  }

  const isDeactivating = updates.is_active === false && existing.is_active === true;
  if (
    isDeactivating &&
    ((dependencies?.publishedPapers || 0) > 0 || (dependencies?.comparisonGroups || 0) > 0) &&
    !confirmRiskyChange
  ) {
    return {
      allowed: false,
      status: 409,
      requiresConfirmation: true,
      error: `Deactivating this subject hides it from future uploads while ${dependencies?.publishedPapers || 0} published paper(s) and ${dependencies?.comparisonGroups || 0} comparison group(s) reference it. Explicit confirmation is required.`,
    };
  }

  return { allowed: true };
}

export function evaluateOfferingEditRisk({
  existing,
  updates,
  dependencies,
  confirmRiskyChange = false,
}) {
  if (!existing) {
    return { allowed: false, status: 404, error: 'Offering not found.' };
  }
  if (
    updates.code !== undefined &&
    String(updates.code).trim().toLowerCase() !== existing.code
  ) {
    return {
      allowed: false,
      status: 409,
      error: 'Offering code cannot be changed after creation because public URLs depend on it.',
    };
  }
  if (updates.institution_id !== undefined && updates.institution_id !== existing.institution_id) {
    return {
      allowed: false,
      status: 409,
      error: 'Offering institution_id cannot be reassigned after creation.',
    };
  }
  if (
    updates.academic_program_id !== undefined &&
    updates.academic_program_id !== existing.academic_program_id
  ) {
    return {
      allowed: false,
      status: 409,
      error: 'Offering academic_program_id cannot be changed after creation.',
    };
  }

  const isDeactivating = updates.is_active === false && existing.is_active === true;
  const authorityChanged =
    (updates.awarding_institution_id !== undefined &&
      updates.awarding_institution_id !== existing.awarding_institution_id) ||
    (updates.examination_authority_id !== undefined &&
      updates.examination_authority_id !== existing.examination_authority_id);

  if (
    (isDeactivating || authorityChanged) &&
    ((dependencies?.publishedPapers || 0) > 0 || (dependencies?.adoptions || 0) > 0) &&
    !confirmRiskyChange
  ) {
    return {
      allowed: false,
      status: 409,
      requiresConfirmation: true,
      error: `This edit impacts an offering with ${dependencies?.adoptions || 0} scheme adoption(s) and ${dependencies?.publishedPapers || 0} published paper(s). Explicit confirmation is required.`,
    };
  }

  return { allowed: true };
}

export function evaluateAdoptionEditRisk({
  existing,
  updates,
  dependencies,
  confirmRiskyChange = false,
}) {
  if (!existing) {
    return { allowed: false, status: 404, error: 'Scheme adoption not found.' };
  }
  if (
    updates.academic_scheme_id !== undefined &&
    updates.academic_scheme_id !== existing.academic_scheme_id
  ) {
    return {
      allowed: false,
      status: 409,
      error:
        'Adopted academic_scheme_id cannot be overwritten; create a non-overlapping batch adoption for the newer curriculum version instead.',
    };
  }
  if (
    updates.institution_course_offering_id !== undefined &&
    updates.institution_course_offering_id !== existing.institution_course_offering_id
  ) {
    return {
      allowed: false,
      status: 409,
      error: 'Offering reference on an existing adoption cannot be reassigned.',
    };
  }

  const batchChanged =
    (updates.batch_start !== undefined && Number(updates.batch_start) !== existing.batch_start) ||
    (updates.batch_end !== undefined &&
      (updates.batch_end === null ? null : Number(updates.batch_end)) !== existing.batch_end);

  if (batchChanged && (dependencies?.publishedPapers || 0) > 0 && !confirmRiskyChange) {
    return {
      allowed: false,
      status: 409,
      requiresConfirmation: true,
      error: `Changing batch bounds on an adoption with ${dependencies.publishedPapers} published paper(s) affects curriculum labels under Decision D4. Explicit confirmation is required.`,
    };
  }

  return { allowed: true };
}

export function evaluateLocalSubjectEditRisk({
  existing,
  updates,
  dependencies,
  confirmRiskyChange = false,
}) {
  if (!existing) {
    return { allowed: false, status: 404, error: 'Local subject not found.' };
  }
  const hasLinks =
    (dependencies?.totalPapers || 0) > 0 || (dependencies?.comparisonGroups || 0) > 0;
  if (
    updates.subject_code !== undefined &&
    String(updates.subject_code).trim() !== existing.subject_code &&
    hasLinks
  ) {
    return {
      allowed: false,
      status: 409,
      error: `Cannot rename subject_code while ${dependencies?.totalPapers || 0} paper(s) or ${dependencies?.comparisonGroups || 0} comparison group(s) reference this local elective.`,
    };
  }
  if (updates.semester_id !== undefined && updates.semester_id !== existing.semester_id && hasLinks) {
    return {
      allowed: false,
      status: 409,
      error: 'Cannot reassign semester_id after papers or comparison groups reference this local subject.',
    };
  }

  const isDeactivating = updates.is_active === false && existing.is_active === true;
  if (
    isDeactivating &&
    ((dependencies?.publishedPapers || 0) > 0 || (dependencies?.comparisonGroups || 0) > 0) &&
    !confirmRiskyChange
  ) {
    return {
      allowed: false,
      status: 409,
      requiresConfirmation: true,
      error: `Deactivating this local elective affects ${dependencies?.publishedPapers || 0} published paper(s) and ${dependencies?.comparisonGroups || 0} comparison group(s). Explicit confirmation is required.`,
    };
  }

  return { allowed: true };
}

export function evaluateAssessmentTypeEditRisk({
  existing,
  updates,
  dependencies,
  confirmRiskyChange = false,
}) {
  if (!existing) {
    return { allowed: false, status: 404, error: 'Assessment type not found.' };
  }
  if (updates.code !== undefined && String(updates.code).trim() !== existing.code) {
    return {
      allowed: false,
      status: 409,
      error: 'Assessment type code cannot be modified after creation.',
    };
  }
  if (updates.institution_id !== undefined && updates.institution_id !== existing.institution_id) {
    return {
      allowed: false,
      status: 409,
      error: 'Assessment type institution_id cannot be reassigned.',
    };
  }
  if (
    updates.examination_category_id !== undefined &&
    updates.examination_category_id !== existing.examination_category_id
  ) {
    return {
      allowed: false,
      status: 409,
      error: 'Assessment type examination_category_id cannot be changed after creation.',
    };
  }

  const isDeactivating = updates.is_active === false && existing.is_active === true;
  const isRenaming =
    updates.name !== undefined && String(updates.name).trim() !== existing.name;
  const hasInternalLinks =
    (dependencies?.publishedPapers || 0) > 0 || (dependencies?.comparisonGroups || 0) > 0;

  if ((isDeactivating || isRenaming) && hasInternalLinks && !confirmRiskyChange) {
    return {
      allowed: false,
      status: 409,
      requiresConfirmation: true,
      error: `${isDeactivating ? 'Deactivating' : 'Renaming'} this assessment type affects ${dependencies?.publishedPapers || 0} published internal paper(s) and ${dependencies?.comparisonGroups || 0} per-assessment-type comparison group(s) (Task 7.2d). Explicit confirmation is required.`,
    };
  }

  return { allowed: true };
}

/**
 * Pure hard-delete guard for all 9 catalogue entity types.
 * Requires zero downstream FK dependencies AND exact typed-name confirmation.
 */
export function evaluateSafeCatalogueDelete({
  entityLabel = 'record',
  existing,
  dependencies = {},
  confirmName = '',
  expectedName = null,
}) {
  if (!existing) {
    return { allowed: false, status: 404, error: `${entityLabel} not found.` };
  }

  const blockers = [];
  let totalDeps = 0;
  for (const [depKey, count] of Object.entries(dependencies || {})) {
    const n = Number(count || 0);
    if (n > 0) {
      totalDeps += n;
      blockers.push(`${n} ${depKey.replaceAll('_', ' ')}`);
    }
  }

  if (totalDeps > 0) {
    return {
      allowed: false,
      status: 409,
      blockers,
      error: `Cannot delete ${entityLabel}: ${totalDeps} dependent record(s) still reference it (${blockers.join(', ')}). Remove or deactivate dependents first.`,
    };
  }

  const resolvedExpected = String(
    expectedName ??
      (existing.name || existing.display_name || existing.subject_name || existing.code || existing.id)
  ).trim();
  const provided = String(confirmName || '').trim();

  if (!provided || provided !== resolvedExpected) {
    return {
      allowed: false,
      status: 400,
      blockers: [],
      expectedName: resolvedExpected,
      error: `Confirmation required: type exact name "${resolvedExpected}" to permanently delete this ${entityLabel}.`,
    };
  }

  return { allowed: true, blockers: [], expectedName: resolvedExpected };
}

/**
 * Builds the proxy-safe fetch URL and RequestInit options for SafeDeleteModal.
 * DELETE requests encode payloadKey, confirm_name, and extraPayload as URL query
 * parameters without a request body; other methods send a JSON body.
 */
export function buildSafeDeleteRequest(target, typedName = '') {
  const method = String(target?.method || 'DELETE').toUpperCase();
  const payloadKey = target?.payloadKey || 'id';
  const trimmedName = String(typedName || '').trim();
  const extra =
    target?.extraPayload && typeof target.extraPayload === 'object'
      ? target.extraPayload
      : {};

  if (method === 'DELETE') {
    const params = new URLSearchParams({
      [payloadKey]: String(target?.id ?? ''),
      confirm_name: trimmedName,
    });
    for (const [key, value] of Object.entries(extra)) {
      if (value !== undefined && value !== null) {
        params.set(key, String(value));
      }
    }
    const baseUrl = String(target?.endpoint || '');
    const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}${params.toString()}`;
    return { url, fetchOptions: { method } };
  }

  return {
    url: String(target?.endpoint || ''),
    fetchOptions: {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        [payloadKey]: target?.id,
        confirm_name: trimmedName,
        ...extra,
      }),
    },
  };
}
