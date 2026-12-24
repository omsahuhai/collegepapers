#!/usr/bin/env node
/**
 * Task 8.4 — Paper Upload (Single) & Management Console End-to-End Suite
 *
 * Run with:
 *   node --conditions=react-server tests/integration/paper-upload-and-management-console.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { PDFDocument } from 'pdf-lib';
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

if (process.env.COLLEGEPAPERS_ADMIN_BROWSER_SCENARIOS === '1') {
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, 'http://127.0.0.1:54321');
  assert.equal(process.env.NEXT_PUBLIC_V2_SUPABASE_URL, 'http://127.0.0.1:54321');
  assert.equal(process.env.COLLEGEPAPERS_DEV_SUPABASE_REF, 'fixture');
  assert.equal(process.env.AI_PROCESSING_ENABLED, 'false');
}

if (!assertDevEnv(process.env, process.cwd())) {
  process.exit(1);
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

const serviceClient = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const PORT = 3026;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function makeValidPdf(label) {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText(`TEST_ ${label}`);
  return Buffer.from(await pdf.save());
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

async function uploadAndFinalizePaper({
  cookie,
  intentBody,
  pdfBuffer,
  publishNow = false,
  createdPaperIds,
  createdStoragePaths,
}) {
  const intentRes = await fetch(`${BASE_URL}/api/upload/intent`, {
    method: 'POST',
    headers: {
      Cookie: cookie,
      Origin: BASE_URL,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(intentBody),
  });
  const intentJson = await intentRes.json();
  if (!intentRes.ok) {
    return { ok: false, stage: 'intent', status: intentRes.status, error: intentJson.error };
  }
  createdPaperIds.push(intentJson.paper_id);
  if (intentJson.storage_path) createdStoragePaths.push(intentJson.storage_path);

  const { error: upErr } = await serviceClient.storage
    .from('papers')
    .uploadToSignedUrl(intentJson.storage_path, intentJson.upload_token, pdfBuffer, {
      contentType: 'application/pdf',
    });
  if (upErr) {
    return { ok: false, stage: 'upload', status: 400, error: upErr.message, paperId: intentJson.paper_id };
  }

  const finRes = await fetch(`${BASE_URL}/api/upload/finalize`, {
    method: 'POST',
    headers: {
      Cookie: cookie,
      Origin: BASE_URL,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ paper_id: intentJson.paper_id }),
  });
  const finJson = await finRes.json();
  if (!finRes.ok) {
    return {
      ok: false,
      stage: 'finalize',
      status: finRes.status,
      error: finJson.error,
      paperId: intentJson.paper_id,
    };
  }
  if (finJson.paper?.storage_path) createdStoragePaths.push(finJson.paper.storage_path);

  let paper = finJson.paper;
  let aiJob = null;

  if (publishNow) {
    const pubRes = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        Origin: BASE_URL,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: paper.id }),
    });
    const pubJson = await pubRes.json();
    if (!pubRes.ok) {
      return { ok: false, stage: 'publish', status: pubRes.status, error: pubJson.error, paperId: paper.id };
    }
    paper = pubJson.paper;
    aiJob = pubJson.ai_job;
  }

  return { ok: true, paper, aiJob };
}

async function run() {
  console.log('====================================================');
  console.log('TASK 8.4 PAPER UPLOAD & MANAGEMENT CONSOLE SUITE');
  console.log('Target: Local Next.js server + verified Dev Ref', process.env.COLLEGEPAPERS_DEV_SUPABASE_REF);
  console.log('====================================================\n');

  const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdUserIds = [];
  const createdInstitutionIds = [];
  const createdProgramIds = [];
  const createdSchemeIds = [];
  const createdPaperIds = [];
  const createdStoragePaths = [];
  let server = null;

  const pass = `Test84_${crypto.randomBytes(10).toString('hex')}!9`;
  const superEmail = `test_84_super_${nonce}@example.com`;
  const instAAdminEmail = `test_84_admin_a_${nonce}@example.com`;
  const instAEditorEmail = `test_84_editor_a_${nonce}@example.com`;
  const instBEditorEmail = `test_84_editor_b_${nonce}@example.com`;
  const instBAdminEmail = `test_84_admin_b_${nonce}@example.com`;

  await assertSafeToRunTests(serviceClient);

  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);

  try {
    console.log('[1/8] Booting Next.js production server...');
    server = spawn('npm', ['run', 'start', '--', '-p', String(PORT)], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForServer(`${BASE_URL}/admin/login`);
    console.log('  ✓ Server ready at', BASE_URL);

    console.log('\n[2/8] Seeding synthetic TEST_ institutions, curriculum & admins...');
    const { data: instRows, error: iErr } = await serviceClient
      .from('institutions')
      .insert([
        {
          code: `test-84-insta-${nonce}`,
          name: `TEST_ 84 Inst A ${nonce}`,
          short_name: 'T84A',
          institution_type: 'autonomous_college',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
        {
          code: `test-84-instb-${nonce}`,
          name: `TEST_ 84 Inst B ${nonce}`,
          short_name: 'T84B',
          institution_type: 'affiliated_college',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
      ])
      .select('*');
    if (iErr) throw iErr;
    const instA = instRows.find((r) => r.code.includes('insta'));
    const instB = instRows.find((r) => r.code.includes('instb'));
    createdInstitutionIds.push(instA.id, instB.id);

    const { data: progRows, error: pErr } = await serviceClient
      .from('academic_programs')
      .insert([
        {
          code: `test-84-bca-${nonce}`,
          name: `TEST_ 84 BCA ${nonce}`,
          award_name: 'BCA',
          degree_level: 'undergraduate',
          is_active: true,
        },
        {
          code: `test-84-bcom-${nonce}`,
          name: `TEST_ 84 BCom ${nonce}`,
          award_name: 'BCom',
          degree_level: 'undergraduate',
          is_active: true,
        },
      ])
      .select('*');
    if (pErr) throw pErr;
    const prog1 = progRows.find((r) => r.code.includes('bca'));
    const prog2 = progRows.find((r) => r.code.includes('bcom'));
    createdProgramIds.push(prog1.id, prog2.id);

    const { data: schRows, error: sErr } = await serviceClient
      .from('academic_schemes')
      .insert([
        {
          code: `test-84-sch1-${nonce}`,
          name: `TEST_ 84 Scheme 1 ${nonce}`,
          authority_institution_id: instA.id,
          academic_program_id: prog1.id,
          effective_batch_start: 2022,
          is_active: true,
        },
        {
          code: `test-84-sch2-${nonce}`,
          name: `TEST_ 84 Scheme 2 ${nonce}`,
          authority_institution_id: instB.id,
          academic_program_id: prog2.id,
          effective_batch_start: 2022,
          is_active: true,
        },
      ])
      .select('*');
    if (sErr) throw sErr;
    const sch1 = schRows.find((r) => r.code.includes('sch1'));
    const sch2 = schRows.find((r) => r.code.includes('sch2'));
    createdSchemeIds.push(sch1.id, sch2.id);

    const { data: semRows, error: semErr } = await serviceClient
      .from('semesters')
      .insert([
        { academic_scheme_id: sch1.id, semester_number: 1, name: 'Semester 1', display_order: 1 },
        { academic_scheme_id: sch1.id, semester_number: 2, name: 'Semester 2', display_order: 2 },
        { academic_scheme_id: sch2.id, semester_number: 1, name: 'Semester 1', display_order: 1 },
      ])
      .select('*');
    if (semErr) throw semErr;
    const sem1Sch1 = semRows.find((r) => r.academic_scheme_id === sch1.id && r.semester_number === 1);
    const sem2Sch1 = semRows.find((r) => r.academic_scheme_id === sch1.id && r.semester_number === 2);
    const sem1Sch2 = semRows.find((r) => r.academic_scheme_id === sch2.id && r.semester_number === 1);

    const { data: subjRows, error: subjErr } = await serviceClient
      .from('scheme_subjects')
      .insert([
        {
          academic_scheme_id: sch1.id,
          semester_id: sem1Sch1.id,
          subject_code: `TEST84-DS-${nonce}`,
          subject_name: `TEST_ Data Structures ${nonce}`,
          is_active: true,
        },
        {
          academic_scheme_id: sch1.id,
          semester_id: sem2Sch1.id,
          subject_code: `TEST84-DBMS-${nonce}`,
          subject_name: `TEST_ Database Systems ${nonce}`,
          is_active: true,
        },
        {
          academic_scheme_id: sch2.id,
          semester_id: sem1Sch2.id,
          subject_code: `TEST84-PHY-${nonce}`,
          subject_name: `TEST_ Physics ${nonce}`,
          is_active: true,
        },
      ])
      .select('*');
    if (subjErr) throw subjErr;
    const subjDS = subjRows.find((r) => r.subject_code.includes('TEST84-DS'));
    const subjDBMS = subjRows.find((r) => r.subject_code.includes('TEST84-DBMS'));
    const subjPHY = subjRows.find((r) => r.subject_code.includes('TEST84-PHY'));

    const { data: offRows, error: offErr } = await serviceClient
      .from('institution_course_offerings')
      .insert([
        {
          institution_id: instA.id,
          academic_program_id: prog1.id,
          awarding_institution_id: instA.id,
          examination_authority_id: instA.id,
          code: `test-84-off-a-${nonce}`,
          display_name: 'TEST_ BCA Inst A',
          is_active: true,
        },
        {
          institution_id: instB.id,
          academic_program_id: prog2.id,
          awarding_institution_id: instB.id,
          examination_authority_id: instB.id,
          code: `test-84-off-b-${nonce}`,
          display_name: 'TEST_ BCom Inst B',
          is_active: true,
        },
      ])
      .select('*');
    if (offErr) throw offErr;
    const offA = offRows.find((r) => r.institution_id === instA.id);
    const offB = offRows.find((r) => r.institution_id === instB.id);

    const { error: adErr } = await serviceClient.from('offering_scheme_adoptions').insert([
      {
        institution_course_offering_id: offA.id,
        academic_scheme_id: sch1.id,
        batch_start: 2022,
        is_current: true,
      },
      {
        institution_course_offering_id: offB.id,
        academic_scheme_id: sch2.id,
        batch_start: 2022,
        is_current: true,
      },
    ]);
    if (adErr) throw adErr;

    const { data: localSubj, error: lsErr } = await serviceClient
      .from('offering_local_subjects')
      .insert([
        {
          institution_course_offering_id: offA.id,
          semester_id: sem1Sch1.id,
          subject_code: `TEST84-LOC-${nonce}`,
          subject_name: `TEST_ Local Elective AI ${nonce}`,
          is_active: true,
        },
      ])
      .select('*')
      .single();
    if (lsErr) throw lsErr;

    const { data: cats } = await serviceClient
      .from('examination_categories')
      .select('id, category_code');
    const semCat = cats.find((c) => c.category_code === 'semester_exam');
    const intCat = cats.find((c) => c.category_code === 'internal_exams');

    const { data: atRows, error: atErr } = await serviceClient
      .from('assessment_types')
      .insert([
        {
          examination_category_id: intCat.id,
          institution_id: instA.id,
          code: `test-84-cia1-${nonce}`,
          name: 'TEST_ CIA I',
          display_order: 1,
          is_active: true,
        },
        {
          examination_category_id: intCat.id,
          institution_id: instB.id,
          code: `test-84-midb-${nonce}`,
          name: 'TEST_ Midterm B',
          display_order: 1,
          is_active: true,
        },
      ])
      .select('*');
    if (atErr) throw atErr;
    const atA = atRows.find((r) => r.institution_id === instA.id);
    const atB = atRows.find((r) => r.institution_id === instB.id);

    async function createRoleUser(email, role, instId = null) {
      const { data: u, error: uErr } = await serviceClient.auth.admin.createUser({
        email,
        password: pass,
        email_confirm: true,
        app_metadata: { must_change_password: false },
      });
      if (uErr) throw uErr;
      createdUserIds.push(u.user.id);
      await serviceClient.from('admin_roles').insert([
        { user_id: u.user.id, role, institution_id: instId, is_active: true },
      ]);
      return { id: u.user.id, cookie: await loginCookie(email, pass) };
    }

    const superUser = await createRoleUser(superEmail, 'super_admin', null);
    const adminA = await createRoleUser(instAAdminEmail, 'institution_admin', instA.id);
    const editorA = await createRoleUser(instAEditorEmail, 'paper_editor', instA.id);
    const editorB = await createRoleUser(instBEditorEmail, 'paper_editor', instB.id);
    const adminB = await createRoleUser(instBAdminEmail, 'institution_admin', instB.id);
    console.log('  ✓ Seeded institutions, schemes, subjects, local elective, assessment types, and 5 role accounts.');
    if (process.env.COLLEGEPAPERS_ADMIN_BROWSER_SCENARIOS === '1') {
      const { runAdminBrowserScenarios } = await import('./admin-ux-browser-scenarios.mjs');
      await runAdminBrowserScenarios({
        BASE_URL, serviceClient, nonce, superUser, adminA, editorA, instA, instB,
        prog1, sch1, offA, subjDS, semCat, intCat, makeValidPdf,
        createdInstitutionIds, createdProgramIds, createdSchemeIds, createdPaperIds, createdStoragePaths,
      });
    }


    // ------------------------------------------------------------------
    // 3. Single Upload + Server-Side Validation + Year-in-Session Rule
    // ------------------------------------------------------------------
    console.log('\n[3/8] Testing single upload end-to-end & server-side validations...');

    // 3a. Year missing from examination_session -> 400 with clear explanation
    const missingYearRes = await fetch(`${BASE_URL}/api/upload/intent`, {
      method: 'POST',
      headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conducting_institution_id: instA.id,
        examination_category_id: semCat.id,
        academic_program_id: prog1.id,
        academic_scheme_id: sch1.id,
        semester_id: sem1Sch1.id,
        scheme_subject_id: subjDS.id,
        examination_year: 2025,
        examination_session: 'May-June',
        original_filename: 'TEST_missing_year.pdf',
        paper_variant: 'main',
      }),
    });
    const missingYearJson = await missingYearRes.json();
    assert.equal(missingYearRes.status, 400, 'Session without year must return 400');
    assert.match(missingYearJson.error, /must include the examination year '2025'/);

    // 3b. Crafted mismatched combinations -> all rejected 400
    const badCombos = [
      // Subject from wrong semester
      {
        label: 'subject from wrong semester',
        body: {
          conducting_institution_id: instA.id,
          examination_category_id: semCat.id,
          academic_program_id: prog1.id,
          academic_scheme_id: sch1.id,
          semester_id: sem1Sch1.id,
          scheme_subject_id: subjDBMS.id,
        },
      },
      // Scheme from wrong program/institution
      {
        label: 'scheme from wrong program',
        body: {
          conducting_institution_id: instA.id,
          examination_category_id: semCat.id,
          academic_program_id: prog1.id,
          academic_scheme_id: sch2.id,
          semester_id: sem1Sch2.id,
          scheme_subject_id: subjPHY.id,
        },
      },
      // Internal exam missing assessment_type_id
      {
        label: 'internal_exams missing assessment_type_id',
        body: {
          conducting_institution_id: instA.id,
          examination_category_id: intCat.id,
          academic_program_id: prog1.id,
          academic_scheme_id: sch1.id,
          semester_id: sem1Sch1.id,
          scheme_subject_id: subjDS.id,
        },
      },
      // Internal exam with Inst B's assessment_type_id
      {
        label: 'internal_exams wrong institution assessment_type_id',
        body: {
          conducting_institution_id: instA.id,
          examination_category_id: intCat.id,
          assessment_type_id: atB.id,
          academic_program_id: prog1.id,
          academic_scheme_id: sch1.id,
          semester_id: sem1Sch1.id,
          scheme_subject_id: subjDS.id,
        },
      },
      // Reject obsolete candidate category as a paper variant
      {
        label: 'invalid private paper variant',
        body: {
          conducting_institution_id: instA.id,
          examination_category_id: intCat.id,
          assessment_type_id: atA.id,
          academic_program_id: prog1.id,
          academic_scheme_id: sch1.id,
          semester_id: sem1Sch1.id,
          scheme_subject_id: subjDS.id,
          paper_variant: 'private',
        },
      },
      // Semester exam with assessment_type_id
      {
        label: 'semester_exam with assessment_type_id',
        body: {
          conducting_institution_id: instA.id,
          examination_category_id: semCat.id,
          assessment_type_id: atA.id,
          academic_program_id: prog1.id,
          academic_scheme_id: sch1.id,
          semester_id: sem1Sch1.id,
          scheme_subject_id: subjDS.id,
        },
      },
    ];

    for (const c of badCombos) {
      const r = await fetch(`${BASE_URL}/api/upload/intent`, {
        method: 'POST',
        headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examination_year: 2025,
          examination_session: 'Winter 2025',
          original_filename: 'TEST_bad_combo.pdf',
          paper_variant: 'main',
          ...c.body,
        }),
      });
      assert.equal(r.status, 400, `Expected 400 for ${c.label}, got ${r.status}`);
    }

    // 3c. Single upload happy path by paper_editor (scheme subject, publishNow=true)
    const singleSchemeRes = await uploadAndFinalizePaper({
      cookie: editorA.cookie,
      intentBody: {
        conducting_institution_id: instA.id,
        examination_category_id: semCat.id,
        academic_program_id: prog1.id,
        academic_scheme_id: sch1.id,
        semester_id: sem1Sch1.id,
        scheme_subject_id: subjDS.id,
        examination_year: 2025,
        examination_session: 'May-June 2025',
        original_filename: `TEST_84_single_scheme_${nonce}.pdf`,
        paper_variant: 'main',
      },
      pdfBuffer: await makeValidPdf(`single-scheme-${nonce}`),
      publishNow: true,
      createdPaperIds,
      createdStoragePaths,
    });
    assert.equal(singleSchemeRes.ok, true, `Single scheme upload failed: ${singleSchemeRes.error}`);
    assert.equal(singleSchemeRes.paper.is_published, true);
    assert.equal(singleSchemeRes.aiJob?.enqueued, true, 'Published paper should enqueue AI job');
    const pairedIntent = {
      conducting_institution_id: instA.id, examination_category_id: semCat.id,
      academic_program_id: prog1.id, academic_scheme_id: sch1.id, semester_id: sem1Sch1.id,
      scheme_subject_id: subjDS.id, examination_year: 2025, examination_session: 'May-June 2025',
      original_filename: `TEST_84_paired_atkt_${nonce}.pdf`, paper_variant: 'atkt',
    };
    const paired = await uploadAndFinalizePaper({ cookie: editorA.cookie, intentBody: pairedIntent,
      pdfBuffer: await makeValidPdf(`paired-atkt-${nonce}`), publishNow: false, createdPaperIds, createdStoragePaths });
    assert.equal(paired.ok, true, `ATKT pair upload failed: ${paired.error}`);
    assert.notEqual(paired.paper.id, singleSchemeRes.paper.id);
    assert.notEqual(paired.paper.storage_path, singleSchemeRes.paper.storage_path);
    assert.equal(paired.paper.paper_variant, 'atkt');
    const duplicate = await fetch(`${BASE_URL}/api/upload/intent`, {method: 'POST',headers:{Cookie:editorA.cookie,Origin:BASE_URL,'Content-Type':'application/json'},body:JSON.stringify({...pairedIntent,check_only:true})});
    assert.equal(duplicate.status,409,'Matching ATKT variant is a duplicate');
    const samePdf = await makeValidPdf(`same-byte-race-${nonce}`);
    const race = await Promise.all(['main', 'atkt'].map(paper_variant => uploadAndFinalizePaper({
      cookie: editorA.cookie, intentBody: {...pairedIntent, paper_variant, examination_year: 2020,
        examination_session: 'Winter 2020', original_filename: `TEST_84_race_${paper_variant}_${nonce}.pdf`},
      pdfBuffer: samePdf, publishNow: false, createdPaperIds, createdStoragePaths,
    })));
    assert.equal(race.filter(item => item.ok).length, 1, 'Identical bytes may finalize only once across variants');
    const loser = race.find(item => !item.ok);
    assert.equal(loser.stage, 'finalize');
    assert.equal(loser.status, 409);



    // 3d. Single upload happy path by institution_admin (local elective, internal_exams, draft)
    const singleLocalRes = await uploadAndFinalizePaper({
      cookie: adminA.cookie,
      intentBody: {
        conducting_institution_id: instA.id,
        examination_category_id: intCat.id,
        assessment_type_id: atA.id,
        academic_program_id: prog1.id,
        academic_scheme_id: sch1.id,
        semester_id: sem1Sch1.id,
        offering_local_subject_id: localSubj.id,
        examination_year: 2025,
        examination_session: 'Winter 2025',
        original_filename: `TEST_84_single_local_${nonce}.pdf`,
        paper_variant: 'main',
      },
      pdfBuffer: await makeValidPdf(`single-local-${nonce}`),
      publishNow: false,
      createdPaperIds,
      createdStoragePaths,
    });
    assert.equal(singleLocalRes.ok, true, `Single local upload failed: ${singleLocalRes.error}`);
    assert.equal(singleLocalRes.paper.is_published, false);
    console.log('  ✓ Single upload validations, scheme upload (paper_editor), and local-elective internal draft (inst_admin) passed.');

    // ------------------------------------------------------------------
    // 4. Realistic Volume (19+ Synthetic Papers) Search & Multi-Facet Filter Tests
    // ------------------------------------------------------------------
    console.log('\n[4/7] Seeding extra synthetic papers (total >= 19) and verifying search/filters...');
    const extraFixtures = [];
    for (let i = 1; i <= 17; i++) {
      const isB = i > 13;
      const year = i % 3 === 0 ? 2024 : i % 2 === 0 ? 2023 : 2022;
      const isPub = i % 2 === 0;
      const isInt = i === 9 || i === 10;
      const pid = crypto.randomUUID();
      const sPath = `question-papers/${isB ? instB.code : instA.code}/vol-test-${i}-${nonce}.pdf`;
      createdPaperIds.push(pid);
      createdStoragePaths.push(sPath);
      extraFixtures.push({
        id: pid,
        conducting_institution_id: isB ? instB.id : instA.id,
        examination_category_id: isInt ? intCat.id : semCat.id,
        assessment_type_id: isInt ? atA.id : null,
        academic_program_id: isB ? prog2.id : prog1.id,
        academic_scheme_id: isB ? sch2.id : sch1.id,
        semester_id: isB ? sem1Sch2.id : i <= 5 ? sem1Sch1.id : sem2Sch1.id,
        scheme_subject_id: isB ? subjPHY.id : i <= 5 ? subjDS.id : subjDBMS.id,
        examination_session: `Session-${i}-${year}`,
        examination_year: year,
        paper_variant: i % 4 === 1 ? 'atkt' : 'main',
        title: `TEST_84_Vol_${i}_${isB ? 'Physics' : i <= 5 ? 'DS' : 'DBMS'}`,
        storage_bucket: 'papers',
        storage_path: sPath,
        original_filename: `TEST_84_vol_${i}_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: 2048,
        checksum_sha256: crypto.createHash('sha256').update(`vol-${i}-${nonce}`).digest('hex'),
        is_published: isPub,
        published_at: isPub ? new Date().toISOString() : null,
      });
    }
    const { error: extraInsErr } = await serviceClient.from('papers').insert(extraFixtures);
    if (extraInsErr) throw extraInsErr;
    await serviceClient.from('paper_student_categories').insert(
      extraFixtures.flatMap((p, idx) =>
        idx % 4 === 0 && !p.assessment_type_id
          ? [
              { paper_id: p.id, student_category: 'regular' },
              { paper_id: p.id, student_category: 'private' },
            ]
          : [{ paper_id: p.id, student_category: 'regular' }]
      )
    );

    // Super admin sees all >= 18 papers across Inst A & Inst B
    const superListRes = await fetch(`${BASE_URL}/api/papers/admin/list?limit=50`, {
      headers: { Cookie: superUser.cookie, Origin: BASE_URL },
    });
    const superListJson = await superListRes.json();
    assert.equal(superListRes.status, 200);
    assert.ok(superListJson.total >= 19, `Expected >= 19 papers, got ${superListJson.total}`);

    // Filter by institution_id (Inst B)
    const instBFilterRes = await fetch(
      `${BASE_URL}/api/papers/admin/list?institution_id=${instB.id}`,
      { headers: { Cookie: superUser.cookie, Origin: BASE_URL } }
    );
    const instBFilterJson = await instBFilterRes.json();
    assert.equal(instBFilterJson.total, 4);
    assert.ok(instBFilterJson.papers.every((p) => p.conducting_institution_id === instB.id));

    // Filter by semester + subject + year + published + search q
    const multiFilterRes = await fetch(
      `${BASE_URL}/api/papers/admin/list?institution_id=${instA.id}&program_id=${prog1.id}&scheme_id=${sch1.id}&semester_id=${sem2Sch1.id}&subject_id=${subjDBMS.id}&is_published=true`,
      { headers: { Cookie: editorA.cookie, Origin: BASE_URL } }
    );
    const multiFilterJson = await multiFilterRes.json();
    assert.equal(multiFilterRes.status, 200);
    assert.ok(multiFilterJson.total >= 2);
    assert.ok(
      multiFilterJson.papers.every(
        (p) =>
          p.semester_id === sem2Sch1.id &&
          p.scheme_subject_id === subjDBMS.id &&
          p.is_published === true
      )
    );

    // Filter by paper_variant=atkt
    const privFilterRes = await fetch(
      `${BASE_URL}/api/papers/admin/list?paper_variant=atkt`,
      { headers: { Cookie: superUser.cookie, Origin: BASE_URL } }
    );
    const privFilterJson = await privFilterRes.json();
    assert.ok(privFilterJson.total >= 4);
    assert.ok(
      privFilterJson.papers.every((p) =>
        p.paper_variant === 'atkt'
      )
    );

    // Search q by subject name/code (local elective)
    const qSearchRes = await fetch(
      `${BASE_URL}/api/papers/admin/list?q=${encodeURIComponent(`TEST84-LOC-${nonce}`)}`,
      { headers: { Cookie: editorA.cookie, Origin: BASE_URL } }
    );
    const qSearchJson = await qSearchRes.json();
    assert.equal(qSearchJson.total, 1);
    assert.equal(qSearchJson.papers[0].id, singleLocalRes.paper.id);

    // Pagination check
    const page2Res = await fetch(`${BASE_URL}/api/papers/admin/list?limit=5&offset=5`, {
      headers: { Cookie: superUser.cookie, Origin: BASE_URL },
    });
    const page2Json = await page2Res.json();
    assert.equal(page2Json.papers.length, 5);
    assert.equal(page2Json.offset, 5);
    console.log('  ✓ Verified search, pagination, and all multi-facet filters across 19 synthetic papers.');

    // ------------------------------------------------------------------
    // 6. Eligibility, Visibility (D1a), Unpublish Cancels AI Job, Safe Delete
    // ------------------------------------------------------------------
    console.log('\n[6/8] Testing eligibility edit, D1a visibility, unpublish job cancel, and delete safety...');

    const targetPaperId = singleSchemeRes.paper.id;

    // 6a. Eligibility edit
    const eligRes = await fetch(`${BASE_URL}/api/papers/eligibility`, {
      method: 'POST',
      headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: targetPaperId, student_categories: ['regular', 'private'] }),
    });
    assert.equal(eligRes.status, 200);
    const eligIntReject = await fetch(`${BASE_URL}/api/papers/eligibility`, {
      method: 'POST',
      headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paper_id: singleLocalRes.paper.id,
        student_categories: ['regular', 'private'],
      }),
    });
    assert.equal(eligIntReject.status, 400);

    // 6b. Visibility override + D1a check + remove
    const visAddRes = await fetch(`${BASE_URL}/api/papers/visibility`, {
      method: 'POST',
      headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paper_id: targetPaperId,
        institution_id: instB.id,
        decision: 'include',
        reason: 'TEST_ cross-institution share',
      }),
    });
    assert.equal(visAddRes.status, 200);

    const visD1aBlock = await fetch(`${BASE_URL}/api/papers/visibility`, {
      method: 'POST',
      headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paper_id: singleLocalRes.paper.id,
        institution_id: instB.id,
        decision: 'include',
      }),
    });
    assert.equal(visD1aBlock.status, 400, 'D1a trigger must reject cross-inst internal visibility');

    const visDelRes = await fetch(`${BASE_URL}/api/papers/visibility`, {
      method: 'DELETE',
      headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: targetPaperId, institution_id: instB.id }),
    });
    assert.equal(visDelRes.status, 200);

    // 6c. Unpublish cancels pending AI job
    const unpubRes = await fetch(`${BASE_URL}/api/papers/unpublish`, {
      method: 'POST',
      headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: targetPaperId }),
    });
    const unpubJson = await unpubRes.json();
    assert.equal(unpubRes.status, 200);
    assert.equal(unpubJson.ai_job_cancellation?.cancelled_count, 1);

    // 6d. Delete safety (Task 8.10): published/processed require confirm_name (400 if omitted) and succeed when typed
    const instAPubPaperId = extraFixtures.find((p) => p.is_published && p.conducting_institution_id === instA.id).id;
    const delPubMissingName = await fetch(`${BASE_URL}/api/papers/delete`, {
      method: 'POST',
      headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: instAPubPaperId, confirm: true }),
    });
    assert.equal(delPubMissingName.status, 400);

    // Simulate AI-processed paper by inserting a paper_intelligence row and verify list reports can_hard_delete=true (Task 8.10)
    await serviceClient.from('paper_intelligence').insert([
      {
        paper_id: targetPaperId,
        status: 'completed',
        summary: { note: 'TEST_processed' },
      },
    ]);
    const safetyListRes = await fetch(
      `${BASE_URL}/api/papers/admin/list?q=${encodeURIComponent(nonce)}&limit=50`,
      { headers: { Cookie: editorA.cookie, Origin: BASE_URL } }
    );
    const safetyListJson = await safetyListRes.json();
    const targetEntry = safetyListJson.papers.find((p) => p.id === targetPaperId);
    const draftEntry = safetyListJson.papers.find((p) => p.id === singleLocalRes.paper.id);
    assert.equal(targetEntry?.can_hard_delete, true);
    assert.equal(draftEntry?.can_hard_delete, true);

    // Typed-name delete of processed paper succeeds cleanly (200)
    const delProcessedOk = await fetch(`${BASE_URL}/api/papers/delete`, {
      method: 'POST',
      headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paper_id: targetPaperId,
        confirm: true,
        confirm_name: singleSchemeRes.paper.title || singleSchemeRes.paper.original_filename,
      }),
    });
    assert.equal(delProcessedOk.status, 200);

    // Hard-delete unprocessed draft -> 200 + storage object removed
    const delDraftRes = await fetch(`${BASE_URL}/api/papers/delete`, {
      method: 'POST',
      headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: singleLocalRes.paper.id, confirm: true }),
    });
    assert.equal(delDraftRes.status, 200);
    const { data: deletedCheck } = await serviceClient
      .from('papers')
      .select('id')
      .eq('id', singleLocalRes.paper.id)
      .maybeSingle();
    assert.equal(deletedCheck, null, 'Deleted draft paper must be removed from DB');
    console.log('  ✓ Eligibility, D1a visibility, unpublish job cancel, and delete safety verified.');

    // ------------------------------------------------------------------
    // 7. Cross-Institution Scoping + SSR UI Route Checks
    // ------------------------------------------------------------------
    console.log('\n[7/8] Verifying cross-institution write rejections (403) & SSR /admin/papers...');

    for (const [label, cookie] of [
      ['instB institution_admin', adminB.cookie],
      ['instB paper_editor', editorB.cookie],
    ]) {
      // Cross-inst intent
      const rIntent = await fetch(`${BASE_URL}/api/upload/intent`, {
        method: 'POST',
        headers: { Cookie: cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conducting_institution_id: instA.id,
          examination_category_id: semCat.id,
          academic_program_id: prog1.id,
          academic_scheme_id: sch1.id,
          semester_id: sem1Sch1.id,
          scheme_subject_id: subjDS.id,
          examination_year: 2025,
          examination_session: 'Winter 2025',
          original_filename: 'TEST_cross.pdf',
          paper_variant: 'main',
        }),
      });
      assert.equal(rIntent.status, 403, `${label} must get 403 on cross-inst upload intent`);

      // Cross-inst publish, unpublish, visibility, eligibility, delete
      for (const [ep, method, body] of [
        ['/api/papers/publish', 'POST', { paper_id: instAPubPaperId }],
        ['/api/papers/unpublish', 'POST', { paper_id: instAPubPaperId }],
        ['/api/papers/visibility', 'POST', { paper_id: instAPubPaperId, institution_id: instB.id, decision: 'include' }],
        ['/api/papers/visibility', 'DELETE', { paper_id: instAPubPaperId, institution_id: instB.id }],
        ['/api/papers/eligibility', 'POST', { paper_id: instAPubPaperId, student_categories: ['regular'] }],
        ['/api/papers/delete', 'POST', { paper_id: instAPubPaperId, confirm: true }],
      ]) {
        const r = await fetch(`${BASE_URL}${ep}`, {
          method,
          headers: { Cookie: cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        assert.equal(r.status, 403, `${label} must get 403 on cross-inst ${method} ${ep}`);
      }

      // Cross-inst admin/list ?institution_id=instA -> 403
      const rListCross = await fetch(
        `${BASE_URL}/api/papers/admin/list?institution_id=${instA.id}`,
        { headers: { Cookie: cookie, Origin: BASE_URL } }
      );
      assert.equal(rListCross.status, 403, `${label} must get 403 querying another institution`);

      // Sweep must remain super_admin only
      const rSweep = await fetch(`${BASE_URL}/api/upload/sweep`, {
        method: 'POST',
        headers: { Cookie: cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dry_run: true }),
      });
      assert.equal(rSweep.status, 403, `${label} must get 403 on /api/upload/sweep`);
    }

    // SSR check for /admin/papers and /admin/papers/[id]/intelligence
    for (const [label, cookie] of [
      ['super_admin', superUser.cookie],
      ['institution_admin', adminA.cookie],
      ['paper_editor', editorA.cookie],
    ]) {
      const pageRes = await fetch(`${BASE_URL}/admin/papers`, {
        headers: { Cookie: cookie },
        redirect: 'manual',
      });
      assert.equal(pageRes.status, 200, `${label} must receive 200 on /admin/papers`);
      const html = await pageRes.text();
      assert.ok(html.includes('Papers'), `${label} /admin/papers missing workspace heading`);
      assert.ok(html.includes('Bulk Upload'), `${label} /admin/papers must render the Bulk Upload tab`);
      if (label !== 'super_admin') {
        assert.equal(html.includes(instB.name), false, `${label} /admin/papers must not leak Inst B`);
      }

      const intelRes = await fetch(`${BASE_URL}/admin/papers/${instAPubPaperId}/intelligence`, {
        headers: { Cookie: cookie },
        redirect: 'manual',
      });
      assert.equal(intelRes.status, 200, `${label} must receive 200 on own paper intelligence placeholder`);
      const intelHtml = await intelRes.text();
      assert.ok(intelHtml.includes('AI Intelligence'), 'Intelligence route should render live AI Intelligence viewer');
    }

    // Cross-inst intelligence placeholder redirect for Inst B editor
    const crossIntelRes = await fetch(
      `${BASE_URL}/admin/papers/${instAPubPaperId}/intelligence`,
      { headers: { Cookie: editorB.cookie }, redirect: 'manual' }
    );
    assert.equal(crossIntelRes.status, 307);
    assert.ok((crossIntelRes.headers.get('location') || '').includes('/admin/unauthorized'));

    // Public site smoke check
    const homeRes = await fetch(`${BASE_URL}/`);
    assert.equal(homeRes.status, 200, 'Public home page must still return 200');
    console.log('  ✓ Cross-institution 403s, SSR pages, intelligence placeholders, and public site verified.');

    // Verify audit log actions exist
    const { data: auditRows = [] } = await serviceClient
      .from('audit_logs')
      .select('action, entity_id')
      .in('entity_id', [targetPaperId, singleLocalRes.paper.id]);
    const auditActions = new Set(auditRows.map((a) => a.action));
    for (const expectedAction of [
      'PAPER_UPLOAD_INTENT_CREATED',
      'PAPER_UPLOAD_FINALIZED',
      'PAPER_PUBLISHED',
      'PAPER_UNPUBLISHED',
      'PAPER_ELIGIBILITY_UPDATED',
      'PAPER_VISIBILITY_OVERRIDE_SET',
      'PAPER_VISIBILITY_OVERRIDE_REMOVED',
      'PAPER_DELETED',
    ]) {
      assert.ok(auditActions.has(expectedAction), `Missing expected audit action ${expectedAction}`);
    }
    console.log('  ✓ All 8 paper lifecycle audit actions verified in public.audit_logs.');

    if (process.env.COLLEGEPAPERS_ADMIN_BROWSER_SCENARIOS === '1') {
      const { runBulkPaperBrowserScenario } = await import('./bulk-paper-browser-scenario.mjs');
      await runBulkPaperBrowserScenario({
        BASE_URL, serviceClient, nonce, superUser, editorA, instA, instB, prog1, prog2, sch1, sem1Sch1,
        subjDS, subjPHY, semCat, atB, createdPaperIds, createdStoragePaths,
      });
    }

    // The full period lifecycle is restricted to the disposable CI project.
    if (process.env.COLLEGEPAPERS_DEV_SUPABASE_REF === 'fixture') {
      assert.equal(SUPABASE_URL, 'http://127.0.0.1:54321');
      assert.equal(process.env.NEXT_PUBLIC_V2_SUPABASE_URL, SUPABASE_URL);
      for (const [number, periodKind, categoryCode, pathKey] of [
        [3, 'annual_part', 'annual_exam', 'part-3'],
        [4, 'coursework', 'coursework_exam', 'coursework-4'],
      ]) {
        const category = cats.find(c => c.category_code === categoryCode);
        assert.ok(category);
        const periodResponse = await fetch(`${BASE_URL}/api/admin/semesters`, {
          method: 'POST', headers: { Cookie: superUser.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
          body: JSON.stringify({ academic_scheme_id: sch1.id, semester_number: number, period_kind: periodKind }),
        });
        assert.equal(periodResponse.status, 201);
        const period = (await periodResponse.json()).data;
        assert.equal(period.period_key, pathKey);
        const subjectResponse = await fetch(`${BASE_URL}/api/admin/subjects`, {
          method: 'POST', headers: { Cookie: superUser.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
          body: JSON.stringify({ academic_scheme_id: sch1.id, semester_number: number, period_kind: periodKind,
            subject_name: `TEST_${periodKind}_${nonce}`, subject_code: `TEST_${number}`, credits: null }),
        });
        assert.equal(subjectResponse.status, 201);
        const subject = (await subjectResponse.json()).data;
        assert.equal(subject.credits, null);
        const intentBody = { ...pairedIntent, semester_id: period.id, scheme_subject_id: subject.id,
          original_filename: `TEST_${periodKind}_${nonce}.pdf`, examination_category_id: category.id };
        const invalid = await fetch(`${BASE_URL}/api/upload/intent`, {
          method: 'POST', headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...intentBody, examination_category_id: semCat.id }),
        });
        assert.equal(invalid.status, 400);
        const uploaded = await uploadAndFinalizePaper({
          cookie: editorA.cookie, intentBody, pdfBuffer: await makeValidPdf(`TEST_${periodKind}_${nonce}`),
          publishNow: true, createdPaperIds, createdStoragePaths,
        });
        assert.ok(uploaded.ok, uploaded.error);
        assert.ok(uploaded.paper.storage_path.includes(`/${pathKey}/`));
        const response = await fetch(`${BASE_URL}/api/papers/by-id?id=${uploaded.paper.id}`);
        assert.equal(response.status, 200);
        const resolved = (await response.json()).paper;
        assert.equal(resolved.period.kind, periodKind);
        assert.equal(resolved.paper_variant, 'atkt');
        const download = await fetch(`${BASE_URL}/api/download?id=${uploaded.paper.id}&institution=${instA.id}`, {redirect:'manual'});
        assert.equal(download.status, 302);
        const archive = await fetch(`${BASE_URL}/institutions/${instA.code}/${offA.code}/scheme/${sch1.code}/${pathKey}/${subject.subject_code}`);
        assert.equal(archive.status, 200);
        assert.ok((await archive.text()).includes(uploaded.paper.id));
        console.log('  ✓ Verified period lifecycle', periodKind);
      }
    }

    console.log('\n====================================================');
    console.log('ALL TASK 8.4 VERIFICATION TESTS PASSED!');
    console.log('====================================================\n');
  } finally {
    console.log('[8/8] Cleaning up synthetic TEST_ fixtures...');
    try {
      await cleanupVerifiedTestFixtures(serviceClient, {
        institutionIds: createdInstitutionIds,
        programIds: createdProgramIds,
        schemeIds: createdSchemeIds,
        paperIds: createdPaperIds,
        userIds: createdUserIds,
        storagePaths: createdStoragePaths,
        discoverByTestPrefixes: false,
        includeEmailPrefixes: [],
      });
      console.log('  ✓ Safe cleanup complete.');
    } catch (cleanErr) {
      console.error('Cleanup warning:', cleanErr.message);
    }
    if (server) {
      server.kill('SIGTERM');
    }
  
      await assertRealDataUnchanged(serviceClient, __realDataSnapshot, 'paper-upload-and-management-console.mjs');
    }
}

run().catch((err) => {
  console.error('TASK 8.4 SUITE FAILED:', err);
  process.exit(1);
});
