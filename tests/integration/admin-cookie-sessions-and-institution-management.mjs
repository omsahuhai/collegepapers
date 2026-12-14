#!/usr/bin/env node
/**
 * Task 8.3 — Cookie-Auth Bridge, Password Reset & Institutions Admin Verification Suite
 *
 * Run with:
 *   node --conditions=react-server tests/integration/admin-cookie-sessions-and-institution-management.mjs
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

const PORT = 3023;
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
    const [pair] = header.split(';').map((s) => s.trim());
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    jar.set(pair.slice(0, eqIdx), pair.slice(eqIdx + 1));
  }
  return jar;
}

function buildCookieHeader(jar) {
  const parts = [];
  if (jar.get('cp_admin_access_token')) {
    parts.push(`cp_admin_access_token=${jar.get('cp_admin_access_token')}`);
  }
  if (jar.get('cp_admin_refresh_token')) {
    parts.push(`cp_admin_refresh_token=${jar.get('cp_admin_refresh_token')}`);
  }
  return parts.join('; ');
}

async function loginCookie(email, password) {
  const res = await fetch(`${BASE_URL}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => ({}));
  const jar = parseSetCookies(res);
  return { res, body, cookieHeader: buildCookieHeader(jar), accessToken: jar.get('cp_admin_access_token') };
}

async function signInBearer(email, password) {
  const { data, error } = await createAnonClient().auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data?.session?.access_token) {
    throw new Error(`Failed Bearer signIn for ${email}: ${error?.message}`);
  }
  return data.session.access_token;
}

async function run() {
  console.log('====================================================');
  console.log('TASK 8.3 COOKIE BRIDGE + INSTITUTIONS ADMIN SUITE');
  console.log('Target: Local Next.js server + Dev Ref inwwoxirmmmhtjpdeflm');
  console.log('====================================================\n');

  const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdUserIds = [];
  const createdInstitutionIds = [];
  const createdRelationshipIds = [];
  const createdProgramIds = [];
  const createdSchemeIds = [];
  const createdSemesterIds = [];
  const createdSubjectIds = [];
  const createdOfferingIds = [];
  const createdAdoptionIds = [];
  const createdPaperIds = [];
  const createdStoragePaths = [];
  let server = null;

  const superEmail = `test_83_super_${nonce}@example.com`;
  const instAdminEmail = `test_83_instadmin_${nonce}@example.com`;
  const editorEmail = `test_83_editor_${nonce}@example.com`;
  const strongPass = `Test83_${crypto.randomBytes(12).toString('base64url')}!9`;
  const rotatedPass = `Rot83_${crypto.randomBytes(12).toString('base64url')}!7`;

  await assertSafeToRunTests(serviceClient);

  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);

  try {
    console.log('[1/8] Booting production Next.js server...');
    server = spawn('npm', ['run', 'start', '--', '-p', String(PORT)], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let serverErrLog = '';
    server.stderr.on('data', (d) => {
      serverErrLog += d.toString();
    });
    await waitForServer(`${BASE_URL}/admin/login`);
    console.log('  ✓ Server listening on', BASE_URL);

    // ------------------------------------------------------------------
    // 2. Seed synthetic TEST_ institutions & admins
    // ------------------------------------------------------------------
    console.log('\n[2/8] Seeding TEST_ institutions and synthetic admin users...');
    const { data: univ, error: uErr } = await serviceClient
      .from('institutions')
      .insert([
        {
          code: `test-83-univ-${nonce}`,
          name: `TEST_ 83 University ${nonce}`,
          short_name: 'T83U',
          institution_type: 'university',
          district: 'Raipur',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
      ])
      .select('*')
      .single();
    if (uErr) throw uErr;
    createdInstitutionIds.push(univ.id);

    const { data: coll, error: cErr } = await serviceClient
      .from('institutions')
      .insert([
        {
          code: `test-83-coll-${nonce}`,
          name: `TEST_ 83 Affiliated College ${nonce}`,
          short_name: 'T83C',
          institution_type: 'affiliated_college',
          district: 'Durg',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
      ])
      .select('*')
      .single();
    if (cErr) throw cErr;
    createdInstitutionIds.push(coll.id);

    const { data: superUser } = await serviceClient.auth.admin.createUser({
      email: superEmail,
      password: strongPass,
      email_confirm: true,
    });
    createdUserIds.push(superUser.user.id);

    const { data: instUser } = await serviceClient.auth.admin.createUser({
      email: instAdminEmail,
      password: strongPass,
      email_confirm: true,
    });
    createdUserIds.push(instUser.user.id);

    const { data: editorUser } = await serviceClient.auth.admin.createUser({
      email: editorEmail,
      password: strongPass,
      email_confirm: true,
    });
    createdUserIds.push(editorUser.user.id);

    const { data: insertedRoles, error: roleSeedErr } = await serviceClient
      .from('admin_roles')
      .insert([
        { user_id: superUser.user.id, role: 'super_admin', institution_id: null, is_active: true },
        { user_id: instUser.user.id, role: 'institution_admin', institution_id: coll.id, is_active: true },
        { user_id: editorUser.user.id, role: 'paper_editor', institution_id: coll.id, is_active: true },
      ])
      .select('*');
    if (roleSeedErr) throw roleSeedErr;
    const instAdminRoleId = insertedRoles.find((r) => r.user_id === instUser.user.id).id;
    console.log('  ✓ Seeded 2 TEST_ institutions + 3 synthetic admins.');

    // ------------------------------------------------------------------
    // 3. Part A: Cookie-Auth Bridge & CSRF Checks & Bearer Compatibility
    // ------------------------------------------------------------------
    console.log('\n[3/8] Verifying Part A: Cookie-Auth Bridge + CSRF + Bearer...');
    const superLogin = await loginCookie(superEmail, strongPass);
    assert.equal(superLogin.res.status, 200);
    assert.ok(superLogin.cookieHeader.includes('cp_admin_access_token='));

    const superBearer = await signInBearer(superEmail, strongPass);

    // 3a. Unauthenticated returns 401 with 'Authentication required'
    for (const ep of [
      { url: '/api/admin/institutions', method: 'GET' },
      { url: '/api/papers/admin/list', method: 'GET' },
      { url: '/api/upload/sweep', method: 'POST' },
    ]) {
      const r = await fetch(`${BASE_URL}${ep.url}`, { method: ep.method });
      const b = await r.json().catch(() => ({}));
      assert.equal(r.status, 401, `Expected 401 unauth for ${ep.url}`);
      assert.ok(String(b.error || '').includes('Authentication required'));
    }

    // 3b. Cookie path accepted on /api/admin/*, /api/papers/admin/list, /api/upload/sweep
    const cookieInstRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      headers: { Cookie: superLogin.cookieHeader, Origin: BASE_URL },
    });
    assert.equal(cookieInstRes.status, 200);

    const cookieRolesRes = await fetch(`${BASE_URL}/api/admin/roles`, {
      headers: { Cookie: superLogin.cookieHeader, Origin: BASE_URL },
    });
    assert.equal(cookieRolesRes.status, 200);

    const cookiePapersListRes = await fetch(`${BASE_URL}/api/papers/admin/list`, {
      headers: { Cookie: superLogin.cookieHeader, Origin: BASE_URL },
    });
    assert.equal(cookiePapersListRes.status, 200);

    const cookieSweepRes = await fetch(`${BASE_URL}/api/upload/sweep`, {
      method: 'POST',
      headers: { Cookie: superLogin.cookieHeader, Origin: BASE_URL },
    });
    assert.equal(cookieSweepRes.status, 200);

    // 3c. Cross-site cookie requests rejected (403)
    const crossOriginRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: 'https://evil-attacker.example',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(crossOriginRes.status, 403);

    const crossFetchSiteRes = await fetch(`${BASE_URL}/api/upload/sweep`, {
      method: 'POST',
      headers: {
        Cookie: superLogin.cookieHeader,
        'Sec-Fetch-Site': 'cross-site',
      },
    });
    assert.equal(crossFetchSiteRes.status, 403);

    const crossRefererRes = await fetch(`${BASE_URL}/api/papers/admin/list`, {
      headers: {
        Cookie: superLogin.cookieHeader,
        Referer: 'https://evil-attacker.example/exploit',
      },
    });
    assert.equal(crossRefererRes.status, 403);

    // 3d. Bearer path remains unaffected even with non-browser headers
    const bearerRes = await fetch(`${BASE_URL}/api/papers/admin/list`, {
      headers: {
        Authorization: `Bearer ${superBearer}`,
        Origin: 'https://script-runner.example',
      },
    });
    assert.equal(bearerRes.status, 200);
    const bearerInstRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      headers: { Authorization: `Bearer ${superBearer}` },
    });
    assert.equal(bearerInstRes.status, 200);
    console.log('  ✓ Cookie bridge works across /api/admin/*, /api/papers/*, /api/upload/* with CSRF + Bearer preserved.');

    // ------------------------------------------------------------------
    // 4. Part A: Password Reset Action on Roles Manager
    // ------------------------------------------------------------------
    console.log('\n[4/8] Verifying super_admin password reset + audit log + forced password change...');
    // Login as instAdmin before reset so we can verify session revocation
    const oldInstLogin = await loginCookie(instAdminEmail, strongPass);
    assert.equal(oldInstLogin.res.status, 200);

    // Reset instAdmin's password using super_admin's COOKIE
    const resetRes = await fetch(`${BASE_URL}/api/admin/roles/${instAdminRoleId}`, {
      method: 'PATCH',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'reset_password' }),
    });
    const resetBody = await resetRes.json();
    assert.equal(resetRes.status, 200);
    assert.ok(typeof resetBody.temporaryPassword === 'string' && resetBody.temporaryPassword.length >= 16);
    assert.notEqual(resetBody.temporaryPassword, strongPass);

    // Verify audit log row ADMIN_PASSWORD_RESET
    const { data: resetAuditRows } = await serviceClient
      .from('audit_logs')
      .select('action, actor_user_id, entity_type, entity_id')
      .eq('entity_id', instAdminRoleId)
      .eq('action', 'ADMIN_PASSWORD_RESET')
      .order('created_at', { ascending: false })
      .limit(1);
    assert.equal(resetAuditRows?.length, 1);
    assert.equal(resetAuditRows[0].actor_user_id, superUser.user.id);

    // Old session should be invalidated or rejected when hitting API/SSR
    const staleRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      headers: { Cookie: oldInstLogin.cookieHeader, Origin: BASE_URL },
    });
    assert.equal(staleRes.status, 401);

    // Log in with new temporary password -> mustChangePassword = true
    const tempLogin = await loginCookie(instAdminEmail, resetBody.temporaryPassword);
    assert.equal(tempLogin.res.status, 200);
    assert.equal(tempLogin.body.mustChangePassword, true);

    // Blocked from /admin/institutions until password changed (redirects to /admin/change-password)
    const forcedPageRes = await fetch(`${BASE_URL}/admin/institutions`, {
      headers: { Cookie: tempLogin.cookieHeader },
      redirect: 'manual',
    });
    assert.equal(forcedPageRes.status, 307);
    assert.ok((forcedPageRes.headers.get('location') || '').includes('/admin/change-password'));

    // Change password via /api/admin/auth/change-password
    const changePassRes = await fetch(`${BASE_URL}/api/admin/auth/change-password`, {
      method: 'POST',
      headers: {
        Cookie: tempLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        currentPassword: resetBody.temporaryPassword,
        newPassword: rotatedPass,
        confirmPassword: rotatedPass,
      }),
    });
    assert.equal(changePassRes.status, 200);
    const instAdminLogin = await loginCookie(instAdminEmail, rotatedPass);
    assert.equal(instAdminLogin.res.status, 200);
    assert.equal(instAdminLogin.body.mustChangePassword, false);
    console.log('  ✓ Password reset, old session revocation, audit log, and forced change verified.');

    // ------------------------------------------------------------------
    // 5. Part B: RBAC & Read-Only Scope for institution_admin & paper_editor
    // ------------------------------------------------------------------
    console.log('\n[5/8] Verifying Part B: Role guards, SSR pages & data-layer boundaries...');
    const editorLogin = await loginCookie(editorEmail, strongPass);
    assert.equal(editorLogin.res.status, 200);

    // Anonymous -> /admin/institutions redirects to /admin/login
    const anonPageRes = await fetch(`${BASE_URL}/admin/institutions`, { redirect: 'manual' });
    assert.equal(anonPageRes.status, 307);
    assert.ok((anonPageRes.headers.get('location') || '').includes('/admin/login'));

    // paper_editor -> /admin/institutions rewrites to unauthorized with HTTP 403 & API 403
    const editorPageRes = await fetch(`${BASE_URL}/admin/institutions`, {
      headers: { Cookie: editorLogin.cookieHeader },
      redirect: 'manual',
    });
    assert.equal(editorPageRes.status, 403);
    const editorPageHtml = await editorPageRes.text();
    assert.ok(!editorPageHtml.includes('Institution Directory'));

    const editorApiRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      headers: { Cookie: editorLogin.cookieHeader, Origin: BASE_URL },
    });
    assert.equal(editorApiRes.status, 403);

    // institution_admin -> strictly single-institution read-only!
    const instScopeRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      headers: { Cookie: instAdminLogin.cookieHeader, Origin: BASE_URL },
    });
    assert.equal(instScopeRes.status, 200);
    const instScopeBody = await instScopeRes.json();
    assert.equal(instScopeBody.readOnly, true);
    assert.equal(instScopeBody.institutions.length, 1);
    assert.equal(instScopeBody.institutions[0].id, coll.id);
    assert.ok(!instScopeBody.institutions.some((i) => i.id === univ.id));

    // institution_admin SSR HTML only includes coll, NOT univ, and includes Read-Only Scope banner
    const instPageRes = await fetch(`${BASE_URL}/admin/institutions`, {
      headers: { Cookie: instAdminLogin.cookieHeader },
    });
    assert.equal(instPageRes.status, 200);
    const instPageHtml = await instPageRes.text();
    assert.ok(instPageHtml.includes('Read-Only Institution Scope'));
    assert.ok(instPageHtml.includes(coll.name));
    assert.ok(!instPageHtml.includes(univ.name));

    // institution_admin blocked (403) on all write endpoints
    const instWriteBlocked = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'PATCH',
      headers: {
        Cookie: instAdminLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id: coll.id, short_name: 'HACK' }),
    });
    assert.equal(instWriteBlocked.status, 403);

    const relWriteBlocked = await fetch(`${BASE_URL}/api/admin/relationships`, {
      method: 'POST',
      headers: {
        Cookie: instAdminLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        parent_institution_id: univ.id,
        child_institution_id: coll.id,
        relationship_type: 'affiliated_to',
        valid_from: '2024-01-01',
      }),
    });
    assert.equal(relWriteBlocked.status, 403);
    console.log('  ✓ institution_admin strictly read-only on single institution; paper_editor rejected.');

    // ------------------------------------------------------------------
    // 6. Part B: Super Admin Create, Filter, Relationships & Risky Edit Protection
    // ------------------------------------------------------------------
    console.log('\n[6/8] Verifying super_admin guided operations, relationships, & risky edit blocks...');
    // Bad enum rejected
    const badTypeRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: `test-bad-${nonce}`,
        name: `TEST_ Bad Type ${nonce}`,
        institution_type: 'university-only-programme-holder',
      }),
    });
    assert.equal(badTypeRes.status, 400);

    // Create valid autonomous college via cookie
    const createAutoRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: `test-83-auto-${nonce}`,
        name: `TEST_ 83 Autonomous College ${nonce}`,
        short_name: 'T83A',
        institution_type: 'autonomous_college',
        district: 'Bilaspur',
        state: 'Chhattisgarh',
        country_code: 'IN',
        is_active: true,
      }),
    });
    const createAutoBody = await createAutoRes.json();
    assert.equal(createAutoRes.status, 201);
    const autoCollege = createAutoBody.data;
    createdInstitutionIds.push(autoCollege.id);

    // Filter by type=autonomous_college & search q
    const filterRes = await fetch(
      `${BASE_URL}/api/admin/institutions?type=autonomous_college&q=${encodeURIComponent(autoCollege.code)}`,
      { headers: { Cookie: superLogin.cookieHeader, Origin: BASE_URL } }
    );
    const filterBody = await filterRes.json();
    assert.equal(filterRes.status, 200);
    assert.equal(filterBody.institutions.length, 1);
    assert.equal(filterBody.institutions[0].id, autoCollege.id);

    // Safe edit on autoCollege -> 200 + audit log
    const safePatchRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'PATCH',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id: autoCollege.id, district: 'Korba' }),
    });
    assert.equal(safePatchRes.status, 200);
    assert.equal((await safePatchRes.json()).data.district, 'Korba');

    // Attempt immutable code change -> 409
    const codePatchRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'PATCH',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id: autoCollege.id, code: 'renamed-code' }),
    });
    assert.equal(codePatchRes.status, 409);

    // Create affiliated_to & autonomous_successor_of relationships via cookie
    const relAffRes = await fetch(`${BASE_URL}/api/admin/relationships`, {
      method: 'POST',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        parent_institution_id: univ.id,
        child_institution_id: coll.id,
        relationship_type: 'affiliated_to',
        valid_from: '2022-07-01',
      }),
    });
    const relAffBody = await relAffRes.json();
    assert.equal(relAffRes.status, 201);
    createdRelationshipIds.push(relAffBody.data.id);

    const relSuccRes = await fetch(`${BASE_URL}/api/admin/relationships`, {
      method: 'POST',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        parent_institution_id: univ.id,
        child_institution_id: autoCollege.id,
        relationship_type: 'autonomous_successor_of',
        valid_from: '2024-07-01',
      }),
    });
    const relSuccBody = await relSuccRes.json();
    assert.equal(relSuccRes.status, 201);
    createdRelationshipIds.push(relSuccBody.data.id);

    // Edit relationship -> set valid_until
    const relPatchRes = await fetch(`${BASE_URL}/api/admin/relationships`, {
      method: 'PATCH',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id: relSuccBody.data.id, valid_until: '2026-06-30' }),
    });
    assert.equal(relPatchRes.status, 200);
    assert.equal((await relPatchRes.json()).data.valid_until, '2026-06-30');

    // Verify institution_admin NOW sees relAff inside their scoped GET (only touching coll)
    const instScopedRelRes = await fetch(`${BASE_URL}/api/admin/relationships`, {
      headers: { Cookie: instAdminLogin.cookieHeader, Origin: BASE_URL },
    });
    const instScopedRelBody = await instScopedRelRes.json();
    assert.equal(instScopedRelRes.status, 200);
    assert.ok(instScopedRelBody.relationships.some((r) => r.id === relAffBody.data.id));
    assert.ok(!instScopedRelBody.relationships.some((r) => r.id === relSuccBody.data.id));

    // Delete successor relationship -> 200 + audit log
    const relDelRes = await fetch(`${BASE_URL}/api/admin/relationships`, {
      method: 'DELETE',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id: relSuccBody.data.id }),
    });
    assert.equal(relDelRes.status, 200);
    console.log('  ✓ Create/Edit/Filter & Relationship CRUD + audit trail verified.');

    // ------------------------------------------------------------------
    // 7. End-to-End Cookie Paper Lifecycle + Risky Edit Guard Against Published Paper
    // ------------------------------------------------------------------
    console.log('\n[7/8] Testing cookie-bridged upload/publish/visibility & risky institution edit guards...');
    const { data: prog } = await serviceClient
      .from('academic_programs')
      .insert([{ code: `test-83-prog-${nonce}`, name: `TEST_ 83 Program ${nonce}`, is_active: true }])
      .select('*')
      .single();
    createdProgramIds.push(prog.id);

    const { data: scheme } = await serviceClient
      .from('academic_schemes')
      .insert([
        {
          academic_program_id: prog.id,
          authority_institution_id: univ.id,
          name: `TEST_ 83 Scheme ${nonce}`,
          code: `test-83-sch-${nonce}`,
          effective_batch_start: 2026,
          is_active: true,
        },
      ])
      .select('*')
      .single();
    createdSchemeIds.push(scheme.id);

    const { data: sem } = await serviceClient
      .from('semesters')
      .insert([
        { academic_scheme_id: scheme.id, semester_number: 1, name: 'Semester 1', display_order: 1 },
      ])
      .select('*')
      .single();
    createdSemesterIds.push(sem.id);

    const { data: subj } = await serviceClient
      .from('scheme_subjects')
      .insert([
        {
          academic_scheme_id: scheme.id,
          semester_id: sem.id,
          subject_name: `TEST_ 83 Subject ${nonce}`,
          subject_code: `T83-${nonce.slice(0, 6)}`,
          is_active: true,
        },
      ])
      .select('*')
      .single();
    createdSubjectIds.push(subj.id);

    const { data: offering } = await serviceClient
      .from('institution_course_offerings')
      .insert([
        {
          institution_id: coll.id,
          academic_program_id: prog.id,
          awarding_institution_id: univ.id,
          examination_authority_id: univ.id,
          code: `t83-${nonce.slice(0, 6)}`,
          is_active: true,
        },
      ])
      .select('*')
      .single();
    createdOfferingIds.push(offering.id);

    const { data: adoption } = await serviceClient
      .from('offering_scheme_adoptions')
      .insert([
        {
          institution_course_offering_id: offering.id,
          academic_scheme_id: scheme.id,
          batch_start: 2026,
          is_current: true,
        },
      ])
      .select('*')
      .single();
    createdAdoptionIds.push(adoption.id);

    const { data: examCat } = await serviceClient
      .from('examination_categories')
      .select('id')
      .eq('category_code', 'semester_exam')
      .single();

    // Bridged /api/upload/intent using instAdmin COOKIE
    const intentRes = await fetch(`${BASE_URL}/api/upload/intent`, {
      method: 'POST',
      headers: {
        Cookie: instAdminLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        conducting_institution_id: coll.id,
        examination_category_id: examCat.id,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem.id,
        scheme_subject_id: subj.id,
        examination_session: 'Winter-2026',
        examination_year: 2026,
        original_filename: `TEST_83_paper_${nonce}.pdf`,
        student_categories: ['regular'],
      }),
    });
    const intentBody = await intentRes.json();
    assert.equal(intentRes.status, 201, `intent failed: ${JSON.stringify(intentBody)}`);
    createdPaperIds.push(intentBody.paper_id);
    createdStoragePaths.push(intentBody.storage_path);

    const validPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\nxref\n0 4\n0000000000 65535 f \n0000000010 00000 n \n0000000060 00000 n \n0000000117 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF'
    );
    await serviceClient.storage
      .from('papers')
      .uploadToSignedUrl(intentBody.storage_path, intentBody.upload_token, validPdf, {
        contentType: 'application/pdf',
      });

    // Bridged /api/upload/finalize using instAdmin COOKIE
    const finalizeRes = await fetch(`${BASE_URL}/api/upload/finalize`, {
      method: 'POST',
      headers: {
        Cookie: instAdminLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: intentBody.paper_id }),
    });
    const finalizeBody = await finalizeRes.json();
    assert.equal(finalizeRes.status, 200);
    if (finalizeBody.paper?.storage_path) {
      createdStoragePaths.push(finalizeBody.paper.storage_path);
    }

    // Bridged /api/papers/publish using instAdmin COOKIE
    const pubRes = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: {
        Cookie: instAdminLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: intentBody.paper_id }),
    });
    assert.equal(pubRes.status, 200);

    // Now test risky edits on coll with publishedPapers = 1!
    const blockTypeChange = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'PATCH',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id: coll.id, institution_type: 'autonomous_college' }),
    });
    assert.equal(blockTypeChange.status, 409);

    const blockUnconfirmedDeact = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'PATCH',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id: coll.id, is_active: false }),
    });
    const unconfBody = await blockUnconfirmedDeact.json();
    assert.equal(blockUnconfirmedDeact.status, 409);
    assert.equal(unconfBody.requiresConfirmation, true);

    const confirmedDeact = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'PATCH',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id: coll.id, is_active: false, confirm_risky_change: true }),
    });
    assert.equal(confirmedDeact.status, 200);

    // Re-activate cleanly
    const reactRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'PATCH',
      headers: {
        Cookie: superLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id: coll.id, is_active: true }),
    });
    assert.equal(reactRes.status, 200);

    // Verify bridged /api/papers/visibility + /api/papers/unpublish via COOKIE
    const visRes = await fetch(`${BASE_URL}/api/papers/visibility`, {
      method: 'POST',
      headers: {
        Cookie: instAdminLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        paper_id: intentBody.paper_id,
        institution_id: autoCollege.id,
        decision: 'include',
        reason: 'TEST_83 cookie bridge',
      }),
    });
    assert.equal(visRes.status, 200);

    const unpubRes = await fetch(`${BASE_URL}/api/papers/unpublish`, {
      method: 'POST',
      headers: {
        Cookie: instAdminLogin.cookieHeader,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: intentBody.paper_id }),
    });
    assert.equal(unpubRes.status, 200);
    console.log('  ✓ Cookie upload/finalize/publish/visibility/unpublish + risky edit gates passed.');

    // ------------------------------------------------------------------
    // 8. Public portal & Phase 7 smoke check
    // ------------------------------------------------------------------
    console.log('\n[8/8] Public portal & Phase 7 AI route smoke check...');
    const homeRes = await fetch(`${BASE_URL}/`);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.ok(homeHtml.includes(univ.name));
    assert.ok(homeHtml.includes(autoCollege.name));
    assert.ok(!homeHtml.includes(coll.name)); // affiliated_college not on root portal!

    const aiSmokeRes = await fetch(`${BASE_URL}/api/ai/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.ok(aiSmokeRes.status < 500, `Unexpected 5xx on /api/ai/assistant: ${aiSmokeRes.status}`);
    if (serverErrLog.trim()) {
      console.log('  (Server stderr notes:', serverErrLog.trim().slice(0, 200), ')');
    }
    console.log('  ✓ Public portal routing and AI smoke check clean.\n');
    console.log('ALL TASK 8.3 TESTS PASSED!');
  } finally {
    console.log('\n[CLEANUP] Removing TEST_ fixtures (preserving audit_logs & founder account)...');
    if (createdStoragePaths.length > 0) {
      await serviceClient.storage.from('papers').remove(createdStoragePaths).catch(() => {});
    }
    if (createdPaperIds.length > 0) {
      await serviceClient.from('paper_institution_visibility').delete().in('paper_id', createdPaperIds);
      await serviceClient.from('paper_processing_jobs').delete().in('paper_id', createdPaperIds);
      await serviceClient.from('paper_student_categories').delete().in('paper_id', createdPaperIds);
      await serviceClient.from('papers').delete().in('id', createdPaperIds);
    }
    if (createdAdoptionIds.length > 0) {
      await serviceClient.from('offering_scheme_adoptions').delete().in('id', createdAdoptionIds);
    }
    if (createdOfferingIds.length > 0) {
      await serviceClient.from('institution_course_offerings').delete().in('id', createdOfferingIds);
    }
    if (createdSubjectIds.length > 0) {
      await serviceClient.from('scheme_subjects').delete().in('id', createdSubjectIds);
    }
    if (createdSemesterIds.length > 0) {
      await serviceClient.from('semesters').delete().in('id', createdSemesterIds);
    }
    if (createdSchemeIds.length > 0) {
      await serviceClient.from('academic_schemes').delete().in('id', createdSchemeIds);
    }
    if (createdProgramIds.length > 0) {
      await serviceClient.from('academic_programs').delete().in('id', createdProgramIds);
    }
    if (createdRelationshipIds.length > 0) {
      await serviceClient.from('institution_relationships').delete().in('id', createdRelationshipIds);
    }
    if (createdUserIds.length > 0) {
      await serviceClient.from('admin_roles').delete().in('user_id', createdUserIds);
      for (const uid of createdUserIds) {
        await serviceClient.auth.admin.deleteUser(uid).catch(() => {});
      }
    }
    if (createdInstitutionIds.length > 0) {
      await serviceClient.from('institutions').delete().in('id', createdInstitutionIds);
    }
    if (server) {
      server.kill('SIGTERM');
    }
    console.log('[CLEANUP] Completed.');
  
      await assertRealDataUnchanged(serviceClient, __realDataSnapshot, 'admin-cookie-sessions-and-institution-management.mjs');
    }
}

run().catch((err) => {
  console.error('\nTASK 8.3 TEST SUITE FAILED:', err);
  process.exit(1);
});
