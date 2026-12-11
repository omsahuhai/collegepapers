export const AUDIT_VIEW_ROLES = ['super_admin', 'institution_admin', 'paper_editor'];
export const AUDIT_EXPORT_ROLES = ['super_admin'];
export const SYSTEM_HEALTH_ROLES = ['super_admin'];

/**
 * Threshold justifications:
 * - STALE_PENDING_JOB_SECONDS (1800s / 30m): equals 6 pg_cron worker ticks (every 5 minutes);
 *   a pending claimable job older than 30 minutes indicates worker backlog or stall.
 * - WORKER_CRON_STALE_RED_SECONDS (900s / 15m): equals 3 missed 5-minute pg_cron ticks.
 * - STALE_DRAFT_PAPER_DAYS (7d): unpublished papers untouched for >7 days likely stalled in review.
 */
export const STALE_PENDING_JOB_MINUTES = 30;
export const STALE_PENDING_JOB_SECONDS = STALE_PENDING_JOB_MINUTES * 60;
export const WORKER_PENDING_AMBER_SECONDS = 600;
export const WORKER_PENDING_RED_SECONDS = STALE_PENDING_JOB_SECONDS;
export const WORKER_CRON_STALE_RED_SECONDS = 900;
export const WORKER_HTTP_RECENT_WINDOW_SECONDS = 3600;
export const STALE_DRAFT_PAPER_DAYS = 7;

export const AUDIT_PAGE_DEFAULT_LIMIT = 25;
export const AUDIT_PAGE_MAX_LIMIT = 100;
export const AUDIT_CSV_MAX_ROWS = 5000;

export const REQUIRED_ENV_SETTINGS = [
  { name: 'GEMINI_AI_MODEL', requiredForWorker: true, isNumericBudget: false },
  { name: 'GEMINI_API_KEY', requiredForWorker: true, isNumericBudget: false },
  { name: 'AI_WORKER_SECRET', requiredForWorker: true, isNumericBudget: false },
  { name: 'VISITOR_IP_HASH_SALT', requiredForWorker: false, isNumericBudget: false },
  { name: 'AI_GLOBAL_DAILY_TOKEN_BUDGET', requiredForWorker: false, isNumericBudget: true },
];

export const REQUIRED_VAULT_SECRET_NAMES = [
  'ai_worker_secret',
  'vercel_protection_bypass',
];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeKeyForSecretCheck(key) {
  return String(key || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase();
}

export function isSensitiveAuditKey(key, value) {
  const normalized = normalizeKeyForSecretCheck(key);
  if (!normalized) return false;

  // Allowlist safe boolean rotation-state flag present on password change/reset events.
  if (normalized === 'must_change_password' && typeof value === 'boolean') {
    return false;
  }

  if (
    /(password|passwd|passphrase|secret|token|credential|authorization|auth_header|cookie|salt|bypass|jwt|apikey|privatekey|publickey)/i.test(
      normalized
    )
  ) {
    return true;
  }

  return /(?:^|_)key(?:$|_)/i.test(normalized);
}

/**
 * Recursively redacts any sensitive key/value pairs inside audit JSON payloads
 * before data leaves the server layer for UI diffs, API responses, or CSV export.
 */
export function redactAuditPayload(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 12) return '[TRUNCATED]';
  if (Array.isArray(value)) {
    return value.map((item) => redactAuditPayload(item, depth + 1));
  }
  if (typeof value !== 'object') {
    return value;
  }

  const out = {};
  for (const [key, rawVal] of Object.entries(value)) {
    if (isSensitiveAuditKey(key, rawVal)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactAuditPayload(rawVal, depth + 1);
    }
  }
  return out;
}

