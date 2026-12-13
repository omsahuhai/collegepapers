import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuestionHierarchyTree,
  canReadAiAnalytics,
  canRetryAiJob,
  evaluateManualJobRetryEligibility,
  resolveScopedAiInstitutionFilter,
  summarizeJobStatusCounts,
  summarizeQuotaAndLedger,
} from '../../lib/admin/ai-analytics-guards.js';

const INST_A = '11111111-1111-4111-8111-111111111111';
const INST_B = '22222222-2222-4222-8222-222222222222';

test('canReadAiAnalytics and canRetryAiJob enforce strict role separation', () => {
  const superSess = { status: 'authorized', role: 'super_admin', institutionId: null };
  const instSess = { status: 'authorized', role: 'institution_admin', institutionId: INST_A };
  const edSess = { status: 'authorized', role: 'paper_editor', institutionId: INST_A };
  const unauthSess = { status: 'unauthenticated', role: null, institutionId: null };

  assert.equal(canReadAiAnalytics(superSess), true);
  assert.equal(canReadAiAnalytics(instSess), true);
  assert.equal(canReadAiAnalytics(edSess), true);
  assert.equal(canReadAiAnalytics(unauthSess), false);

  assert.equal(canRetryAiJob(superSess), true);
  assert.equal(canRetryAiJob(instSess), false);
  assert.equal(canRetryAiJob(edSess), false);
  assert.equal(canRetryAiJob(unauthSess), false);
});

test('resolveScopedAiInstitutionFilter blocks cross-institution requests for scoped roles', () => {
  const superSess = { status: 'authorized', role: 'super_admin', institutionId: null };
  const instSess = { status: 'authorized', role: 'institution_admin', institutionId: INST_A };
  const edSess = { status: 'authorized', role: 'paper_editor', institutionId: INST_A };

  assert.deepEqual(resolveScopedAiInstitutionFilter(superSess, INST_B), {
    allowed: true,
    isGlobal: true,
    readOnly: false,
    canRetry: true,
    institutionId: INST_B,
  });

  const okEditor = resolveScopedAiInstitutionFilter(edSess, null);
  assert.equal(okEditor.allowed, true);
  assert.equal(okEditor.readOnly, true);
  assert.equal(okEditor.canRetry, false);
  assert.equal(okEditor.institutionId, INST_A);

  const crossInst = resolveScopedAiInstitutionFilter(instSess, INST_B);
  assert.equal(crossInst.allowed, false);
  assert.equal(crossInst.status, 403);

  const crossEd = resolveScopedAiInstitutionFilter(edSess, INST_B);
  assert.equal(crossEd.allowed, false);
  assert.equal(crossEd.status, 403);
});

test('buildQuestionHierarchyTree builds nested parent/child tree, OR-groups, and synthesized markers', () => {
  const orUuid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const rows = [
    {
      id: 'q-parent',
      parent_question_id: null,
      or_group_id: null,
      question_number: '1',
      question_text: '[Parent question not separately extracted]',
      display_order: 1,
      extra_data: { synthesized: true, reason: 'missing_parent_auto_created' },
    },
    {
      id: 'q-child-a',
      parent_question_id: 'q-parent',
      or_group_id: orUuid,
      question_number: '1(a)',
      question_text: 'Explain B-Tree insertion.',
      display_order: 2,
      extra_data: {},
    },
    {
      id: 'q-child-b',
      parent_question_id: 'q-parent',
      or_group_id: orUuid,
      question_number: '1(b)',
      question_text: 'Explain AVL rotation.',
      display_order: 3,
      extra_data: { mcq_options: ['LL', 'RR'] },
    },
    {
      id: 'q-standalone',
      parent_question_id: null,
      or_group_id: null,
      question_number: '2',
      question_text: 'Define hashing.',
      display_order: 4,
      extra_data: {},
    },
  ];

  const tree = buildQuestionHierarchyTree(rows);
  assert.equal(tree.totalCount, 4);
  assert.equal(tree.synthesizedCount, 1);
  assert.equal(tree.orGroupCount, 1);
  assert.equal(tree.roots.length, 2);

  const firstRoot = tree.roots[0];
  assert.equal(firstRoot.id, 'q-parent');
  assert.equal(firstRoot.isSynthesized, true);
  assert.equal(firstRoot.children.length, 2);
  assert.equal(firstRoot.children[0].orGroupNumber, 1);
  assert.equal(firstRoot.children[1].orGroupNumber, 1);
});

test('evaluateManualJobRetryEligibility enforces terminal status and active-job uniqueness', () => {
  assert.equal(
    evaluateManualJobRetryEligibility({
      job: { id: 'j1', job_type: 'paper_extraction', paper_id: 'p1', status: 'pending' },
      hasActiveJobForTarget: false,
    }).allowed,
    false
  );
  assert.equal(
    evaluateManualJobRetryEligibility({
      job: { id: 'j1', job_type: 'paper_extraction', paper_id: 'p1', status: 'dead_letter' },
      hasActiveJobForTarget: true,
    }).allowed,
    false
  );
  const ok = evaluateManualJobRetryEligibility({
    job: { id: 'j1', job_type: 'paper_extraction', paper_id: 'p1', status: 'dead_letter' },
    hasActiveJobForTarget: false,
  });
  assert.equal(ok.allowed, true);
  assert.equal(ok.targetId, 'p1');
});

test('summarizeJobStatusCounts and summarizeQuotaAndLedger aggregate accurately without visitor leaks', () => {
  const counts = summarizeJobStatusCounts([
    { job_type: 'paper_extraction', status: 'completed' },
    { job_type: 'paper_extraction', status: 'dead_letter' },
    { job_type: 'group_analysis', status: 'pending' },
    { job_type: 'group_analysis', status: 'failed' },
  ]);
  assert.equal(counts.total, 4);
  assert.equal(counts.byType.paper_extraction.completed, 1);
  assert.equal(counts.byType.paper_extraction.dead_letter, 1);
  assert.equal(counts.byType.group_analysis.pending, 1);
  assert.equal(counts.combined.failed, 1);

  const snap = summarizeQuotaAndLedger({
    todayDateStr: '2026-12-03',
    quotaRows: [
      { visitor_identity_id: 'v1', limit_tokens: 300, tokens_reserved: 200, tokens_used: 180 },
      { visitor_identity_id: 'v2', limit_tokens: 900, tokens_reserved: 400, tokens_used: 350 },
    ],
    ledgerTodayRows: [
      { status: 'completed', tokens_reserved: 200, input_tokens: 150, output_tokens: 30 },
      { status: 'failed', tokens_reserved: 100, input_tokens: 0, output_tokens: 0 },
    ],
    ledgerRecentRows: [
      { status: 'completed', tokens_reserved: 200, input_tokens: 150, output_tokens: 30 },
      { status: 'failed', tokens_reserved: 100, input_tokens: 0, output_tokens: 0 },
    ],
    identityLinkedMap: new Map([
      ['v1', false],
      ['v2', true],
    ]),
  });

  assert.equal(snap.tiers.guest.active_identities, 1);
  assert.equal(snap.tiers.guest.tokens_used, 180);
  assert.equal(snap.tiers.authenticated.active_identities, 1);
  assert.equal(snap.tiers.authenticated.tokens_used, 350);
  assert.equal(snap.ledger_today.total_requests, 2);
  assert.equal(snap.ledger_today.by_status.completed, 1);
  assert.equal(snap.ledger_today.by_status.failed, 1);
});
