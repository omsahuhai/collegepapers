export const AI_READ_ROLES = ['super_admin', 'institution_admin', 'paper_editor'];
export const AI_RETRY_ROLES = ['super_admin'];
export const AI_JOB_STATUSES = [
  'pending',
  'processing',
  'completed',
  'failed',
  'dead_letter',
  'cancelled',
];

/**
 * Returns true if the session is authorized to read AI Pipeline & Analytics consoles.
 */
export function canReadAiAnalytics(session) {
  return Boolean(
    session &&
      session.status === 'authorized' &&
      AI_READ_ROLES.includes(session.role) &&
      (session.role === 'super_admin' || Boolean(session.institutionId))
  );
}

/**
 * Returns true ONLY for super_admin (the only role permitted to retry failed/dead-letter jobs).
 */
export function canRetryAiJob(session) {
  return Boolean(
    session &&
      session.status === 'authorized' &&
      AI_RETRY_ROLES.includes(session.role)
  );
}

/**
 * Resolves strict institutional scope for AI Pipeline & Analytics reads.
 * Scoped roles (institution_admin, paper_editor) can never inspect another institution's scope.
 */
export function resolveScopedAiInstitutionFilter(session, requestedInstitutionId = null) {
  if (!session || session.status !== 'authorized') {
    return { allowed: false, status: 401, error: 'Authentication required.' };
  }
  if (!AI_READ_ROLES.includes(session.role)) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Insufficient administrative privileges.',
    };
  }
  if (session.role === 'super_admin') {
    return {
      allowed: true,
      isGlobal: true,
      readOnly: false,
      canRetry: true,
      institutionId: requestedInstitutionId || null,
    };
  }
  if (!session.institutionId) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Missing institution scope.',
    };
  }
  if (requestedInstitutionId && requestedInstitutionId !== session.institutionId) {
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
    canRetry: false,
    institutionId: session.institutionId,
  };
}

/**
 * Builds a deterministic parent -> children tree from flat paper_questions rows,
 * flagging synthesized missing-parent placeholders and assigning display numbers to OR-groups.
 */
export function buildQuestionHierarchyTree(questions = []) {
  const ordered = [...(Array.isArray(questions) ? questions : [])].sort((a, b) => {
    const da = Number(a?.display_order ?? 0);
    const db = Number(b?.display_order ?? 0);
    if (da !== db) return da - db;
    return String(a?.id || '').localeCompare(String(b?.id || ''));
  });

  const orGroupNumberMap = new Map();
  let nextOrIndex = 1;
  for (const q of ordered) {
    if (q?.or_group_id && !orGroupNumberMap.has(q.or_group_id)) {
      orGroupNumberMap.set(q.or_group_id, nextOrIndex);
      nextOrIndex += 1;
    }
  }

  const nodeMap = new Map();
  for (const q of ordered) {
    const isSynthesized = Boolean(
      q?.extra_data &&
        (q.extra_data.synthesized === true || q.extra_data.synthesized === 'true')
    );
    nodeMap.set(q.id, {
      ...q,
      isSynthesized,
      orGroupNumber: q?.or_group_id ? orGroupNumberMap.get(q.or_group_id) || null : null,
      children: [],
    });
  }

  const roots = [];
  for (const q of ordered) {
    const node = nodeMap.get(q.id);
    if (q.parent_question_id && nodeMap.has(q.parent_question_id) && q.parent_question_id !== q.id) {
      nodeMap.get(q.parent_question_id).children.push(node);
    } else {
      roots.push(node);
    }
  }

  return {
    roots,
    totalCount: ordered.length,
    synthesizedCount: ordered.filter((q) => nodeMap.get(q.id)?.isSynthesized).length,
    orGroupCount: orGroupNumberMap.size,
  };
}

/**
 * Validates whether a manual retry is safe and eligible under Task 7.1 queue invariants.
 * Only terminal failed/dead_letter jobs with no active pending/processing replacement may be retried.
 */
