import assert from 'node:assert/strict';
import test from 'node:test';
import { getStudyMaterials } from '../../lib/study-materials.mjs';

test('only the PRSU Software Engineering subject exposes the four study PDFs', () => {
  const files = getStudyMaterials('4108bc7c-34e5-40a3-986b-7a73b3066920');
  assert.deepEqual(files.map(file => file.href.split('/').pop()), [
    'syllabus.pdf', 'unit-1.pdf', 'unit-2.pdf', 'unit-3.pdf',
  ]);
  assert.deepEqual(files.map(file => file.pages), [1, 20, 29, 15]);
  assert.deepEqual(getStudyMaterials('bb33819a-b968-4cda-8a14-67cec6e06e73'), []);
  assert.deepEqual(getStudyMaterials(undefined), []);
});
