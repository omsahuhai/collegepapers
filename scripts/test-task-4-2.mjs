import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY');
}

// Dedicated service-role client for DB fixtures setup & teardown
const serviceClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Ephemeral client factory for signing in test users
function createAuthClient() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const PORT = 3009;
const BASE_URL = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return true;
    } catch {
      // waiting
    }
    await sleep(300);
  }
  throw new Error(`Server failed to start at ${url} within ${timeoutMs}ms`);
}

// Minimal valid PDF buffer for testing
const syntheticPdf = Buffer.concat([
  Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'),
  Buffer.from('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'),
  Buffer.from('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\n'),
  Buffer.from('xref\n0 4\n0000000000 65535 f \n0000000010 00000 n \n0000000060 00000 n \n0000000117 00000 n \n'),
  Buffer.from('trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n180\n%%EOF\n'),
]);
const syntheticSha256 = crypto.createHash('sha256').update(syntheticPdf).digest('hex');

async function run() {
  console.log('====================================================');
  console.log('TASK 4.2 PUBLISH / UNPUBLISH / VISIBILITY TEST SUITE');
  console.log('Target: Local Next.js server + Dev Supabase (inwwoxirmmmhtjpdeflm)');
  console.log('====================================================\n');

  // Track created resources for guaranteed cleanup
  const createdUserIds = [];
  const createdStoragePaths = [];
  let server = null;

  try {
    // 1. Start Next.js server
    console.log('[1/10] Starting Next.js server on port', PORT, '...');
    server = spawn('./node_modules/.bin/next', ['start', '-p', String(PORT)], {
      stdio: 'pipe',
      env: { ...process.env, PORT: String(PORT) },
    });

    server.stderr.on('data', (d) => {
      console.error('[next stderr]', d.toString().trim());
    });

    await waitForServer(`${BASE_URL}/`, 30000);
    console.log('[1/10] Next.js server is up and responding at', BASE_URL);

    // 2. Fetch seed examination categories
    console.log('\n[2/10] Resolving examination categories...');
    const { data: semExamCat, error: semCatErr } = await serviceClient
      .from('examination_categories')
      .select('id, category_code')
      .eq('category_code', 'semester_exam')
      .single();
    if (semCatErr || !semExamCat) throw new Error('Could not find semester_exam category');

    const { data: intExamCat, error: intCatErr } = await serviceClient
      .from('examination_categories')
      .select('id, category_code')
      .eq('category_code', 'internal_exams')
      .single();
    if (intCatErr || !intExamCat) throw new Error('Could not find internal_exams category');
    console.log('  - semester_exam ID :', semExamCat.id);
    console.log('  - internal_exams ID:', intExamCat.id);

    // 3. Set up synthetic TEST_ academic fixtures
    console.log('\n[3/10] Inserting synthetic academic fixtures...');
    const nonce = Date.now();

    // 3a. Institutions: Inst A and Inst B
    const { data: instA, error: errInstA } = await serviceClient
      .from('institutions')
      .insert({
        name: `TEST_University_A_${nonce}`,
        code: `test-univa-${nonce}`,
        institution_type: 'university',
        is_active: true,
      })
      .select()
      .single();
    if (errInstA) throw new Error(`Failed to insert instA: ${errInstA.message}`);

    const { data: instB, error: errInstB } = await serviceClient
      .from('institutions')
      .insert({
        name: `TEST_College_B_${nonce}`,
        code: `test-univb-${nonce}`,
        institution_type: 'university',
        is_active: true,
      })
      .select()
      .single();
    if (errInstB) throw new Error(`Failed to insert instB: ${errInstB.message}`);
    console.log('  - Created institutions:', instA.code, 'and', instB.code);

    // 3b. Program, Scheme, Semester, Scheme Subject
    const { data: prog, error: errProg } = await serviceClient
      .from('academic_programs')
      .insert({
        name: `TEST_Computer_Science_${nonce}`,
        code: `test-cs-${nonce}`,
        degree_level: 'undergraduate',
        is_active: true,
      })
      .select()
      .single();
    if (errProg) throw new Error(`Failed to insert prog: ${errProg.message}`);

    const { data: scheme, error: errScheme } = await serviceClient
      .from('academic_schemes')
      .insert({
        academic_program_id: prog.id,
        authority_institution_id: instA.id,
        name: `TEST_Scheme_2026_${nonce}`,
        code: `test-sch-${nonce}`,
        effective_batch_start: 2026,
        is_active: true,
      })
      .select()
      .single();
    if (errScheme) throw new Error(`Failed to insert scheme: ${errScheme.message}`);

    const { data: sem, error: errSem } = await serviceClient
      .from('semesters')
      .insert({
        academic_scheme_id: scheme.id,
        semester_number: 1,
        name: 'Semester 1',
        display_order: 1,
      })
      .select()
      .single();
    if (errSem) throw new Error(`Failed to insert sem: ${errSem.message}`);

    const { data: subj, error: errSubj } = await serviceClient
      .from('scheme_subjects')
      .insert({
        academic_scheme_id: scheme.id,
        semester_id: sem.id,
        subject_code: `test-cs101-${nonce}`,
        subject_name: `TEST_Algorithms_${nonce}`,
        is_active: true,
      })
      .select()
      .single();
    if (errSubj) throw new Error(`Failed to insert subj: ${errSubj.message}`);

    // 3c. Course Offerings & Scheme Adoptions for Inst A
    const { data: offeringA, error: errOffA } = await serviceClient
      .from('institution_course_offerings')
      .insert({
        institution_id: instA.id,
        academic_program_id: prog.id,
        awarding_institution_id: instA.id,
        examination_authority_id: instA.id,
        code: `test-offering-a-${nonce}`,
        is_active: true,
      })
      .select()
      .single();
    if (errOffA) throw new Error(`Failed to insert offeringA: ${errOffA.message}`);

    const { data: adoptA, error: errAdoptA } = await serviceClient
      .from('offering_scheme_adoptions')
      .insert({
        institution_course_offering_id: offeringA.id,
        academic_scheme_id: scheme.id,
        batch_start: 2026,
        is_current: true,
      })
      .select()
      .single();
    if (errAdoptA) throw new Error(`Failed to insert adoptA: ${errAdoptA.message}`);

    // Course Offering for Inst B (WITHOUT adoption of this scheme yet, so by default no curriculum match)
    const { data: offeringB, error: errOffB } = await serviceClient
      .from('institution_course_offerings')
      .insert({
        institution_id: instB.id,
        academic_program_id: prog.id,
        awarding_institution_id: instB.id,
        examination_authority_id: instB.id,
        code: `test-offering-b-${nonce}`,
        is_active: true,
      })
      .select()
      .single();
    if (errOffB) throw new Error(`Failed to insert offeringB: ${errOffB.message}`);

    // 3d. Assessment Type for Inst A (Internal Exams)
    const { data: assessTypeA, error: errAssess } = await serviceClient
      .from('assessment_types')
      .insert({
        examination_category_id: intExamCat.id,
        institution_id: instA.id,
        code: `test-mid1-${nonce}`,
        name: `TEST_Midterm_1_${nonce}`,
        display_order: 1,
        is_active: true,
      })
      .select()
      .single();
    if (errAssess) throw new Error(`Failed to insert assessTypeA: ${errAssess.message}`);

    console.log('  - Academic hierarchy created successfully.');

    // 4. Create Auth accounts and admin roles
    console.log('\n[4/10] Setting up Auth accounts and admin roles...');
    async function setupTestUser(roleType, instId = null) {
      const email = `test_${roleType}_${nonce}_${Math.floor(Math.random() * 1000)}@example.com`;
      const password = 'TestUserPassword123!';
      const { data: uData, error: uErr } = await serviceClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (uErr || !uData?.user) throw new Error(`Failed to create ${roleType} user: ${uErr?.message}`);
      createdUserIds.push(uData.user.id);

      if (roleType !== 'regular') {
        const { error: rErr } = await serviceClient.from('admin_roles').insert({
          user_id: uData.user.id,
          institution_id: instId,
          role: roleType === 'super' ? 'super_admin' : 'institution_admin',
        });
        if (rErr) throw new Error(`Failed to assign role ${roleType}: ${rErr.message}`);
      }

      const client = createAuthClient();
      const { data: sData, error: sErr } = await client.auth.signInWithPassword({ email, password });
      if (sErr || !sData?.session?.access_token) {
        throw new Error(`Failed to sign in ${roleType} user: ${sErr?.message}`);
      }
      return { id: uData.user.id, token: sData.session.access_token };
    }

    const superAdmin = await setupTestUser('super');
    const adminA = await setupTestUser('inst_admin', instA.id);
    const adminB = await setupTestUser('inst_admin', instB.id);
    const regularUser = await setupTestUser('regular');

    console.log('  - Super Admin ID  :', superAdmin.id);
    console.log('  - Admin A (Inst A):', adminA.id);
    console.log('  - Admin B (Inst B):', adminB.id);
    console.log('  - Regular User ID :', regularUser.id);

    // 5. TEST: Authentication and Authorization Enforcements
    console.log('\n[5/10] Testing Authentication & Authorization Enforcements...');

    const sampleUuid = crypto.randomUUID();
    const testEndpoints = [
      { method: 'POST', url: `${BASE_URL}/api/papers/publish`, body: { paper_id: sampleUuid } },
      { method: 'POST', url: `${BASE_URL}/api/papers/unpublish`, body: { paper_id: sampleUuid } },
      { method: 'POST', url: `${BASE_URL}/api/papers/visibility`, body: { paper_id: sampleUuid, institution_id: instA.id, decision: 'include' } },
      { method: 'GET', url: `${BASE_URL}/api/papers/admin/list`, body: null },
    ];

    for (const ep of testEndpoints) {
      // 5a. Unauthenticated (no token) -> 401
      const resNoAuth = await fetch(ep.url, {
        method: ep.method,
        headers: ep.body ? { 'Content-Type': 'application/json' } : {},
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      if (resNoAuth.status !== 401) {
        throw new Error(`Expected 401 for unauthenticated ${ep.method} ${ep.url}, got ${resNoAuth.status}`);
      }

      // 5b. Forged token -> 401
      const resForged = await fetch(ep.url, {
        method: ep.method,
        headers: {
          Authorization: 'Bearer forged.invalid.jwt.token',
          ...(ep.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      if (resForged.status !== 401) {
        throw new Error(`Expected 401 for forged token ${ep.method} ${ep.url}, got ${resForged.status}`);
      }

      // 5c. Non-admin user -> 403
      const resNonAdmin = await fetch(ep.url, {
        method: ep.method,
        headers: {
          Authorization: `Bearer ${regularUser.token}`,
          ...(ep.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      if (resNonAdmin.status !== 403) {
        throw new Error(`Expected 403 for regular user ${ep.method} ${ep.url}, got ${resNonAdmin.status}`);
      }
    }
    console.log('  ✓ Verified: All 4 endpoints strictly enforce 401 for unauthenticated/forged and 403 for non-admins.');

    // 6. TEST: Incomplete Paper Publish Rejections
    console.log('\n[6/10] Testing Incomplete Paper Publish Rejections...');

    // 6a. Storage path still in incoming/
    const { data: paperIncoming, error: errInc } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: semExamCat.id,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem.id,
        scheme_subject_id: subj.id,
        examination_session: 'winter-2026',
        examination_year: 2026,
        storage_bucket: 'papers',
        storage_path: `incoming/test_temp_${nonce}.pdf`,
        original_filename: `TEST_incoming_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: false,
      })
      .select()
      .single();
    if (errInc) throw new Error(`Failed to create paperIncoming: ${errInc.message}`);

    const resInc = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: paperIncoming.id }),
    });
    const bodyInc = await resInc.json();
    console.log('  - Incoming path rejection HTTP:', resInc.status, bodyInc.error);
    if (resInc.status !== 400 || !bodyInc.error?.includes('temporary incoming storage')) {
      throw new Error(`Expected 400 rejection for incoming storage path, got ${resInc.status}: ${JSON.stringify(bodyInc)}`);
    }

    // 6b. Missing checksum_sha256
    const pathNoSha = `question-papers/test-univa/test-cs/test-sch/semester-1/test-cs101/semester-exam/winter-2026-nosha-${nonce}.pdf`;
    const { data: paperNoSha, error: errNoSha } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: semExamCat.id,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem.id,
        scheme_subject_id: subj.id,
        examination_session: 'winter-2026',
        examination_year: 2026,
        storage_bucket: 'papers',
        storage_path: pathNoSha,
        original_filename: `TEST_nosha_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: null,
        is_published: false,
      })
      .select()
      .single();
    if (errNoSha) throw new Error(`Failed to create paperNoSha: ${errNoSha.message}`);

    const resNoSha = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: paperNoSha.id }),
    });
    const bodyNoSha = await resNoSha.json();
    console.log('  - Missing SHA rejection HTTP:', resNoSha.status, bodyNoSha.error);
    if (resNoSha.status !== 400 || !bodyNoSha.error?.includes('checksum_sha256 is missing')) {
      throw new Error(`Expected 400 rejection for missing checksum, got ${resNoSha.status}: ${JSON.stringify(bodyNoSha)}`);
    }

    // 6c. Missing paper_student_categories row
    const pathNoCats = `question-papers/test-univa/test-cs/test-sch/semester-1/test-cs101/semester-exam/winter-2026-nocats-${nonce}.pdf`;
    const { data: paperNoCats, error: errNoCats } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: semExamCat.id,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem.id,
        scheme_subject_id: subj.id,
        examination_session: 'winter-2026',
        examination_year: 2026,
        storage_bucket: 'papers',
        storage_path: pathNoCats,
        original_filename: `TEST_nocats_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: false,
      })
      .select()
      .single();
    if (errNoCats) throw new Error(`Failed to create paperNoCats: ${errNoCats.message}`);

    const resNoCats = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: paperNoCats.id }),
    });
    const bodyNoCats = await resNoCats.json();
    console.log('  - Missing categories rejection HTTP:', resNoCats.status, bodyNoCats.error);
    if (resNoCats.status !== 400 || !bodyNoCats.error?.includes('at least one eligible student category must be assigned')) {
      throw new Error(`Expected 400 rejection for missing categories, got ${resNoCats.status}: ${JSON.stringify(bodyNoCats)}`);
    }

    // 6d. Non-existent paper UUID -> 404
    const resNotFound = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: crypto.randomUUID() }),
    });
    if (resNotFound.status !== 404) {
      throw new Error(`Expected 404 for non-existent paper, got ${resNotFound.status}`);
    }
    console.log('  ✓ Verified: Publish prerequisites correctly block unfinalized, unhashed, and uncategorized papers.');

    // 7. TEST: Cross-Institution Admin Scoping
    console.log('\n[7/10] Testing Cross-Institution Admin Scoping...');

    // adminB tries to publish, unpublish, or set visibility on instA's paper
    const resBPub = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminB.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: paperIncoming.id }),
    });
    if (resBPub.status !== 403) throw new Error(`Expected 403 for Admin B publish on Inst A paper, got ${resBPub.status}`);

    const resBUnpub = await fetch(`${BASE_URL}/api/papers/unpublish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminB.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: paperIncoming.id }),
    });
    if (resBUnpub.status !== 403) throw new Error(`Expected 403 for Admin B unpublish on Inst A paper, got ${resBUnpub.status}`);

    const resBVis = await fetch(`${BASE_URL}/api/papers/visibility`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminB.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: paperIncoming.id, institution_id: instB.id, decision: 'include' }),
    });
    if (resBVis.status !== 403) throw new Error(`Expected 403 for Admin B visibility on Inst A paper, got ${resBVis.status}`);

    console.log('  ✓ Verified: Admin B is strictly denied (HTTP 403) from mutating Inst A papers.');

    // 8. TEST: Happy Path Publish & Accessibility via /api/download
    console.log('\n[8/10] Testing Happy Path Publish & /api/download Integration...');

    // Upload synthetic file to storage
    const publishedPath = `question-papers/test-univa/test-cs/test-sch/semester-1/test-cs101/semester-exam/winter-2026-pub-${nonce}.pdf`;
    createdStoragePaths.push(publishedPath);
    const { error: errUpload } = await serviceClient.storage
      .from('papers')
      .upload(publishedPath, syntheticPdf, { contentType: 'application/pdf', upsert: true });
    if (errUpload) throw new Error(`Failed to upload synthetic PDF: ${errUpload.message}`);

    // Create valid draft paper
    const { data: draftPaper, error: errDraft } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: semExamCat.id,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem.id,
        scheme_subject_id: subj.id,
        examination_session: 'winter-2026',
        examination_year: 2026,
        storage_bucket: 'papers',
        storage_path: publishedPath,
        original_filename: `TEST_valid_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: false,
      })
      .select()
      .single();
    if (errDraft) throw new Error(`Failed to create draftPaper: ${errDraft.message}`);

    // Add eligible student category
    const { error: errCatInsert } = await serviceClient.from('paper_student_categories').insert({
      paper_id: draftPaper.id,
      student_category: 'regular',
    });
    if (errCatInsert) throw new Error(`Failed to insert student category: ${errCatInsert.message}`);

    // Verify /api/download returns 404 BEFORE publish
    const dlBeforeRes = await fetch(
      `${BASE_URL}/api/download?id=${draftPaper.id}&institution=${instA.id}&category=regular`,
      { redirect: 'manual' }
    );
    console.log('  - Download status BEFORE publish:', dlBeforeRes.status);
    if (dlBeforeRes.status !== 404) {
      throw new Error(`Expected 404 from /api/download before publish, got ${dlBeforeRes.status}`);
    }

    // Call POST /api/papers/publish
    const pubRes = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: draftPaper.id }),
    });
    const pubBody = await pubRes.json();
    console.log('  - Publish HTTP status:', pubRes.status);
    console.log('  - Publish response   :', JSON.stringify(pubBody));
    if (pubRes.status !== 200 || !pubBody.success || !pubBody.paper?.is_published || !pubBody.paper?.published_at) {
      throw new Error(`Publish failed or did not return expected structure: ${JSON.stringify(pubBody)}`);
    }

    // Verify DB state
    const { data: dbPaperAfterPub } = await serviceClient
      .from('papers')
      .select('is_published, published_at')
      .eq('id', draftPaper.id)
      .single();
    if (!dbPaperAfterPub?.is_published || !dbPaperAfterPub?.published_at) {
      throw new Error('Database record was not updated with is_published=true');
    }

    // Verify duplicate publish returns 400
    const dupPubRes = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: draftPaper.id }),
    });
    if (dupPubRes.status !== 400) {
      throw new Error(`Expected 400 for duplicate publish, got ${dupPubRes.status}`);
    }

    // Verify /api/download returns 302 AFTER publish and redirects to signed URL
    const dlAfterRes = await fetch(
      `${BASE_URL}/api/download?id=${draftPaper.id}&institution=${instA.id}&category=regular`,
      { redirect: 'manual' }
    );
    console.log('  - Download status AFTER publish:', dlAfterRes.status);
    const redirectUrl = dlAfterRes.headers.get('location');
    if (dlAfterRes.status !== 302 || !redirectUrl?.includes('/storage/v1/object/sign/papers/')) {
      throw new Error(`Expected 302 redirect to signed URL after publish, got ${dlAfterRes.status} loc: ${redirectUrl}`);
    }

    // Fetch redirected file and assert byte-exact match
    const fileFetch = await fetch(redirectUrl);
    const fileBuf = Buffer.from(await fileFetch.arrayBuffer());
    if (Buffer.compare(fileBuf, syntheticPdf) !== 0) {
      throw new Error('Downloaded file does not match synthetic PDF!');
    }
    console.log('  ✓ Verified: Happy path publish transitions is_published=true, sets published_at, and enables verified 302 download.');

    // 9. TEST: Unpublish Workflow
    console.log('\n[9/10] Testing Unpublish Workflow & /api/download Inaccessibility...');

    const unpubRes = await fetch(`${BASE_URL}/api/papers/unpublish`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: draftPaper.id }),
    });
    const unpubBody = await unpubRes.json();
    console.log('  - Unpublish HTTP status:', unpubRes.status);
    console.log('  - Unpublish response   :', JSON.stringify(unpubBody));
    if (unpubRes.status !== 200 || !unpubBody.success || unpubBody.paper?.is_published !== false || unpubBody.paper?.published_at !== null) {
      throw new Error(`Unpublish failed or did not return expected structure: ${JSON.stringify(unpubBody)}`);
    }

    // Verify DB state
    const { data: dbPaperAfterUnpub } = await serviceClient
      .from('papers')
      .select('is_published, published_at')
      .eq('id', draftPaper.id)
      .single();
    if (dbPaperAfterUnpub?.is_published !== false || dbPaperAfterUnpub?.published_at !== null) {
      throw new Error('Database record was not updated with is_published=false and published_at=null');
    }

    // Duplicate unpublish returns 400
    const dupUnpubRes = await fetch(`${BASE_URL}/api/papers/unpublish`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: draftPaper.id }),
    });
    if (dupUnpubRes.status !== 400) {
      throw new Error(`Expected 400 for duplicate unpublish, got ${dupUnpubRes.status}`);
    }

    // Verify /api/download returns 404 again
    const dlAfterUnpubRes = await fetch(
      `${BASE_URL}/api/download?id=${draftPaper.id}&institution=${instA.id}&category=regular`,
      { redirect: 'manual' }
    );
    console.log('  - Download status AFTER unpublish:', dlAfterUnpubRes.status);
    if (dlAfterUnpubRes.status !== 404) {
      throw new Error(`Expected 404 from /api/download after unpublish, got ${dlAfterUnpubRes.status}`);
    }

    // Confirm file in storage still exists
    const { data: fileCheck } = await serviceClient.storage.from('papers').list(
      publishedPath.substring(0, publishedPath.lastIndexOf('/')),
      { search: publishedPath.substring(publishedPath.lastIndexOf('/') + 1) }
    );
    if (!fileCheck || fileCheck.length === 0) {
      throw new Error('File in storage was unexpectedly deleted during unpublish!');
    }
    console.log('  ✓ Verified: Unpublish transitions is_published=false, nulls published_at, restores 404 download, and keeps file intact.');

    // 10. TEST: Visibility Overrides, D1a Trigger Enforcement, and Admin List
    console.log('\n[10/10] Testing Visibility Overrides, D1a Guard & Admin List...');

    // 10a. D1a Guard Test: Internal exam paper visibility override for Inst B
    const internalPath = `question-papers/test-univa/test-cs/test-sch/semester-1/test-cs101/internal-exams/winter-2026/test-mid1-${nonce}.pdf`;
    createdStoragePaths.push(internalPath);
    await serviceClient.storage
      .from('papers')
      .upload(internalPath, syntheticPdf, { contentType: 'application/pdf', upsert: true });

    const { data: internalPaper, error: errIntPaper } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: intExamCat.id,
        assessment_type_id: assessTypeA.id,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem.id,
        scheme_subject_id: subj.id,
        examination_session: 'winter-2026',
        examination_year: 2026,
        storage_bucket: 'papers',
        storage_path: internalPath,
        original_filename: `TEST_internal_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: true, // Mark published for visibility tests
        published_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (errIntPaper) throw new Error(`Failed to create internalPaper: ${errIntPaper.message}`);

    await serviceClient.from('paper_student_categories').insert({
      paper_id: internalPaper.id,
      student_category: 'regular',
    });

    // Attempt D1a violation: Expose internal exam of Inst A to Inst B
    const resD1a = await fetch(`${BASE_URL}/api/papers/visibility`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        paper_id: internalPaper.id,
        institution_id: instB.id,
        decision: 'include',
        reason: 'Attempting to leak internal exam to College B',
      }),
    });
    const bodyD1a = await resD1a.json();
    console.log('  - D1a Guard Response HTTP:', resD1a.status);
    console.log('  - D1a Guard Error Message :', bodyD1a.error);
    if (resD1a.status !== 400 || !bodyD1a.error?.includes('D1a Invariant Violation')) {
      throw new Error(`Expected clean HTTP 400 with D1a Invariant Violation, got ${resD1a.status}: ${JSON.stringify(bodyD1a)}`);
    }
    console.log('  ✓ Verified: D1a invariant trigger caught and cleanly returned as HTTP 400.');

    // 10b. Valid Visibility Override: Re-publish draftPaper (semester exam) and include for Inst B
    await serviceClient
      .from('papers')
      .update({ is_published: true, published_at: new Date().toISOString() })
      .eq('id', draftPaper.id);

    // Prior to override: Inst B download returns 404 (no scheme adoption)
    const dlBBefore = await fetch(
      `${BASE_URL}/api/download?id=${draftPaper.id}&institution=${instB.id}&category=regular`,
      { redirect: 'manual' }
    );
    if (dlBBefore.status !== 404) {
      throw new Error(`Expected 404 for Inst B before visibility override, got ${dlBBefore.status}`);
    }

    // Set visibility override for Inst B -> include
    const resVisInclude = await fetch(`${BASE_URL}/api/papers/visibility`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        paper_id: draftPaper.id,
        institution_id: instB.id,
        decision: 'include',
        reason: 'TEST_ valid cross-institution sharing for semester exam',
      }),
    });
    const bodyVisInclude = await resVisInclude.json();
    console.log('  - Visibility Include HTTP:', resVisInclude.status);
    if (resVisInclude.status !== 200 || !bodyVisInclude.success || bodyVisInclude.visibility?.decision !== 'include') {
      throw new Error(`Expected 200 for valid visibility override, got ${resVisInclude.status}: ${JSON.stringify(bodyVisInclude)}`);
    }

    // Now Inst B download returns 302!
    const dlBAfter = await fetch(
      `${BASE_URL}/api/download?id=${draftPaper.id}&institution=${instB.id}&category=regular`,
      { redirect: 'manual' }
    );
    console.log('  - Download status for Inst B AFTER override:', dlBAfter.status);
    if (dlBAfter.status !== 302) {
      throw new Error(`Expected 302 for Inst B after manual include override, got ${dlBAfter.status}`);
    }

    // Set visibility override for Inst A -> exclude (veto!)
    const resVisExclude = await fetch(`${BASE_URL}/api/papers/visibility`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        paper_id: draftPaper.id,
        institution_id: instA.id,
        decision: 'exclude',
        reason: 'TEST_ explicit veto',
      }),
    });
    if (resVisExclude.status !== 200) {
      throw new Error(`Expected 200 for exclude override, got ${resVisExclude.status}`);
    }

    // Now Inst A download returns 404 because of manual exclusion veto!
    const dlAAfterExclude = await fetch(
      `${BASE_URL}/api/download?id=${draftPaper.id}&institution=${instA.id}&category=regular`,
      { redirect: 'manual' }
    );
    console.log('  - Download status for Inst A AFTER exclude veto:', dlAAfterExclude.status);
    if (dlAAfterExclude.status !== 404) {
      throw new Error(`Expected 404 for Inst A after manual exclude veto, got ${dlAAfterExclude.status}`);
    }
    console.log('  ✓ Verified: Manual include & exclude overrides work end-to-end with /api/download.');

    // 10c. Admin List API (/api/papers/admin/list)
    // Create Paper for Inst B
    const bPaperPath = `question-papers/test-univb/test-cs/test-sch/semester-1/test-cs101/semester-exam/winter-2026-b-${nonce}.pdf`;
    createdStoragePaths.push(bPaperPath);
    await serviceClient.storage
      .from('papers')
      .upload(bPaperPath, syntheticPdf, { contentType: 'application/pdf', upsert: true });

    const { data: paperB } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instB.id,
        examination_category_id: semExamCat.id,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem.id,
        scheme_subject_id: subj.id,
        examination_session: 'winter-2026',
        examination_year: 2026,
        storage_bucket: 'papers',
        storage_path: bPaperPath,
        original_filename: `TEST_paperB_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: true,
        published_at: new Date().toISOString(),
      })
      .select()
      .single();

    // Query list as Admin A (scoped to Inst A)
    const listResA = await fetch(`${BASE_URL}/api/papers/admin/list`, {
      headers: { Authorization: `Bearer ${adminA.token}` },
    });
    const listBodyA = await listResA.json();
    console.log('  - Admin A list total count:', listBodyA.total);
    if (listResA.status !== 200 || !listBodyA.success) {
      throw new Error(`Admin A list query failed: ${JSON.stringify(listBodyA)}`);
    }
    const instAIds = listBodyA.papers.map((p) => p.conducting_institution_id);
    if (instAIds.some((id) => id !== instA.id)) {
      throw new Error('Admin A received papers outside Inst A scope!');
    }

    // Query list with filter ?is_published=false as Admin A
    const listUnpubA = await fetch(`${BASE_URL}/api/papers/admin/list?is_published=false`, {
      headers: { Authorization: `Bearer ${adminA.token}` },
    });
    const bodyUnpubA = await listUnpubA.json();
    if (bodyUnpubA.papers.some((p) => p.is_published !== false)) {
      throw new Error('Filter is_published=false returned published papers!');
    }

    // Query list with filter ?examination_category=internal_exams as Admin A
    const listIntA = await fetch(`${BASE_URL}/api/papers/admin/list?examination_category=internal_exams`, {
      headers: { Authorization: `Bearer ${adminA.token}` },
    });
    const bodyIntA = await listIntA.json();
    if (bodyIntA.papers.some((p) => p.examination_category?.category_code !== 'internal_exams')) {
      throw new Error('Filter examination_category returned non-matching papers!');
    }

    // Query list as Super Admin (unscoped)
    const listResSuper = await fetch(`${BASE_URL}/api/papers/admin/list`, {
      headers: { Authorization: `Bearer ${superAdmin.token}` },
    });
    const listBodySuper = await listResSuper.json();
    console.log('  - Super Admin list total count:', listBodySuper.total);
    const superConductingInsts = new Set(listBodySuper.papers.map((p) => p.conducting_institution_id));
    if (!superConductingInsts.has(instA.id) || !superConductingInsts.has(instB.id)) {
      throw new Error('Super Admin did not see papers across both institutions!');
    }

    console.log('  ✓ Verified: Admin list enforces institutional scoping, supports super_admin, and filters correctly.');

    console.log('\n====================================================');
    console.log('ALL TASK 4.2 VERIFICATION TESTS COMPLETED SUCCESSFULLY!');
    console.log('====================================================\n');
  } finally {
    console.log('\n[TEARDOWN] Starting test fixture and storage cleanup...');

    // 1. Storage cleanup
    try {
      if (createdStoragePaths.length > 0) {
        console.log('  - Removing', createdStoragePaths.length, 'storage files...');
        await serviceClient.storage.from('papers').remove(createdStoragePaths);
      }
    } catch (e) {
      console.warn('Storage cleanup notice:', e.message);
    }

    // 2. Database cleanup in reverse FK dependency order
    try {
      console.log('  - Deleting database test fixtures...');
      await serviceClient.from('paper_institution_visibility').delete().neq('paper_id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('paper_student_categories').delete().like('student_category', '%');
      await serviceClient.from('papers').delete().like('original_filename', 'TEST_%');
      await serviceClient.from('assessment_types').delete().like('name', 'TEST_%');
      await serviceClient.from('offering_scheme_adoptions').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('institution_course_offerings').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('scheme_subjects').delete().like('subject_name', 'TEST_%');
      await serviceClient.from('semesters').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('academic_schemes').delete().like('name', 'TEST_%');
      await serviceClient.from('academic_programs').delete().like('name', 'TEST_%');
      await serviceClient.from('admin_roles').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('institutions').delete().like('name', 'TEST_%');
    } catch (e) {
      console.warn('Database cleanup notice:', e.message);
    }

    // 3. Auth users cleanup
    try {
      console.log('  - Deleting', createdUserIds.length, 'test auth users...');
      for (const uid of createdUserIds) {
        await serviceClient.auth.admin.deleteUser(uid);
      }
    } catch (e) {
      console.warn('Auth user cleanup notice:', e.message);
    }

    // 4. Kill server
    if (server) {
      server.kill('SIGTERM');
      console.log('  - Next.js server terminated.');
    }
  }
}

run().catch((err) => {
  console.error('\nTEST SUITE FAILED WITH ERROR:', err);
  process.exit(1);
});
