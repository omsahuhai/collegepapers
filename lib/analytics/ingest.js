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
  if (!cookieUuid) {
    return {
      status: 403,
      body: { ok: false, error: 'Analytics consent is required.' },
    };
  }
  const { data: consent, error: consentError } = await client.from('visitor_consents')
    .select('analytics_granted_at, analytics_revoked_at')
    .eq('visitor_identity_id', cookieUuid)
    .maybeSingle();
  const granted = Date.parse(consent?.analytics_granted_at || '');
  const revoked = consent?.analytics_revoked_at ? Date.parse(consent.analytics_revoked_at) : null;
  if (consentError || !Number.isFinite(granted) || (revoked !== null && (!Number.isFinite(revoked) || revoked >= granted))) {
    return { status: 403, body: { ok: false, error: 'Analytics consent is required.' } };
  }
  const identityId = cookieUuid;
  const isNewCookie = false;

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
