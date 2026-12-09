#!/usr/bin/env node
/**
 * Integration Verification Suite — Institution Logo Upload, Storage Bucket & Cleanup
 *
 * Run after `npm run build`:
 *   node --env-file=.env scripts/test-institution-logo.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from './assert-dev-env.mjs';
import {
  assertRealDataUnchanged,
  assertSafeToRunTests,
  captureRealDataSnapshot,
} from './lib/real-data-guards.mjs';
import { cleanupVerifiedTestFixtures } from './lib/safe-test-cleanup.mjs';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, idxOrEq(eqIndex)).trim();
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

function idxOrEq(idx) {
  return idx;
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

const PORT = 3031;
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
    typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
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
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(body)}`);
  const jar = parseSetCookies(res);
  return { cookieHeader: buildCookieHeader(jar) };
}

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function makeValidPngBuffer(totalLength = 512) {
  // Valid 1x1 transparent PNG followed by deterministic padding chunk/bytes up to totalLength
  const min1x1Png = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082',
    'hex'
  );
  if (totalLength <= min1x1Png.length) {
    return min1x1Png;
  }
  const out = Buffer.alloc(totalLength);
  min1x1Png.copy(out, 0);
  crypto.randomBytes(totalLength - min1x1Png.length).copy(out, min1x1Png.length);
  return out;
}

function makeWebpBuffer(totalLength = 256) {
  const out = Buffer.alloc(totalLength);
  out.write('RIFF', 0, 'ascii');
  out.writeUInt32LE(totalLength - 8, 4);
  out.write('WEBP', 8, 'ascii');
  out.write('VP8 ', 12, 'ascii');
  return out;
}

function makeJpegBuffer(totalLength = 256) {
  const out = Buffer.alloc(totalLength);
  out[0] = 0xff;
  out[1] = 0xd8;
  out[2] = 0xff;
  out[3] = 0xe0;
  crypto.randomBytes(Math.max(0, totalLength - 6)).copy(out, 4);
  out[totalLength - 2] = 0xff;
  out[totalLength - 1] = 0xd9;
  return out;
}

function makeLogoFormData(institutionId, buffer, filename, mimeType) {
  const fd = new FormData();
  fd.append('institution_id', institutionId);
  const blob = new Blob([buffer], { type: mimeType });
  fd.append('file', blob, filename);
  return fd;
}

async function run() {
  console.log('====================================================');
  console.log('INSTITUTION LOGO UPLOAD INTEGRATION SUITE');
  console.log('Target: Local Next.js server + Dev Ref inwwoxirmmmhtjpdeflm');
  console.log('====================================================\n');

  await assertSafeToRunTests(serviceClient);
  const beforeSnapshot = await captureRealDataSnapshot(serviceClient);

  const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdUserIds = [];
  const createdInstitutionIds = [];
  const createdLogoPaths = [];
  let server = null;

  const superEmail = `test_admin_logo_super_${nonce}@example.com`;
  const mustChangeSuperEmail = `test_admin_logo_mc_${nonce}@example.com`;
  const instAdminEmail = `test_admin_logo_inst_${nonce}@example.com`;
  const editorEmail = `test_admin_logo_edit_${nonce}@example.com`;
  const postInstCode = `test-logo-post-${nonce}`;
  const password = `LogoTest_${crypto.randomBytes(12).toString('base64url')}!9`;

  try {
    console.log('[0/8] Verifying live institution-logos Storage bucket config...');
    const { data: bucketInfo, error: bucketErr } = await serviceClient.storage.getBucket('institution-logos');
    if (bucketErr) throw bucketErr;
    assert.equal(bucketInfo.id, 'institution-logos');
    assert.equal(bucketInfo.public, true);
    assert.equal(bucketInfo.file_size_limit, 51200);
    assert.deepEqual(
      [...(bucketInfo.allowed_mime_types || [])].sort(),
      ['image/jpeg', 'image/png', 'image/webp']
    );
    console.log('  ✓ Bucket institution-logos verified (public=true, file_size_limit=51200, PNG/JPEG/WebP).');

    console.log('\n[1/8] Starting Next.js production server on port', PORT, '...');
    server = spawn('npm', ['run', 'start', '--', '-p', String(PORT)], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForServer(`${BASE_URL}/admin/login`);
    console.log('  ✓ Server listening at', BASE_URL);

    console.log('\n[2/8] Creating synthetic TEST_ institutions & admin accounts...');
    const { data: inst1, error: inst1Err } = await serviceClient
      .from('institutions')
      .insert([
        {
          code: `test-logo-a-${nonce}`,
          name: `TEST_Logo_University_${nonce}`,
          short_name: 'TLUA',
          institution_type: 'university',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
      ])
      .select('*')
      .single();
    if (inst1Err) throw inst1Err;
    createdInstitutionIds.push(inst1.id);

    const { data: inst2, error: inst2Err } = await serviceClient
      .from('institutions')
      .insert([
        {
          code: `test-logo-b-${nonce}`,
          name: `TEST_Logo_College_${nonce}`,
          short_name: 'TLCB',
          institution_type: 'autonomous_college',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
      ])
      .select('*')
      .single();
    if (inst2Err) throw inst2Err;
    createdInstitutionIds.push(inst2.id);

    const [superRes, mcSuperRes, instRes, editRes] = await Promise.all([
      serviceClient.auth.admin.createUser({ email: superEmail, password, email_confirm: true }),
      serviceClient.auth.admin.createUser({
        email: mustChangeSuperEmail,
        password,
        email_confirm: true,
        app_metadata: { must_change_password: true },
      }),
      serviceClient.auth.admin.createUser({ email: instAdminEmail, password, email_confirm: true }),
      serviceClient.auth.admin.createUser({ email: editorEmail, password, email_confirm: true }),
    ]);
    createdUserIds.push(
      superRes.data.user.id,
      mcSuperRes.data.user.id,
      instRes.data.user.id,
      editRes.data.user.id
    );

    const { error: roleErr } = await serviceClient.from('admin_roles').insert([
      { user_id: superRes.data.user.id, role: 'super_admin', institution_id: null, is_active: true },
      { user_id: mcSuperRes.data.user.id, role: 'super_admin', institution_id: null, is_active: true },
      { user_id: instRes.data.user.id, role: 'institution_admin', institution_id: inst1.id, is_active: true },
      { user_id: editRes.data.user.id, role: 'paper_editor', institution_id: inst1.id, is_active: true },
    ]);
    if (roleErr) throw roleErr;

    const superCookie = (await loginCookie(superEmail, password)).cookieHeader;
    const mcSuperCookie = (await loginCookie(mustChangeSuperEmail, password)).cookieHeader;
    const instCookie = (await loginCookie(instAdminEmail, password)).cookieHeader;
    const editorCookie = (await loginCookie(editorEmail, password)).cookieHeader;
    console.log('  ✓ Seeded 2 TEST_ institutions & logged in 4 test admins.');

    console.log('\n[3/8] Verifying 401 unauthenticated, 403 RBAC/must_change_password, and 403 CSRF checks...');
    const smallPng = makeValidPngBuffer(512);

    const unauthPost = await fetch(`${BASE_URL}/api/admin/institutions/logo`, {
      method: 'POST',
      body: makeLogoFormData(inst1.id, smallPng, 'logo.png', 'image/png'),
    });
    assert.equal(unauthPost.status, 401);

    const unauthDel = await fetch(
      `${BASE_URL}/api/admin/institutions/logo?institution_id=${inst1.id}`,
      { method: 'DELETE' }
    );
    assert.equal(unauthDel.status, 401);

    for (const [roleName, cookie] of [
      ['institution_admin', instCookie],
      ['paper_editor', editorCookie],
      ['must_change_password super_admin', mcSuperCookie],
    ]) {
      const rPost = await fetch(`${BASE_URL}/api/admin/institutions/logo`, {
        method: 'POST',
        headers: { Cookie: cookie },
        body: makeLogoFormData(inst1.id, smallPng, 'logo.png', 'image/png'),
      });
      assert.equal(rPost.status, 403, `${roleName} POST should be 403`);

      const rDel = await fetch(
        `${BASE_URL}/api/admin/institutions/logo?institution_id=${inst1.id}`,
        { method: 'DELETE', headers: { Cookie: cookie } }
      );
      assert.equal(rDel.status, 403, `${roleName} DELETE should be 403`);
    }

    const csrfPost = await fetch(`${BASE_URL}/api/admin/institutions/logo`, {
      method: 'POST',
      headers: { Cookie: superCookie, 'Sec-Fetch-Site': 'cross-site' },
      body: makeLogoFormData(inst1.id, smallPng, 'logo.png', 'image/png'),
    });
    assert.equal(csrfPost.status, 403);

    const csrfDel = await fetch(
      `${BASE_URL}/api/admin/institutions/logo?institution_id=${inst1.id}`,
      {
        method: 'DELETE',
        headers: { Cookie: superCookie, 'Sec-Fetch-Site': 'cross-site' },
      }
    );
    assert.equal(csrfDel.status, 403);
    console.log('  ✓ 401 and 403 RBAC/must_change_password/CSRF checks passed.');

    console.log('\n[4/8] Verifying 400 validation (0 bytes, 51201 bytes, SVG, polyglot, bad logo_url on POST/PATCH)...');
    const zeroRes = await fetch(`${BASE_URL}/api/admin/institutions/logo`, {
      method: 'POST',
      headers: { Cookie: superCookie },
      body: makeLogoFormData(inst1.id, Buffer.alloc(0), 'empty.png', 'image/png'),
    });
    assert.equal(zeroRes.status, 400);

    const overRes = await fetch(`${BASE_URL}/api/admin/institutions/logo`, {
      method: 'POST',
      headers: { Cookie: superCookie },
      body: makeLogoFormData(inst1.id, makeValidPngBuffer(51201), 'big.png', 'image/png'),
    });
    assert.equal(overRes.status, 400);

    const svgRes = await fetch(`${BASE_URL}/api/admin/institutions/logo`, {
      method: 'POST',
      headers: { Cookie: superCookie },
      body: makeLogoFormData(
        inst1.id,
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
        'xss.svg',
        'image/svg+xml'
      ),
    });
    assert.equal(svgRes.status, 400);

    const polyRes = await fetch(`${BASE_URL}/api/admin/institutions/logo`, {
      method: 'POST',
      headers: { Cookie: superCookie },
      body: makeLogoFormData(inst1.id, smallPng, 'poly.svg', 'image/svg+xml'),
    });
    assert.equal(polyRes.status, 400);

    const badLogoUrlPost = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: `test-bad-url-${nonce}`,
        name: `TEST_ Bad Logo URL ${nonce}`,
        institution_type: 'university',
        logo_url: 'data:image/svg+xml;utf8,<svg></svg>',
      }),
    });
    assert.equal(badLogoUrlPost.status, 400);

    const badLogoUrlPatch = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'PATCH',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: inst1.id, logo_url: 'javascript:alert(1)' }),
    });
    assert.equal(badLogoUrlPatch.status, 400);
    console.log('  ✓ All invalid upload & POST/PATCH logo_url rejections returned 400.');

    console.log('\n[5/8] Verifying exact 51,200-byte PNG upload, public SSR <img src>, JPEG/WebP replacement & cleanup...');
    const exact50KiB = makeValidPngBuffer(51200);
    const exactHash = sha256Hex(exact50KiB);

    const upload1Res = await fetch(`${BASE_URL}/api/admin/institutions/logo`, {
      method: 'POST',
      headers: { Cookie: superCookie },
      body: makeLogoFormData(inst1.id, exact50KiB, 'exact-50kib.png', 'image/png'),
    });
    const upload1Json = await upload1Res.json();
    assert.equal(upload1Res.status, 200, `Expected 200, got ${upload1Res.status}: ${JSON.stringify(upload1Json)}`);
    const firstObjectPath = upload1Json.logo.object_path;
    const firstPublicUrl = upload1Json.logo.public_url;
    createdLogoPaths.push(firstObjectPath);
    assert.equal(upload1Json.data.logo_url, firstPublicUrl);
    assert.equal(upload1Json.logo.size_bytes, 51200);

    const dl1 = await fetch(firstPublicUrl);
    assert.equal(dl1.status, 200);
    const dl1Buf = Buffer.from(await dl1.arrayBuffer());
    assert.equal(dl1Buf.length, 51200);
    assert.equal(sha256Hex(dl1Buf), exactHash, 'Storage bytes must match uploaded bytes identically');

    // Verify public SSR homepage renders the TEST_ institution card with <img src={firstPublicUrl}>
    const homeRes = await fetch(`${BASE_URL}/`, { cache: 'no-store' });
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.ok(homeHtml.includes(inst1.name), 'Public homepage SSR should render TEST_ university name');
    assert.ok(
      homeHtml.includes(firstPublicUrl),
      'Public homepage SSR should render <img src> pointing to uploaded institution logo URL'
    );

    // Replace with JPEG logo and verify old PNG is deleted from Storage
    const jpegBuf = makeJpegBuffer(320);
    const jpegHash = sha256Hex(jpegBuf);
    const uploadJpegRes = await fetch(`${BASE_URL}/api/admin/institutions/logo`, {
      method: 'POST',
      headers: { Cookie: superCookie },
      body: makeLogoFormData(inst1.id, jpegBuf, 'crest.jpg', 'image/jpeg'),
    });
    const uploadJpegJson = await uploadJpegRes.json();
    assert.equal(uploadJpegRes.status, 200);
    const jpegObjectPath = uploadJpegJson.logo.object_path;
    createdLogoPaths.push(jpegObjectPath);
    assert.ok(jpegObjectPath.endsWith('.jpg'));
    const dlJpeg = await fetch(uploadJpegJson.logo.public_url);
    assert.equal(dlJpeg.status, 200);
    assert.equal(sha256Hex(Buffer.from(await dlJpeg.arrayBuffer())), jpegHash);

    // Verify old PNG object was deleted from Storage
    const { data: oldDownload, error: oldDlErr } = await serviceClient.storage
      .from('institution-logos')
      .download(firstObjectPath);
    assert.ok(oldDlErr || !oldDownload, 'Prior managed logo object should have been deleted');

    // Replace JPEG with WebP logo and verify JPEG is deleted
    const webpBuf = makeWebpBuffer(640);
    const webpHash = sha256Hex(webpBuf);
    const upload2Res = await fetch(`${BASE_URL}/api/admin/institutions/logo`, {
      method: 'POST',
      headers: { Cookie: superCookie },
      body: makeLogoFormData(inst1.id, webpBuf, 'crest.webp', 'image/webp'),
    });
    const upload2Json = await upload2Res.json();
    assert.equal(upload2Res.status, 200);
    const secondObjectPath = upload2Json.logo.object_path;
    createdLogoPaths.push(secondObjectPath);
    assert.notEqual(secondObjectPath, jpegObjectPath);

    const dl2 = await fetch(upload2Json.logo.public_url);
    assert.equal(dl2.status, 200);
    assert.equal(sha256Hex(Buffer.from(await dl2.arrayBuffer())), webpHash);

    const { data: jpegDownload, error: jpegDlErr } = await serviceClient.storage
      .from('institution-logos')
      .download(jpegObjectPath);
    assert.ok(jpegDlErr || !jpegDownload, 'Prior JPEG managed logo should have been deleted');
    console.log('  ✓ 51,200-byte upload, SSR <img src>, SHA-256 byte-identity (PNG/JPEG/WebP), and old-logo cleanup verified.');

    console.log('\n[6/8] Verifying DELETE /api/admin/institutions/logo, PATCH logo_url cleanup, audit_logs, and institution delete cleanup...');
    const delLogoRes = await fetch(
      `${BASE_URL}/api/admin/institutions/logo?institution_id=${inst1.id}`,
      { method: 'DELETE', headers: { Cookie: superCookie } }
    );
    const delLogoJson = await delLogoRes.json();
    assert.equal(delLogoRes.status, 200);
    assert.equal(delLogoJson.data.logo_url, null);
    assert.equal(delLogoJson.removed_storage_object, true);

    const { data: secondDownload, error: secondDlErr } = await serviceClient.storage
      .from('institution-logos')
      .download(secondObjectPath);
    assert.ok(secondDlErr || !secondDownload, 'Removed logo object should be deleted from Storage');

    // Idempotent DELETE when logo_url is already null
    const idempDelRes = await fetch(
      `${BASE_URL}/api/admin/institutions/logo?institution_id=${inst1.id}`,
      { method: 'DELETE', headers: { Cookie: superCookie } }
    );
    const idempDelJson = await idempDelRes.json();
    assert.equal(idempDelRes.status, 200);
    assert.equal(idempDelJson.removed_storage_object, false);

    // Upload logo to inst1 again, then clear via PATCH /api/admin/institutions { logo_url: null } -> verifies PATCH cleanup
    const reupRes = await fetch(`${BASE_URL}/api/admin/institutions/logo`, {
      method: 'POST',
      headers: { Cookie: superCookie },
      body: makeLogoFormData(inst1.id, smallPng, 'reup.png', 'image/png'),
    });
    const reupJson = await reupRes.json();
    assert.equal(reupRes.status, 200);
    const reupObjectPath = reupJson.logo.object_path;
    createdLogoPaths.push(reupObjectPath);

    const patchClearRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'PATCH',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: inst1.id, logo_url: null }),
    });
    const patchClearJson = await patchClearRes.json();
    assert.equal(patchClearRes.status, 200);
    assert.equal(patchClearJson.data.logo_url, null);

    const { data: reupDownload, error: reupDlErr } = await serviceClient.storage
      .from('institution-logos')
      .download(reupObjectPath);
    assert.ok(reupDlErr || !reupDownload, 'PATCH logo_url: null should remove prior managed logo');

    // Verify POST /api/admin/institutions (CreateInstitutionWizard Step 3 flow) -> 201 + logo upload -> 200
    const createInstRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: postInstCode,
        name: `TEST_Logo_PostCreate_${nonce}`,
        short_name: 'TLPC',
        institution_type: 'autonomous_college',
        state: 'Chhattisgarh',
        country_code: 'IN',
        logo_url: null,
        is_active: true,
      }),
    });
    const createInstJson = await createInstRes.json().catch(() => ({}));
    assert.equal(
      createInstRes.status,
      201,
      `POST /api/admin/institutions should return 201, got ${createInstRes.status}: ${JSON.stringify(createInstJson)}`
    );
    createdInstitutionIds.push(createInstJson.data.id);

    // Upload logo to inst2, then permanently delete inst2 via DELETE /api/admin/institutions
    const inst2UploadRes = await fetch(`${BASE_URL}/api/admin/institutions/logo`, {
      method: 'POST',
      headers: { Cookie: superCookie },
      body: makeLogoFormData(inst2.id, smallPng, 'inst2.png', 'image/png'),
    });
    const inst2UploadJson = await inst2UploadRes.json();
    assert.equal(inst2UploadRes.status, 200);
    const inst2LogoPath = inst2UploadJson.logo.object_path;
    createdLogoPaths.push(inst2LogoPath);

    const delInstUrl = `${BASE_URL}/api/admin/institutions?id=${encodeURIComponent(inst2.id)}&confirm_name=${encodeURIComponent(inst2.name)}`;
    const delInstRes = await fetch(delInstUrl, {
      method: 'DELETE',
      headers: { Cookie: superCookie },
    });
    assert.equal(delInstRes.status, 200);

    const { data: inst2Download, error: inst2DlErr } = await serviceClient.storage
      .from('institution-logos')
      .download(inst2LogoPath);
    assert.ok(inst2DlErr || !inst2Download, 'Permanent institution delete should remove managed logo');

    // Verify audit_logs entries
    const { data: audits, error: auditErr } = await serviceClient
      .from('audit_logs')
      .select('action, entity_type, entity_id, before_data, after_data')
      .eq('entity_id', inst1.id)
      .in('action', ['INSTITUTION_LOGO_UPDATED', 'INSTITUTION_LOGO_REMOVED']);
    if (auditErr) throw auditErr;
    const actions = new Set((audits || []).map((a) => a.action));
    assert.ok(actions.has('INSTITUTION_LOGO_UPDATED'));
    assert.ok(actions.has('INSTITUTION_LOGO_REMOVED'));
    const removedAudit = audits.find((a) => a.action === 'INSTITUTION_LOGO_REMOVED');
    assert.ok(removedAudit.before_data?.logo_url);
    assert.equal(removedAudit.after_data?.logo_url, null);
    console.log('  ✓ Logo delete, PATCH cleanup, POST create, institution-delete cleanup, and audit_logs verified.');

    console.log('\n[7/8] Checking anon direct write block on institution-logos bucket...');
    const anonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: anonUploadErr } = await anonClient.storage
      .from('institution-logos')
      .upload(`test-anon-${nonce}/bad.png`, smallPng, { contentType: 'image/png' });
    assert.ok(anonUploadErr, 'Anon upload to institution-logos must be rejected by RLS');
    console.log('  ✓ Anon Storage upload blocked as expected.\n');
    console.log('ALL INSTITUTION LOGO INTEGRATION TESTS PASSED!');
  } finally {
    if (server) {
      server.kill('SIGTERM');
    }
    const { data: postInstRow } = await serviceClient
      .from('institutions')
      .select('id')
      .eq('code', postInstCode)
      .maybeSingle();
    if (postInstRow?.id && !createdInstitutionIds.includes(postInstRow.id)) {
      createdInstitutionIds.push(postInstRow.id);
    }
    await cleanupVerifiedTestFixtures(serviceClient, {
      institutionIds: createdInstitutionIds,
      userIds: createdUserIds,
      logoPaths: createdLogoPaths,
      discoverByTestPrefixes: false,
    });
    await assertRealDataUnchanged(serviceClient, beforeSnapshot, 'test-institution-logo.mjs');
  }
}

run().catch((err) => {
  console.error('\nINSTITUTION LOGO INTEGRATION TEST FAILED:', err);
  process.exit(1);
});