function formatDiffCell(value) {
  if (value === undefined) return '—';
  if (value === null) return 'null';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Produces a server-redacted field-by-field diff from before_data and after_data.
 */
export function buildAuditDiffRows(beforeData, afterData) {
  const safeBefore =
    beforeData && typeof beforeData === 'object' && !Array.isArray(beforeData)
      ? redactAuditPayload(beforeData)
      : null;
  const safeAfter =
    afterData && typeof afterData === 'object' && !Array.isArray(afterData)
      ? redactAuditPayload(afterData)
      : null;

  const keys = Array.from(
    new Set([
      ...(safeBefore ? Object.keys(safeBefore) : []),
      ...(safeAfter ? Object.keys(safeAfter) : []),
    ])
  ).sort();

  return keys.map((field) => {
    const beforeVal = safeBefore ? safeBefore[field] : undefined;
    const afterVal = safeAfter ? safeAfter[field] : undefined;
    const beforeStr = formatDiffCell(beforeVal);
    const afterStr = formatDiffCell(afterVal);
    return {
      field,
      before: beforeStr,
      after: afterStr,
      changed: beforeStr !== afterStr,
    };
  });
}

/**
 * Enforces strict server-side scoping rules for /admin/audit, /api/admin/audit,
 * and /api/admin/audit/export.
 */
export function resolveAuditScope(
  session,
  { requestedInstitutionId = null, requestedActorUserId = null } = {}
) {
  if (!session || session.status !== 'authorized') {
    return { allowed: false, status: 401, error: 'Authentication required.' };
  }
  if (!AUDIT_VIEW_ROLES.includes(session.role)) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Insufficient administrative privileges.',
    };
  }

  if (requestedInstitutionId && !UUID_REGEX.test(requestedInstitutionId)) {
    return { allowed: false, status: 400, error: 'Invalid institution_id filter.' };
  }
  if (requestedActorUserId && !UUID_REGEX.test(requestedActorUserId)) {
    return { allowed: false, status: 400, error: 'Invalid actor_user_id filter.' };
  }

  if (session.role === 'super_admin') {
    return {
      allowed: true,
      mode: 'global',
      canExportCsv: true,
      institutionId: requestedInstitutionId || null,
      actorUserId: requestedActorUserId || null,
    };
  }

  if (!session.institutionId) {
    return { allowed: false, status: 403, error: 'Forbidden: Missing institution scope.' };
  }

  if (requestedInstitutionId && requestedInstitutionId !== session.institutionId) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Cannot inspect audit logs outside your assigned institution.',
    };
  }

  if (session.role === 'institution_admin') {
    return {
      allowed: true,
      mode: 'institution',
      canExportCsv: false,
      institutionId: session.institutionId,
      actorUserId: requestedActorUserId || null,
    };
  }

  // paper_editor: strictly own actions only.
  if (requestedActorUserId && requestedActorUserId !== session.userId) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: paper_editor may inspect only their own audit log entries.',
    };
  }

  return {
    allowed: true,
    mode: 'actor_self',
    canExportCsv: false,
    institutionId: null,
    actorUserId: session.userId,
  };
}

export function sanitizeCsvCell(rawValue) {
  const str = rawValue === null || rawValue === undefined ? '' : String(rawValue);
  const formulaProtected = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(formulaProtected)) {
    return `"${formulaProtected.replace(/"/g, '""')}"`;
  }
  return formulaProtected;
}

export function buildAuditCsv(rows = []) {
  const headers = [
    'id',
    'created_at',
    'actor_user_id',
    'actor_email',
    'institution_id',
    'institution_name',
    'action',
    'entity_type',
    'entity_id',
    'before_data_redacted',
    'after_data_redacted',
  ];

  const lines = [headers.join(',')];
  for (const row of rows) {
    const safeBefore = redactAuditPayload(row.before_data ?? null);
    const safeAfter = redactAuditPayload(row.after_data ?? null);
    const values = [
      row.id,
      row.created_at,
      row.actor_user_id || '',
      row.actor_email || '',
      row.institution_id || '',
      row.institution_name || '',
      row.action,
      row.entity_type,
      row.entity_id || '',
      safeBefore ? JSON.stringify(safeBefore) : '',
      safeAfter ? JSON.stringify(safeAfter) : '',
    ];
    lines.push(values.map(sanitizeCsvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}

export function encodeAuditCursor(row) {
  if (!row || !row.created_at || !row.id) return null;
  const payload = JSON.stringify({ c: row.created_at, i: Number(row.id) });
  return Buffer.from(payload, 'utf8').toString('base64url');
}

export function decodeAuditCursor(cursorStr) {
  if (!cursorStr || typeof cursorStr !== 'string') return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursorStr.trim(), 'base64url').toString('utf8'));
    if (
      typeof parsed?.c !== 'string' ||
      !Number.isFinite(Number(parsed?.i)) ||
      Number.isNaN(new Date(parsed.c).getTime())
    ) {
      return null;
    }
    return {
      createdAt: new Date(parsed.c).toISOString(),
      id: Math.trunc(Number(parsed.i)),
    };
  } catch {
    return null;
  }
}

/**
 * Evaluates green / amber / red worker heartbeat state from non-sensitive DB/config telemetry.
 */
