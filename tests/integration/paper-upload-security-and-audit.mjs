import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { sanitizePdf } from '../../lib/sanitize-pdf.js';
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

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

function createAuthClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const PORT = 3006;
const BASE_URL = `http://localhost:${PORT}`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return true;
    } catch {
      // waiting
    }
    await sleep(250);
  }
  throw new Error(`Server failed to start at ${url} within ${timeoutMs}ms`);
}

async function run() {
  await assertSafeToRunTests(supabase);
  const __realDataSnapshot = await captureRealDataSnapshot(supabase);

  console.log('====================================================');
  console.log('TASK 4.1b SECURITY VERIFICATION & AUDIT TEST SUITE');
  console.log('Target: Local Next.js server + Dev Supabase (inwwoxirmmmhtjpdeflm)');
  console.log('====================================================\n');

  // 1. Start Next.js server in production mode
  console.log('[1/9] Starting Next.js server on port', PORT, '...');
  const server = spawn('./node_modules/.bin/next', ['start', '-p', String(PORT)], {
    stdio: 'pipe',
    env: { ...process.env, PORT: String(PORT) },
  });

  server.stdout.on('data', (d) => {
    // console.log('[next stdout]', d.toString().trim());
  });
  server.stderr.on('data', (d) => {
    console.error('[next stderr]', d.toString().trim());
  });

  const createdUserIds = [];
  const createdInstitutionIds = [];
  const createdProgramIds = [];
  const createdSchemeIds = [];
  const createdPaperIds = [];
  const createdStoragePaths = [];

  try {
    await waitForServer(`${BASE_URL}/`, 30000);
    console.log('[1/9] Next.js server is up and responding at', BASE_URL);

    // 2. Set up synthetic TEST_ database fixtures
    console.log('\n[2/9] Setting up synthetic TEST_ database fixtures and Auth accounts...');

    // 2a. Real Admin Auth User in auth.users
    const adminEmail = `test_admin_${Date.now()}@example.com`;
    const adminPassword = 'AdminPassword123!';
    const { data: adminUserData, error: adminUserErr } = await supabase.auth.admin.createUser({
      email: adminEmail,
      password: adminPassword,
      email_confirm: true,
    });
    if (adminUserErr || !adminUserData?.user) {
      throw new Error(`Failed to create admin user: ${adminUserErr?.message}`);
    }
    const adminUserId = adminUserData.user.id;
    createdUserIds.push(adminUserId);
    console.log('  - Created admin auth.user:', adminUserId);

    // Sign in as admin to obtain real session JWT
    const adminAuthClient = createAuthClient();
    const { data: adminSignIn, error: adminSignInErr } = await adminAuthClient.auth.signInWithPassword({
      email: adminEmail,
      password: adminPassword,
    });
    if (adminSignInErr || !adminSignIn?.session?.access_token) {
      throw new Error(`Failed to sign in as admin: ${adminSignInErr?.message}`);
    }
    const adminToken = adminSignIn.session.access_token;
    console.log('  - Obtained real Supabase Auth session JWT for admin (token length:', adminToken.length, ')');

    // 2b. Real Non-Admin User in auth.users (no admin_roles assigned)
    const nonAdminEmail = `test_user_${Date.now()}@example.com`;
    const nonAdminPassword = 'UserPassword123!';
    const { data: nonAdminUserData, error: nonAdminUserErr } = await supabase.auth.admin.createUser({
      email: nonAdminEmail,
      password: nonAdminPassword,
      email_confirm: true,
    });
    if (nonAdminUserErr || !nonAdminUserData?.user) {
      throw new Error(`Failed to create non-admin user: ${nonAdminUserErr?.message}`);
    }
    const nonAdminUserId = nonAdminUserData.user.id;
    createdUserIds.push(nonAdminUserId);

    // Sign in as non-admin
    const nonAdminAuthClient = createAuthClient();
    const { data: nonAdminSignIn, error: nonAdminSignInErr } = await nonAdminAuthClient.auth.signInWithPassword({
      email: nonAdminEmail,
      password: nonAdminPassword,
    });
    if (nonAdminSignInErr || !nonAdminSignIn?.session?.access_token) {
      throw new Error(`Failed to sign in as non-admin: ${nonAdminSignInErr?.message}`);
    }
    const nonAdminToken = nonAdminSignIn.session.access_token;
    console.log('  - Created non-admin auth.user:', nonAdminUserId, 'and obtained session JWT');

    // 2c. Synthetic Institution
    const testInstId = crypto.randomUUID();
    const { error: instErr } = await supabase.from('institutions').insert([
      {
        id: testInstId,
        name: 'TEST_Tech_University',
        code: 'test-ttu',
        institution_type: 'university',
        is_active: true,
      },
    ]);
    if (instErr) throw new Error(`Failed to create test institution: ${instErr.message}`);
    createdInstitutionIds.push(testInstId);
    console.log('  - Created institution:', testInstId, '(code: test-ttu)');

    // 2d. Assign super_admin role to adminUserId
    const { error: roleErr } = await supabase.from('admin_roles').insert([
      {
        user_id: adminUserId,
        institution_id: null,
        role: 'super_admin',
      },
    ]);
    if (roleErr) throw new Error(`Failed to assign super_admin role: ${roleErr.message}`);
    console.log('  - Assigned super_admin role to test admin user in admin_roles');

    // 2e. Academic Program
    const testProgId = crypto.randomUUID();
    const { error: progErr } = await supabase.from('academic_programs').insert([
      {
        id: testProgId,
        name: 'TEST_Computer_Engineering',
        code: 'test-ce',
        is_active: true,
      },
    ]);
    if (progErr) throw new Error(`Failed to create test program: ${progErr.message}`);
    createdProgramIds.push(testProgId);

    // 2f. Academic Scheme
    const testSchemeId = crypto.randomUUID();
    const { error: schErr } = await supabase.from('academic_schemes').insert([
      {
        id: testSchemeId,
        academic_program_id: testProgId,
        authority_institution_id: testInstId,
        name: 'TEST_Scheme_2026',
        code: 'test-sch26',
        effective_batch_start: 2026,
        is_active: true,
      },
    ]);
    if (schErr) throw new Error(`Failed to create test scheme: ${schErr.message}`);
    createdSchemeIds.push(testSchemeId);

    // 2g. Semester
    const testSemId = crypto.randomUUID();
    const { error: semErr } = await supabase.from('semesters').insert([
      {
        id: testSemId,
        academic_scheme_id: testSchemeId,
        semester_number: 1,
        name: 'Semester 1',
        display_order: 1,
      },
    ]);
    if (semErr) throw new Error(`Failed to create test semester: ${semErr.message}`);

    // 2h. Scheme Subject
    const testSubjId = crypto.randomUUID();
    const { error: subjErr } = await supabase.from('scheme_subjects').insert([
      {
        id: testSubjId,
        academic_scheme_id: testSchemeId,
        semester_id: testSemId,
        subject_name: 'TEST_Algorithms',
        subject_code: 'TEST-CS201',
        is_active: true,
      },
    ]);
    if (subjErr) throw new Error(`Failed to create test scheme_subject: ${subjErr.message}`);

    // 2i. Course Offering + Scheme Adoption
    const testOfferingId = crypto.randomUUID();
    await supabase.from('institution_course_offerings').insert([
      {
        id: testOfferingId,
        institution_id: testInstId,
        academic_program_id: testProgId,
        awarding_institution_id: testInstId,
        examination_authority_id: testInstId,
        code: 'test-offering',
        is_active: true,
      },
    ]);
    await supabase.from('offering_scheme_adoptions').insert([
      {
        institution_course_offering_id: testOfferingId,
        academic_scheme_id: testSchemeId,
        batch_start: 2026,
        is_current: true,
      },
    ]);

    const { data: catRow } = await supabase
      .from('examination_categories')
      .select('id')
      .eq('category_code', 'semester_exam')
      .single();
    const examCatId = catRow.id;

    const baseIntentPayload = {
      conducting_institution_id: testInstId,
      examination_category_id: examCatId,
      academic_program_id: testProgId,
      academic_scheme_id: testSchemeId,
      semester_id: testSemId,
      scheme_subject_id: testSubjId,
      examination_session: 'Winter-2026',
      examination_year: 2026,
      original_filename: 'TEST_cs201_winter2026.pdf',
      student_categories: ['regular'],
    };

    // 3. PART A — AUTHENTICATION & FORGERY TESTS
    console.log('\n[3/9] PART A: Authentication & Forgery Security Verification...');

    // 3a. Forged x-admin-user-id Header (No Token) -> Must be rejected with 401
    console.log('  -> Test A1: Request with forged x-admin-user-id header and no Authorization header...');
    const forgedHeaderRes = await fetch(`${BASE_URL}/api/upload/intent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-user-id': adminUserId,
      },
      body: JSON.stringify(baseIntentPayload),
    });
    const forgedHeaderJson = await forgedHeaderRes.json();
    console.log('     HTTP Status:', forgedHeaderRes.status);
    console.log('     Response Body:', JSON.stringify(forgedHeaderJson));
    if (forgedHeaderRes.status !== 401 || !forgedHeaderJson.error.includes('Authentication required')) {
      throw new Error(`Expected 401 for forged x-admin-user-id header, got ${forgedHeaderRes.status}: ${JSON.stringify(forgedHeaderJson)}`);
    }
    console.log('     ✓ Verified: x-admin-user-id header is completely ignored; HTTP 401 returned.');

    // 3b. Forged / Invalid Bearer Token -> Must be rejected with 401
    console.log('  -> Test A2: Request with invalid/forged Bearer JWT token...');
    const forgedTokenRes = await fetch(`${BASE_URL}/api/upload/intent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.forged.invalid.token',
      },
      body: JSON.stringify(baseIntentPayload),
    });
    const forgedTokenJson = await forgedTokenRes.json();
    console.log('     HTTP Status:', forgedTokenRes.status);
    console.log('     Response Body:', JSON.stringify(forgedTokenJson));
    if (forgedTokenRes.status !== 401) {
      throw new Error(`Expected 401 for forged Bearer token, got ${forgedTokenRes.status}`);
    }
    console.log('     ✓ Verified: Forged JWT rejected by Supabase Auth; HTTP 401 returned.');

    // 3c. Valid Token but Non-Admin User -> Must be rejected with 403 Forbidden
    console.log('  -> Test A3: Request with real JWT from user WITHOUT admin role...');
    const nonAdminRes = await fetch(`${BASE_URL}/api/upload/intent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nonAdminToken}`,
      },
      body: JSON.stringify(baseIntentPayload),
    });
    const nonAdminJson = await nonAdminRes.json();
    console.log('     HTTP Status:', nonAdminRes.status);
    console.log('     Response Body:', JSON.stringify(nonAdminJson));
    if (
      nonAdminRes.status !== 403 ||
      (!nonAdminJson.error.includes('No admin roles assigned') &&
        !nonAdminJson.error.includes('No administrative privileges'))
    ) {
      throw new Error(`Expected 403 Forbidden for non-admin user, got ${nonAdminRes.status}: ${JSON.stringify(nonAdminJson)}`);
    }
    console.log('     ✓ Verified: Non-admin user denied by admin_roles check; HTTP 403 returned.');

    // 3d. Valid Token from Real Super Admin -> Must succeed with 201
    console.log('  -> Test A4: Request with real JWT from verified Super Admin user...');
    const adminRes = await fetch(`${BASE_URL}/api/upload/intent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(baseIntentPayload),
    });
    const adminJson = await adminRes.json();
    console.log('     HTTP Status:', adminRes.status);
    console.log('     Response Paper ID:', adminJson.paper_id);
    if (adminRes.status !== 201 || !adminJson.upload_url) {
      throw new Error(`Expected 201 for real admin, got ${adminRes.status}: ${JSON.stringify(adminJson)}`);
    }
    console.log('     ✓ Verified: Real Super Admin JWT successfully authenticated; HTTP 201 returned.');
    const test1PaperId = adminJson.paper_id;
    createdPaperIds.push(test1PaperId);
    if (adminJson.storage_path) createdStoragePaths.push(adminJson.storage_path);

    // 4. TEST 1 COMPLETION: Upload synthetic valid PDF and Finalize with Real Bearer Token
    console.log('\n[4/9] Completing Full Happy Path Upload Pipeline with Real Bearer Token...');
    const validPdfBuffer = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\nxref\n0 4\n0000000000 65535 f \n0000000010 00000 n \n0000000060 00000 n \n0000000117 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF'
    );
    const expectedCleanPdf = await sanitizePdf(validPdfBuffer);

    await supabase.storage
      .from('papers')
      .uploadToSignedUrl(adminJson.storage_path, adminJson.upload_token, validPdfBuffer, {
        contentType: 'application/pdf',
      });

    // Finalize with real Bearer token
    const finalizeRes1 = await fetch(`${BASE_URL}/api/upload/finalize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ paper_id: test1PaperId }),
    });
    const finalizeJson1 = await finalizeRes1.json();
    console.log('  - Finalize HTTP Status:', finalizeRes1.status);
    if (finalizeRes1.status !== 200 || !finalizeJson1.success) {
      throw new Error(`Finalize failed: ${JSON.stringify(finalizeJson1)}`);
    }
    if (finalizeJson1.paper?.storage_path) createdStoragePaths.push(finalizeJson1.paper.storage_path);
    console.log('  - Paper finalized at canonical path:', finalizeJson1.paper?.storage_path);
    console.log('  ✓ Verified: Happy path finalize succeeded with real Supabase Auth JWT.');

    // 5. TEST 2: Tamper / Non-PDF Rejection with Real Bearer Token
    console.log('\n[5/9] TEST 2: Tampered Non-PDF Rejection with Real Bearer Token...');
    const intentRes2 = await fetch(`${BASE_URL}/api/upload/intent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        ...baseIntentPayload,
        original_filename: 'TEST_tampered.pdf',
      }),
    });
    const intentJson2 = await intentRes2.json();
    const test2PaperId = intentJson2.paper_id;
    createdPaperIds.push(test2PaperId);
    if (intentJson2.storage_path) createdStoragePaths.push(intentJson2.storage_path);

    await supabase.storage
      .from('papers')
      .uploadToSignedUrl(intentJson2.storage_path, intentJson2.upload_token, Buffer.from('Plain text non-pdf'), {
        contentType: 'application/pdf',
      });

    const finalizeRes2 = await fetch(`${BASE_URL}/api/upload/finalize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ paper_id: test2PaperId }),
    });
    const finalizeJson2 = await finalizeRes2.json();
    console.log('  - Finalize HTTP Status:', finalizeRes2.status);
    console.log('  - Error Message:', finalizeJson2.error);
    if (finalizeRes2.status !== 400 || !finalizeJson2.error.includes('%PDF- magic byte header')) {
      throw new Error(`Expected 400 rejection for non-PDF, got ${finalizeRes2.status}`);
    }
    console.log('  ✓ Verified: Non-PDF rejected by magic bytes check.');

    // 6. PART B — REAL SIZE-LIMIT TEST (~51MB ACTUAL BUFFER)
    console.log('\n[6/9] PART B: Real Size-Limit Test with Actual 51MB Buffer...');
    const intentOversized = await fetch(`${BASE_URL}/api/upload/intent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        ...baseIntentPayload,
        original_filename: 'TEST_oversized_51mb.pdf',
      }),
    });
    const intentOversizedJson = await intentOversized.json();
    const oversizedPaperId = intentOversizedJson.paper_id;
    createdPaperIds.push(oversizedPaperId);
    if (intentOversizedJson.storage_path) createdStoragePaths.push(intentOversizedJson.storage_path);
    console.log('  - Created intent for oversized paper (ID:', oversizedPaperId, ')');

    // Allocate an actual 51MB buffer (53,477,376 bytes)
    const size51Mb = 51 * 1024 * 1024;
    console.log('  - Allocating real 51MB buffer (' + size51Mb + ' bytes)...');
    const oversizedBuffer = Buffer.alloc(size51Mb);
    oversizedBuffer.write('%PDF-1.4 synthetic 51mb content');

    // Attempt actual upload to Supabase Storage signed upload URL
    console.log('  - Attempting real upload of 51MB buffer to signed upload URL...');
    const { data: overUpData, error: overUpErr } = await supabase.storage
      .from('papers')
      .uploadToSignedUrl(intentOversizedJson.storage_path, intentOversizedJson.upload_token, oversizedBuffer, {
        contentType: 'application/pdf',
      });

    console.log('  - Storage Upload Capture:');
    console.log('    * Error Name:', overUpErr?.name);
    console.log('    * Error Message:', overUpErr?.message);
    console.log('    * Error Status:', overUpErr?.status);
    console.log('    * Error StatusCode:', overUpErr?.statusCode);

    if (!overUpErr || overUpErr.statusCode !== '413') {
      throw new Error(`Expected storage to reject >50MB with 413, got: ${JSON.stringify(overUpErr)}`);
    }
    console.log('  ✓ Captured Storage Rejection: HTTP 413 "The object exceeded the maximum allowed size"');

    // Attempt finalize on the un-uploaded oversized paper
    console.log('  - Attempting finalize on the rejected upload...');
    const finalizeOversizedRes = await fetch(`${BASE_URL}/api/upload/finalize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ paper_id: oversizedPaperId }),
    });
    const finalizeOversizedJson = await finalizeOversizedRes.json();
    console.log('  - Finalize HTTP Status:', finalizeOversizedRes.status);
    console.log('  - Finalize Response Body:', JSON.stringify(finalizeOversizedJson));
    if (finalizeOversizedRes.status !== 400) {
      throw new Error(`Expected 400 for finalize on missing/oversized file, got: ${finalizeOversizedRes.status}`);
    }
    console.log('  ✓ Captured Finalize Rejection: HTTP 400');

    // 7. TEST 4: Duplicate Content Rejection with Real Bearer Token
    console.log('\n[7/9] TEST 4: Duplicate Content Rejection with Real Bearer Token...');
    const intentRes3 = await fetch(`${BASE_URL}/api/upload/intent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        ...baseIntentPayload,
        original_filename: 'TEST_duplicate.pdf',
        examination_session: 'Winter-2026-Dup',
      }),
    });
    const intentJson3 = await intentRes3.json();
    const test3PaperId = intentJson3.paper_id;
    createdPaperIds.push(test3PaperId);
    if (intentJson3.storage_path) createdStoragePaths.push(intentJson3.storage_path);

    await supabase.storage
      .from('papers')
      .uploadToSignedUrl(intentJson3.storage_path, intentJson3.upload_token, validPdfBuffer, {
        contentType: 'application/pdf',
      });

    const finalizeRes3 = await fetch(`${BASE_URL}/api/upload/finalize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ paper_id: test3PaperId }),
    });
    const finalizeJson3 = await finalizeRes3.json();
    console.log('  - Finalize HTTP Status:', finalizeRes3.status);
    console.log('  - Duplicate of ID:', finalizeJson3.duplicate_of);
    if (finalizeRes3.status !== 409 || finalizeJson3.duplicate_of !== test1PaperId) {
      throw new Error(`Expected 409 duplicate rejection, got ${finalizeRes3.status}`);
    }
    console.log('  ✓ Verified: Duplicate SHA-256 rejected with HTTP 409.');

    // 8. PART C — DOWNLOAD ROUTE DENIAL CONSISTENCY (SIDE-BY-SIDE COMPARISON)
    console.log('\n[8/9] PART C: Download Route Denial Consistency Verification...');

    // Case 1: Nonexistent paper ID
    const nonexistentId = crypto.randomUUID();
    const resNonexistent = await fetch(
      `${BASE_URL}/api/download?id=${nonexistentId}&institution=${testInstId}&category=regular`,
      { redirect: 'manual' }
    );
    const bodyNonexistent = await resNonexistent.json();

    // Case 2: Unpublished paper (test2PaperId is draft / unfinalized / unpublished)
    const resUnpublished = await fetch(
      `${BASE_URL}/api/download?id=${test2PaperId}&institution=${testInstId}&category=regular`,
      { redirect: 'manual' }
    );
    const bodyUnpublished = await resUnpublished.json();

    // Publish test1PaperId first so it is a valid published paper
    await supabase
      .from('papers')
      .update({ is_published: true, published_at: new Date().toISOString() })
      .eq('id', test1PaperId);

    // Case 3: Published paper requested with wrong student category ('private' when only 'regular' allowed)
    const resWrongCategory = await fetch(
      `${BASE_URL}/api/download?id=${test1PaperId}&institution=${testInstId}&category=private`,
      { redirect: 'manual' }
    );
    const bodyWrongCategory = await resWrongCategory.json();

    // Case 3b: Published paper requested with wrong institution
    const wrongInstId = crypto.randomUUID();
    const resWrongInstitution = await fetch(
      `${BASE_URL}/api/download?id=${test1PaperId}&institution=${wrongInstId}&category=regular`,
      { redirect: 'manual' }
    );
    const bodyWrongInstitution = await resWrongInstitution.json();

    console.log('\n  ================ SIDE-BY-SIDE DENIAL COMPARISON ================');
    console.log('  Scenario 1 (Nonexistent ID):');
    console.log('    HTTP Status :', resNonexistent.status);
    console.log('    Response Body:', JSON.stringify(bodyNonexistent));
    console.log('  Scenario 2 (Unpublished Paper):');
    console.log('    HTTP Status :', resUnpublished.status);
    console.log('    Response Body:', JSON.stringify(bodyUnpublished));
    console.log('  Scenario 3 (Wrong Student Category):');
    console.log('    HTTP Status :', resWrongCategory.status);
    console.log('    Response Body:', JSON.stringify(bodyWrongCategory));
    console.log('  Scenario 4 (Wrong Institution):');
    console.log('    HTTP Status :', resWrongInstitution.status);
    console.log('    Response Body:', JSON.stringify(bodyWrongInstitution));
    console.log('  =================================================================\n');

    // Assert indistinguishability
    const expectedStatus = 404;
    const expectedBody = JSON.stringify({ error: 'Paper not found or not available.' });

    if (
      resNonexistent.status !== expectedStatus ||
      JSON.stringify(bodyNonexistent) !== expectedBody ||
      resUnpublished.status !== expectedStatus ||
      JSON.stringify(bodyUnpublished) !== expectedBody ||
      resWrongCategory.status !== expectedStatus ||
      JSON.stringify(bodyWrongCategory) !== expectedBody ||
      resWrongInstitution.status !== expectedStatus ||
      JSON.stringify(bodyWrongInstitution) !== expectedBody
    ) {
      throw new Error('Denial responses are NOT identical across scenarios!');
    }
    console.log('  ✓ Verified: All denial scenarios return IDENTICAL HTTP 404 status and identical body.');

    // 9. VERIFY SUCCESSFUL DOWNLOAD FOR ELIGIBLE PUBLISHED PAPER
    console.log('\n[9/9] Verifying Valid Download for Eligible Published Paper...');
    const dlValidRes = await fetch(
      `${BASE_URL}/api/download?id=${test1PaperId}&institution=${testInstId}&category=regular`,
      { redirect: 'manual' }
    );
    console.log('  - Eligible Download HTTP Status:', dlValidRes.status);
    const dlLocation = dlValidRes.headers.get('location');
    const dlCache = dlValidRes.headers.get('cache-control');
    console.log('  - Redirect location:', dlLocation?.substring(0, 65) + '...');
    console.log('  - Cache-Control header:', dlCache);

    if (dlValidRes.status !== 302 || !dlLocation?.includes('/storage/v1/object/sign/papers/')) {
      throw new Error(`Expected 302 redirect for eligible paper, got: ${dlValidRes.status}`);
    }
    if (dlCache !== 'private, no-store, max-age=0') {
      throw new Error(`Cache-Control header mismatch: ${dlCache}`);
    }

    const fileRes = await fetch(dlLocation);
    const fileBuf = Buffer.from(await fileRes.arrayBuffer());
    if (Buffer.compare(fileBuf, expectedCleanPdf) !== 0) {
      throw new Error('Downloaded file does not match the cleaned synthetic PDF!');
    }
    console.log('  ✓ Verified: Eligible download returns 302 redirect and signed URL downloads verified payload.');

    console.log('\n====================================================');
    console.log('ALL TASK 4.1b SECURITY AUDIT & VERIFICATION TESTS PASSED!');
    console.log('====================================================\n');
  } finally {
    console.log('\n[CLEANUP] Running verified TEST_-only fixture cleanup (audit_logs & founder admin_roles preserved)...');
    try {
      await cleanupVerifiedTestFixtures(supabase, {
        institutionIds: createdInstitutionIds,
        programIds: createdProgramIds,
        schemeIds: createdSchemeIds,
        paperIds: createdPaperIds,
        userIds: createdUserIds,
        storagePaths: createdStoragePaths,
        discoverByTestPrefixes: false,
        includeEmailPrefixes: [],
      });
    } finally {
      server.kill('SIGTERM');
      console.log('[CLEANUP] Next.js server stopped.');
      await assertRealDataUnchanged(supabase, __realDataSnapshot, 'paper-upload-security-and-audit.mjs');
    }
  }
}

run().catch((err) => {
  console.error('\nTEST SUITE RUNTIME ERROR:', err);
  process.exit(1);
});
