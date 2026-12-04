#!/usr/bin/env node
/**
 * Task 8.4 — Paper Upload (Single + Bulk) & Management Console End-to-End Suite
 *
 * Run with:
 *   node --conditions=react-server scripts/test-task-8-4.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from './assert-dev-env.mjs';
import { cleanupVerifiedTestFixtures } from './lib/safe-test-cleanup.mjs';
import { assertSafeToRunTests, captureRealDataSnapshot, assertRealDataUnchanged } from './lib/real-data-guards.mjs';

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

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

const serviceClient = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const PORT = 3026;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeValidPdf(label) {
  return Buffer.from(
    `%PDF-1.4\n% ${label}\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\nxref\n0 4\n0000000000 65535 f \n0000000010 00000 n \n0000000060 00000 n \n0000000117 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF`
  );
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
  console.log('Target: Local Next.js server + Dev Ref inwwoxirmmmhtjpdeflm');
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
          code: `test-84-bsc-${nonce}`,
          name: `TEST_ 84 BSc ${nonce}`,
          award_name: 'BSc',
          degree_level: 'undergraduate',
          is_active: true,
        },
      ])
      .select('*');
    if (pErr) throw pErr;
    const prog1 = progRows.find((r) => r.code.includes('bca'));
    const prog2 = progRows.find((r) => r.code.includes('bsc'));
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
          display_name: 'TEST_ BSc Inst B',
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
        student_categories: ['regular'],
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
      // Internal exam with private eligibility
      {
        label: 'internal_exams with private eligibility',
        body: {
          conducting_institution_id: instA.id,
          examination_category_id: intCat.id,
          assessment_type_id: atA.id,
          academic_program_id: prog1.id,
          academic_scheme_id: sch1.id,
          semester_id: sem1Sch1.id,
          scheme_subject_id: subjDS.id,
          student_categories: ['private'],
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
          student_categories: ['regular'],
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
        student_categories: ['regular'],
      },
      pdfBuffer: makeValidPdf(`single-scheme-${nonce}`),
      publishNow: true,
      createdPaperIds,
      createdStoragePaths,
    });
    assert.equal(singleSchemeRes.ok, true, `Single scheme upload failed: ${singleSchemeRes.error}`);
    assert.equal(singleSchemeRes.paper.is_published, true);
    assert.equal(singleSchemeRes.aiJob?.enqueued, true, 'Published paper should enqueue AI job');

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
        student_categories: ['regular'],
      },
      pdfBuffer: makeValidPdf(`single-local-${nonce}`),
      publishNow: false,
      createdPaperIds,
      createdStoragePaths,
    });
    assert.equal(singleLocalRes.ok, true, `Single local upload failed: ${singleLocalRes.error}`);
    assert.equal(singleLocalRes.paper.is_published, false);
    console.log('  ✓ Single upload validations, scheme upload (paper_editor), and local-elective internal draft (inst_admin) passed.');

    // ------------------------------------------------------------------
    // 4. Bulk Upload Mix (2 Valid + 2 Invalid -> Partial Success + Retry)
    // ------------------------------------------------------------------
    console.log('\n[4/8] Testing bulk upload partial success/failure & retry of failed items...');
    const bulkItems = [
      {
        key: 'valid-2022',
        year: 2022,
        session: 'Winter 2022',
        buf: makeValidPdf(`bulk-2022-${nonce}`),
        filename: `TEST_84_bulk_2022_${nonce}.pdf`,
      },
      {
        key: 'bad-pdf-2023',
        year: 2023,
        session: 'Winter 2023',
        buf: Buffer.from('NOT A REAL PDF HEADER'),
        filename: `TEST_84_bulk_badpdf_${nonce}.pdf`,
      },
      {
        key: 'valid-2024',
        year: 2024,
        session: 'Winter 2024',
        buf: makeValidPdf(`bulk-2024-${nonce}`),
        filename: `TEST_84_bulk_2024_${nonce}.pdf`,
      },
      {
        key: 'bad-session-2021',
        year: 2021,
        session: 'Winter', // missing year!
        buf: makeValidPdf(`bulk-2021-${nonce}`),
        filename: `TEST_84_bulk_badsession_${nonce}.pdf`,
      },
    ];

    const bulkResults = [];
    for (const item of bulkItems) {
      const outcome = await uploadAndFinalizePaper({
        cookie: editorA.cookie,
        intentBody: {
          conducting_institution_id: instA.id,
          examination_category_id: semCat.id,
          academic_program_id: prog1.id,
          academic_scheme_id: sch1.id,
          semester_id: sem1Sch1.id,
          scheme_subject_id: subjDS.id,
          examination_year: item.year,
          examination_session: item.session,
          original_filename: item.filename,
          student_categories: ['regular', 'private'],
        },
        pdfBuffer: item.buf,
        publishNow: true,
        createdPaperIds,
        createdStoragePaths,
      });
      if (!outcome.ok && outcome.paperId) {
        // Mirror UI cleanup of unfinalized draft row
        await fetch(`${BASE_URL}/api/papers/delete`, {
          method: 'POST',
          headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
          body: JSON.stringify({ paper_id: outcome.paperId, confirm: true }),
        });
      }
      bulkResults.push({ key: item.key, ...outcome });
    }

    const bulkSuccesses = bulkResults.filter((r) => r.ok);
    const bulkFailures = bulkResults.filter((r) => !r.ok);
    assert.equal(bulkSuccesses.length, 2, 'Expected 2 valid files in bulk batch to succeed');
    assert.equal(bulkFailures.length, 2, 'Expected 2 invalid files in bulk batch to fail independently');

    // Retry ONLY the 2 failed items with fixes
    const retryFixes = [
      {
        year: 2023,
        session: 'Winter 2023',
        buf: makeValidPdf(`bulk-2023-fixed-${nonce}`),
        filename: `TEST_84_bulk_2023_fixed_${nonce}.pdf`,
      },
      {
        year: 2021,
        session: 'Winter 2021',
        buf: makeValidPdf(`bulk-2021-fixed-${nonce}`),
        filename: `TEST_84_bulk_2021_fixed_${nonce}.pdf`,
      },
    ];
    for (const fix of retryFixes) {
      const retryOutcome = await uploadAndFinalizePaper({
        cookie: editorA.cookie,
        intentBody: {
          conducting_institution_id: instA.id,
          examination_category_id: semCat.id,
          academic_program_id: prog1.id,
          academic_scheme_id: sch1.id,
          semester_id: sem1Sch1.id,
          scheme_subject_id: subjDS.id,
          examination_year: fix.year,
          examination_session: fix.session,
          original_filename: fix.filename,
          student_categories: ['regular'],
        },
        pdfBuffer: fix.buf,
        publishNow: true,
        createdPaperIds,
        createdStoragePaths,
      });
      assert.equal(retryOutcome.ok, true, `Retry failed for ${fix.filename}: ${retryOutcome.error}`);
    }
    console.log('  ✓ Bulk batch: 2 succeeded + 2 failed independently; retry of failed items succeeded.');

    // ------------------------------------------------------------------
    // 5. Realistic Volume (18+ Synthetic Papers) Search & Multi-Facet Filter Tests
    // ------------------------------------------------------------------
    console.log('\n[5/8] Seeding extra synthetic papers (total >= 18) and verifying search/filters...');
    const extraFixtures = [];
    for (let i = 1; i <= 14; i++) {
      const isB = i > 10;
      const year = i % 3 === 0 ? 2024 : i % 2 === 0 ? 2023 : 2022;
      const isPub = i % 2 === 0;
      const isInt = i === 9 || i === 10;
      const pid = crypto.randomUUID();
      const sPath = `question-papers/${isB ? instB.code : instA.code}/bulk-test-${i}-${nonce}.pdf`;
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
    const { error: bulkInsErr } = await serviceClient.from('papers').insert(extraFixtures);
    if (bulkInsErr) throw bulkInsErr;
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

    // Filter by student_category=private
    const privFilterRes = await fetch(
      `${BASE_URL}/api/papers/admin/list?student_category=private`,
      { headers: { Cookie: superUser.cookie, Origin: BASE_URL } }
    );
    const privFilterJson = await privFilterRes.json();
    assert.ok(privFilterJson.total >= 4);
    assert.ok(
      privFilterJson.papers.every((p) =>
        p.student_categories.some((c) => c.student_category === 'private')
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

    // 6d. Delete safety: still_published -> 409; ai_processed -> 409; unprocessed draft -> 200
    const bulkPubPaperId = bulkSuccesses[0].paper.id;
    const delPubBlock = await fetch(`${BASE_URL}/api/papers/delete`, {
      method: 'POST',
      headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: bulkPubPaperId, confirm: true }),
    });
    assert.equal(delPubBlock.status, 409);

    // Simulate AI-processed paper by inserting a paper_intelligence row
    await serviceClient.from('paper_intelligence').insert([
      {
        paper_id: targetPaperId,
        status: 'completed',
        summary: { note: 'TEST_processed' },
      },
    ]);
    const delProcessedBlock = await fetch(`${BASE_URL}/api/papers/delete`, {
      method: 'POST',
      headers: { Cookie: editorA.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: targetPaperId, confirm: true }),
    });
    const delProcessedJson = await delProcessedBlock.json();
    assert.equal(delProcessedBlock.status, 409);
    assert.equal(delProcessedJson.reason, 'ai_processed');

    // Verify list API reports can_hard_delete=false for targetPaperId and true for unprocessed draft singleLocalRes
    const safetyListRes = await fetch(
      `${BASE_URL}/api/papers/admin/list?q=${encodeURIComponent(nonce)}&limit=50`,
      { headers: { Cookie: editorA.cookie, Origin: BASE_URL } }
    );
    const safetyListJson = await safetyListRes.json();
    const targetEntry = safetyListJson.papers.find((p) => p.id === targetPaperId);
    const draftEntry = safetyListJson.papers.find((p) => p.id === singleLocalRes.paper.id);
    assert.equal(targetEntry?.can_hard_delete, false);
    assert.equal(targetEntry?.hard_delete_blocked_reason, 'ai_processed');
    assert.equal(draftEntry?.can_hard_delete, true);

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
          student_categories: ['regular'],
        }),
      });
      assert.equal(rIntent.status, 403, `${label} must get 403 on cross-inst upload intent`);

      // Cross-inst publish, unpublish, visibility, eligibility, delete
      for (const [ep, method, body] of [
        ['/api/papers/publish', 'POST', { paper_id: targetPaperId }],
        ['/api/papers/unpublish', 'POST', { paper_id: bulkPubPaperId }],
        ['/api/papers/visibility', 'POST', { paper_id: targetPaperId, institution_id: instB.id, decision: 'include' }],
        ['/api/papers/visibility', 'DELETE', { paper_id: targetPaperId, institution_id: instB.id }],
        ['/api/papers/eligibility', 'POST', { paper_id: targetPaperId, student_categories: ['regular'] }],
        ['/api/papers/delete', 'POST', { paper_id: targetPaperId, confirm: true }],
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
      assert.ok(html.includes('Papers Upload'), `${label} /admin/papers missing workspace heading`);
      if (label !== 'super_admin') {
        assert.equal(html.includes(instB.name), false, `${label} /admin/papers must not leak Inst B`);
      }

      const intelRes = await fetch(`${BASE_URL}/admin/papers/${targetPaperId}/intelligence`, {
        headers: { Cookie: cookie },
        redirect: 'manual',
      });
      assert.equal(intelRes.status, 200, `${label} must receive 200 on own paper intelligence placeholder`);
      const intelHtml = await intelRes.text();
      assert.ok(intelHtml.includes('AI Intelligence'), 'Intelligence route should render live AI Intelligence viewer');
    }

    // Cross-inst intelligence placeholder redirect for Inst B editor
    const crossIntelRes = await fetch(
      `${BASE_URL}/admin/papers/${targetPaperId}/intelligence`,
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
        includeEmailPrefixes: ['test_84_', 'test_admin_', 'test_user_', 'probe_auth_'],
      });
      console.log('  ✓ Safe cleanup complete.');
    } catch (cleanErr) {
      console.error('Cleanup warning:', cleanErr.message);
    }
    if (server) {
      server.kill('SIGTERM');
    }
  
      await assertRealDataUnchanged(serviceClient, __realDataSnapshot, 'test-task-8-4.mjs');
    }
}

run().catch((err) => {
  console.error('TASK 8.4 SUITE FAILED:', err);
  process.exit(1);
});