export function evaluateManualJobRetryEligibility({ job, hasActiveJobForTarget = false }) {
  if (!job) {
    return { allowed: false, status: 404, error: 'Processing job not found.' };
  }

  if (job.status !== 'dead_letter' && job.status !== 'failed') {
    return {
      allowed: false,
      status: 409,
      error: `Only 'dead_letter' or 'failed' jobs can be manually retried (current status: '${job.status}').`,
    };
  }

  if (hasActiveJobForTarget) {
    return {
      allowed: false,
      status: 409,
      error: 'An active pending or processing job already exists for this target.',
    };
  }

  const targetId =
    job.job_type === 'group_analysis' ? job.target_comparison_group_id : job.paper_id;
  if (!targetId) {
    return {
      allowed: false,
      status: 409,
      error: 'Job target reference (paper_id or target_comparison_group_id) is missing.',
    };
  }

  return {
    allowed: true,
    jobType: job.job_type,
    targetId,
  };
}

/**
 * Aggregates paper_processing_jobs counts by status for both paper_extraction and group_analysis.
 */
export function summarizeJobStatusCounts(jobs = []) {
  const emptyCounts = () => ({
    pending: 0,
    processing: 0,
    completed: 0,
    failed: 0,
    dead_letter: 0,
    cancelled: 0,
    total: 0,
  });

  const byType = {
    paper_extraction: emptyCounts(),
    group_analysis: emptyCounts(),
  };
  const combined = emptyCounts();

  for (const job of Array.isArray(jobs) ? jobs : []) {
    const typeKey =
      job?.job_type === 'group_analysis' ? 'group_analysis' : 'paper_extraction';
    const statusKey = AI_JOB_STATUSES.includes(job?.status) ? job.status : null;
    if (!statusKey) continue;

    byType[typeKey][statusKey] += 1;
    byType[typeKey].total += 1;
    combined[statusKey] += 1;
    combined.total += 1;
  }

  return {
    total: combined.total,
    combined,
    byType,
  };
}

/**
 * Aggregates today's ai_quota_daily by tier (guest vs authenticated) and ai_usage_ledger
 * counts/statuses without exposing individual visitor_identities rows or user inputs.
 */
export function summarizeQuotaAndLedger({
  todayDateStr,
  quotaRows = [],
  ledgerTodayRows = [],
  ledgerRecentRows = [],
  identityLinkedMap = new Map(),
}) {
  const emptyTier = () => ({
    active_identities: 0,
    total_limit_tokens: 0,
    tokens_reserved: 0,
    tokens_used: 0,
  });

  const tiers = {
    guest: emptyTier(),
    authenticated: emptyTier(),
  };

  for (const row of Array.isArray(quotaRows) ? quotaRows : []) {
    const isAuth = Boolean(identityLinkedMap.get(row.visitor_identity_id));
    const bucket = isAuth ? tiers.authenticated : tiers.guest;
    bucket.active_identities += 1;
    bucket.total_limit_tokens += Number(row.limit_tokens || 0);
    bucket.tokens_reserved += Number(row.tokens_reserved || 0);
    bucket.tokens_used += Number(row.tokens_used || 0);
  }

  const summarizeLedger = (rows) => {
    const byStatus = { reserved: 0, completed: 0, failed: 0, cancelled: 0 };
    let totalReservedTokens = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    for (const r of Array.isArray(rows) ? rows : []) {
      const st = r?.status;
      if (st && Object.prototype.hasOwnProperty.call(byStatus, st)) {
        byStatus[st] += 1;
      }
      totalReservedTokens += Number(r?.tokens_reserved || 0);
      totalInputTokens += Number(r?.input_tokens || 0);
      totalOutputTokens += Number(r?.output_tokens || 0);
    }

    return {
      total_requests: Array.isArray(rows) ? rows.length : 0,
      by_status: byStatus,
      total_reserved_tokens: totalReservedTokens,
      total_input_tokens: totalInputTokens,
      total_output_tokens: totalOutputTokens,
    };
  };

  return {
    quota_date: todayDateStr,
    tiers,
    ledger_today: summarizeLedger(ledgerTodayRows),
    ledger_recent_7d: summarizeLedger(ledgerRecentRows),
  };
}

/**
 * Formats current date in Asia/Kolkata as YYYY-MM-DD (matching SQL AT TIME ZONE 'Asia/Kolkata').
 */
export function getKolkataDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}
