import { getKolkataDateString } from './ai-analytics-guards.js';

export const USER_ANALYTICS_ROLES = ['super_admin', 'institution_admin', 'paper_editor'];
export const USER_ANALYTICS_WINDOW_DAYS = 14;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Computes the inclusive IST start date (YYYY-MM-DD) for a trailing N-day rollup window.
 */
export function getKolkataWindowStartDate(days = USER_ANALYTICS_WINDOW_DAYS, now = new Date()) {
  const safeDays = Math.max(1, Math.trunc(Number(days) || USER_ANALYTICS_WINDOW_DAYS));
  const todayIst = getKolkataDateString(now);
  const [y, m, d] = todayIst.split('-').map(Number);
  const startUtc = new Date(Date.UTC(y, m - 1, d - (safeDays - 1)));
  return startUtc.toISOString().slice(0, 10);
}

/**
 * Enforces server-side role scoping for Dashboard User Analytics rollups.
 * - super_admin: global across all institutions (or optional institution_id filter)
 * - institution_admin / paper_editor: strictly own institution_id only (read-only);
 *   crafted requests for another institution_id fail with 403.
 */
export function resolveUserAnalyticsScope(session, requestedInstitutionId = null) {
  if (!session || session.status !== 'authorized') {
    return { allowed: false, status: 401, error: 'Authentication required.' };
  }
  if (!USER_ANALYTICS_ROLES.includes(session.role)) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Insufficient administrative privileges.',
    };
  }
  if (requestedInstitutionId && !UUID_REGEX.test(String(requestedInstitutionId))) {
    return {
      allowed: false,
      status: 400,
      error: "Query param 'institution_id' must be a valid UUID.",
    };
  }

  if (session.role === 'super_admin') {
    return {
      allowed: true,
      isGlobal: true,
      readOnly: true,
      institutionId: requestedInstitutionId ? String(requestedInstitutionId) : null,
      canViewSearchTerms: true,
    };
  }

  if (!session.institutionId) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Missing institution scope.',
    };
  }

  if (requestedInstitutionId && String(requestedInstitutionId) !== session.institutionId) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Insufficient administrative privileges for this institution.',
    };
  }

  return {
    allowed: true,
    isGlobal: false,
    readOnly: true,
    institutionId: session.institutionId,
    canViewSearchTerms: false,
  };
}

/**
 * Aggregates pre-computed daily_interaction_rollups and daily_search_term_rollups rows.
 * Never reads raw analytics_events and never recomputes/expands the 'other' suppression bucket.
 */
export function summarizeUserAnalyticsRollups({
  interactionRows = [],
  searchTermRows = [],
  isGlobal = false,
  windowDays = USER_ANALYTICS_WINDOW_DAYS,
  windowStartDate = null,
} = {}) {
  const safeInteractions = Array.isArray(interactionRows) ? interactionRows : [];
  const safeSearchTerms = isGlobal && Array.isArray(searchTermRows) ? searchTermRows : [];

  const eventTypeTotals = {
    page_view: 0,
    click: 0,
    search: 0,
  };

  const dailyMap = new Map();
  const targetMap = new Map();
  let totalInteractionHits = 0;

  for (const row of safeInteractions) {
    const hits = Math.max(0, Number(row?.hit_count || 0));
    const dateKey = row?.rollup_date ? String(row.rollup_date).slice(0, 10) : '';
    const eventType = row?.event_type;

    if (eventType === 'page_view' || eventType === 'click' || eventType === 'search') {
      eventTypeTotals[eventType] += hits;
    }
    totalInteractionHits += hits;

    if (dateKey) {
      if (!dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, {
          rollup_date: dateKey,
          page_view: 0,
          click: 0,
          search: 0,
          total: 0,
        });
      }
      const dayEntry = dailyMap.get(dateKey);
      if (eventType === 'page_view' || eventType === 'click' || eventType === 'search') {
        dayEntry[eventType] += hits;
      }
      dayEntry.total += hits;
    }

    const rawLabel = typeof row?.target_label === 'string' ? row.target_label.trim() : '';
    if (rawLabel) {
      const targetType = typeof row?.target_type === 'string' ? row.target_type.trim() : null;
      const targetRefId = row?.target_ref_id ? String(row.target_ref_id) : null;
      const targetKey = `${targetType || ''}::${targetRefId || ''}::${rawLabel}`;
      if (!targetMap.has(targetKey)) {
        targetMap.set(targetKey, {
          target_type: targetType,
          target_ref_id: targetRefId,
          label: rawLabel,
          hit_count: 0,
        });
      }
      targetMap.get(targetKey).hit_count += hits;
    }
  }

  const dailyCounts = Array.from(dailyMap.values()).sort((a, b) =>
    b.rollup_date.localeCompare(a.rollup_date)
  );

  const topTargets = Array.from(targetMap.values())
    .sort((a, b) => {
      if (b.hit_count !== a.hit_count) return b.hit_count - a.hit_count;
      return a.label.localeCompare(b.label);
    })
    .slice(0, 10);

  let totalSearchHits = 0;
  let suppressedBucket = null;
  const exposedTermMap = new Map();

  if (isGlobal) {
    for (const row of safeSearchTerms) {
      const term = typeof row?.normalized_term === 'string' ? row.normalized_term.trim() : '';
      if (!term) continue;
      const hits = Math.max(0, Number(row?.hit_count || 0));
      const isSuppressed = Boolean(row?.is_suppressed_bucket);
      totalSearchHits += hits;

      if (isSuppressed || term === 'other') {
        if (!suppressedBucket) {
          suppressedBucket = {
            normalized_term: 'other',
            hit_count: 0,
            is_suppressed_bucket: true,
          };
        }
        suppressedBucket.hit_count += hits;
      } else {
        if (!exposedTermMap.has(term)) {
          exposedTermMap.set(term, {
            normalized_term: term,
            hit_count: 0,
            is_suppressed_bucket: false,
          });
        }
        exposedTermMap.get(term).hit_count += hits;
      }
    }
  }

  const exposedTop = Array.from(exposedTermMap.values())
    .sort((a, b) => {
      if (b.hit_count !== a.hit_count) return b.hit_count - a.hit_count;
      return a.normalized_term.localeCompare(b.normalized_term);
    })
    .slice(0, 10);

  // Preserve the rollup-produced 'other' suppression bucket as-is alongside top exposed terms
  const topSearchTerms = suppressedBucket ? [...exposedTop, suppressedBucket] : exposedTop;

  const hasData = isGlobal
    ? safeInteractions.length > 0 || safeSearchTerms.length > 0
    : safeInteractions.length > 0;

  return {
    windowDays,
    windowStartDate,
    isGlobal: Boolean(isGlobal),
    readOnly: true,
    searchTermsVisible: Boolean(isGlobal),
    hasData,
    totalInteractionHits,
    eventTypeTotals,
    dailyCounts,
    topTargets,
    topSearchTerms,
    suppressedSearchBucket: suppressedBucket,
    totalSearchHits,
  };
}
