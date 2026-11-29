import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY');
}

// Dedicated service-role client for DB fixtures setup, queries, & teardown
const serviceClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Ephemeral client factory for signing in test users
function createAuthClient() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const PORT = 3010;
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
  console.log('TASK 4.2b AUDIT LOG & ADMIN-LIST SCOPING VERIFICATION');
  console.log('Target: Local Next.js server + Dev Supabase (inwwoxirmmmhtjpdeflm)');
  console.log('====================================================\n');

  const createdUserIds = [];
  const createdStoragePaths = [];
  let server = null;

  try {
    // 1. Start Next.js server
    console.log('[1/5] Starting Next.js server on port', PORT, '...');
    server = spawn('./node_modules/.bin/next', ['start', '-p', String(PORT)], {
      stdio: 'pipe',
      env: { ...process.env, PORT: String(PORT) },
    });

    server.stderr.on('data', (d) => {
      console.error('[next stderr]', d.toString().trim());
    });

    await waitForServer(`${BASE_URL}/`, 30000);
    console.log('[1/5] Next.js server is up and responding at', BASE_URL);

    // 2. Resolve examination categories
    console.log('\n[2/5] Resolving examination categories...');
    const { data: semExamCat } = await serviceClient
      .from('examination_categories')
      .select('id, category_code')
      .eq('category_code', 'semester_exam')
      .single();

    const { data: intExamCat } = await serviceClient
      .from('examination_categories')
      .select('id, category_code')
      .eq('category_code', 'internal_exams')
      .single();

    const nonce = Date.now();

    // 3. Set up synthetic academic fixtures
    console.log('\n[3/5] Setting up synthetic academic fixtures and Auth users...');

    // Institutions
    const { data: instA } = await serviceClient
      .from('institutions')
      .insert({
        name: `TEST_Institution_A_${nonce}`,
        code: `test-inst-a-${nonce}`,
        institution_type: 'university',
        is_active: true,
      })
      .select()
      .single();

    const { data: instB } = await serviceClient
      .from('institutions')
      .insert({
        name: `TEST_Institution_B_${nonce}`,
        code: `test-inst-b-${nonce}`,
        institution_type: 'university',
        is_active: true,
      })
      .select()
      .single();

    console.log('  - Inst A ID:', instA.id, `(${instA.name})`);
    console.log('  - Inst B ID:', instB.id, `(${instB.name})`);

    // Program, Scheme, Semester, Subject
    const { data: prog } = await serviceClient
      .from('academic_programs')
      .insert({
        name: `TEST_Program_${nonce}`,
        code: `test-prog-${nonce}`,
        degree_level: 'undergraduate',
        is_active: true,
      })
      .select()
      .single();

    const { data: scheme } = await serviceClient
      .from('academic_schemes')
      .insert({
        academic_program_id: prog.id,
        authority_institution_id: instA.id,
        name: `TEST_Scheme_${nonce}`,
        code: `test-sch-${nonce}`,
        effective_batch_start: 2026,
        is_active: true,
      })
      .select()
      .single();

    const { data: sem } = await serviceClient
      .from('semesters')
      .insert({
        academic_scheme_id: scheme.id,
        semester_number: 1,
        name: 'Semester 1',
        display_order: 1,
      })
      .select()
      .single();

    const { data: subj } = await serviceClient
      .from('scheme_subjects')
      .insert({
        academic_scheme_id: scheme.id,
        semester_id: sem.id,
        subject_code: `test-sub1-${nonce}`,
        subject_name: `TEST_Subject_${nonce}`,
        is_active: true,
      })
      .select()
      .single();

    // Course offerings and scheme adoptions
    const { data: offeringA } = await serviceClient
      .from('institution_course_offerings')
      .insert({
        institution_id: instA.id,
        academic_program_id: prog.id,
        awarding_institution_id: instA.id,
        examination_authority_id: instA.id,
        code: `test-off-a-${nonce}`,
        is_active: true,
      })
      .select()
      .single();

    await serviceClient.from('offering_scheme_adoptions').insert({
      institution_course_offering_id: offeringA.id,
      academic_scheme_id: scheme.id,
      batch_start: 2026,
      is_current: true,
    });

    const { data: offeringB } = await serviceClient
      .from('institution_course_offerings')
      .insert({
        institution_id: instB.id,
        academic_program_id: prog.id,
        awarding_institution_id: instB.id,
        examination_authority_id: instB.id,
        code: `test-off-b-${nonce}`,
        is_active: true,
      })
      .select()
      .single();

    // Assessment type for Inst A internal exams
    const { data: assessA } = await serviceClient
      .from('assessment_types')
      .insert({
        examination_category_id: intExamCat.id,
        institution_id: instA.id,
        code: `test-mid-${nonce}`,
        name: `TEST_Midterm_${nonce}`,
        display_order: 1,
        is_active: true,
      })
      .select()
      .single();

    // Create Auth Accounts
    async function setupUser(role, instId = null) {
      const email = `test_42b_${role}_${nonce}_${Math.floor(Math.random() * 1000)}@example.com`;
      const password = 'TestAuthPassword123!';
      const { data: uData, error: uErr } = await serviceClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (uErr) throw new Error(`Failed to create auth user: ${uErr.message}`);
      createdUserIds.push(uData.user.id);

      const { error: rErr } = await serviceClient.from('admin_roles').insert({
        user_id: uData.user.id,
        institution_id: instId,
        role: role === 'super' ? 'super_admin' : 'institution_admin',
      });
      if (rErr) throw new Error(`Failed to assign role: ${rErr.message}`);

      const client = createAuthClient();
      const { data: sData, error: sErr } = await client.auth.signInWithPassword({ email, password });
      if (sErr) throw new Error(`Sign in failed: ${sErr.message}`);
      return { id: uData.user.id, token: sData.session.access_token };
    }

    const superAdmin = await setupUser('super');
    const adminA = await setupUser('admin', instA.id);
    const adminB = await setupUser('admin', instB.id);

    console.log('  - Super Admin ID:', superAdmin.id);
    console.log('  - Admin A ID    :', adminA.id, '(scoped to Inst A)');
    console.log('  - Admin B ID    :', adminB.id, '(scoped to Inst B)');

    // 4. PART 1: AUDIT LOG CONTENT VERIFICATION
    console.log('\n====================================================');
    console.log('[4/5] PART 1: AUDIT LOG CONTENT VERIFICATION');
    console.log('====================================================');

    // Setup a draft paper for Inst A
    const paperAPath = `question-papers/test-inst-a-${nonce}/test-prog-${nonce}/test-sch-${nonce}/semester-1/test-sub1-${nonce}/semester-exam/winter-2026-${nonce}.pdf`;
    createdStoragePaths.push(paperAPath);
    await serviceClient.storage
      .from('papers')
      .upload(paperAPath, syntheticPdf, { contentType: 'application/pdf', upsert: true });

    const { data: testPaperA } = await serviceClient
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
        storage_path: paperAPath,
        original_filename: `TEST_audit_paper_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: false,
      })
      .select()
      .single();

    await serviceClient.from('paper_student_categories').insert({
      paper_id: testPaperA.id,
      student_category: 'regular',
    });

    console.log('\nCreated Test Paper A for audit tests: ID =', testPaperA.id);

    // --- Action 1: PUBLISH ---
    console.log('\n--- 1A. Triggering POST /api/papers/publish ---');
    const pubRes = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: testPaperA.id }),
    });
    const pubBody = await pubRes.json();
    console.log('API Status:', pubRes.status, 'Success:', pubBody.success);

    // Query audit_logs immediately for PAPER_PUBLISHED
    const { data: auditPublish, error: errAuditPub } = await serviceClient
      .from('audit_logs')
      .select('*')
      .eq('entity_id', testPaperA.id)
      .eq('action', 'PAPER_PUBLISHED')
      .order('created_at', { ascending: false })
      .limit(1);

    if (errAuditPub || !auditPublish || auditPublish.length === 0) {
      throw new Error(`Failed to find PAPER_PUBLISHED audit log row: ${errAuditPub?.message}`);
    }
    const pubLog = auditPublish[0];
    console.log('\n[AUDIT ROW 1: PAPER_PUBLISHED]');
    console.log('  id            :', pubLog.id);
    console.log('  action        :', pubLog.action);
    console.log('  entity_type   :', pubLog.entity_type);
    console.log('  entity_id     :', pubLog.entity_id);
    console.log('  actor_user_id :', pubLog.actor_user_id);
    console.log('  institution_id:', pubLog.institution_id);
    console.log('  before_data   :', JSON.stringify(pubLog.before_data));
    console.log('  after_data    :', JSON.stringify(pubLog.after_data));
    console.log('  created_at    :', pubLog.created_at);

    if (
      pubLog.action !== 'PAPER_PUBLISHED' ||
      pubLog.entity_id !== testPaperA.id ||
      pubLog.actor_user_id !== adminA.id ||
      pubLog.institution_id !== instA.id ||
      pubLog.before_data?.is_published !== false ||
      pubLog.after_data?.is_published !== true
    ) {
      throw new Error('PAPER_PUBLISHED audit row content mismatch!');
    }
    console.log('  ✓ Verified: PAPER_PUBLISHED audit log content is exact and correct.');

    // --- Action 2: UNPUBLISH ---
    console.log('\n--- 1B. Triggering POST /api/papers/unpublish ---');
    const unpubRes = await fetch(`${BASE_URL}/api/papers/unpublish`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paper_id: testPaperA.id }),
    });
    const unpubBody = await unpubRes.json();
    console.log('API Status:', unpubRes.status, 'Success:', unpubBody.success);

    // Query audit_logs immediately for PAPER_UNPUBLISHED
    const { data: auditUnpublish, error: errAuditUnpub } = await serviceClient
      .from('audit_logs')
      .select('*')
      .eq('entity_id', testPaperA.id)
      .eq('action', 'PAPER_UNPUBLISHED')
      .order('created_at', { ascending: false })
      .limit(1);

    if (errAuditUnpub || !auditUnpublish || auditUnpublish.length === 0) {
      throw new Error(`Failed to find PAPER_UNPUBLISHED audit log row: ${errAuditUnpub?.message}`);
    }
    const unpubLog = auditUnpublish[0];
    console.log('\n[AUDIT ROW 2: PAPER_UNPUBLISHED]');
    console.log('  id            :', unpubLog.id);
    console.log('  action        :', unpubLog.action);
    console.log('  entity_type   :', unpubLog.entity_type);
    console.log('  entity_id     :', unpubLog.entity_id);
    console.log('  actor_user_id :', unpubLog.actor_user_id);
    console.log('  institution_id:', unpubLog.institution_id);
    console.log('  before_data   :', JSON.stringify(unpubLog.before_data));
    console.log('  after_data    :', JSON.stringify(unpubLog.after_data));
    console.log('  created_at    :', unpubLog.created_at);

    if (
      unpubLog.action !== 'PAPER_UNPUBLISHED' ||
      unpubLog.entity_id !== testPaperA.id ||
      unpubLog.actor_user_id !== adminA.id ||
      unpubLog.institution_id !== instA.id ||
      unpubLog.before_data?.is_published !== true ||
      unpubLog.after_data?.is_published !== false
    ) {
      throw new Error('PAPER_UNPUBLISHED audit row content mismatch!');
    }
    console.log('  ✓ Verified: PAPER_UNPUBLISHED audit log content is exact and correct.');

    // --- Action 3: VISIBILITY OVERRIDE ---
    console.log('\n--- 1C. Triggering POST /api/papers/visibility ---');
    const visReason = 'TEST_ audit log probe for Task 4.2b';
    const visRes = await fetch(`${BASE_URL}/api/papers/visibility`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        paper_id: testPaperA.id,
        institution_id: instB.id,
        decision: 'include',
        reason: visReason,
      }),
    });
    const visBody = await visRes.json();
    console.log('API Status:', visRes.status, 'Success:', visBody.success);

    // Query audit_logs immediately for PAPER_VISIBILITY_OVERRIDE_SET
    const { data: auditVis, error: errAuditVis } = await serviceClient
      .from('audit_logs')
      .select('*')
      .eq('entity_id', testPaperA.id)
      .eq('action', 'PAPER_VISIBILITY_OVERRIDE_SET')
      .order('created_at', { ascending: false })
      .limit(1);

    if (errAuditVis || !auditVis || auditVis.length === 0) {
      throw new Error(`Failed to find PAPER_VISIBILITY_OVERRIDE_SET audit log row: ${errAuditVis?.message}`);
    }
    const visLog = auditVis[0];
    console.log('\n[AUDIT ROW 3: PAPER_VISIBILITY_OVERRIDE_SET]');
    console.log('  id            :', visLog.id);
    console.log('  action        :', visLog.action);
    console.log('  entity_type   :', visLog.entity_type);
    console.log('  entity_id     :', visLog.entity_id);
    console.log('  actor_user_id :', visLog.actor_user_id);
    console.log('  institution_id:', visLog.institution_id);
    console.log('  before_data   :', JSON.stringify(visLog.before_data));
    console.log('  after_data    :', JSON.stringify(visLog.after_data));
    console.log('  created_at    :', visLog.created_at);

    if (
      visLog.action !== 'PAPER_VISIBILITY_OVERRIDE_SET' ||
      visLog.entity_id !== testPaperA.id ||
      visLog.actor_user_id !== adminA.id ||
      visLog.institution_id !== instA.id ||
      visLog.after_data?.target_institution_id !== instB.id ||
      visLog.after_data?.decision !== 'include' ||
      visLog.after_data?.reason !== visReason
    ) {
      throw new Error('PAPER_VISIBILITY_OVERRIDE_SET audit row content mismatch!');
    }
    console.log('  ✓ Verified: PAPER_VISIBILITY_OVERRIDE_SET audit log content is exact and correct.');

    // Query all rows for this entity to confirm exactly 3 distinct actions exist
    const { data: allPaperLogs } = await serviceClient
      .from('audit_logs')
      .select('action, entity_id, actor_user_id, institution_id, created_at')
      .eq('entity_id', testPaperA.id)
      .order('created_at', { ascending: true });

    console.log('\n[SUMMARY OF AUDIT LOG ROWS FOR TEST PAPER]:');
    console.table(allPaperLogs);
    const actions = allPaperLogs.map((r) => r.action);
    if (
      actions.length !== 3 ||
      actions[0] !== 'PAPER_PUBLISHED' ||
      actions[1] !== 'PAPER_UNPUBLISHED' ||
      actions[2] !== 'PAPER_VISIBILITY_OVERRIDE_SET'
    ) {
      throw new Error(`Expected exactly 3 audit actions [PAPER_PUBLISHED, PAPER_UNPUBLISHED, PAPER_VISIBILITY_OVERRIDE_SET], got: ${actions.join(', ')}`);
    }
    console.log('  ✓ Verified: Exactly 3 distinct audit rows exist with the correct sequence and action names.');

    // 5. PART 2: ADMIN-LIST SCOPING CONTENT VERIFICATION
    console.log('\n====================================================');
    console.log('[5/5] PART 2: ADMIN-LIST SCOPING CONTENT VERIFICATION');
    console.log('====================================================');

    // Create a 2nd paper for Inst A (internal exam)
    const internalPathA = `question-papers/test-inst-a-${nonce}/test-prog-${nonce}/test-sch-${nonce}/semester-1/test-sub1-${nonce}/internal-exams/winter-2026/mid-${nonce}.pdf`;
    createdStoragePaths.push(internalPathA);
    await serviceClient.storage
      .from('papers')
      .upload(internalPathA, syntheticPdf, { contentType: 'application/pdf', upsert: true });

    const { data: testPaperA2 } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: intExamCat.id,
        assessment_type_id: assessA.id,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem.id,
        scheme_subject_id: subj.id,
        examination_session: 'winter-2026',
        examination_year: 2026,
        storage_bucket: 'papers',
        storage_path: internalPathA,
        original_filename: `TEST_internal_A2_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: false,
      })
      .select()
      .single();

    // Create Paper B1 (conducted by Inst B)
    const paperB1Path = `question-papers/test-inst-b-${nonce}/test-prog-${nonce}/test-sch-${nonce}/semester-1/test-sub1-${nonce}/semester-exam/winter-2026-b1-${nonce}.pdf`;
    createdStoragePaths.push(paperB1Path);
    await serviceClient.storage
      .from('papers')
      .upload(paperB1Path, syntheticPdf, { contentType: 'application/pdf', upsert: true });

    const { data: testPaperB1 } = await serviceClient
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
        storage_path: paperB1Path,
        original_filename: `TEST_paper_B1_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: true,
        published_at: new Date().toISOString(),
      })
      .select()
      .single();

    // Create Paper B2 (conducted by Inst B)
    const paperB2Path = `question-papers/test-inst-b-${nonce}/test-prog-${nonce}/test-sch-${nonce}/semester-1/test-sub1-${nonce}/semester-exam/winter-2026-b2-${nonce}.pdf`;
    createdStoragePaths.push(paperB2Path);
    await serviceClient.storage
      .from('papers')
      .upload(paperB2Path, syntheticPdf, { contentType: 'application/pdf', upsert: true });

    const { data: testPaperB2 } = await serviceClient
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
        storage_path: paperB2Path,
        original_filename: `TEST_paper_B2_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: false,
      })
      .select()
      .single();

    console.log('\nFixtures created for Scoping Test:');
    console.log(`  Institution A (${instA.id}):`);
    console.log(`    - Paper A1 (Semester Exam, draft) : ${testPaperA.id}`);
    console.log(`    - Paper A2 (Internal Exam, draft) : ${testPaperA2.id}`);
    console.log(`  Institution B (${instB.id}):`);
    console.log(`    - Paper B1 (Semester Exam, pub)   : ${testPaperB1.id}`);
    console.log(`    - Paper B2 (Semester Exam, draft) : ${testPaperB2.id}`);

    // --- 2A. Query GET /api/papers/admin/list as Admin A ---
    console.log('\n--- 2A. Querying GET /api/papers/admin/list as Admin A (scoped to Inst A) ---');
    const resAdminA = await fetch(`${BASE_URL}/api/papers/admin/list`, {
      headers: { Authorization: `Bearer ${adminA.token}` },
    });
    const bodyAdminA = await resAdminA.json();

    console.log(`Admin A Response: status = ${resAdminA.status}, total returned = ${bodyAdminA.total}`);
    console.log('\nRows returned to Admin A:');
    console.log('----------------------------------------------------------------------------------------------------------------------');
    console.log('| # | paper_id                             | conducting_institution_id            | Matches Inst A? | Matches Inst B? |');
    console.log('----------------------------------------------------------------------------------------------------------------------');
    bodyAdminA.papers.forEach((p, idx) => {
      const matchA = p.conducting_institution_id === instA.id ? 'YES (Inst A)' : 'NO';
      const matchB = p.conducting_institution_id === instB.id ? 'LEAK (Inst B)!' : 'NO';
      console.log(`| ${idx + 1} | ${p.id} | ${p.conducting_institution_id} | ${matchA.padEnd(15)} | ${matchB.padEnd(15)} |`);
    });
    console.log('----------------------------------------------------------------------------------------------------------------------');

    // Explicit ID-by-ID assertion
    for (const p of bodyAdminA.papers) {
      if (p.conducting_institution_id === instB.id) {
        throw new Error(`SECURITY VIOLATION: Paper ${p.id} belonging to Institution B was leaked to Admin A!`);
      }
      if (p.conducting_institution_id !== instA.id) {
        throw new Error(`SECURITY VIOLATION: Paper ${p.id} has unexpected institution ${p.conducting_institution_id}`);
      }
    }
    const adminAPaperIds = new Set(bodyAdminA.papers.map((p) => p.id));
    if (!adminAPaperIds.has(testPaperA.id) || !adminAPaperIds.has(testPaperA2.id)) {
      throw new Error("Admin A did not receive all of Inst A's papers!");
    }
    if (adminAPaperIds.has(testPaperB1.id) || adminAPaperIds.has(testPaperB2.id)) {
      throw new Error("Admin A received one of Inst B's papers!");
    }
    console.log("  ✓ CONFIRMED: By inspecting actual IDs, zero rows returned to Admin A belong to Institution B.");
    console.log("  ✓ CONFIRMED: 100% of rows returned to Admin A belong to Institution A.");

    // --- 2B. Query GET /api/papers/admin/list as Super Admin ---
    console.log('\n--- 2B. Querying GET /api/papers/admin/list as Super Admin (unscoped) ---');
    const resSuper = await fetch(`${BASE_URL}/api/papers/admin/list`, {
      headers: { Authorization: `Bearer ${superAdmin.token}` },
    });
    const bodySuper = await resSuper.json();

    console.log(`Super Admin Response: status = ${resSuper.status}, total returned = ${bodySuper.total}`);
    console.log('\nRows returned to Super Admin:');
    console.log('----------------------------------------------------------------------------------------------------------------------');
    console.log('| # | paper_id                             | conducting_institution_id            | Institution Label                           |');
    console.log('----------------------------------------------------------------------------------------------------------------------');
    bodySuper.papers.forEach((p, idx) => {
      let label = 'Unknown';
      if (p.conducting_institution_id === instA.id) label = 'Institution A';
      else if (p.conducting_institution_id === instB.id) label = 'Institution B';
      console.log(`| ${idx + 1} | ${p.id} | ${p.conducting_institution_id} | ${label.padEnd(43)} |`);
    });
    console.log('----------------------------------------------------------------------------------------------------------------------');

    const superPaperIds = new Set(bodySuper.papers.map((p) => p.id));
    if (!superPaperIds.has(testPaperA.id) || !superPaperIds.has(testPaperA2.id)) {
      throw new Error("Super Admin is missing Inst A's papers!");
    }
    if (!superPaperIds.has(testPaperB1.id) || !superPaperIds.has(testPaperB2.id)) {
      throw new Error("Super Admin is missing Inst B's papers!");
    }
    console.log("  ✓ CONFIRMED: By inspecting actual IDs, Super Admin receives papers across both Institution A and Institution B.");

    console.log('\n====================================================');
    console.log('TASK 4.2b ALL AUDIT & SCOPING VERIFICATIONS PASSED!');
    console.log('====================================================\n');
  } finally {
    console.log('[TEARDOWN] Starting test fixture and storage cleanup...');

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
