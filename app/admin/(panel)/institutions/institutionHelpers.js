export const INSTITUTION_TYPE_META = {
  university: {
    label: 'University',
    description:
      'Degree-awarding university shown directly on the public portal landing directory.',
    badgeClass: 'typeBadgeUniversity',
  },
  affiliated_college: {
    label: 'Affiliated College',
    description:
      'College affiliated to a parent university; discovered under that parent university.',
    badgeClass: 'typeBadgeAffiliated',
  },
  autonomous_college: {
    label: 'Autonomous College',
    description:
      'Self-governing college with independent paper discovery and optional successor history.',
    badgeClass: 'typeBadgeAutonomous',
  },
};

export const RELATIONSHIP_TYPE_META = {
  affiliated_to: {
    label: 'Affiliated To',
    description: 'Child college is affiliated under parent university for a date range.',
  },
  constituent_of: {
    label: 'Constituent Of',
    description: 'Child institution operates as a constituent unit of the parent university.',
  },
  partner_of: {
    label: 'Partner Of',
    description: 'Academic collaboration or joint programme partnership.',
  },
  autonomous_successor_of: {
    label: 'Autonomous Successor Of',
    description:
      'Marks autonomous status succeeding an earlier university/college relationship while preserving history.',
  },
};

export const CODE_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;
export const ISO_COUNTRY_PATTERN = /^[A-Za-z]{2}$/;
export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export function isRelationshipCurrentlyActive(rel, referenceDate = todayIsoDate()) {
  if (!rel?.valid_from) return false;
  if (rel.valid_from > referenceDate) return false;
  if (rel.valid_until && rel.valid_until <= referenceDate) return false;
  return true;
}

/**
 * Summarizes the institution's autonomy and current parent affiliation from live rows.
 */
export function resolveAutonomousIndicator(institution, relationships = []) {
  const childRels = relationships.filter(
    (rel) => rel.child_institution_id === institution.id
  );
  const activeAffiliations = childRels.filter(
    (rel) => rel.relationship_type === 'affiliated_to' && isRelationshipCurrentlyActive(rel)
  );
  const successorLinks = childRels.filter(
    (rel) => rel.relationship_type === 'autonomous_successor_of'
  );

  if (institution.institution_type === 'autonomous_college') {
    return {
      isAutonomous: true,
      label: successorLinks.length > 0 ? 'Autonomous (Promoted)' : 'Autonomous',
      detail:
        activeAffiliations.length > 0
          ? `Retains ${activeAffiliations.length} active affiliation record(s)`
          : 'Independent public catalogue entry',
    };
  }

  if (institution.institution_type === 'university') {
    return {
      isAutonomous: false,
      label: 'Degree-Awarding Authority',
      detail: 'Top-level university in public directory',
    };
  }

  if (activeAffiliations.length > 0) {
    const parentNames = activeAffiliations
      .map((rel) => rel.parent?.short_name || rel.parent?.name || rel.parent?.code)
      .filter(Boolean);
    return {
      isAutonomous: false,
      label: 'Affiliated',
      detail: `Under ${parentNames.join(', ')}`,
    };
  }

  return {
    isAutonomous: false,
    label: 'Unlinked Affiliated College',
    detail: 'No active parent university affiliation',
  };
}

export function createEmptyInstitutionDraft() {
  return {
    code: '',
    name: '',
    short_name: '',
    institution_type: 'university',
    district: '',
    state: 'Chhattisgarh',
    country_code: 'IN',
    website_url: '',
    address: '',
    logo_url: '',
    is_active: true,
  };
}

export function createEditDraftFromInstitution(inst) {
  return {
    id: inst.id,
    code: inst.code,
    name: inst.name || '',
    short_name: inst.short_name || '',
    institution_type: inst.institution_type || 'university',
    district: inst.district || '',
    state: inst.state || 'Chhattisgarh',
    country_code: inst.country_code || 'IN',
    website_url: inst.website_url || '',
    address: inst.address || '',
    logo_url: inst.logo_url || '',
    is_active: Boolean(inst.is_active),
  };
}

