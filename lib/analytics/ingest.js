import { computeSaltedIpHash } from '../ai/visitor-constants.js';
import {
  ANALYTICS_EVENTS_PER_MINUTE_LIMIT,
  isValidUuid,
  validateAndNormalizeAnalyticsBatch,
} from './guards.js';

/**
 * Ingests a validated batch of visitor analytics events via service_role.
 * Reuses visitor_identities from Task 7.1c and enforces a lightweight per-visitor-per-minute ceiling.
 */
export async function ingestAnalyticsEventBatch({
  events,
  visitorCookieId = null,
  clientIp = '',
  supabaseClient = null,
  ipHashSalt = process.env.VISITOR_IP_HASH_SALT,
  maxPerMinute = ANALYTICS_EVENTS_PER_MINUTE_LIMIT,
} = {}) {
  const validation = validateAndNormalizeAnalyticsBatch(events);
  if (!validation.ok) {
    return {
      status: validation.status,
      body: { ok: false, error: validation.error },
    };
  }

  const client = supabaseClient || (await import('../supabase.js')).supabase;
  const cookieUuid = isValidUuid(visitorCookieId) ? visitorCookieId.trim() : null;
  const ipHash = computeSaltedIpHash(clientIp, ipHashSalt);

  const { data: identityId, error: identErr } = await client.rpc(
    'get_or_create_visitor_identity',
    {
      p_identity_id: cookieUuid,
      p_ip_hash: ipHash,
    }
  );
  if (identErr || !identityId) {
    return {
      status: 503,
      body: { ok: false, error: 'Unable to resolve visitor identity for analytics.' },
    };
  }

  const isNewCookie = !cookieUuid || cookieUuid !== identityId;

  const { data: rateResult, error: rateErr } = await client.rpc(
    'check_analytics_ingest_rate',
    {
      p_visitor_identity_id: identityId,
      p_batch_count: validation.rows.length,
      p_max_per_minute: maxPerMinute,
    }
  );
  if (rateErr || !rateResult) {
    return {
      status: 503,
      identityId,
      isNewCookie,
      body: { ok: false, error: 'Unable to verify analytics rate limit.' },
    };
  }

  if (!rateResult.allowed) {
    return {
      status: 429,
      identityId,
      isNewCookie,
      body: {
        ok: false,
        error: 'Analytics ingest rate ceiling exceeded. Please retry shortly.',
        current_count: rateResult.current_count,
        max_per_minute: rateResult.max_per_minute,
      },
    };
  }

  const insertPayload = validation.rows.map((row) => ({
    ...row,
    visitor_identity_id: identityId,
  }));

  const { error: insertErr } = await client.from('analytics_events').insert(insertPayload);
  if (insertErr) {
    return {
      status: 500,
      identityId,
      isNewCookie,
      body: { ok: false, error: 'Failed to persist analytics events.' },
    };
  }

  return {
    status: 202,
    identityId,
    isNewCookie,
    body: {
      ok: true,
      accepted: insertPayload.length,
    },
  };
}
