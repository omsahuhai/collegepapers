import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_NAV_ITEMS,
  canRoleAccessAdminPath,
  resolveAdminEnvironmentBadge,
} from '../../lib/admin/constants.js';
import {
  buildAuditCsv,
  buildAuditDiffRows,
  decodeAuditCursor,
  encodeAuditCursor,
  evaluateWorkerHealthStatus,
  payloadContainsSecretValue,
  redactAuditPayload,
  resolveAuditScope,
} from '../../lib/admin/system-guards.js';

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
const OTHER_USER_ID = '44444444-4444-4444-8444-444444444444';

test('All ADMIN_NAV_ITEMS are live and canRoleAccessAdminPath enforces strict Task 8.6/8.9 RBAC', () => {
  for (const path of ['/admin', '/admin/papers', '/admin/institutions', '/admin/curriculum', '/admin/analytics', '/admin/ai']) assert.ok(ADMIN_NAV_ITEMS.some(item => item.href === path));
  for (const item of ADMIN_NAV_ITEMS) for (const role of item.allowedRoles) assert.equal(canRoleAccessAdminPath(role, item.href), true);

  for (const role of ['super_admin', 'institution_admin', 'paper_editor']) {
    assert.equal(canRoleAccessAdminPath(role, '/admin/edit'), true);
    assert.equal(canRoleAccessAdminPath(role, '/admin/ai'), true);
    assert.equal(canRoleAccessAdminPath(role, '/admin/audit'), true);
    assert.equal(canRoleAccessAdminPath(role, '/admin/account'), true);
  }
  assert.equal(canRoleAccessAdminPath('super_admin', '/admin/health'), true);
  assert.equal(canRoleAccessAdminPath('institution_admin', '/admin/health'), false);
  assert.equal(canRoleAccessAdminPath('paper_editor', '/admin/health'), false);
});

test('resolveAdminEnvironmentBadge distinguishes DEVELOPMENT vs PRODUCTION vs UNKNOWN without leaking project ref', () => {
  const devUrl = 'https://ezbssbftfoxedcgshpjn.supabase.co';
  const prodUrl = 'https://inwwoxirmmmhtjpdeflm.supabase.co';
  const badge = (serverUrl, publicUrl, productionSelected) =>
    resolveAdminEnvironmentBadge({ serverUrl, publicUrl, productionSelected });
  const devBadge = badge(devUrl, devUrl, false);
  assert.equal(devBadge.key, 'development');
  assert.equal(devBadge.label, 'DEVELOPMENT');
  assert.equal(JSON.stringify(devBadge).includes('ezbssbftfoxedcgshpjn'), false);

  const prodBadge = badge(prodUrl, prodUrl, true);
  assert.equal(prodBadge.key, 'production');
  assert.equal(prodBadge.label, 'PRODUCTION');
  assert.equal(JSON.stringify(prodBadge).includes('inwwoxirmmmhtjpdeflm'), false);

  for (const [serverUrl, publicUrl, productionSelected] of [
    [devUrl, devUrl, true], // misleading production environment label
    [prodUrl, prodUrl, false], // misleading development environment label
    [devUrl, prodUrl, false], // authenticated server and public clients disagree
    ['https://osdqszlyyhetdnlargrn.supabase.co', 'https://osdqszlyyhetdnlargrn.supabase.co', false],
    ['https://abcdefghijklmnop.supabase.co', 'https://abcdefghijklmnop.supabase.co', false],
    ['', '', false],
    [`${devUrl}/rest/v1`, devUrl, false],
  ]) {
    const unknownBadge = badge(serverUrl, publicUrl, productionSelected);
    assert.equal(unknownBadge.key, 'unknown');
    assert.equal(unknownBadge.label, 'UNKNOWN');
    assert.equal(JSON.stringify(unknownBadge).includes('supabase'), false);
  }
});

test('resolveAuditScope enforces institution and self-actor boundaries server-side', () => {
  assert.equal(resolveAuditScope(SUPER_SESSION).mode, 'global');

  const instOwn = resolveAuditScope(INST_ADMIN_SESSION);
  assert.equal(instOwn.allowed, true);
  assert.equal(instOwn.mode, 'institution');
  assert.equal(instOwn.canExportCsv, false);
  assert.equal(instOwn.institutionId, INST_ADMIN_SESSION.institutionId);

  const instCross = resolveAuditScope(INST_ADMIN_SESSION, {
    requestedInstitutionId: OTHER_INST_ID,
  });
  assert.equal(instCross.allowed, false);
  assert.equal(instCross.status, 403);

  const editorSelf = resolveAuditScope(EDITOR_SESSION);
  assert.equal(editorSelf.allowed, true);
  assert.equal(editorSelf.mode, 'actor_self');
  assert.equal(editorSelf.actorUserId, EDITOR_SESSION.userId);

  const editorCrossActor = resolveAuditScope(EDITOR_SESSION, {
    requestedActorUserId: OTHER_USER_ID,
  });
  assert.equal(editorCrossActor.allowed, false);
  assert.equal(editorCrossActor.status, 403);
});

