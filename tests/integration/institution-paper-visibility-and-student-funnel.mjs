import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from '../../scripts/assert-dev-env.mjs';
import { cleanupVerifiedTestFixtures } from '../../scripts/lib/safe-test-cleanup.mjs';
import {
  assertRealDataUnchanged,
  assertSafeToRunTests,
  captureRealDataSnapshot,
} from '../../scripts/lib/real-data-guards.mjs';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvFile(path.join(process.cwd(), '.env'));
loadEnvFile(path.join(process.cwd(), '.env.local'));
if (!assertDevEnv()) process.exit(1);

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.ok(supabaseUrl && serviceKey, 'Missing dev Supabase URL or service key.');

const serviceClient = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function startServer(port) {
  const proc = spawn('npx', ['next', 'start', '-p', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${baseUrl}/admin/login`);
      if (res.status === 200) return { proc, baseUrl };
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  proc.kill('SIGTERM');
  throw new Error(`Next server failed to start on port ${port}`);
}

async function loginAdminCookie(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return setCookies.map((c) => c.split(';')[0]).join('; ');
}

async function run() {
  const nonce = `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const createdInstitutionIds = [];
  const createdProgramIds = [];
  const createdSchemeIds = [];
  const createdUserIds = [];
  let server = null;

  await assertSafeToRunTests(serviceClient);
  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);

  try {
    console.log('\n[1/5] Starting production Next.js server...');
    const started = await startServer(3032);
    server = started.proc;
    const baseUrl = started.baseUrl;

    // 1. REAL SAGEMMC PAPER + PARITY FUNNEL CHECK (READ-ONLY)
    console.log('[2/5] Verifying real SAGEMMC paper visibility & student 3-step funnel parity...');
    const sagemmcSubjectRes = await fetch(
      `${baseUrl}/institutions/sagemmc/bca/3/CASE-01?type=${encodeURIComponent('CIA I')}&year=2026`
    );
    assert.equal(sagemmcSubjectRes.status, 200);
    const sagemmcHtml = await sagemmcSubjectRes.text();
    assert.match(sagemmcHtml, /38a5eb70-64ce-4095-b1d8-86018d24e210/, 'Real SAGEMMC paper ID must be rendered');
    assert.match(sagemmcHtml, /SEP-OCT 2026/, 'Real session must appear');
    assert.match(sagemmcHtml, /\/api\/download\?id=38a5eb70-64ce-4095-b1d8-86018d24e210/, 'Real download link must render');
    assert.match(sagemmcHtml, /border-radius:50%/, 'ThemeToggle slot missing in SSR');
    assert.match(sagemmcHtml, /Hierarchical navigation/);
    assert.match(sagemmcHtml, /PRSU/);
    assert.match(sagemmcHtml, /SAGEMMC|MODEL COLLEGE/);

    for (const p of ['/institutions/sagemmc', '/institutions/sagemmc/bca', '/institutions/sagemmc/bca/3']) {
      const r = await fetch(`${baseUrl}${p}`);
      assert.equal(r.status, 200, `${p} returned ${r.status}`);
      const h = await r.text();
      assert.match(h, /border-radius:50%/, `${p} missing ThemeToggle slot`);
      assert.match(h, /Hierarchical navigation/, `${p} missing BreadcrumbNav`);
      assert.match(h, /Back/, `${p} missing BackButton`);
    }

    const { data: prsuInst } = await serviceClient
      .from('institutions')
      .select('id')
      .eq('code', 'prsu')
      .single();
    const { data: prsuBcaOff } = await serviceClient
      .from('institution_course_offerings')
      .select('is_active')
      .eq('institution_id', prsuInst.id)
      .eq('code', 'bca')
      .maybeSingle();

    const prsuSubjectRes = await fetch(`${baseUrl}/institutions/prsu/bca/3/CASE-01`);
    if (prsuBcaOff?.is_active) {
      assert.equal(prsuSubjectRes.status, 200);
      const prsuSubjectHtml = await prsuSubjectRes.text();
      assert.equal(
        prsuSubjectHtml.includes('38a5eb70-64ce-4095-b1d8-86018d24e210'),
        false,
        'Real SAGEMMC paper MUST NOT appear under PRSU'
      );
    } else {
      assert.equal(prsuSubjectRes.status, 404, 'Deactivated/absent PRSU BCA offering must return 404');
      const prsuPageRes = await fetch(`${baseUrl}/institutions/prsu`);
      assert.equal(prsuPageRes.status, 200);
      const prsuPageHtml = await prsuPageRes.text();
      assert.equal(prsuPageHtml.includes('/institutions/prsu/bca'), false, 'Inactive PRSU BCA offering must not appear on /institutions/prsu');
    }
    console.log('  ✓ Real SAGEMMC paper appears under SAGEMMC only (and NOT PRSU) with parity breadcrumbs/back/theme.');

    // 2. TEST_ AUTHORING VS OFFERING INVARIANT
    console.log('[3/5] Verifying scheme authoring (no offering) vs offering...');
    const uniCode = `test-uni-89-${nonce}`;
    const colCode = `test-col-89-${nonce}`;
    const progCode = `test-prog-89-${nonce}`;
    const schCode = `test-sch-89-${nonce}`;

    const { data: testUni, error: eU } = await serviceClient
      .from('institutions')
      .insert({ code: uniCode, name: `TEST_Uni_89_${nonce}`, institution_type: 'university' })
      .select()
      .single();
    if (eU) throw eU;
    createdInstitutionIds.push(testUni.id);

    const { data: testCol, error: eC } = await serviceClient
      .from('institutions')
      .insert({ code: colCode, name: `TEST_Col_89_${nonce}`, institution_type: 'affiliated_college' })
      .select()
      .single();
    if (eC) throw eC;
    createdInstitutionIds.push(testCol.id);

    await serviceClient.from('institution_relationships').insert({
      parent_institution_id: testUni.id,
      child_institution_id: testCol.id,
      relationship_type: 'affiliated_to',
      valid_from: '2025-01-01',
    });

    const { data: testProg, error: eP } = await serviceClient
      .from('academic_programs')
      .insert({ code: progCode, name: `TEST_Prog_89_${nonce}` })
      .select()
      .single();
    if (eP) throw eP;
    createdProgramIds.push(testProg.id);

    const { data: testSch, error: eS } = await serviceClient
      .from('academic_schemes')
      .insert({
        code: schCode,
        name: `TEST_Scheme_89_${nonce}`,
        authority_institution_id: testUni.id,
        academic_program_id: testProg.id,
        effective_batch_start: 2025,
      })
      .select()
      .single();
    if (eS) throw eS;
    createdSchemeIds.push(testSch.id);

    const { data: testSem } = await serviceClient
      .from('semesters')
      .insert({ academic_scheme_id: testSch.id, semester_number: 1, name: 'Semester 1', display_order: 1 })
      .select()
      .single();

    await serviceClient.from('scheme_subjects').insert({
      academic_scheme_id: testSch.id,
      semester_id: testSem.id,
      subject_code: 'T89-101',
      subject_name: `TEST_Subj_89_${nonce}`,
    });

    const { data: colOff } = await serviceClient
      .from('institution_course_offerings')
      .insert({
        institution_id: testCol.id,
        academic_program_id: testProg.id,
        awarding_institution_id: testUni.id,
        examination_authority_id: testCol.id,
        code: progCode,
        display_name: `TEST_Prog_89_${nonce}`,
      })
      .select()
      .single();

    await serviceClient.from('offering_scheme_adoptions').insert({
      institution_course_offering_id: colOff.id,
      academic_scheme_id: testSch.id,
      batch_start: 2025,
      is_current: true,
    });

    // Assert TEST_Uni (scheme author ONLY, 0 offerings) does NOT appear as teaching TEST_Prog
    const uniCollegesHtml = await (await fetch(`${baseUrl}/institutions/${uniCode}/colleges`)).text();
    assert.equal(uniCollegesHtml.includes('Teaching Departments / Campus'), false);
    assert.match(uniCollegesHtml, new RegExp(testCol.name));

    const uniInstHtml = await (await fetch(`${baseUrl}/institutions/${uniCode}`)).text();
    assert.match(uniInstHtml, /No active programmes/);
    assert.equal(uniInstHtml.includes('T89-101'), false);

    const colInstHtml = await (await fetch(`${baseUrl}/institutions/${colCode}`)).text();
    assert.match(colInstHtml, new RegExp(`TEST_Prog_89_${nonce}`));
    console.log('  ✓ Authoring-only university shows 0 programs; adopting college shows the offering.');

    // 3. ADMIN 3-NAV + SHARED SHELL + SERVER RBAC + VIEW PDF
    console.log('[4/5] Verifying Admin 3-nav, Edit RBAC, AI Management, and View PDF...');
    const pass = `Test89_${crypto.randomBytes(8).toString('hex')}!9`;
    const superEmail = `test_89_super_${nonce}@example.com`;
    const instEmail = `test_89_inst_${nonce}@example.com`;
    const editorEmail = `test_89_editor_${nonce}@example.com`;

    for (const [email, role, instId] of [
      [superEmail, 'super_admin', null],
      [instEmail, 'institution_admin', testCol.id],
      [editorEmail, 'paper_editor', testCol.id],
    ]) {
      const { data: uData } = await serviceClient.auth.admin.createUser({
        email,
        password: pass,
        email_confirm: true,
        user_metadata: { must_change_password: false },
      });
      createdUserIds.push(uData.user.id);
      await serviceClient.from('admin_roles').insert({
        user_id: uData.user.id,
        role,
        institution_id: instId,
        is_active: true,
      });
    }

    const superCookie = await loginAdminCookie(baseUrl, superEmail, pass);
    const instCookie = await loginAdminCookie(baseUrl, instEmail, pass);
    const editorCookie = await loginAdminCookie(baseUrl, editorEmail, pass);

    const superEditHtml = await (
      await fetch(`${baseUrl}/admin/edit/${colCode}/${progCode}/1`, { headers: { Cookie: superCookie } })
    ).text();
    assert.match(superEditHtml, /Dashboard/);
    assert.match(superEditHtml, /Edit/);
    assert.match(superEditHtml, /AI Management/);
    assert.match(superEditHtml, /Admin breadcrumbs/);
    assert.match(superEditHtml, /border-radius:50%/);
    assert.match(superEditHtml, /View as student/);

    // Server-enforced cross-institution & write RBAC
    const crossEditRes = await fetch(`${baseUrl}/admin/edit/${uniCode}`, {
      headers: { Cookie: instCookie },
      redirect: 'manual',
    });
    assert.equal(crossEditRes.status, 307);
    assert.match(crossEditRes.headers.get('location') || '', /\/admin\/unauthorized/);

    const instCreateSchemeRes = await fetch(`${baseUrl}/api/admin/schemes`, {
      method: 'POST',
      headers: { Cookie: instCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'test-illegal', name: 'Illegal' }),
    });
    assert.equal(instCreateSchemeRes.status, 403);

    const editorCreateLocalRes = await fetch(`${baseUrl}/api/admin/local-subjects`, {
      method: 'POST',
      headers: { Cookie: editorCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_course_offering_id: colOff.id,
        semester_id: testSem.id,
        subject_code: 'ILL-1',
        subject_name: 'Illegal',
      }),
    });
    assert.equal(editorCreateLocalRes.status, 403);

    // View PDF RBAC on real paper 38a5eb70-...
    const superPdfRes = await fetch(`${baseUrl}/api/admin/papers/38a5eb70-64ce-4095-b1d8-86018d24e210/pdf`, {
      headers: { Cookie: superCookie },
      redirect: 'manual',
    });
    assert.equal(superPdfRes.status, 302, 'super_admin should receive signed PDF redirect');
    assert.match(superPdfRes.headers.get('location') || '', /supabase\.co\/storage\/v1\/object\/sign\/papers\//);

    const instCrossPdfRes = await fetch(`${baseUrl}/api/admin/papers/38a5eb70-64ce-4095-b1d8-86018d24e210/pdf`, {
      headers: { Cookie: instCookie },
      redirect: 'manual',
    });
    assert.equal(instCrossPdfRes.status, 403, 'cross-institution admin MUST get 403 on View PDF');

    const editorCrossPdfRes = await fetch(`${baseUrl}/api/admin/papers/38a5eb70-64ce-4095-b1d8-86018d24e210/pdf`, {
      headers: { Cookie: editorCookie },
      redirect: 'manual',
    });
    assert.equal(editorCrossPdfRes.status, 403, 'cross-institution editor MUST get 403 on View PDF');

    const aiRes = await fetch(`${baseUrl}/admin/ai`, { headers: { Cookie: superCookie } });
    assert.equal(aiRes.status, 200);
    const aiHtml = await aiRes.text();
    assert.match(aiHtml, /Comparison Groups &amp; Analytics/);

    console.log('  ✓ Admin 3-nav, shared breadcrumbs/theme, server-enforced RBAC, and View PDF verified.');
  } finally {
    console.log('[5/5] Safe cleanup & verifying real data untouched...');
    await cleanupVerifiedTestFixtures(serviceClient, {
      institutionIds: createdInstitutionIds,
      programIds: createdProgramIds,
      schemeIds: createdSchemeIds,
      userIds: createdUserIds,
      discoverByTestPrefixes: true,
      includeEmailPrefixes: ['test_89_'],
    });
    if (server) server.kill('SIGTERM');
    await assertRealDataUnchanged(serviceClient, __realDataSnapshot, 'institution-paper-visibility-and-student-funnel.mjs');
    console.log('  ✓ All real data (PRSU, SAGEMMC, paper 38a5eb70-...) verified 100% unchanged.');
  }
}

run().catch((err) => {
  console.error('\nTASK 8.9 VERIFICATION FAILED:', err);
  process.exit(1);
});
