import 'server-only';
import { supabase } from '../supabase.js';
import { isProductionEnvironment } from '../supabase-public-config.js';
import { parsePositiveIntEnv } from '../ai/assistant.js';
import {
  evaluateWorkerHealthStatus,
  payloadContainsSecretValue,
  REQUIRED_ENV_SETTINGS,
  STALE_PENDING_JOB_MINUTES,
  SYSTEM_HEALTH_ROLES,
  WORKER_CRON_STALE_RED_SECONDS,
  WORKER_PENDING_AMBER_SECONDS,
} from './system-guards.js';

function collectCandidateSecretEnvValues() {
  return [
    process.env.V2_SUPABASE_SECRET_KEY,
    process.env.V2_AI_WORKER_SECRET,
    process.env.SUPABASE_SECRET_KEY,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.GEMINI_API_KEY,
    process.env.AI_WORKER_SECRET,
    process.env.VISITOR_IP_HASH_SALT,
  ].filter(Boolean);
}

/**
 * Evaluates presence (SET/MISSING) for required runtime settings without ever reading or
 * transmitting secret values. Only the non-secret numeric AI_GLOBAL_DAILY_TOKEN_BUDGET may
 * include its parsed numeric value.
 */
function buildEnvPresenceList() {
  return REQUIRED_ENV_SETTINGS.map((spec) => {
    const envName = spec.name === 'AI_WORKER_SECRET' && isProductionEnvironment()
      ? 'V2_AI_WORKER_SECRET'
      : spec.name;
    const raw = process.env[envName];
    const isSet = typeof raw === 'string' && raw.trim().length > 0;
    const numericValue = spec.isNumericBudget ? parsePositiveIntEnv(raw) : null;
    return {
      name: envName,
      status: isSet ? 'SET' : 'MISSING',
      isSet,
      requiredForWorker: spec.requiredForWorker,
      numericValue,
    };
  });
}

/**
 * Loads super_admin-only System Health telemetry via public.admin_worker_health() (1 DB RPC).
 * Zero secret material, HTTP bodies, or HTTP headers are ever read or returned.
 */
export async function getSystemHealthForSession(session) {
  if (!session || session.status !== 'authorized') {
    return { allowed: false, status: 401, error: 'Authentication required.' };
  }
  if (!SYSTEM_HEALTH_ROLES.includes(session.role)) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: System Health is restricted to super_admin.',
    };
  }

  const { data: rpcHealth, error: rpcErr } = await supabase.rpc('admin_worker_health');
  if (rpcErr || !rpcHealth) {
    throw new Error(
      `Failed calling admin_worker_health RPC: ${rpcErr?.message || 'empty response'}`
    );
  }

  const envSettings = buildEnvPresenceList();
  const vaultSecrets = rpcHealth.vault_secrets || {
    ai_worker_secret: false,
    vercel_protection_bypass: false,
  };
  const cronRuns = Array.isArray(rpcHealth.cron_runs) ? rpcHealth.cron_runs : [];
  const httpResponses = Array.isArray(rpcHealth.http_responses)
    ? rpcHealth.http_responses
    : [];
  const queueStats = rpcHealth.queue_stats || {
    pending_count: 0,
    processing_count: 0,
    dead_letter_count: 0,
    failed_count: 0,
    oldest_pending_at: null,
    oldest_pending_age_seconds: 0,
    oldest_due_pending_age_seconds: 0,
    expired_processing_count: 0,
  };

  const workerStatus = evaluateWorkerHealthStatus({
    cronJob: rpcHealth.cron_job || null,
    cronRuns,
    httpResponses,
    vaultSecrets,
    queueStats,
    envSettings,
  });

  const resultPayload = {
    allowed: true,
    checkedAt: rpcHealth.checked_at || new Date().toISOString(),
    queryCount: 1,
    thresholds: {
      staleCronRedSeconds: WORKER_CRON_STALE_RED_SECONDS,
      pendingAmberSeconds: WORKER_PENDING_AMBER_SECONDS,
      pendingRedMinutes: STALE_PENDING_JOB_MINUTES,
    },
    workerStatus,
    cronJob: rpcHealth.cron_job || null,
    cronRuns,
    httpResponses,
    queueStats,
    envSettings,
    vaultSecrets: [
      {
        name: 'ai_worker_secret',
        status: vaultSecrets.ai_worker_secret ? 'SET' : 'MISSING',
        exists: Boolean(vaultSecrets.ai_worker_secret),
      },
      {
        name: 'vercel_protection_bypass',
        status: vaultSecrets.vercel_protection_bypass ? 'SET' : 'MISSING',
        exists: Boolean(vaultSecrets.vercel_protection_bypass),
      },
    ],
  };

  if (payloadContainsSecretValue(resultPayload, collectCandidateSecretEnvValues())) {
    throw new Error('Security invariant violation: secret material detected in health payload.');
  }

  return resultPayload;
}
