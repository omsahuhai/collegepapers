import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeStudentCategory,
  resolveFilterBarSelection,
  resolvePaperArchiveViewState,
} from '../../lib/paper-archive-state.js';

test('normalizeStudentCategory defaults unknown values to regular and preserves private', () => {
  assert.equal(normalizeStudentCategory('private'), 'private');
  assert.equal(normalizeStudentCategory('PRIVATE'), 'private');
  assert.equal(normalizeStudentCategory('regular'), 'regular');
  assert.equal(normalizeStudentCategory(null), 'regular');
  assert.equal(normalizeStudentCategory('other'), 'regular');
});

test('resolveFilterBarSelection clears stale type/year when switching to an empty category', () => {
  const res = resolveFilterBarSelection({
    examTypes: [],
    years: [],
    selectedType: 'Internal Exams (CIA I)',
    selectedYear: '2026',
    selectedCategory: 'private',
  });

  assert.deepEqual(res, {
    normalizedCategory: 'private',
    effectiveType: '',
    effectiveYear: '',
    hasExamTypes: false,
    hasYears: false,
    isSubmitDisabled: true,
  });
});

test('resolveFilterBarSelection preserves valid selections and enables submit when both match', () => {
  const res = resolveFilterBarSelection({
    examTypes: ['Semester Exam'],
    years: ['2025', '2024'],
    selectedType: 'Semester Exam',
    selectedYear: '2025',
    selectedCategory: 'regular',
  });

  assert.deepEqual(res, {
    normalizedCategory: 'regular',
    effectiveType: 'Semester Exam',
    effectiveYear: '2025',
    hasExamTypes: true,
    hasYears: true,
    isSubmitDisabled: false,
  });
});

test('resolvePaperArchiveViewState prioritizes empty_category notice when Private has 0 papers even if filters were set', () => {
  const state = resolvePaperArchiveViewState({
    allPapers: [],
    category: 'private',
    filterType: 'Semester Exam',
    filterYear: '2025',
  });

  assert.equal(state.mode, 'empty_category');
  assert.equal(state.category, 'private');
  assert.match(state.title, /No Private papers in the archive/);
  assert.match(state.description, /Try selecting Regular/);
});

test('resolvePaperArchiveViewState keeps regular empty-subject copy and handles populated unfiltered/filtered results', () => {
  const regularEmpty = resolvePaperArchiveViewState({
    allPapers: [],
    category: 'regular',
  });
  assert.equal(regularEmpty.mode, 'empty_category');
  assert.equal(regularEmpty.title, 'No question papers uploaded for this subject yet.');
  assert.match(regularEmpty.description, /Try selecting Private/);

  const unfilteredState = resolvePaperArchiveViewState({
    allPapers: [{ id: 'p1' }],
    category: 'regular',
    filterType: '',
    filterYear: '',
  });
  assert.equal(unfilteredState.mode, 'results');

  const resultsState = resolvePaperArchiveViewState({
    allPapers: [{ id: 'p1' }],
    category: 'private',
    filterType: 'Semester Exam',
    filterYear: '2025',
  });
  assert.equal(resultsState.mode, 'results');
});
