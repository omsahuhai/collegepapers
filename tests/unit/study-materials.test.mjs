import assert from 'node:assert/strict';
import test from 'node:test';
import { getAnswerBook, getStudyMaterials } from '../../lib/study-materials.mjs';

test('only the Dec-Jan 2026-27 Main paper has the A-2510 answer book', () => {
  const book = getAnswerBook('bb3bd269-92ba-8b7b-8c7c-c4bc23a33df9');
  assert.equal(book.examCode, 'A-2510');
  assert.match(book.href, /dec-jan-2026-27\/a-2510-answer-book\.pdf\?download=/);
  assert.equal(getAnswerBook('58680372-b84b-4722-8b2e-a689d4af832c'), null);
  assert.equal(getAnswerBook('1d3a9c1f-9048-43e6-be1b-4a76ce415879'), null);
  assert.equal(getAnswerBook(undefined), null);
});

test('only the PRSU Software Engineering subject exposes the four study PDFs', () => {
  const files = getStudyMaterials('4108bc7c-34e5-40a3-986b-7a73b3066920');
  assert.deepEqual(files.map(file => file.href.split('/').pop()), [
    'syllabus.pdf', 'unit-1.pdf', 'unit-2.pdf', 'unit-3.pdf',
  ]);
  assert.deepEqual(files.map(file => file.pages), [1, 20, 29, 15]);
  assert.deepEqual(getStudyMaterials('bb33819a-b968-4cda-8a14-67cec6e06e73'), []);
  assert.deepEqual(getStudyMaterials(undefined), []);
});
