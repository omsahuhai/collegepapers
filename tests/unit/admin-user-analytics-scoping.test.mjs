import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getKolkataWindowStartDate,
  resolveUserAnalyticsScope,
  summarizeUserAnalyticsRollups,
} from '../../lib/admin/user-analytics-guards.js';

const SUPER_SESSION = {
  status: 'authorized',
  userId: '11111111-1111-4111-8111-111111111111',
  role: 'super_admin',
  institutionId: null,
};

const INST_ADMIN_SESSION = {
  status: 'authorized',
  userId: '22222222-2222-4222-8222-222222222222',
  role: 'institution_admin',
  institutionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};

const EDITOR_SESSION = {
  status: 'authorized',
  userId: '33333333-3333-4333-8333-333333333333',
  role: 'paper_editor',
  institutionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};

const OTHER_INST_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

test('resolveUserAnalyticsScope enforces global super_admin vs strict institution scoping', () => {
  assert.equal(resolveUserAnalyticsScope(null).status, 401);
  assert.equal(
    resolveUserAnalyticsScope({ status: 'authorized', role: 'unknown', institutionId: null }).status,
    403
  );

  const superGlobal = resolveUserAnalyticsScope(SUPER_SESSION);
  assert.equal(superGlobal.allowed, true);
  assert.equal(superGlobal.isGlobal, true);
  assert.equal(superGlobal.canViewSearchTerms, true);
  assert.equal(superGlobal.institutionId, null);

  for (const scopedSession of [INST_ADMIN_SESSION, EDITOR_SESSION]) {
    const ownScope = resolveUserAnalyticsScope(scopedSession);
    assert.equal(ownScope.allowed, true);
    assert.equal(ownScope.isGlobal, false);
    assert.equal(ownScope.readOnly, true);
    assert.equal(ownScope.canViewSearchTerms, false);
    assert.equal(ownScope.institutionId, scopedSession.institutionId);

    const craftedCross = resolveUserAnalyticsScope(scopedSession, OTHER_INST_ID);
    assert.equal(craftedCross.allowed, false);
    assert.equal(craftedCross.status, 403);
  }
});

test('summarizeUserAnalyticsRollups renders clean empty state when rollups are empty', () => {
  const emptyGlobal = summarizeUserAnalyticsRollups({
    interactionRows: [],
    searchTermRows: [],
    isGlobal: true,
    windowDays: 14,
    windowStartDate: getKolkataWindowStartDate(14, new Date('2026-12-06T12:00:00Z')),
  });
  assert.equal(emptyGlobal.hasData, false);
  assert.equal(emptyGlobal.totalInteractionHits, 0);
  assert.deepEqual(emptyGlobal.dailyCounts, []);
  assert.deepEqual(emptyGlobal.topTargets, []);
  assert.deepEqual(emptyGlobal.topSearchTerms, []);
  assert.equal(emptyGlobal.suppressedSearchBucket, null);
});

test('summarizeUserAnalyticsRollups preserves suppression bucket as-is and hides global search terms for scoped roles', () => {
  const interactionRows = [
    {
      rollup_date: '2026-12-05',
      event_type: 'page_view',
      target_type: 'institution',
      target_ref_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      target_label: 'SAGEMMC',
      hit_count: 12,
    },
    {
      rollup_date: '2026-12-05',
      event_type: 'click',
      target_type: 'paper',
      target_ref_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      target_label: 'DBMS 2024',
      hit_count: 7,
    },
    {
      rollup_date: '2026-12-04',
      event_type: 'click',
      target_type: 'institution',
      target_ref_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      target_label: 'SAGEMMC',
      hit_count: 3,
    },
    {
      rollup_date: '2026-12-05',
      event_type: 'search',
      target_type: null,
      target_ref_id: null,
      target_label: null,
      hit_count: 19,
    },
  ];

  const searchTermRows = [
    {
      rollup_date: '2026-12-05',
      normalized_term: 'dbms',
      hit_count: 14,
      distinct_visitor_count: 5,
      is_suppressed_bucket: false,
    },
    {
      rollup_date: '2026-12-05',
      normalized_term: 'other',
      hit_count: 5,
      distinct_visitor_count: 2,
      is_suppressed_bucket: true,
    },
  ];

  const globalSummary = summarizeUserAnalyticsRollups({
    interactionRows,
    searchTermRows,
    isGlobal: true,
  });

  assert.equal(globalSummary.hasData, true);
  assert.equal(globalSummary.totalInteractionHits, 41);
  assert.deepEqual(globalSummary.eventTypeTotals, {
    page_view: 12,
    click: 10,
    search: 19,
  });
  assert.equal(globalSummary.dailyCounts[0].rollup_date, '2026-12-05');
  assert.equal(globalSummary.dailyCounts[0].total, 38);
  assert.equal(globalSummary.topTargets[0].label, 'SAGEMMC');
  assert.equal(globalSummary.topTargets[0].hit_count, 15);
  assert.equal(globalSummary.topTargets[1].label, 'DBMS 2024');
  assert.equal(globalSummary.topTargets[1].hit_count, 7);

  // 'other' suppression bucket preserved verbatim and not expanded/recomputed
  assert.equal(globalSummary.searchTermsVisible, true);
  assert.equal(globalSummary.totalSearchHits, 19);
  assert.deepEqual(globalSummary.suppressedSearchBucket, {
    normalized_term: 'other',
    hit_count: 5,
    is_suppressed_bucket: true,
  });
  assert.equal(globalSummary.topSearchTerms.length, 2);
  assert.equal(globalSummary.topSearchTerms[1].normalized_term, 'other');
  assert.equal(globalSummary.topSearchTerms[1].is_suppressed_bucket, true);

  // Scoped roles do not receive global search term rollups
  const scopedSummary = summarizeUserAnalyticsRollups({
    interactionRows,
    searchTermRows,
    isGlobal: false,
  });
  assert.equal(scopedSummary.searchTermsVisible, false);
  assert.deepEqual(scopedSummary.topSearchTerms, []);
  assert.equal(scopedSummary.suppressedSearchBucket, null);
});