export function evaluateWorkerHealthStatus({
  cronJob = null,
  cronRuns = [],
  httpResponses = [],
  vaultSecrets = {},
  queueStats = {},
  envSettings = [],
  nowMs = Date.now(),
} = {}) {
  const redReasons = [];
  const amberReasons = [];

  if (!cronJob || cronJob.active !== true) {
    redReasons.push('pg_cron job ai_paper_worker_tick is missing or inactive.');
  }

  const latestRun = Array.isArray(cronRuns) && cronRuns.length > 0 ? cronRuns[0] : null;
  if (!latestRun) {
    redReasons.push('No ai_paper_worker_tick execution history found yet.');
  } else {
    if (latestRun.status !== 'succeeded') {
      redReasons.push(`Latest cron tick failed (status: ${latestRun.status || 'unknown'}).`);
    }
    const runTs = new Date(latestRun.start_time).getTime();
    if (Number.isFinite(runTs)) {
      const elapsedSeconds = Math.max(0, Math.floor((nowMs - runTs) / 1000));
      if (elapsedSeconds > WORKER_CRON_STALE_RED_SECONDS) {
        redReasons.push(
          `Last cron tick ran ${Math.round(elapsedSeconds / 60)}m ago (exceeds 15m / 3 missed ticks).`
        );
      }
    }
  }

  const recentRuns = Array.isArray(cronRuns) ? cronRuns.slice(0, 5) : [];
  const failedRecentRuns = recentRuns.filter((r) => r.status !== 'succeeded');
  if (failedRecentRuns.length > 0 && latestRun?.status === 'succeeded') {
    amberReasons.push(`${failedRecentRuns.length} of the last 5 cron ticks did not succeed.`);
  }

  if (!vaultSecrets?.ai_worker_secret) {
    redReasons.push('Vault secret ai_worker_secret is missing.');
  }
  if (!vaultSecrets?.vercel_protection_bypass) {
    redReasons.push('Vault secret vercel_protection_bypass is missing.');
  }

  for (const setting of Array.isArray(envSettings) ? envSettings : []) {
    if (setting.requiredForWorker && !setting.isSet) {
      redReasons.push(`Required worker environment variable ${setting.name} is MISSING.`);
    }
  }

  const expiredProcessing = Number(queueStats?.expired_processing_count || 0);
  if (expiredProcessing > 0) {
    redReasons.push(`${expiredProcessing} processing job(s) have expired leases.`);
  }

  const pendingCount = Number(queueStats?.pending_count || 0);
  const duePendingAgeSeconds =
    pendingCount > 0 ? Number(queueStats?.oldest_due_pending_age_seconds || 0) : 0;
  if (pendingCount > 0 && duePendingAgeSeconds > WORKER_PENDING_RED_SECONDS) {
    redReasons.push(
      `Oldest claimable pending job has waited ${Math.round(duePendingAgeSeconds / 60)}m (threshold: ${STALE_PENDING_JOB_MINUTES}m).`
    );
  } else if (pendingCount > 0 && duePendingAgeSeconds > WORKER_PENDING_AMBER_SECONDS) {
    amberReasons.push(
      `Oldest claimable pending job has waited ${Math.round(duePendingAgeSeconds / 60)}m (amber threshold: 10m).`
    );
  }

  const deadLetterCount = Number(queueStats?.dead_letter_count || 0);
  if (deadLetterCount > 0) {
    amberReasons.push(`${deadLetterCount} job(s) are currently in dead_letter.`);
  }

  const latestHttp =
    Array.isArray(httpResponses) && httpResponses.length > 0 ? httpResponses[0] : null;
  if (latestHttp) {
    const httpAgeSec = Math.max(
      0,
      Math.floor((nowMs - new Date(latestHttp.created).getTime()) / 1000)
    );
    const isHttpFailed =
      latestHttp.timed_out === true ||
      latestHttp.status_code === null ||
      Number(latestHttp.status_code) >= 400;
    if (isHttpFailed && (pendingCount > 0 || httpAgeSec <= WORKER_HTTP_RECENT_WINDOW_SECONDS)) {
      redReasons.push(
        latestHttp.timed_out
          ? 'Most recent worker HTTP dispatch timed out.'
          : `Most recent worker HTTP dispatch returned status ${latestHttp.status_code ?? 'error'}.`
      );
    } else if (isHttpFailed) {
      amberReasons.push(
        `Historical worker HTTP response recorded status ${latestHttp.status_code ?? 'timeout'} while queue is now idle.`
      );
    }
  }

  if (redReasons.length > 0) {
    return {
      level: 'red',
      label: 'UNHEALTHY',
      headline: redReasons[0],
      reasons: [...redReasons, ...amberReasons],
    };
  }

  if (amberReasons.length > 0) {
    return {
      level: 'amber',
      label: 'DEGRADED',
      headline: amberReasons[0],
      reasons: amberReasons,
    };
  }

  return {
    level: 'green',
    label: 'HEALTHY',
    headline: 'pg_cron worker tick is active, secrets are present, and no jobs are stalled.',
    reasons: [],
  };
}

/**
 * Verifies a plain-object/string health payload contains zero non-empty secret strings.
 */
export function payloadContainsSecretValue(payload, candidateSecretValues = []) {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload || {});
  for (const val of candidateSecretValues) {
    if (typeof val === 'string' && val.trim().length >= 6 && serialized.includes(val.trim())) {
      return true;
    }
  }
  return false;
}
