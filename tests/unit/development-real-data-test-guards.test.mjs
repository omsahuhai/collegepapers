import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRealDataSnapshotFromData,
  diffRealDataSnapshots,
  evaluateSafeToRunTests,
  partitionRealVsTestDataset,
} from '../../scripts/lib/real-data-guards.mjs';
import { assertSafeDeleteManifest, isTestStoragePath } from '../../scripts/lib/safe-test-cleanup.mjs';

const REAL_INST = '11111111-1111-4111-8111-111111111111';
const TEST_INST = '22222222-2222-4222-8222-222222222222';
const REAL_PAPER = '33333333-3333-4333-8333-333333333333';
const TEST_PAPER = '44444444-4444-4444-8444-444444444444';
const REAL_JOB = '55555555-5555-4555-8555-555555555555';
const TEST_JOB = '66666666-6666-4666-8666-666666666666';

test('evaluateSafeToRunTests aborts loudly when a non-TEST_ job is pending or processing', () => {
  const verdict = evaluateSafeToRunTests({
    supabaseUrl: 'https://fixtureproject.supabase.co',
    expectedRef: 'fixtureproject',
    institutions: [{ id: REAL_INST, name: 'Pandit Ravishankar Shukla University', code: 'prsu' }],
    papers: [
      {
        id: REAL_PAPER,
        original_filename: 'bca-sem1-2024.pdf',
        storage_path: 'question-papers/prsu/bca/2024.pdf',
        conducting_institution_id: REAL_INST,
      },
    ],
    activeJobs: [
      {
        id: REAL_JOB,
        job_type: 'paper_extraction',
        status: 'pending',
        paper_id: REAL_PAPER,
        scheduled_at: '2026-12-04T12:00:00Z',
      },
    ],
  });

  assert.equal(verdict.ok, false);
  assert.match(verdict.reason, /TEST GUARD ABORTED/);
  assert.match(verdict.reason, /\/admin\/ai/);
  assert.equal(verdict.blockingJobs.length, 1);
});

test('evaluateSafeToRunTests allows TEST_-owned active jobs and empty queues in dev', () => {
  const verdict = evaluateSafeToRunTests({
    supabaseUrl: 'https://fixtureproject.supabase.co',
    expectedRef: 'fixtureproject',
    institutions: [{ id: TEST_INST, name: 'TEST_University', code: 'test-univ' }],
    papers: [
      {
        id: TEST_PAPER,
        original_filename: 'TEST_paper.pdf',
        storage_path: 'question-papers/test-univ/p.pdf',
        conducting_institution_id: TEST_INST,
      },
    ],
    activeJobs: [
      {
        id: TEST_JOB,
        job_type: 'paper_extraction',
        status: 'processing',
        paper_id: TEST_PAPER,
        scheduled_at: '2026-12-04T12:00:00Z',
      },
    ],
  });

  assert.equal(verdict.ok, true);
});

test('assertRealDataUnchanged/diffRealDataSnapshots detects added, removed, or modified non-TEST_ rows', () => {
  const baseData = {
    institutions: [{ id: REAL_INST, name: 'PRSU', code: 'prsu', updated_at: '2026-12-01T00:00:00Z' }],
    papers: [
      {
        id: REAL_PAPER,
        original_filename: 'real-2024.pdf',
        storage_path: 'question-papers/prsu/real-2024.pdf',
        conducting_institution_id: REAL_INST,
        is_published: true,
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
  };
  const before = buildRealDataSnapshotFromData(baseData, [
    { path: 'question-papers/prsu/real-2024.pdf', size: 1234, mimetype: 'application/pdf' },
  ]);

  // Modify real paper's is_published
  const modifiedData = {
    ...baseData,
    papers: [{ ...baseData.papers[0], is_published: false }],
  };
  const afterModified = buildRealDataSnapshotFromData(modifiedData, [
    { path: 'question-papers/prsu/real-2024.pdf', size: 1234, mimetype: 'application/pdf' },
  ]);
  const modDiffs = diffRealDataSnapshots(before, afterModified);
  assert.equal(modDiffs.length, 1);
  assert.equal(modDiffs[0].table, 'papers');
  assert.deepEqual(modDiffs[0].modified, [REAL_PAPER]);

  // Delete real institution
  const afterDeleted = buildRealDataSnapshotFromData({ institutions: [], papers: baseData.papers }, [
    { path: 'question-papers/prsu/real-2024.pdf', size: 1234, mimetype: 'application/pdf' },
  ]);
  const delDiffs = diffRealDataSnapshots(before, afterDeleted);
  assert.equal(delDiffs.some((d) => d.table === 'institutions' && d.removed.includes(REAL_INST)), true);
});

test('TEST_ row + volatile timestamp churn produces zero false-positive diffs', () => {
  const realInst = { id: REAL_INST, name: 'PRSU', code: 'prsu', updated_at: '2026-12-01T00:00:00Z' };
  const before = buildRealDataSnapshotFromData(
    { institutions: [realInst] },
    [{ path: 'incoming/real-draft-uuid.pdf', size: 500, mimetype: 'application/pdf' }]
  );

  const after = buildRealDataSnapshotFromData(
    {
      institutions: [
        { ...realInst, updated_at: '2026-12-04T23:59:59Z' },
        { id: TEST_INST, name: 'TEST_Transient_Inst', code: 'test-transient' },
      ],
    },
    [
      { path: 'incoming/real-draft-uuid.pdf', size: 500, mimetype: 'application/pdf' },
      { path: 'question-papers/test-transient/paper.pdf', size: 100, mimetype: 'application/pdf' },
    ]
  );

  const diffs = diffRealDataSnapshots(before, after);
  assert.deepEqual(diffs, []);
});

test('real drafts in incoming/ are NOT misclassified as TEST_ storage objects', () => {
  assert.equal(isTestStoragePath('incoming/550e8400-e29b-41d4-a716-446655440000.pdf'), false);
  assert.equal(isTestStoragePath('incoming/test-86-a-draft.pdf'), true);

  assert.throws(
    () =>
      assertSafeDeleteManifest({
        storagePaths: ['incoming/550e8400-e29b-41d4-a716-446655440000.pdf'],
      }),
    /SAFE CLEANUP ABORTED/
  );

  const { realStorage, testStorage } = partitionRealVsTestDataset(
    { institutions: [], papers: [] },
    [
      { path: 'incoming/550e8400-e29b-41d4-a716-446655440000.pdf', size: 500 },
      { path: 'incoming/test-draft.pdf', size: 100 },
    ]
  );
  assert.equal(realStorage.length, 1);
  assert.equal(testStorage.length, 1);
});
