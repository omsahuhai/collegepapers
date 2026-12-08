/**
 * Normalizes a student category parameter to 'regular' or 'private'.
 */
export function normalizeStudentCategory(category) {
  return String(category || '').toLowerCase() === 'private' ? 'private' : 'regular';
}

/**
 * Resolves the effective Exam Type, PYQ Year, and submit-disabled state for
 * PapersFilterBar so stale selections from another category never produce
 * broken blank <select> controls.
 */
export function resolveFilterBarSelection({
  examTypes = [],
  years = [],
  selectedType = '',
  selectedYear = '',
  selectedCategory = 'regular',
} = {}) {
  const safeTypes = Array.isArray(examTypes) ? examTypes : [];
  const safeYears = Array.isArray(years) ? years : [];
  const effectiveType = safeTypes.includes(selectedType) ? selectedType : '';
  const effectiveYear = safeYears.includes(selectedYear) ? selectedYear : '';

  return {
    normalizedCategory: normalizeStudentCategory(selectedCategory),
    effectiveType,
    effectiveYear,
    hasExamTypes: safeTypes.length > 0,
    hasYears: safeYears.length > 0,
    isSubmitDisabled: !effectiveType || !effectiveYear,
  };
}

/**
 * Determines what PaperArchive should render below the always-visible filter panel.
 * Checks empty-category status before filter-match status so switching to an empty
 * category (e.g. Private) keeps the filter bar mounted and informs the student.
 */
export function resolvePaperArchiveViewState({
  allPapers = [],
  category = 'regular',
  filterType = '',
  filterYear = '',
} = {}) {
  const normalizedCategory = normalizeStudentCategory(category);
  const categoryLabel = normalizedCategory === 'private' ? 'Private' : 'Regular';
  const alternateLabel = normalizedCategory === 'private' ? 'Regular' : 'Private';

  if (!Array.isArray(allPapers) || allPapers.length === 0) {
    return {
      mode: 'empty_category',
      category: normalizedCategory,
      categoryLabel,
      title:
        normalizedCategory === 'private'
          ? 'No Private papers in the archive'
          : 'No question papers uploaded for this subject yet.',
      description: `There are no ${categoryLabel} papers available in the archive for this subject yet. Try selecting ${alternateLabel} or another option above.`,
    };
  }

  if (filterType && filterYear) {
    return {
      mode: 'results',
      category: normalizedCategory,
      categoryLabel,
      title: null,
      description: null,
    };
  }

  return {
    mode: 'prompt',
    category: normalizedCategory,
    categoryLabel,
    title: 'Use the filters above to display question papers',
    description: 'Select both Exam Type and PYQ Year, then click "See Papers"',
  };
}