export function normalizeNullable(value) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed.length > 0 ? trimmed : null;
}

const DIFF_FIELDS = [
  { key: 'name', label: 'Full Name' },
  { key: 'short_name', label: 'Short Name' },
  { key: 'institution_type', label: 'Institution Type' },
  { key: 'district', label: 'District' },
  { key: 'state', label: 'State' },
  { key: 'country_code', label: 'Country Code' },
  { key: 'website_url', label: 'Website URL' },
  { key: 'address', label: 'Address' },
  { key: 'logo_url', label: 'Logo' },
  { key: 'is_active', label: 'Active Status' },
];

export function buildInstitutionDiffRows(
  existing,
  draft,
  { pendingLogoFile = null, removeLogo = false } = {}
) {
  return DIFF_FIELDS.map(({ key, label }) => {
    if (key === 'logo_url') {
      const hadLogo = Boolean(existing?.logo_url);
      if (pendingLogoFile) {
        return {
          key,
          label,
          beforeDisplay: hadLogo ? 'Current saved logo' : 'No logo',
          afterDisplay: `Upload ${pendingLogoFile.name} (${Number(
            pendingLogoFile.size || 0
          ).toLocaleString()} bytes)`,
          changed: true,
        };
      }
      if (removeLogo && hadLogo) {
        return {
          key,
          label,
          beforeDisplay: 'Current saved logo',
          afterDisplay: 'Remove logo',
          changed: true,
        };
      }
      const rawBeforeLogo = normalizeNullable(existing?.logo_url);
      const rawAfterLogo = normalizeNullable(draft?.logo_url);
      const logoChanged = rawBeforeLogo !== rawAfterLogo;
      return {
        key,
        label,
        beforeDisplay: hadLogo ? 'Current saved logo' : '—',
        afterDisplay: rawAfterLogo ? (logoChanged ? rawAfterLogo : 'Current saved logo') : '—',
        changed: logoChanged,
      };
    }

    const rawBefore = existing?.[key];
    const rawAfter =
      key === 'country_code'
        ? String(draft?.[key] || '').trim().toUpperCase()
        : key === 'is_active'
          ? Boolean(draft?.[key])
          : key === 'institution_type' || key === 'name' || key === 'state'
            ? String(draft?.[key] || '').trim()
            : normalizeNullable(draft?.[key]);

    const normalizedBefore =
      key === 'is_active'
        ? Boolean(rawBefore)
        : rawBefore === null || rawBefore === undefined || rawBefore === ''
          ? null
          : String(rawBefore);

    const changed = normalizedBefore !== rawAfter;

    return {
      key,
      label,
      beforeDisplay:
        key === 'is_active'
          ? normalizedBefore
            ? 'Active'
            : 'Inactive'
          : normalizedBefore || '—',
      afterDisplay:
        key === 'is_active'
          ? rawAfter
            ? 'Active'
            : 'Inactive'
          : rawAfter || '—',
      changed,
    };
  });
}

export function validateInstitutionStep1(draft, { isCreate = false } = {}) {
  if (isCreate) {
    const code = String(draft.code || '').trim().toLowerCase();
    if (!code || !CODE_PATTERN.test(code)) {
      return 'Code is required and must start with a letter/digit using only lowercase letters, digits, underscores, or hyphens.';
    }
  }
  if (!String(draft.name || '').trim()) {
    return 'Institution name is required.';
  }
  if (!INSTITUTION_TYPE_META[draft.institution_type]) {
    return 'Select a valid institution type.';
  }
  return '';
}

export function validateInstitutionStep2(draft) {
  if (!String(draft.state || '').trim()) {
    return 'State is required.';
  }
  if (!ISO_COUNTRY_PATTERN.test(String(draft.country_code || '').trim())) {
    return 'Country code must be a 2-letter ISO code (e.g. IN).';
  }
  return '';
}
