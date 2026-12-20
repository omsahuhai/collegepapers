import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveFilterHref, groupArchivePapers, formatExamLabel, paperArchiveTitle } from '../../lib/paper-archive-state.js';

const base = { subject_name: 'Environmental Studies', examination_category_code: 'internal_exams' };
const papers = [
  { ...base, id: 'cia1-2024', assessment_type_id: 'cia1', assessment_display_order: 1, exam_type: 'CIA I', examination_year: 2024, paper_variant: 'main' },
  { ...base, id: 'cia2-2025', assessment_type_id: 'cia2', assessment_display_order: 2, exam_type: 'CIA II', examination_year: 2025, paper_variant: 'main' },
  { ...base, id: 'cia1-2026', assessment_type_id: 'cia1', assessment_display_order: 1, exam_type: 'CIA I', examination_year: 2026, paper_variant: 'main' },
  ...['atkt', 'main'].map(paper_variant => ({ ...base, id: `sem-${paper_variant}`, examination_category_id: 'sem', examination_category_code: 'semester_exam', exam_type: 'Semester Exam', examination_year: 2025, examination_session: 'Nov-Dec 2025', paper_variant })),
];

test('archive renders every paper by default in exam order and newest-first within groups', () => {
  const groups = groupArchivePapers(papers);
  assert.deepEqual(groups.map(group => group.label), ['CIA 1', 'CIA 2', 'Semester Exam']);
  assert.deepEqual(groups.flatMap(group => group.papers.map(paper => paper.id)), ['cia1-2026', 'cia1-2024', 'cia2-2025', 'sem-main', 'sem-atkt']);
  assert.equal(paperArchiveTitle(papers[0]), 'Environmental Studies CIA - 1 2024');
  assert.equal(paperArchiveTitle(papers.at(-1)), 'Environmental Studies Semester Exam 2025');
  assert.equal(formatExamLabel('Custom assessment'), 'Custom assessment');
});

test('type and year filters apply independently, combine, and include both variants', () => {
  assert.equal(groupArchivePapers(papers, { type: 'CIA I' }).flatMap(g => g.papers).length, 2);
  assert.equal(groupArchivePapers(papers, { year: '2025' }).flatMap(g => g.papers).length, 3);
  assert.deepEqual(groupArchivePapers(papers, { type: 'Semester Exam', year: '2025' })[0].papers.map(p => p.paper_variant), ['main', 'atkt']);
  assert.deepEqual(groupArchivePapers(papers, { type: 'Semester Exam', year: '2024' }), []);
  assert.deepEqual(groupArchivePapers([]), []);
});

test('filter URL updates retain other filters and exact highlight; obsolete category does not gate results', () => {
  const url = archiveFilterHref('/subject', 'category=private&year=2025&p=abcd', { type: 'CIA I' });
  assert.equal(url, '/subject?year=2025&p=abcd&type=CIA+I');
  assert.equal(archiveFilterHref('/subject', 'year=2025&p=abcd&type=CIA+I', { type: '', year: '' }), '/subject?p=abcd');
  assert.equal(archiveFilterHref('/subject', 'type=CIA+I', { year: 'all' }), '/subject?type=CIA+I');
});

test('distinct assessment ids never merge even with equivalent labels', () => {
  const groups = groupArchivePapers([papers[0], { ...papers[0], id: 'other', assessment_type_id: 'other', exam_type: 'CIA 1' }]);
  assert.equal(groups.length, 2);
});