test('redactAuditPayload, buildAuditDiffRows & buildAuditCsv redact secret/password/token/key patterns and neutralize formulas', () => {
  const rawPayload = {
    email: 'admin@example.com',
    must_change_password: true,
    password: 'PlaintextPassword1!',
    temporaryPassword: 'TempPassword2!',
    nested: {
      api_key: 'sk-secret-key',
      accessToken: 'jwt-token-value',
      myKey: 'raw-key-material',
      safe_code: 'cs101',
    },
  };

  const redacted = redactAuditPayload(rawPayload);
  assert.equal(redacted.email, 'admin@example.com');
  assert.equal(redacted.must_change_password, true);
  assert.equal(redacted.password, '[REDACTED]');
  assert.equal(redacted.temporaryPassword, '[REDACTED]');
  assert.equal(redacted.nested.api_key, '[REDACTED]');
  assert.equal(redacted.nested.accessToken, '[REDACTED]');
  assert.equal(redacted.nested.myKey, '[REDACTED]');
  assert.equal(redacted.nested.safe_code, 'cs101');

  const diffRows = buildAuditDiffRows(
    { token: 'old-tok', name: 'Old' },
    { token: 'new-tok', name: 'New' }
  );
  const tokenDiff = diffRows.find((r) => r.field === 'token');
  assert.equal(tokenDiff.before, '[REDACTED]');
  assert.equal(tokenDiff.after, '[REDACTED]');

  const csv = buildAuditCsv([
    {
      id: 42,
      created_at: '2026-12-04T00:00:00.000Z',
      actor_user_id: SUPER_SESSION.userId,
      actor_email: 'super@example.com',
      institution_id: null,
      institution_name: '=CMD() Global',
      action: 'TEST_ACTION',
      entity_type: 'audit_logs',
      entity_id: null,
      before_data: null,
      after_data: rawPayload,
    },
  ]);

  assert.equal(csv.includes('PlaintextPassword1!'), false);
  assert.equal(csv.includes('sk-secret-key'), false);
  assert.equal(csv.includes('jwt-token-value'), false);
  assert.ok(csv.includes('[REDACTED]'));
  assert.ok(csv.includes("'=CMD() Global"));

  const cursor = encodeAuditCursor({ created_at: '2026-12-04T10:00:00.000Z', id: 99 });
  const decoded = decodeAuditCursor(cursor);
  assert.equal(decoded.id, 99);
});

test('evaluateWorkerHealthStatus returns green, amber, and red across simulated worker conditions', () => {
  const nowMs = Date.UTC(2026, 11, 4, 10, 5, 0);
  const baseHealthy = {
    nowMs,
    cronJob: { jobid: 1, jobname: 'ai_paper_worker_tick', schedule: '*/5 * * * *', active: true },
    cronRuns: [
      { runid: 10, status: 'succeeded', start_time: new Date(nowMs - 180_000).toISOString() },
    ],
    httpResponses: [{ id: 5, status_code: 200, timed_out: false, created: new Date(nowMs - 180_000).toISOString() }],
    vaultSecrets: { ai_worker_secret: true, vercel_protection_bypass: true },
    queueStats: {
      pending_count: 0,
      processing_count: 0,
      dead_letter_count: 0,
      oldest_due_pending_age_seconds: 0,
      expired_processing_count: 0,
    },
    envSettings: [
      { name: 'GEMINI_AI_MODEL', requiredForWorker: true, isSet: true },
      { name: 'GEMINI_API_KEY', requiredForWorker: true, isSet: true },
      { name: 'AI_WORKER_SECRET', requiredForWorker: true, isSet: true },
    ],
  };

  assert.equal(evaluateWorkerHealthStatus(baseHealthy).level, 'green');

  const amberPending = evaluateWorkerHealthStatus({
    ...baseHealthy,
    queueStats: {
      ...baseHealthy.queueStats,
      pending_count: 2,
      oldest_due_pending_age_seconds: 900,
    },
  });
  assert.equal(amberPending.level, 'amber');

  const redStuck = evaluateWorkerHealthStatus({
    ...baseHealthy,
    queueStats: {
      ...baseHealthy.queueStats,
      pending_count: 1,
      oldest_due_pending_age_seconds: 2400,
    },
  });
  assert.equal(redStuck.level, 'red');

  const redExpiredLease = evaluateWorkerHealthStatus({
    ...baseHealthy,
    queueStats: {
      ...baseHealthy.queueStats,
      processing_count: 1,
      expired_processing_count: 1,
    },
  });
  assert.equal(redExpiredLease.level, 'red');

  assert.equal(
    payloadContainsSecretValue({ ok: true, status: 'SET' }, ['super-secret-value-123']),
    false
  );
  assert.equal(
    payloadContainsSecretValue({ leaked: 'super-secret-value-123' }, ['super-secret-value-123']),
    true
  );
});
