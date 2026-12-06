export const ANALYTICS_EVENT_TYPES = ['page_view', 'click', 'search'];
export const MAX_ANALYTICS_BATCH_SIZE = 50;
export const ANALYTICS_EVENTS_PER_MINUTE_LIMIT = 120;

export const TARGET_TYPE_MAX_LEN = 64;
export const TARGET_LABEL_MAX_LEN = 160;
export const PAGE_PATH_MAX_LEN = 500;
export const SEARCH_QUERY_MAX_LEN = 300;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTROL_CHAR_REGEX = /[\x00-\x1F\x7F]+/g;
const EMAIL_PATTERN_REGEX = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;
const PHONE_PATTERN_REGEX =
  /\+(?:[0-9][\s().\-]*){9,14}[0-9]|\([0-9]{2,5}\)[\s.\-]*[0-9]{3,5}[\s.\-]*[0-9]{3,6}|[0-9]{3,5}[-.][0-9]{3,5}(?:[-.][0-9]{2,5})+|[0-9]{5}\s[0-9]{5}|[0-9]{10,15}/g;

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

function sanitizeBoundedText(value, maxLen) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(CONTROL_CHAR_REGEX, ' ').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLen);
}

/**
 * Layer 1 PII scrub & length truncation for search_query before writing to Postgres
 * (mirrored by DB trigger backstop private.scrub_analytics_search_query).
 */
export function scrubAnalyticsSearchQuery(rawQuery) {
  if (typeof rawQuery !== 'string') return null;
  const trimmed = rawQuery.replace(CONTROL_CHAR_REGEX, ' ').trim();
  if (!trimmed) return null;

  const scrubbed = trimmed
    .replace(EMAIL_PATTERN_REGEX, '[REDACTED_EMAIL]')
    .replace(PHONE_PATTERN_REGEX, '[REDACTED_PHONE]')
    .trim();

  if (!scrubbed) return null;
  return scrubbed.slice(0, SEARCH_QUERY_MAX_LEN);
}

/**
 * Validates and normalizes an incoming batch of analytics events (max 50/request).
 */
export function validateAndNormalizeAnalyticsBatch(rawEvents) {
  if (!Array.isArray(rawEvents) || rawEvents.length === 0) {
    return { ok: false, status: 400, error: 'Field "events" must be a non-empty array.' };
  }

  if (rawEvents.length > MAX_ANALYTICS_BATCH_SIZE) {
    return {
      ok: false,
      status: 400,
      error: `Analytics batch exceeds maximum size of ${MAX_ANALYTICS_BATCH_SIZE} events.`,
    };
  }

  const rows = [];
  for (let i = 0; i < rawEvents.length; i += 1) {
    const item = rawEvents[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, status: 400, error: `Event at index ${i} must be an object.` };
    }

    const eventType = typeof item.event_type === 'string' ? item.event_type.trim() : '';
    if (!ANALYTICS_EVENT_TYPES.includes(eventType)) {
      return {
        ok: false,
        status: 400,
        error: `Event at index ${i} has invalid event_type. Allowed: ${ANALYTICS_EVENT_TYPES.join(', ')}.`,
      };
    }

    const pagePath = sanitizeBoundedText(item.page_path, PAGE_PATH_MAX_LEN);
    if (!pagePath) {
      return {
        ok: false,
        status: 400,
        error: `Event at index ${i} requires a non-empty page_path.`,
      };
    }

    let targetRefId = null;
    if (item.target_ref_id !== undefined && item.target_ref_id !== null && item.target_ref_id !== '') {
      if (!isValidUuid(item.target_ref_id)) {
        return {
          ok: false,
          status: 400,
          error: `Event at index ${i} has invalid UUID in target_ref_id.`,
        };
      }
      targetRefId = item.target_ref_id.trim();
    }

    rows.push({
      event_type: eventType,
      target_type: sanitizeBoundedText(item.target_type, TARGET_TYPE_MAX_LEN),
      target_ref_id: targetRefId,
      target_label: sanitizeBoundedText(item.target_label, TARGET_LABEL_MAX_LEN),
      page_path: pagePath,
      search_query: scrubAnalyticsSearchQuery(item.search_query),
    });
  }

  return { ok: true, rows };
}
