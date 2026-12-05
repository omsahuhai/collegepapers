export const CODE_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

export function normalizeNullable(value) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed.length > 0 ? trimmed : null;
}

export function formatBatchWindow(start, end) {
  if (!start) return '—';
  return end ? `${start} – ${end}` : `${start} – Ongoing`;
}

export function groupSchemeStructure(schemeId, semesters = [], schemeSubjects = []) {
  const schemeSems = semesters
    .filter((s) => s.academic_scheme_id === schemeId)
    .sort((a, b) => a.semester_number - b.semester_number);

  return schemeSems.map((sem) => ({
    ...sem,
    subjects: schemeSubjects
      .filter((subj) => subj.semester_id === sem.id)
      .sort((a, b) => String(a.subject_code).localeCompare(String(b.subject_code))),
  }));
}

function normalizeDiffValue(raw, type) {
  if (type === 'boolean') return Boolean(raw);
  if (type === 'number') {
    if (raw === null || raw === undefined || raw === '') return null;
    const n = Number(raw);
    return Number.isNaN(n) ? null : n;
  }
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function formatDiffDisplay(val, type, labelsMap = null) {
  if (type === 'boolean') return val ? 'Active' : 'Inactive';
  if (val === null || val === undefined || val === '') return '—';
  if (labelsMap && labelsMap.has(val)) return labelsMap.get(val);
  return String(val);
}

/**
 * Builds Before -> After diff rows for any guided Edit wizard.
 */
export function buildDiffRows(existing, draft, fieldDefs = []) {
  return fieldDefs.map(({ key, label, type = 'string', labelsMap = null }) => {
    const beforeVal = normalizeDiffValue(existing?.[key], type);
    const afterVal = normalizeDiffValue(draft?.[key], type);
    const changed = beforeVal !== afterVal;

    return {
      key,
      label,
      beforeDisplay: formatDiffDisplay(beforeVal, type, labelsMap),
      afterDisplay: formatDiffDisplay(afterVal, type, labelsMap),
      changed,
    };
  });
}
