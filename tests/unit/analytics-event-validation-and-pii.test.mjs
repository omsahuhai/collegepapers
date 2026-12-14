import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANALYTICS_EVENT_TYPES,
  MAX_ANALYTICS_BATCH_SIZE,
  PAGE_PATH_MAX_LEN,
  SEARCH_QUERY_MAX_LEN,
  TARGET_LABEL_MAX_LEN,
  TARGET_TYPE_MAX_LEN,
  scrubAnalyticsSearchQuery,
  validateAndNormalizeAnalyticsBatch,
} from '../../lib/analytics/guards.js';

test('scrubAnalyticsSearchQuery scrubs emails and phones without corrupting exam years or codes', () => {
  assert.equal(scrubAnalyticsSearchQuery(null), null);
  assert.equal(scrubAnalyticsSearchQuery('   \n\t '), null);

  assert.equal(
    scrubAnalyticsSearchQuery('bca notes contact student.demo+1@college.edu.in please'),
    'bca notes contact [REDACTED_EMAIL] please'
  );
  assert.equal(
    scrubAnalyticsSearchQuery('call +91 98765-43210 or 9876543210 or (555) 123-4567'),
    'call [REDACTED_PHONE] or [REDACTED_PHONE] or [REDACTED_PHONE]'
  );
  assert.equal(
    scrubAnalyticsSearchQuery('dbms 2024 2025 CASE-01 unit 2'),
    'dbms 2024 2025 CASE-01 unit 2'
  );

  const oversized = 'a'.repeat(500);
  const scrubbed = scrubAnalyticsSearchQuery(oversized);
  assert.equal(scrubbed.length, SEARCH_QUERY_MAX_LEN);
});

test('validateAndNormalizeAnalyticsBatch enforces event_type allowlist, batch size cap, UUID checks, and lengths', () => {
  assert.deepEqual(ANALYTICS_EVENT_TYPES, ['page_view', 'click', 'search']);

  assert.equal(validateAndNormalizeAnalyticsBatch([]).status, 400);
  assert.equal(validateAndNormalizeAnalyticsBatch(null).status, 400);

  const tooMany = Array.from({ length: MAX_ANALYTICS_BATCH_SIZE + 1 }, () => ({
    event_type: 'page_view',
    page_path: '/',
  }));
  assert.equal(validateAndNormalizeAnalyticsBatch(tooMany).status, 400);

  assert.equal(
    validateAndNormalizeAnalyticsBatch([{ event_type: 'scroll', page_path: '/' }]).status,
    400
  );
  assert.equal(
    validateAndNormalizeAnalyticsBatch([{ event_type: 'click', page_path: '   ' }]).status,
    400
  );
  assert.equal(
    validateAndNormalizeAnalyticsBatch([
      { event_type: 'click', page_path: '/', target_ref_id: 'not-a-uuid' },
    ]).status,
    400
  );

  const valid = validateAndNormalizeAnalyticsBatch([
    {
      event_type: 'click',
      target_type: 'x'.repeat(120),
      target_ref_id: '11111111-1111-4111-8111-111111111111',
      target_label: 'y'.repeat(250),
      page_path: `/${'p'.repeat(600)}`,
      search_query: `q ${'z'.repeat(400)} foo@bar.com`,
    },
  ]);
  assert.equal(valid.ok, true);
  assert.equal(valid.rows.length, 1);
  assert.equal(valid.rows[0].target_type.length, TARGET_TYPE_MAX_LEN);
  assert.equal(valid.rows[0].target_label.length, TARGET_LABEL_MAX_LEN);
  assert.equal(valid.rows[0].page_path.length, PAGE_PATH_MAX_LEN);
  assert.equal(valid.rows[0].search_query.length, SEARCH_QUERY_MAX_LEN);
});
