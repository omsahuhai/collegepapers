#!/usr/bin/env node
/**
 * Task 8.2 — Admin & Roles Management Integration, RBAC & Isolation Suite
 *
 * Run with:
 *   node --conditions=react-server tests/integration/admin-and-role-management.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from '../../scripts/assert-dev-env.mjs';
import { assertSafeToRunTests, captureRealDataSnapshot, assertRealDataUnchanged } from '../../scripts/lib/real-data-guards.mjs';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    if (!key || process.env[key] !== undefined) continue;
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadEnvFile(path.join(process.cwd(), '.env'));
loadEnvFile(path.join(process.cwd(), '.env.local'));

if (!assertDevEnv(process.env, process.cwd())) {
  process.exit(1);
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SECRET_KEY) {
  throw new Error('Missing Supabase env vars.');
}

const serviceClient = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function createAnonClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const PORT = 3021;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: 'manual' });
      if (res.status < 500) return;
    } catch {
      // waiting
    }
    await sleep(250);
  }
  throw new Error(`Server did not respond at ${url} within ${timeoutMs}ms`);
}

function parseSetCookies(res) {
  const rawList =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [];
  const jar = new Map();
  for (const header of rawList) {
    const [pair, ...attrs] = header.split(';').map((s) => s.trim());
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = pair.slice(0, eqIdx);
    const value = pair.slice(eqIdx + 1);
    const maxAgeAttr = attrs.find((a) => a.toLowerCase().startsWith('max-age='));
    const maxAge = maxAgeAttr ? Number(maxAgeAttr.split('=')[1]) : null;
    jar.set(name, { value, maxAge });
  }
  return jar;
}

function buildCookieHeader(jar) {
  const access = jar.get('cp_admin_access_token')?.value;
  const refresh = jar.get('cp_admin_refresh_token')?.value;
  const sessionCache = jar.get('cp_admin_session_cache')?.value;
  const parts = [];
  if (access) parts.push(`cp_admin_access_token=${access}`);
  if (refresh) parts.push(`cp_admin_refresh_token=${refresh}`);
  if (sessionCache) parts.push(`cp_admin_session_cache=${sessionCache}`);
  return parts.join('; ');
}

async function loginCookieJar(email, password) {
  const res = await fetch(`${BASE_URL}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => ({}));
  const jar = parseSetCookies(res);
  return { res, body, jar, cookieHeader: buildCookieHeader(jar) };
}

async function run() {
  console.log('====================================================');
  console.log('TASK 8.2 ADMIN & ROLES MANAGEMENT VERIFICATION SUITE');
  console.log('Target: Local Next.js server + Dev Ref inwwoxirmmmhtjpdeflm');
  console.log('====================================================\n');

  const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdUserIds = [];
  const createdInstitutionIds = [];
  let server = null;

  const super1Email = `test_82_super1_${nonce}@example.com`;
  const super2Email = `test_82_super2_${nonce}@example.com`;
  const instAdminEmail = `test_82_instadmin_${nonce}@example.com`;
  const editorEmail = `test_82_editor_${nonce}@example.com`;
  const strongPass = `Test82_${crypto.randomBytes(12).toString('base64url')}!9`;
  const rotatedPass = `Rot82_${crypto.randomBytes(12).toString('base64url')}!7`;

  await assertSafeToRunTests(serviceClient);

  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);

  try {
    // 1. Setup TEST_ institutions and bootstrap TEST_ super_admin 1
    console.log('[1/9] Creating TEST_ institutions & bootstrap TEST_ super_admin...');
    const { data: instA, error: errInstA } = await serviceClient
      .from('institutions')
      .insert({
        code: `test-82-a-${nonce.toLowerCase()}`,
        name: `TEST_ Institution Alpha ${nonce}`,
        institution_type: 'university',
        is_active: true,
      })
      .select()
      .single();
    assert.ifError(errInstA);
    createdInstitutionIds.push(instA.id);

    const { data: instB, error: errInstB } = await serviceClient
      .from('institutions')
      .insert({
        code: `test-82-b-${nonce.toLowerCase()}`,
        name: `TEST_ Institution Beta ${nonce}`,
        institution_type: 'autonomous_college',
        is_active: true,
      })
      .select()
      .single();
    assert.ifError(errInstB);
    createdInstitutionIds.push(instB.id);

    const { data: super1Auth, error: errSuper1 } =
      await serviceClient.auth.admin.createUser({
        email: super1Email,
        password: strongPass,
        email_confirm: true,
      });
    assert.ifError(errSuper1);
    createdUserIds.push(super1Auth.user.id);

    const { data: super1RoleRow, error: errSuper1Role } = await serviceClient
      .from('admin_roles')
      .insert({
        user_id: super1Auth.user.id,
        role: 'super_admin',
        institution_id: null,
        is_active: true,
      })
      .select()
      .single();
    assert.ifError(errSuper1Role);

    // 2. Start Next.js server
    console.log('[2/9] Starting built Next.js server on port', PORT, '...');
    server = spawn('./node_modules/.bin/next', ['start', '-p', String(PORT)], {
      stdio: 'pipe',
      env: { ...process.env, PORT: String(PORT) },
    });
    server.stderr.on('data', (chunk) => {
      const msg = chunk.toString().trim();
      if (msg) console.error('[next stderr]', msg);
    });
    await waitForServer(`${BASE_URL}/`, 30000);
    console.log('  ✓ Server listening at', BASE_URL);

    // 3. Super admin logs in & invites institution_admin (Inst A) + paper_editor (Inst B) + super_admin 2
    console.log('\n[3/9] Testing super_admin invite flow & extra super_admin friction...');
    const super1Login = await loginCookieJar(super1Email, strongPass);
    assert.equal(super1Login.res.status, 200);
    assert.equal(super1Login.body.mustChangePassword, false);

    // Confirm /admin/roles renders for super_admin
    const rolesPageRes = await fetch(`${BASE_URL}/admin/roles`, {
      redirect: 'manual',
      headers: { Cookie: super1Login.cookieHeader },
    });
    assert.equal(rolesPageRes.status, 200);
    const rolesPageHtml = await rolesPageRes.text();
    assert.match(rolesPageHtml, /Admins &amp; Roles Management/);

    // Invite institution_admin scoped to instA
    const inviteInstRes = await fetch(`${BASE_URL}/api/admin/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: super1Login.cookieHeader,
      },
      body: JSON.stringify({
        email: instAdminEmail,
        role: 'institution_admin',
        institution_id: instA.id,
      }),
    });
    assert.equal(inviteInstRes.status, 201);
    const inviteInstBody = await inviteInstRes.json();
    assert.equal(inviteInstBody.ok, true);
    assert.equal(inviteInstBody.accountCreated, true);
    assert.ok(inviteInstBody.temporaryPassword && inviteInstBody.temporaryPassword.length >= 12);
    assert.equal(inviteInstBody.admin.role, 'institution_admin');
    assert.equal(inviteInstBody.admin.institution_id, instA.id);
    assert.equal(inviteInstBody.admin.created_by, super1Auth.user.id);
    createdUserIds.push(inviteInstBody.admin.user_id);
    const instAdminTempPass = inviteInstBody.temporaryPassword;
    const instAdminRoleId = inviteInstBody.admin.id;

    // Invite paper_editor scoped to instB
    const inviteEditorRes = await fetch(`${BASE_URL}/api/admin/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: super1Login.cookieHeader,
      },
      body: JSON.stringify({
        email: editorEmail,
        role: 'paper_editor',
        institution_id: instB.id,
      }),
    });
    assert.equal(inviteEditorRes.status, 201);
    const inviteEditorBody = await inviteEditorRes.json();
    createdUserIds.push(inviteEditorBody.admin.user_id);
    const editorTempPass = inviteEditorBody.temporaryPassword;
    const editorRoleId = inviteEditorBody.admin.id;

    // Attempt super_admin creation WITHOUT confirmation -> MUST fail 400
    const badSuperInviteRes = await fetch(`${BASE_URL}/api/admin/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: super1Login.cookieHeader,
      },
      body: JSON.stringify({
        email: super2Email,
        role: 'super_admin',
      }),
    });
    assert.equal(badSuperInviteRes.status, 400);

    // Invite super_admin 2 WITH confirmation
    const goodSuperInviteRes = await fetch(`${BASE_URL}/api/admin/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: super1Login.cookieHeader,
      },
      body: JSON.stringify({
        email: super2Email,
        role: 'super_admin',
        confirm_super_admin: true,
        confirmation_phrase: 'GRANT SUPER ADMIN',
      }),
    });
    assert.equal(goodSuperInviteRes.status, 201);
    const goodSuperInviteBody = await goodSuperInviteRes.json();
    createdUserIds.push(goodSuperInviteBody.admin.user_id);
    const super2RoleId = goodSuperInviteBody.admin.id;
    console.log('  ✓ Invited institution_admin, paper_editor, and super_admin (with friction guard).');

    // 4. First-login forced password rotation + scoped panel rendering for institution_admin
    console.log('\n[4/9] Testing forced password rotation & scoped placeholders for institution_admin...');
    const instFirstLogin = await loginCookieJar(instAdminEmail, instAdminTempPass);
    assert.equal(instFirstLogin.res.status, 200);
    assert.equal(instFirstLogin.body.mustChangePassword, true);

    // Before changing password, hitting /admin redirects to /admin/change-password and /api/admin/roles is 403
    const beforeRotateAdmin = await fetch(`${BASE_URL}/admin`, {
      redirect: 'manual',
      headers: { Cookie: instFirstLogin.cookieHeader },
    });
    assert.equal(beforeRotateAdmin.status, 307);
    assert.ok((beforeRotateAdmin.headers.get('location') || '').includes('/admin/change-password'));

    // Rotate password
    const rotateRes = await fetch(`${BASE_URL}/api/admin/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: instFirstLogin.cookieHeader,
      },
      body: JSON.stringify({
        currentPassword: instAdminTempPass,
        newPassword: rotatedPass,
        confirmPassword: rotatedPass,
      }),
    });
    assert.equal(rotateRes.status, 200);
    const instRotatedJar = parseSetCookies(rotateRes);
    const instCookieHeader = buildCookieHeader(instRotatedJar);

    // Visit /admin, /admin/institutions, /admin/papers -> 200 and strictly scoped to Inst A!
    for (const allowedPath of ['/admin', '/admin/institutions', '/admin/papers']) {
      const pageRes = await fetch(`${BASE_URL}${allowedPath}`, {
        redirect: 'manual',
        headers: { Cookie: instCookieHeader },
      });
      assert.equal(pageRes.status, 200, `Expected 200 on ${allowedPath}, got ${pageRes.status}`);
      const html = await pageRes.text();
      assert.ok(html.includes(instA.name), `Missing Inst A scope on ${allowedPath}`);
      assert.equal(html.includes(instB.name), false, `Inst B leaked on ${allowedPath}`);
      assert.equal(html.includes('/admin/roles'), false, `Admins & Roles link leaked to institution_admin on ${allowedPath}`);
    }
    console.log('  ✓ Forced password change worked; institution_admin sees Inst A scope only.');

    // 5. Server-side RBAC enforcement against institution_admin and paper_editor
    console.log('\n[5/9] Testing direct server-side RBAC rejections for institution_admin & paper_editor...');
    for (const forbiddenUi of ['/admin/roles']) {
      const res = await fetch(`${BASE_URL}${forbiddenUi}`, {
        redirect: 'manual',
        headers: { Cookie: instCookieHeader },
      });
      assert.equal(res.status, 403, `Expected 403 for institution_admin on ${forbiddenUi}, got ${res.status}`);
      const html = await res.text();
      assert.match(html, /Not Authorized/i);
      assert.equal(html.includes('Invite Administrator'), false);
    }
    for (const readOnlyAiUi of ['/admin/ai', '/admin/analytics']) {
      const res = await fetch(`${BASE_URL}${readOnlyAiUi}`, {
        redirect: 'manual',
        headers: { Cookie: instCookieHeader },
      });
      assert.equal(res.status, 200, `Expected 200 read-only for institution_admin on ${readOnlyAiUi}, got ${res.status}`);
      const html = await res.text();
      assert.ok(html.includes(instA.name), `Missing Inst A scope on ${readOnlyAiUi}`);
      assert.equal(html.includes(instB.name), false, `Inst B leaked on ${readOnlyAiUi}`);
      assert.equal(html.includes('Retry Job'), false, `Retry control leaked to institution_admin on ${readOnlyAiUi}`);
    }

    // Confirm institution_admin session was NOT destroyed by hitting forbidden page
    const stillValidDash = await fetch(`${BASE_URL}/admin`, {
      redirect: 'manual',
      headers: { Cookie: instCookieHeader },
    });
    assert.equal(stillValidDash.status, 200);

    // Hit /api/admin/roles APIs directly as institution_admin
    const instApiGet = await fetch(`${BASE_URL}/api/admin/roles`, {
      headers: { Cookie: instCookieHeader },
    });
    assert.equal(instApiGet.status, 403);

    const instApiPost = await fetch(`${BASE_URL}/api/admin/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: instCookieHeader,
      },
      body: JSON.stringify({
        email: `blocked_${nonce}@example.com`,
        role: 'institution_admin',
        institution_id: instB.id,
      }),
    });
    assert.equal(instApiPost.status, 403);

    const instApiPatch = await fetch(`${BASE_URL}/api/admin/roles/${editorRoleId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: instCookieHeader,
      },
      body: JSON.stringify({ action: 'revoke' }),
    });
    assert.equal(instApiPatch.status, 403);

    // Rotate paper_editor password and test paper_editor routes
    const edLogin = await loginCookieJar(editorEmail, editorTempPass);
    assert.equal(edLogin.res.status, 200);
    const edRotate = await fetch(`${BASE_URL}/api/admin/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: edLogin.cookieHeader,
      },
      body: JSON.stringify({
        currentPassword: editorTempPass,
        newPassword: rotatedPass,
        confirmPassword: rotatedPass,
      }),
    });
    assert.equal(edRotate.status, 200);
    const edCookieHeader = buildCookieHeader(parseSetCookies(edRotate));

    for (const forbiddenForEditor of ['/admin/institutions', '/admin/roles']) {
      const res = await fetch(`${BASE_URL}${forbiddenForEditor}`, {
        redirect: 'manual',
        headers: { Cookie: edCookieHeader },
      });
      assert.equal(res.status, 403, `Expected 403 for paper_editor on ${forbiddenForEditor}, got ${res.status}`);
    }
    for (const readOnlyForEditor of ['/admin/papers', '/admin/ai', '/admin/analytics']) {
      const res = await fetch(`${BASE_URL}${readOnlyForEditor}`, {
        redirect: 'manual',
        headers: { Cookie: edCookieHeader },
      });
      assert.equal(res.status, 200, `Expected 200 for paper_editor on ${readOnlyForEditor}, got ${res.status}`);
      const html = await res.text();
      assert.ok(html.includes(instB.name), `Missing Inst B scope on ${readOnlyForEditor}`);
      assert.equal(html.includes(instA.name), false, `Inst A leaked on ${readOnlyForEditor}`);
      assert.equal(html.includes('Retry Job'), false, `Retry control leaked to paper_editor on ${readOnlyForEditor}`);
    }
    console.log('  ✓ institution_admin and paper_editor blocked server-side from unauthorized UI and API paths.');

    // 6. Verify RLS isolation via direct PostgREST / RPC probes
    console.log('\n[6/9] Verifying direct Supabase Data API & RPC RLS isolation...');
    const instAnonClient = createAnonClient();
    const { data: instDirectAuth, error: instDirectErr } =
      await instAnonClient.auth.signInWithPassword({
        email: instAdminEmail,
        password: rotatedPass,
      });
    assert.ifError(instDirectErr);
    const instDirectJwt = instDirectAuth.session.access_token;

    const restRowsRes = await fetch(`${SUPABASE_URL}/rest/v1/admin_roles?select=*`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${instDirectJwt}`,
      },
    });
    assert.equal(restRowsRes.status, 200);
    const restRows = await restRowsRes.json();
    assert.equal(restRows.length, 1, 'institution_admin must only read their own admin_roles row');
    assert.equal(restRows[0].user_id, inviteInstBody.admin.user_id);
    assert.equal(restRows[0].institution_id, instA.id);

    // Confirm institution_admin cannot mutate admin_roles or call revoke_user_auth_sessions via Data API
    const restPatchRes = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_roles?id=eq.${super1RoleRow.id}`,
      {
        method: 'PATCH',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${instDirectJwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ is_active: false }),
      }
    );
    assert.equal(restPatchRes.status >= 400, true, `Expected Data API PATCH denial, got ${restPatchRes.status}`);

    const rpcAttemptRes = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/revoke_user_auth_sessions`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${instDirectJwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_user_id: super1Auth.user.id }),
      }
    );
    assert.equal(rpcAttemptRes.status >= 400, true, `Expected RPC denial for institution_admin, got ${rpcAttemptRes.status}`);
    console.log('  ✓ Data API returns only own row and blocks mutations/session-revocation RPC.');

    // 7. Role update, revoke (15s short-lived session-cache trade-off), and reactivate
    console.log('\n[7/9] Testing role change, 15s cached-revoke window, and reactivation...');
    // Update editor -> institution_admin on Inst A
    const roleChangeRes = await fetch(`${BASE_URL}/api/admin/roles/${editorRoleId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: super1Login.cookieHeader,
      },
      body: JSON.stringify({
        action: 'update_role',
        role: 'institution_admin',
        institution_id: instA.id,
      }),
    });
    assert.equal(roleChangeRes.status, 200);
    const roleChangeBody = await roleChangeRes.json();
    assert.equal(roleChangeBody.admin.role, 'institution_admin');
    assert.equal(roleChangeBody.admin.institution_id, instA.id);

    // Revoke institution_admin while they hold a live cookie (including 15s cp_admin_session_cache)
    const instJwtCookie = parseSetCookies(
      await (await fetch(`${BASE_URL}/api/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: instAdminEmail, password: rotatedPass }),
      }))
    );
    const liveCookieHeader = buildCookieHeader(instJwtCookie);
    const liveAccessJwt = instJwtCookie.get('cp_admin_access_token')?.value;
    const liveRefreshJwt = instJwtCookie.get('cp_admin_refresh_token')?.value;
    assert.ok(liveAccessJwt);

    // Sanity check: live cookie works BEFORE revoke
    const beforeRevokeRes = await fetch(`${BASE_URL}/admin`, {
      redirect: 'manual',
      headers: { Cookie: liveCookieHeader },
    });
    assert.equal(beforeRevokeRes.status, 200);

    // Now revoke!
    const revokedAtMs = Date.now();
    const revokeRes = await fetch(`${BASE_URL}/api/admin/roles/${instAdminRoleId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: super1Login.cookieHeader,
      },
      body: JSON.stringify({ action: 'revoke' }),
    });
    assert.equal(revokeRes.status, 200);
    const revokeBody = await revokeRes.json();
    assert.equal(revokeBody.admin.is_active, false);
    assert.ok(revokeBody.admin.revoked_at);
    assert.equal(revokeBody.admin.revoked_by, super1Auth.user.id);

    const { data: revokedGetUser } = await serviceClient.auth.getUser(liveAccessJwt);
    assert.equal(Boolean(revokedGetUser?.user), false, 'Supabase Auth session must be deleted on revoke');

    // Also confirm revoked admin cannot log back in immediately
    const revokedLoginAttempt = await loginCookieJar(instAdminEmail, rotatedPass);
    assert.equal(revokedLoginAttempt.res.status, 403);

    // Within the 15s cache window (t ~ 0s), cached cookie replay remains authorized (0 remote Auth hits)
    const duringWindowRes = await fetch(`${BASE_URL}/admin/papers`, {
      redirect: 'manual',
      headers: { Cookie: liveCookieHeader },
    });
    assert.equal(
      duringWindowRes.status,
      200,
      `Expected cached 15s cookie replay immediately after revoke to hit short-lived cache (200), got ${duringWindowRes.status}`
    );

    // Wait past the 15s session cache TTL window and confirm cached cookie is now rejected
    await sleep(16000);
    const afterWindowRes = await fetch(`${BASE_URL}/admin/papers`, {
      redirect: 'manual',
      headers: { Cookie: liveCookieHeader },
    });
    const revokeDelayMs = Date.now() - revokedAtMs;
    assert.notEqual(afterWindowRes.status, 200, 'Expired-cache revoked admin cookie must not succeed');
    assert.ok(
      afterWindowRes.status === 307 || afterWindowRes.status === 403,
      `Expected 307 or 403 after 15s cache window expired, got ${afterWindowRes.status}`
    );
    console.log(`  ✓ Confirmed delayed revoke window: 200 inside 15s cache -> blocked (${afterWindowRes.status}) after ${revokeDelayMs}ms.`);

    // Reactivate -> fresh login works, pre-revoke cookie STILL dead (cache invalidated + JWT revoked)
    const reactivateRes = await fetch(`${BASE_URL}/api/admin/roles/${instAdminRoleId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: super1Login.cookieHeader,
      },
      body: JSON.stringify({ action: 'reactivate' }),
    });
    assert.equal(reactivateRes.status, 200);
    const reactivateBody = await reactivateRes.json();
    assert.equal(reactivateBody.admin.is_active, true);
    assert.equal(reactivateBody.admin.revoked_at, null);

    const preRevokeReplayAfterReactivate = await fetch(`${BASE_URL}/admin`, {
      redirect: 'manual',
      headers: {
        Cookie: `cp_admin_access_token=${liveAccessJwt}; cp_admin_refresh_token=${liveRefreshJwt || ''}`,
      },
    });
    assert.equal(preRevokeReplayAfterReactivate.status, 307);

    const postReactivateLogin = await loginCookieJar(instAdminEmail, rotatedPass);
    assert.equal(postReactivateLogin.res.status, 200);
    console.log('  ✓ Role update, 15s cached-revoke window, and reactivation verified.');

    // 8. Self-protection & audit_logs verification
    console.log('\n[8/9] Testing self-revoke/self-demote guards and verifying audit_logs...');
    const selfRevokeRes = await fetch(`${BASE_URL}/api/admin/roles/${super1RoleRow.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: super1Login.cookieHeader,
      },
      body: JSON.stringify({ action: 'revoke' }),
    });
    assert.equal(selfRevokeRes.status, 409);

    const selfDemoteRes = await fetch(`${BASE_URL}/api/admin/roles/${super1RoleRow.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: super1Login.cookieHeader,
      },
      body: JSON.stringify({
        action: 'update_role',
        role: 'institution_admin',
        institution_id: instA.id,
      }),
    });
    assert.equal(selfDemoteRes.status, 409);

    // Verify audit_logs rows recorded for invite, password change, role update, revoke, reactivate
    const { data: auditRows, error: auditErr } = await serviceClient
      .from('audit_logs')
      .select('id, actor_user_id, institution_id, action, entity_type, entity_id, before_data, after_data, created_at')
      .in('entity_id', [instAdminRoleId, editorRoleId, super2RoleId])
      .order('id', { ascending: true });
    assert.ifError(auditErr);

    const actions = new Set((auditRows || []).map((r) => r.action));
    for (const expected of [
      'ADMIN_INVITED',
      'ADMIN_PASSWORD_CHANGED',
      'ADMIN_ROLE_UPDATED',
      'ADMIN_REVOKED',
      'ADMIN_REACTIVATED',
    ]) {
      assert.ok(actions.has(expected), `Missing audit_logs action ${expected}`);
    }
    const serializedAudit = JSON.stringify(auditRows);
    assert.equal(serializedAudit.includes(instAdminTempPass), false, 'Temp password must never appear in audit_logs');
    assert.equal(serializedAudit.includes(rotatedPass), false, 'Rotated password must never appear in audit_logs');
    console.log(`  ✓ Verified ${auditRows.length} audit_logs rows with zero leaked credentials.`);

    // 9. Public site & Phase 7 AI route smoke check
    console.log('\n[9/9] Smoke-checking public site & Phase 7 AI routes...');
    const homeRes = await fetch(`${BASE_URL}/`, { redirect: 'manual' });
    assert.equal(homeRes.status, 200);
    const aiRes = await fetch(`${BASE_URL}/api/ai/paper-analysis`, { redirect: 'manual' });
    assert.equal(aiRes.status, 400);
    console.log('  ✓ Public homepage and Phase 7 AI endpoints unaffected.');

    console.log('\n====================================================');
    console.log('ALL TASK 8.2 INTEGRATION & SECURITY TESTS PASSED!');
    console.log('====================================================');
  } finally {
    console.log('\n[TEARDOWN] Cleaning up TEST_ users, TEST_ roles, TEST_ institutions, and server...');
    if (server) {
      server.kill('SIGTERM');
    }
    for (const uid of createdUserIds) {
      await serviceClient.from('admin_roles').delete().eq('user_id', uid);
      await serviceClient.auth.admin.deleteUser(uid);
    }
    for (const instId of createdInstitutionIds) {
      await serviceClient.from('institutions').delete().eq('id', instId);
    }
    console.log('  ✓ Cleaned up TEST_ entities (founder account & audit_logs preserved intact).');
  
      await assertRealDataUnchanged(serviceClient, __realDataSnapshot, 'admin-and-role-management.mjs');
    }
}

run().catch((err) => {
  console.error('\nTASK 8.2 TEST SUITE FAILED:', err);
  process.exit(1);
});
