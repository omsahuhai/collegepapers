import test from 'node:test';
import assert from 'node:assert/strict';
import { ingestAnalyticsEventBatch } from '../../lib/analytics/ingest.js';

const identity = '11111111-1111-4111-8111-111111111111';
const events = [{ event_type: 'page_view', page_path: '/' }];

function clientFor(consent, consentError = null) {
  const calls = [];
  return { calls, from(table) { return table === 'visitor_consents'
    ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: consent, error: consentError }) }) }) }
    : { insert: async () => { calls.push('insert'); return { error: null }; } }; },
  async rpc() { calls.push('rate'); return { data: { allowed: true }, error: null }; } };
}

test('analytics requires active consent before rate accounting', async () => {
  for (const consent of [null, { analytics_granted_at: '2026-01-01', analytics_revoked_at: '2026-01-02' }, { analytics_granted_at: 'invalid' }]) {
    const client = clientFor(consent);
    const result = await ingestAnalyticsEventBatch({ events, visitorCookieId: identity, supabaseClient: client });
    assert.equal(result.status, 403);
    assert.deepEqual(client.calls, []);
  }
  const client = clientFor({ analytics_granted_at: '2026-01-03', analytics_revoked_at: '2026-01-02' });
  assert.equal((await ingestAnalyticsEventBatch({ events, visitorCookieId: identity, supabaseClient: client })).status, 202);
  assert.deepEqual(client.calls, ['rate', 'insert']);
});
