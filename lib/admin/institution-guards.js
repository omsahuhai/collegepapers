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
