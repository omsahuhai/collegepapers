#!/usr/bin/env node
/**
 * Task 8.3b — Academic Curriculum Structure Admin UI, RBAC & Isolation Suite
 *
 * Run with:
 *   node --conditions=react-server tests/integration/academic-curriculum-management.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from '../../scripts/assert-dev-env.mjs';
import { cleanupVerifiedTestFixtures } from '../../scripts/lib/safe-test-cleanup.mjs';
import { assertSafeToRunTests, captureRealDataSnapshot, assertRealDataUnchanged } from '../../scripts/lib/real-data-guards.mjs';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    if (!k || process.env[k] !== undefined) continue;
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    process.env[k] = v;
  }
}

loadEnvFile(path.join(process.cwd(), '.env'));
loadEnvFile(path.join(process.cwd(), '.env.local'));

if (!assertDevEnv(process.env, process.cwd())) {
  process.exit(1);
}
if (!process.env.DEV_ACCESS_PASSWORD || process.env.DEV_ACCESS_PASSWORD.length < 32) {
  throw new Error('Development access gate credential is required for this hosted suite');
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

const serviceClient = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const PORT = 3025;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The deployment gate authenticates access to this local development server;
// route cookies below still authenticate each admin independently.
async function fetch(url, options = {}) {
  if (!String(url).startsWith(`${BASE_URL}/`)) return globalThis.fetch(url, options);
  const headers = new Headers(options.headers);
  headers.set('x-collegepapers-development-access', process.env.DEV_ACCESS_PASSWORD);
  return globalThis.fetch(url, { ...options, headers });
}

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

async function loginCookie(email, password) {
  const res = await fetch(`${BASE_URL}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  const jar = parseSetCookies(res);
  return `cp_admin_access_token=${jar.get('cp_admin_access_token')}; cp_admin_refresh_token=${jar.get('cp_admin_refresh_token')}`;
}

async function run() {
  console.log('====================================================');
  console.log('TASK 8.3b ACADEMIC CURRICULUM STRUCTURE SUITE');
  console.log(`Target: Local Next.js server + Dev Ref ${process.env.COLLEGEPAPERS_DEV_SUPABASE_REF}`);
  console.log('====================================================\n');

  const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdUserIds = [];
  const createdInstitutionIds = [];
  const createdProgramIds = [];
  const createdSchemeIds = [];
  const createdPaperIds = [];
  let server = null;

  const pass = `Test83b_${crypto.randomBytes(10).toString('hex')}!9`;
  const superEmail = `test_83b_super_${nonce}@example.com`;
  const collAdminEmail = `test_83b_coll_${nonce}@example.com`;
  const univAdminEmail = `test_83b_univ_${nonce}@example.com`;
  const editorEmail = `test_83b_editor_${nonce}@example.com`;

  await assertSafeToRunTests(serviceClient);

  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);

  try {
    console.log('[1/7] Booting production Next.js server...');
    server = spawn('npm', ['run', 'start', '--', '-p', String(PORT)], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForServer(`${BASE_URL}/admin/login`);
    console.log('  ✓ Server ready at', BASE_URL);

    console.log('\n[2/7] Seeding TEST_ institutions and synthetic admin accounts...');
    const { data: univ, error: uErr } = await serviceClient
      .from('institutions')
      .insert([
        {
          code: `test-83b-univ-${nonce}`,
          name: `TEST_ 83B University ${nonce}`,
          short_name: 'T83BU',
          institution_type: 'university',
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
          code: `test-83b-coll-${nonce}`,
          name: `TEST_ 83B College ${nonce}`,
          short_name: 'T83BC',
          institution_type: 'affiliated_college',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
      ])
      .select('*')
      .single();
    if (cErr) throw cErr;
    createdInstitutionIds.push(coll.id);

    const usersToCreate = [
      { email: superEmail, role: 'super_admin', institution_id: null },
      { email: collAdminEmail, role: 'institution_admin', institution_id: coll.id },
      { email: univAdminEmail, role: 'institution_admin', institution_id: univ.id },
      { email: editorEmail, role: 'paper_editor', institution_id: coll.id },
    ];
    for (const u of usersToCreate) {
      const { data: created, error } = await serviceClient.auth.admin.createUser({
        email: u.email,
        password: pass,
        email_confirm: true,
      });
      if (error) throw error;
      createdUserIds.push(created.user.id);
      const { error: rErr } = await serviceClient.from('admin_roles').insert([
        { user_id: created.user.id, role: u.role, institution_id: u.institution_id, is_active: true },
      ]);
      if (rErr) throw rErr;
    }

    const superCookie = await loginCookie(superEmail, pass);
    const collCookie = await loginCookie(collAdminEmail, pass);
    const univCookie = await loginCookie(univAdminEmail, pass);
    const editorCookie = await loginCookie(editorEmail, pass);
    console.log('  ✓ Seeded institutions & 4 role sessions.');

    // ------------------------------------------------------------------
    // 3. Global Programs & Schemes (super_admin R/W; others 403 write, 200 GET)
    // ------------------------------------------------------------------
    console.log('\n[3/7] Verifying Global Programs, Schemes, Semesters & Subjects RBAC...');
    const progRes = await fetch(`${BASE_URL}/api/admin/programs`, {
      method: 'POST',
      headers: { Cookie: superCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: `test-83b-bca-${nonce}`,
        name: `TEST_ 83B BCA ${nonce}`,
        award_name: 'BCA',
        degree_level: 'Undergraduate',
      }),
    });
    assert.equal(progRes.status, 201);
    const prog = (await progRes.json()).data;
    createdProgramIds.push(prog.id);

    // institution_admin & paper_editor MUST get 403 writing global programs/schemes/semesters/subjects
    for (const [label, cookie] of [
      ['institution_admin', collCookie],
      ['paper_editor', editorCookie],
    ]) {
      for (const route of ['/api/admin/programs', '/api/admin/schemes', '/api/admin/semesters', '/api/admin/subjects']) {
        const denyPost = await fetch(`${BASE_URL}${route}`, {
          method: 'POST',
          headers: { Cookie: cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        assert.equal(denyPost.status, 403, `${label} must get 403 on POST ${route}`);
        const denyPatch = await fetch(`${BASE_URL}${route}`, {
          method: 'PATCH',
          headers: { Cookie: cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        assert.equal(denyPatch.status, 403, `${label} must get 403 on PATCH ${route}`);
      }
    }

    // super_admin creates Scheme v1 (2020-2023) + Scheme v2 (2024-Ongoing)
    const sch1Res = await fetch(`${BASE_URL}/api/admin/schemes`, {
      method: 'POST',
      headers: { Cookie: superCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: `test-83b-v1-${nonce}`,
        name: `TEST_ 83B Scheme v1 ${nonce}`,
        authority_institution_id: univ.id,
        academic_program_id: prog.id,
        effective_batch_start: 2020,
        effective_batch_end: 2023,
      }),
    });
    assert.equal(sch1Res.status, 201);
    const sch1 = (await sch1Res.json()).data;
    createdSchemeIds.push(sch1.id);

    const sch2Res = await fetch(`${BASE_URL}/api/admin/schemes`, {
      method: 'POST',
      headers: { Cookie: superCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: `test-83b-v2-${nonce}`,
        name: `TEST_ 83B Scheme v2 ${nonce}`,
        authority_institution_id: univ.id,
        academic_program_id: prog.id,
        effective_batch_start: 2024,
      }),
    });
    assert.equal(sch2Res.status, 201);
    const sch2 = (await sch2Res.json()).data;
    createdSchemeIds.push(sch2.id);

    // Explicit Semester + Subject creation
    const sem1Res = await fetch(`${BASE_URL}/api/admin/semesters`, {
      method: 'POST',
      headers: { Cookie: superCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        academic_scheme_id: sch2.id,
        semester_number: 1,
        name: 'Semester 1',
      }),
    });
    assert.equal(sem1Res.status, 201);
    const sem1 = (await sem1Res.json()).data;

    const subRes = await fetch(`${BASE_URL}/api/admin/subjects`, {
      method: 'POST',
      headers: { Cookie: superCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        academic_scheme_id: sch2.id,
        semester_number: 1,
        subject_code: `T83B-CS101-${nonce.slice(0, 4)}`,
        subject_name: `TEST_ 83B Core Computing ${nonce}`,
        credits: 4,
        syllabus_unit_count: 5,
      }),
    });
    assert.equal(subRes.status, 201);
    const coreSubj = (await subRes.json()).data;

    // institution_admin & paper_editor CAN read global catalogue via GET
    for (const cookie of [collCookie, editorCookie]) {
      const gSch = await fetch(`${BASE_URL}/api/admin/schemes`, {
        headers: { Cookie: cookie, Origin: BASE_URL },
      });
      assert.equal(gSch.status, 200);
      const body = await gSch.json();
      assert.equal(body.canWriteGlobal, false);
      assert.ok(body.schemes.some((s) => s.id === sch2.id && s.authority?.id === univ.id));
    }
    console.log('  ✓ Global program/scheme/semester/subject CRUD & role boundary verified.');

    // ------------------------------------------------------------------
    // 4. Institution-Owned Offerings, Multi-Version Adoptions, Local Subjects & Assessment Types
    // ------------------------------------------------------------------
    console.log('\n[4/7] Verifying institution_admin own-college CRUD & cross-institution 403s...');
    // Create offering for coll (allowed) and attempt for univ (forbidden 403!)
    const collOffRes = await fetch(`${BASE_URL}/api/admin/offerings`, {
      method: 'POST',
      headers: { Cookie: collCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_id: coll.id,
        academic_program_id: prog.id,
        awarding_institution_id: univ.id,
        examination_authority_id: univ.id,
        code: 'bca',
        display_name: `TEST_ College BCA ${nonce}`,
      }),
    });
    assert.equal(collOffRes.status, 201);
    const collOff = (await collOffRes.json()).data;

    const crossOffRes = await fetch(`${BASE_URL}/api/admin/offerings`, {
      method: 'POST',
      headers: { Cookie: collCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_id: univ.id,
        academic_program_id: prog.id,
        awarding_institution_id: univ.id,
        examination_authority_id: univ.id,
        code: 'bca-hack',
      }),
    });
    assert.equal(crossOffRes.status, 403);

    // Super admin seeds an offering at univ so we verify cross-institution GET isolation later
    const univOffRes = await fetch(`${BASE_URL}/api/admin/offerings`, {
      method: 'POST',
      headers: { Cookie: univCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_id: univ.id,
        academic_program_id: prog.id,
        awarding_institution_id: univ.id,
        examination_authority_id: univ.id,
        code: 'bca-univ',
        display_name: `TEST_ Univ Direct BCA ${nonce}`,
      }),
    });
    assert.equal(univOffRes.status, 201);
    const univOff = (await univOffRes.json()).data;

    // Multi-version scheme adoptions (2020-2023 v1 + 2024-Ongoing v2), plus overlap check (409)
    const ad1Res = await fetch(`${BASE_URL}/api/admin/scheme-adoptions`, {
      method: 'POST',
      headers: { Cookie: collCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_course_offering_id: collOff.id,
        academic_scheme_id: sch1.id,
        batch_start: 2020,
        batch_end: 2023,
        is_current: false,
      }),
    });
    assert.equal(ad1Res.status, 201);

    const ad2Res = await fetch(`${BASE_URL}/api/admin/scheme-adoptions`, {
      method: 'POST',
      headers: { Cookie: collCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_course_offering_id: collOff.id,
        academic_scheme_id: sch2.id,
        batch_start: 2024,
        batch_end: null,
        is_current: true,
      }),
    });
    assert.equal(ad2Res.status, 201);

    const overlapAdRes = await fetch(`${BASE_URL}/api/admin/scheme-adoptions`, {
      method: 'POST',
      headers: { Cookie: collCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_course_offering_id: collOff.id,
        academic_scheme_id: sch1.id,
        batch_start: 2022,
        batch_end: 2025,
      }),
    });
    assert.equal(overlapAdRes.status, 409);

    // Cross-institution adoption blocked with 403
    const crossAdRes = await fetch(`${BASE_URL}/api/admin/scheme-adoptions`, {
      method: 'POST',
      headers: { Cookie: collCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_course_offering_id: univOff.id,
        academic_scheme_id: sch2.id,
        batch_start: 2024,
      }),
    });
    assert.equal(crossAdRes.status, 403);

    // Local elective on adopted sch2 sem1 (201) + cross-institution (403) + unadopted scheme semester (400)
    const locRes = await fetch(`${BASE_URL}/api/admin/local-subjects`, {
      method: 'POST',
      headers: { Cookie: collCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_course_offering_id: collOff.id,
        semester_id: sem1.id,
        subject_code: `LOC-83B-${nonce.slice(0, 4)}`,
        subject_name: `TEST_ 83B Local AI Elective ${nonce}`,
        credits: 3,
      }),
    });
    assert.equal(locRes.status, 201);

    const crossLocRes = await fetch(`${BASE_URL}/api/admin/local-subjects`, {
      method: 'POST',
      headers: { Cookie: collCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_course_offering_id: univOff.id,
        semester_id: sem1.id,
        subject_code: 'HACK-LOC',
        subject_name: 'Hacked',
      }),
    });
    assert.equal(crossLocRes.status, 403);

    // Assessment type for coll (201) vs cross-institution univ (403)
    const { data: intCat } = await serviceClient
      .from('examination_categories')
      .select('id')
      .eq('category_code', 'internal_exams')
      .single();

    const atRes = await fetch(`${BASE_URL}/api/admin/assessment-types`, {
      method: 'POST',
      headers: { Cookie: collCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_id: coll.id,
        examination_category_id: intCat.id,
        code: `cia-1-${nonce.slice(0, 4)}`,
        name: `TEST_ CIA I ${nonce}`,
        display_order: 1,
      }),
    });
    assert.equal(atRes.status, 201);
    const collAt = (await atRes.json()).data;

    const crossAtRes = await fetch(`${BASE_URL}/api/admin/assessment-types`, {
      method: 'POST',
      headers: { Cookie: collCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_id: univ.id,
        examination_category_id: intCat.id,
        code: 'cia-hack',
        name: 'Hacked',
      }),
    });
    assert.equal(crossAtRes.status, 403);

    // Strict GET isolation for collAdmin
    const collGetOff = await fetch(`${BASE_URL}/api/admin/offerings`, {
      headers: { Cookie: collCookie, Origin: BASE_URL },
    });
    const collGetOffBody = await collGetOff.json();
    assert.equal(collGetOff.status, 200);
    assert.ok(collGetOffBody.offerings.some((o) => o.id === collOff.id));
    assert.ok(!collGetOffBody.offerings.some((o) => o.id === univOff.id));

    const collCrossQuery = await fetch(
      `${BASE_URL}/api/admin/offerings?institution_id=${univ.id}`,
      { headers: { Cookie: collCookie, Origin: BASE_URL } }
    );
    assert.equal(collCrossQuery.status, 403);
    console.log('  ✓ Institution-owned writes, multi-batch adoptions, local electives & isolation passed.');

    // ------------------------------------------------------------------
    // 5. paper_editor Read-Only Access & Total Write Prohibition
    // ------------------------------------------------------------------
    console.log('\n[5/7] Verifying paper_editor read-only /admin/curriculum access & write denials...');
    const edCurrPage = await fetch(`${BASE_URL}/admin/curriculum`, {
      headers: { Cookie: editorCookie },
    });
    assert.equal(edCurrPage.status, 200);
    const edHtml = await edCurrPage.text();
    assert.ok(edHtml.includes(collOff.display_name));
    assert.ok(!edHtml.includes(univOff.display_name));

    // /admin/institutions still blocked for paper_editor (403)
    const edInstPage = await fetch(`${BASE_URL}/admin/institutions`, {
      headers: { Cookie: editorCookie },
    });
    assert.equal(edInstPage.status, 403);

    // Every write route returns 403 for paper_editor
    for (const route of [
      '/api/admin/offerings',
      '/api/admin/scheme-adoptions',
      '/api/admin/local-subjects',
      '/api/admin/assessment-types',
    ]) {
      const rPost = await fetch(`${BASE_URL}${route}`, {
        method: 'POST',
        headers: { Cookie: editorCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          institution_id: coll.id,
          institution_course_offering_id: collOff.id,
        }),
      });
      assert.equal(rPost.status, 403, `paper_editor must get 403 on POST ${route}`);
    }
    console.log('  ✓ paper_editor receives useful read-only curriculum view and 403 on all writes.');

    // ------------------------------------------------------------------
    // 6. Risky-Edit Guards with Real Published Paper & Comparison Group
    // ------------------------------------------------------------------
    console.log('\n[6/7] Verifying risky-edit guards on adopted scheme & assessment_type with published paper...');
    const { data: pubPaper, error: pErr } = await serviceClient
      .from('papers')
      .insert([
        {
          conducting_institution_id: coll.id,
          examination_category_id: intCat.id,
          paper_variant: 'main',
          assessment_type_id: collAt.id,
          academic_program_id: prog.id,
          academic_scheme_id: sch2.id,
          semester_id: sem1.id,
          scheme_subject_id: coreSubj.id,
          examination_session: 'Winter-2026',
          examination_year: 2026,
          original_filename: `TEST_83B_internal_${nonce}.pdf`,
          storage_path: `question-papers/${coll.code}/${prog.code}/${sch2.code}/semester-1/internal/winter-2026.pdf`,
          checksum_sha256: crypto.createHash('sha256').update(`test83b_${nonce}`).digest('hex'),
          file_size_bytes: 1024,
          is_published: true,
          published_at: new Date().toISOString(),
        },
      ])
      .select('*')
      .single();
    if (pErr) throw pErr;
    createdPaperIds.push(pubPaper.id);

    const { error: cgErr } = await serviceClient.from('paper_comparison_groups').insert([
      {
        conducting_institution_id: coll.id,
        examination_category_id: intCat.id,
        paper_variant: 'main',
        academic_program_id: prog.id,
        academic_scheme_id: sch2.id,
        semester_id: sem1.id,
        scheme_subject_id: coreSubj.id,
        assessment_type_id: collAt.id,
      },
    ]);
    if (cgErr) throw cgErr;

    // 6a. Scheme v2 with adoptions + published paper + comparison group:
    // Changing authority_institution_id hard blocked (409)
    const schAuthBlock = await fetch(`${BASE_URL}/api/admin/schemes`, {
      method: 'PATCH',
      headers: { Cookie: superCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: sch2.id, authority_institution_id: coll.id }),
    });
    assert.equal(schAuthBlock.status, 409);

    // Deactivating Scheme v2 without confirmation blocked (409 requiresConfirmation: true)
    const schDeactBlock = await fetch(`${BASE_URL}/api/admin/schemes`, {
      method: 'PATCH',
      headers: { Cookie: superCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: sch2.id, is_active: false }),
    });
    const schDeactBody = await schDeactBlock.json();
    assert.equal(schDeactBlock.status, 409);
    assert.equal(schDeactBody.requiresConfirmation, true);

    // With confirm_risky_change: true -> allowed (200), then reactivated
    const schDeactOk = await fetch(`${BASE_URL}/api/admin/schemes`, {
      method: 'PATCH',
      headers: { Cookie: superCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: sch2.id, is_active: false, confirm_risky_change: true }),
    });
    assert.equal(schDeactOk.status, 200);
    assert.equal(
      (
        await fetch(`${BASE_URL}/api/admin/schemes`, {
          method: 'PATCH',
          headers: { Cookie: superCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: sch2.id, is_active: true }),
        })
      ).status,
      200
    );

    // 6b. Assessment type with published internal paper & comparison group:
    // Renaming or deactivating without confirm_risky_change -> 409 requiresConfirmation: true
    const atRenameBlock = await fetch(`${BASE_URL}/api/admin/assessment-types`, {
      method: 'PATCH',
      headers: { Cookie: collCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: collAt.id, name: `TEST_ CIA I Edited ${nonce}` }),
    });
    const atRenameBody = await atRenameBlock.json();
    assert.equal(atRenameBlock.status, 409);
    assert.equal(atRenameBody.requiresConfirmation, true);

    const atRenameOk = await fetch(`${BASE_URL}/api/admin/assessment-types`, {
      method: 'PATCH',
      headers: { Cookie: collCookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: collAt.id,
        name: `TEST_ CIA I Confirmed ${nonce}`,
        confirm_risky_change: true,
      }),
    });
    assert.equal(atRenameOk.status, 200);

    // Verify audit logs created
    const { data: logs } = await serviceClient
      .from('audit_logs')
      .select('action')
      .in('action', [
        'PROGRAM_CREATED',
        'SCHEME_CREATED',
        'SEMESTER_CREATED',
        'SUBJECT_CREATED',
        'OFFERING_CREATED',
        'SCHEME_ADOPTION_CREATED',
        'LOCAL_SUBJECT_CREATED',
        'ASSESSMENT_TYPE_CREATED',
        'ASSESSMENT_TYPE_UPDATED',
      ])
      .order('created_at', { ascending: false })
      .limit(20);
    const seenActions = new Set((logs || []).map((l) => l.action));
    for (const expectedAction of [
      'PROGRAM_CREATED',
      'SCHEME_CREATED',
      'SEMESTER_CREATED',
      'SUBJECT_CREATED',
      'OFFERING_CREATED',
      'SCHEME_ADOPTION_CREATED',
      'LOCAL_SUBJECT_CREATED',
      'ASSESSMENT_TYPE_CREATED',
      'ASSESSMENT_TYPE_UPDATED',
    ]) {
      assert.ok(seenActions.has(expectedAction), `Missing audit log action: ${expectedAction}`);
    }
    console.log('  ✓ Risky-edit blocking, explicit confirmation flow & 9 audit actions verified.');

    // ------------------------------------------------------------------
    // 7. Public Portal & AI Smoke Verification
    // ------------------------------------------------------------------
    console.log('\n[7/7] Smoke-checking public portal & Phase 7 AI route...');
    const homeRes = await fetch(`${BASE_URL}/`);
    assert.equal(homeRes.status, 200);
    const aiRes = await fetch(`${BASE_URL}/api/ai/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.notEqual(process.env.AI_PROCESSING_ENABLED, 'true', 'Local AI processing must remain paused');
    assert.match(aiRes.headers.get('cache-control') || '', /no-store/);
    if (aiRes.status === 404) {
      // requireFeatures runs before the pause gate. A disabled prerequisite
      // returns this exact response without reaching AI processing.
      assert.deepEqual(await aiRes.json(), { error: 'Feature unavailable.' });
    } else {
      assert.equal(aiRes.status, 503, 'Enabled assistant must remain paused');
      const body = await aiRes.json();
      assert.equal(body.ok, false);
      assert.equal(body.paused, true);
    }
    console.log('  ✓ Public homepage available and AI request blocked by feature or pause gate.\n');
    console.log('ALL TASK 8.3b INTEGRATION TESTS PASSED!');
  } finally {
    console.log('\n[CLEANUP] Running verified TEST_-only cleanup (audit_logs & founder account preserved)...');
    await cleanupVerifiedTestFixtures(serviceClient, {
      institutionIds: createdInstitutionIds,
      programIds: createdProgramIds,
      schemeIds: createdSchemeIds,
      paperIds: createdPaperIds,
      userIds: createdUserIds,
      discoverByTestPrefixes: false,
      includeEmailPrefixes: [],
    });
    if (server) server.kill('SIGTERM');
    console.log('[CLEANUP] Completed.');
  
      await assertRealDataUnchanged(serviceClient, __realDataSnapshot, 'academic-curriculum-management.mjs');
    }
}

run().catch((err) => {
  console.error('\nTASK 8.3b TEST SUITE FAILED:', err);
  process.exit(1);
});
