#!/usr/bin/env node
/**
 * Task 8.1 — Admin Authentication Foundation & Panel Shell Verification Suite
 *
 * Run with:
 *   node --conditions=react-server tests/integration/admin-authentication-and-panel-shell.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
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

if (!assertDevEnv(process.cwd ? process.env : process.env, process.cwd())) {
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

const PORT = 3018;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    await assertSafeToRunTests(serviceClient);
    const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);
    try {
      const res = await fetch(url, { redirect: 'manual' });
      if (res.status < 500) return;
    } catch {
      // waiting
    }
    await sleep(250);
  }
  throw new Error(`Next.js server did not respond at ${url} within ${timeoutMs}ms`);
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
    jar.set(name, { value, maxAge, raw: header });
  }
  return jar;
}

async function run() {
  console.log('====================================================');
  console.log('TASK 8.1 ADMIN AUTH & PANEL SHELL VERIFICATION SUITE');
  console.log('Target: Local Next.js server + Dev Ref inwwoxirmmmhtjpdeflm');
  console.log('====================================================\n');

  const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const adminEmail = `test_admin_${nonce}@example.com`;
  const nonAdminEmail = `test_nonadmin_${nonce}@example.com`;
  const ephemeralPass = `Test_${crypto.randomBytes(12).toString('base64url')}!9`;
  const createdUserIds = [];
  let server = null;

  await assertSafeToRunTests(serviceClient);
  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);
  try {
    // 1. Test audit-logging helper (lib/admin/audit.js)
    console.log('[1/8] Testing lib/admin/audit.js helper & Rule #13 immutability...');
    const { writeAdminAuditLog } = await import('../../lib/admin/audit.js');

    await assert.rejects(
      () => writeAdminAuditLog({ action: '', entityType: 'test' }),
      /action/i
    );
    await assert.rejects(
      () =>
        writeAdminAuditLog({
          action: 'TEST_INVALID_UUID',
          entityType: 'test',
          actorUserId: 'not-a-uuid',
        }),
      /Invalid UUID/i
    );

    const smokeActorId = crypto.randomUUID();
    const smokeEntityId = crypto.randomUUID();
    const auditRes = await writeAdminAuditLog({
      actorUserId: smokeActorId,
      institutionId: null,
      action: 'TEST_AUDIT_HELPER_VERIFICATION',
      entityType: 'test_admin_audit_smoke',
      entityId: smokeEntityId,
      beforeData: { phase: '8.1', status: 'before' },
      afterData: { phase: '8.1', status: 'after', marker: `TEST_${nonce}` },
    });

    assert.equal(auditRes.ok, true, `Audit write failed: ${auditRes.error}`);
    assert.ok(auditRes.data?.id, 'Audit row missing generated id');
    assert.equal(auditRes.data.actor_user_id, smokeActorId);
    assert.equal(auditRes.data.action, 'TEST_AUDIT_HELPER_VERIFICATION');
    assert.equal(auditRes.data.entity_type, 'test_admin_audit_smoke');
    assert.equal(auditRes.data.entity_id, smokeEntityId);
    assert.ok(auditRes.data.created_at, 'Audit row missing created_at');

    // Prove audit_logs row cannot be deleted (Rule #13 + trg_audit_logs_no_update_delete / revoked DELETE)
    const { error: delAuditErr } = await serviceClient
      .from('audit_logs')
      .delete()
      .eq('id', auditRes.data.id);
    assert.ok(delAuditErr, 'Expected DELETE on audit_logs to fail per Rule #13');
    console.log(
      `  ✓ Inserted audit row id=${auditRes.data.id}; DELETE blocked as designed (${delAuditErr.message}). Row preserved per Rule #13.`
    );

    // 2. Test scripts/create-admin.mjs bootstrap + non-admin auth user creation
    console.log('\n[2/8] Provisioning TEST_ admin via scripts/create-admin.mjs and TEST_ non-admin...');
    const createOut = execFileSync(
      'node',
      ['scripts/create-admin.mjs'],
      {
        env: {
          ...process.env,
          ADMIN_EMAIL: adminEmail,
          ADMIN_PASSWORD: ephemeralPass,
          ADMIN_ROLE: 'super_admin',
        },
        encoding: 'utf8',
      }
    );
    assert.match(createOut, /Assigned role "super_admin"/);

    const { data: usersList, error: listErr } = await serviceClient.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });
    assert.ifError(listErr);
    const adminUser = usersList.users.find((u) => u.email === adminEmail);
    assert.ok(adminUser?.id, 'Created admin user not found in auth.users');
    createdUserIds.push(adminUser.id);

    // Test idempotency: re-running create-admin for existing user should not duplicate
    const repeatOut = execFileSync(
      'node',
      ['scripts/create-admin.mjs', '--email', adminEmail],
      {
        env: process.env,
        encoding: 'utf8',
      }
    );
    assert.match(repeatOut, /already assigned/);

    // Create non-admin Supabase Auth user (NOT in admin_roles)
    const { data: nonAdminCreated, error: nonAdminErr } =
      await serviceClient.auth.admin.createUser({
        email: nonAdminEmail,
        password: ephemeralPass,
        email_confirm: true,
      });
    assert.ifError(nonAdminErr);
    createdUserIds.push(nonAdminCreated.user.id);
    console.log('  ✓ Provisioned TEST_ super_admin and TEST_ non-admin auth users.');

    // 3. Verify admin_roles RLS & anon denial
    console.log('\n[3/8] Verifying public.admin_roles RLS and anon denial...');
    const anonRestRes = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_roles?select=*`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
      }
    );
    assert.equal(
      anonRestRes.status >= 400,
      true,
      `Expected anon read of admin_roles to fail, got ${anonRestRes.status}`
    );

    const nonAdminClient = createAnonClient();
    const { data: nonAdminDirectSignIn, error: naSignErr } =
      await nonAdminClient.auth.signInWithPassword({
        email: nonAdminEmail,
        password: ephemeralPass,
      });
    assert.ifError(naSignErr);
    const nonAdminJwt = nonAdminDirectSignIn.session.access_token;

    const nonAdminRestRes = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_roles?select=*`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${nonAdminJwt}`,
        },
      }
    );
    assert.equal(nonAdminRestRes.status, 200);
    const nonAdminRolesRows = await nonAdminRestRes.json();
    assert.deepEqual(nonAdminRolesRows, [], 'Non-admin user must see zero admin_roles rows');

    // Also confirm admin user can read ONLY their own row via RLS
    const adminAnonClient = createAnonClient();
    const { data: adminDirectSignIn, error: aSignErr } =
      await adminAnonClient.auth.signInWithPassword({
        email: adminEmail,
        password: ephemeralPass,
      });
    assert.ifError(aSignErr);
    const adminRolesSelfRes = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_roles?select=user_id,role`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${adminDirectSignIn.session.access_token}`,
        },
      }
    );
    assert.equal(adminRolesSelfRes.status, 200);
    const adminRolesSelf = await adminRolesSelfRes.json();
    const ownRow = adminRolesSelf.find((r) => r.user_id === adminUser.id);
    assert.ok(ownRow, 'Expected admin user to read own admin_roles row');
    assert.equal(ownRow.role, 'super_admin');
    await serviceClient.auth.admin.signOut(adminDirectSignIn.session.access_token, 'local');
    console.log('  ✓ admin_roles blocked for anon, empty for non-admin, self-readable for admin.');

    // 4. Start Next.js production server
    console.log('\n[4/8] Starting built Next.js server on port', PORT, '...');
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

    // 5. Verify unauthenticated server-side blocking on all 5 /admin/* routes
    console.log('\n[5/8] Testing unauthenticated blocking across all /admin/* routes...');
    const protectedPaths = [
      '/admin',
      '/admin/institutions',
      '/admin/papers',
      '/admin/ai',
      '/admin/analytics',
    ];
    for (const route of protectedPaths) {
      const res = await fetch(`${BASE_URL}${route}`, { redirect: 'manual' });
      assert.equal(
        res.status,
        307,
        `Expected 307 redirect on unauthenticated ${route}, got ${res.status}`
      );
      const loc = res.headers.get('location') || '';
      assert.ok(
        loc.includes('/admin/login'),
        `Expected redirect to /admin/login for ${route}, got ${loc}`
      );
      const html = await res.text();
      assert.equal(
        html.includes('Admin Dashboard'),
        false,
        `Protected HTML leaked on unauthenticated ${route}`
      );
    }

    // Attempt x-middleware-subrequest bypass + tampered cookie
    const bypassRes = await fetch(`${BASE_URL}/admin/papers`, {
      redirect: 'manual',
      headers: {
        'x-middleware-subrequest': 'middleware:middleware:middleware:middleware:middleware',
        Cookie: 'cp_admin_access_token=tampered.jwt.value',
      },
    });
    assert.equal(bypassRes.status, 307);
    assert.ok((bypassRes.headers.get('location') || '').includes('/admin/login'));
    console.log('  ✓ All 5 protected /admin/* routes blocked unauthenticated & forged-header requests.');

    // 6. Verify non-admin user rejection (login endpoint + direct protected route with valid JWT)
    console.log('\n[6/8] Testing valid non-admin user rejection & session revocation...');
    const badLoginRes = await fetch(`${BASE_URL}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: nonAdminEmail, password: ephemeralPass }),
    });
    assert.equal(badLoginRes.status, 403, `Expected 403 for non-admin login, got ${badLoginRes.status}`);
    const badLoginBody = await badLoginRes.json();
    assert.match(badLoginBody.error, /not authorized/i);
    const badCookies = parseSetCookies(badLoginRes);
    const badAccessCookie = badCookies.get('cp_admin_access_token');
    assert.ok(!badAccessCookie || badAccessCookie.value === '', 'Non-admin login must not set access cookie');

    // Note: global signOut on login also invalidated nonAdminJwt; verify by signing in fresh and hitting /admin/papers directly
    const { data: freshNonAdmin } = await nonAdminClient.auth.signInWithPassword({
      email: nonAdminEmail,
      password: ephemeralPass,
    });
    const freshNonAdminJwt = freshNonAdmin.session.access_token;

    const directNonAdminRes = await fetch(`${BASE_URL}/admin/papers`, {
      redirect: 'manual',
      headers: {
        Cookie: `cp_admin_access_token=${freshNonAdminJwt}`,
      },
    });
    assert.equal(
      directNonAdminRes.status,
      403,
      `Expected 403 on direct /admin/papers with non-admin JWT, got ${directNonAdminRes.status}`
    );
    const directNonAdminHtml = await directNonAdminRes.text();
    assert.match(directNonAdminHtml, /Not Authorized/i);
    assert.equal(
      directNonAdminHtml.includes('Papers Upload &amp; Management Console'),
      false,
      'Non-admin must not see protected page content'
    );
    const clearedOn403 = parseSetCookies(directNonAdminRes);
    assert.equal(clearedOn403.get('cp_admin_access_token')?.maxAge, 0);

    // Confirm Supabase Auth session was revoked server-side
    const { data: afterRevokeUser, error: afterRevokeErr } =
      await serviceClient.auth.getUser(freshNonAdminJwt);
    assert.equal(Boolean(afterRevokeUser?.user), false);
    assert.ok(afterRevokeErr, 'Expected revoked non-admin JWT to fail getUser');
    console.log('  ✓ Non-admin rejected with 403, clear message, cleared cookies, and revoked Supabase session.');

    // 7. Verify admin login, shell rendering across all 5 routes, and logout invalidation
    console.log('\n[7/8] Testing admin login, panel shell routes, and logout session invalidation...');
    const loginRes = await fetch(`${BASE_URL}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: ephemeralPass }),
    });
    assert.equal(loginRes.status, 200, `Expected 200 on admin login, got ${loginRes.status}`);
    const loginBody = await loginRes.json();
    assert.equal(loginBody.ok, true);
    assert.equal(loginBody.user.email, adminEmail);

    const authCookies = parseSetCookies(loginRes);
    const accessCookie = authCookies.get('cp_admin_access_token');
    const refreshCookie = authCookies.get('cp_admin_refresh_token');
    assert.ok(accessCookie?.value, 'Missing cp_admin_access_token cookie');
    assert.ok(refreshCookie?.value, 'Missing cp_admin_refresh_token cookie');
    assert.match(accessCookie.raw, /HttpOnly/i);
    assert.match(accessCookie.raw, /SameSite=Lax/i);

    const cookieHeader = `cp_admin_access_token=${accessCookie.value}; cp_admin_refresh_token=${refreshCookie.value}`;

    for (const route of protectedPaths) {
      const pageRes = await fetch(`${BASE_URL}${route}`, {
        redirect: 'manual',
        headers: { Cookie: cookieHeader },
      });
      assert.equal(pageRes.status, 200, `Expected 200 on authenticated ${route}, got ${pageRes.status}`);
      const html = await pageRes.text();
      assert.ok(html.includes(adminEmail), `Missing admin email in shell for ${route}`);
      assert.ok(
        html.includes('Dashboard') &&
          html.includes('Edit') &&
          html.includes('AI Management'),
        `Expected 3-section admin navigation in shell for ${route}`
      );
      assert.ok(html.includes('Sign Out'));
      const expectedPattern =
        route === '/admin'
          ? /Admin Dashboard/i
          : route === '/admin/institutions'
            ? /Institution Directory/i
            : route === '/admin/papers'
              ? /Papers Upload/i
              : route === '/admin/ai'
                ? /AI Pipeline/i
                : route === '/admin/analytics'
                  ? /Comparison Groups/i
                  : /Coming Soon/i;
      assert.match(html, expectedPattern);
    }

    // Authenticated visit to /admin/login redirects to /admin
    const loginRedirectRes = await fetch(`${BASE_URL}/admin/login`, {
      redirect: 'manual',
      headers: { Cookie: cookieHeader },
    });
    assert.equal(loginRedirectRes.status, 307);
    assert.ok((loginRedirectRes.headers.get('location') || '').endsWith('/admin'));

    // Logout
    const logoutRes = await fetch(`${BASE_URL}/api/admin/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
      },
    });
    assert.equal(logoutRes.status, 200);
    const logoutCookies = parseSetCookies(logoutRes);
    assert.equal(logoutCookies.get('cp_admin_access_token')?.maxAge, 0);
    assert.equal(logoutCookies.get('cp_admin_refresh_token')?.maxAge, 0);

    // Replay old cookies after logout -> MUST BE BLOCKED!
    for (const route of ['/admin', '/admin/papers']) {
      const replayRes = await fetch(`${BASE_URL}${route}`, {
        redirect: 'manual',
        headers: { Cookie: cookieHeader },
      });
      assert.equal(
        replayRes.status,
        307,
        `Replayed cookie after logout should redirect on ${route}, got ${replayRes.status}`
      );
      assert.ok((replayRes.headers.get('location') || '').includes('/admin/login'));
    }

    const { data: postLogoutUser, error: postLogoutErr } =
      await serviceClient.auth.getUser(accessCookie.value);
    assert.equal(Boolean(postLogoutUser?.user), false);
    assert.ok(postLogoutErr, 'Expected logged-out access token to fail getUser');
    console.log('  ✓ Admin login, all 5 shell routes, /admin/login redirect, and post-logout replay block passed.');

    // 8. Public student site & Phase 7 AI routes smoke check
    console.log('\n[8/8] Smoke-checking public student pages and Phase 7 AI routes...');
    const homeRes = await fetch(`${BASE_URL}/`, { redirect: 'manual' });
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.match(homeHtml, /Academic Research|Select Your University/i);

    const papersListRes = await fetch(`${BASE_URL}/api/papers/list`, { redirect: 'manual' });
    assert.equal(papersListRes.status, 400); // validation response, not 307/401/500
    const papersListJson = await papersListRes.json();
    assert.ok(papersListJson.error);

    const aiAnalysisRes = await fetch(`${BASE_URL}/api/ai/paper-analysis`, { redirect: 'manual' });
    assert.equal(aiAnalysisRes.status, 400);
    const aiAssistantRes = await fetch(`${BASE_URL}/api/ai/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(aiAssistantRes.status, 400);
    console.log('  ✓ Public student site and Phase 7 AI endpoints respond normally without middleware interference.');

    console.log('\n====================================================');
    console.log('ALL TASK 8.1 TESTS PASSED SUCCESSFULLY!');
    console.log('====================================================');
  } finally {
    console.log('\n[TEARDOWN] Cleaning up TEST_ auth users, roles, and server...');
    if (server) {
      server.kill('SIGTERM');
    }
    for (const uid of createdUserIds) {
      await serviceClient.from('admin_roles').delete().eq('user_id', uid);
      await serviceClient.auth.admin.deleteUser(uid);
    }
    console.log('  ✓ Deleted TEST_ admin_roles and auth.users (audit_logs preserved per Rule #13).');
  
      await assertRealDataUnchanged(serviceClient, __realDataSnapshot, 'admin-authentication-and-panel-shell.mjs');
    }
}

run().catch((err) => {
  console.error('\nTASK 8.1 TEST SUITE FAILED:', err);
  process.exit(1);
});
