// An offering may adopt one curriculum more than once. Keep one route per
// scheme, carrying all of its admission windows for the selector.
export function schemeChoices(offering) {
  const choices = new Map();
  for (const adoption of offering?.adoptions || []) {
    const id = adoption.academic_scheme_id;
    if (!id) continue;
    const scheme = adoption.academic_schemes || {};
    const choice = choices.get(id) || {
      id, code: scheme.code, name: scheme.name, current: false, legacy: false, windows: [],
    };
    choice.current ||= Boolean(adoption.is_current);
    choice.legacy ||= adoption.uses_legacy_routes === true;
    choice.windows.push({ start: adoption.batch_start, end: adoption.batch_end });
    choices.set(id, choice);
  }
  const result = [...choices.values()];
  for (const scheme of result) {
    scheme.windows.sort((a, b) => (b.start || 0) - (a.start || 0));
  }
  // Older cached responses predate the route designation. Only a single
  // unambiguous scheme can safely use the original numeric path.
  if (result.length === 1 && offering.adoptions.every(a => a.uses_legacy_routes == null)) {
    result[0].legacy = true;
  }
  return result.sort((a, b) => Number(b.current) - Number(a.current) ||
    (b.windows[0].start || 0) - (a.windows[0].start || 0) || a.id.localeCompare(b.id));
}

export function subjectSchemeId(subject) {
  return subject.academic_scheme_id || subject.semester?.academic_scheme_id;
}

export function academicPeriods(offering) {
  const schemes = new Map(schemeChoices(offering).map(s => [s.id, s]));
  const periods = new Map();
  for (const subject of offering?.subjects || []) {
    const period = subject.semester;
    if (!period) continue;
    const schemeId = subjectSchemeId(subject);
    const scheme = schemes.get(schemeId);
    if (schemes.size && !scheme) continue;
    const number = Number(period.semester_number);
    if (!Number.isInteger(number) || number < 1) continue;
    const kind = period.period_kind || 'semester';
    const key = period.period_key || String(number);
    const legacy = (!scheme || scheme.legacy) && kind === 'semester';
    if (!legacy && !scheme?.code) continue;
    const routeKey = legacy ? key : `scheme/${scheme.code}/${key}`;
    const id = period.id || subject.semester_id || String(number);
    const entry = periods.get(id) || {
      ...period, id, schemeId, schemeCode: scheme?.code, kind, key, routeKey,
      statsKey: legacy ? number : routeKey, semester_number: number,
      name: period.name || `Semester ${number}`, subjectCount: 0,
    };
    entry.subjectCount++;
    periods.set(id, entry);
  }
  return [...periods.values()].sort((a,b) =>
    (a.display_order || a.semester_number) - (b.display_order || b.semester_number));
}

export function resolveAcademicPeriod(offering, key, schemeCode = null) {
  const routeKey = schemeCode ? `scheme/${schemeCode}/${key}` : String(key);
  const matches = academicPeriods(offering).filter(period => period.routeKey === routeKey);
  return matches.length === 1 ? matches[0] : null;
}

export function subjectsInPeriod(offering, period) {
  if (!period) return [];
  return (offering.subjects || []).filter(subject =>
    (subject.semester?.id || subject.semester_id || String(subject.semester?.semester_number)) === period.id &&
    subjectSchemeId(subject) === period.schemeId
  );
}

export function externalExamCode(kind = 'semester') {
  return { semester: 'semester_exam', annual_part: 'annual_exam', coursework: 'coursework_exam' }[kind];
}

export function examCategoriesForPeriod(categories, period) {
  if (!period) return [];
  return categories.filter(category =>
    category.category_code === 'internal_exams' || category.category_code === externalExamCode(period.period_kind)
  );
}

export function periodStorageKey(kind, number) {
  if (kind === 'annual_part') return 'part-' + number;
  if (kind === 'coursework') return 'coursework-' + number;
  return 'semester-' + number;
}
