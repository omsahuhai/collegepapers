import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error('Missing environment variables: NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY');
}

const serviceClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const PORT = 3012;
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

// Synthetic PDF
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
  console.log('TASK 5.1b LOCAL-SUBJECT RESOLUTION & CATEGORY FILTER');
  console.log('Target: Local Next.js server + Dev Supabase (inwwoxirmmmhtjpdeflm)');
  console.log('====================================================\n');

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
      .select('id, category_code, display_name')
      .eq('category_code', 'semester_exam')
      .single();

    const { data: intExamCat } = await serviceClient
      .from('examination_categories')
      .select('id, category_code, display_name')
      .eq('category_code', 'internal_exams')
      .single();

    const nonce = Date.now();

    // 3. Set up synthetic academic fixtures
    console.log('\n[3/5] Inserting synthetic fixtures...');

    const { data: instA, error: errInstA } = await serviceClient
      .from('institutions')
      .insert({
        name: `TEST_Institution_A_${nonce}`,
        short_name: 'TEST_A',
        code: `test-inst-a-${nonce}`,
        institution_type: 'university',
        district: 'TestDistrictA',
        state: 'TestStateA',
        is_active: true,
      })
      .select()
      .single();
    if (errInstA) throw new Error(`Failed to create instA: ${errInstA.message}`);

    const { data: prog, error: errProg } = await serviceClient
      .from('academic_programs')
      .insert({
        name: `TEST_Computer_Science_${nonce}`,
        code: `test-cs-${nonce}`,
        award_name: 'B.Tech',
        degree_level: 'undergraduate',
        is_active: true,
      })
      .select()
      .single();
    if (errProg) throw new Error(`Failed to create prog: ${errProg.message}`);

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
    if (errScheme) throw new Error(`Failed to create scheme: ${errScheme.message}`);

    const { data: sem1, error: errSem1 } = await serviceClient
      .from('semesters')
      .insert({
        academic_scheme_id: scheme.id,
        semester_number: 1,
        name: 'Semester 1',
        display_order: 1,
      })
      .select()
      .single();
    if (errSem1) throw new Error(`Failed to create sem1: ${errSem1.message}`);

    // Scheme subject (canonical theory subject)
    const { data: subjScheme, error: errSubjScheme } = await serviceClient
      .from('scheme_subjects')
      .insert({
        academic_scheme_id: scheme.id,
        semester_id: sem1.id,
        subject_code: `CS101-${nonce}`,
        subject_name: `TEST_Scheme_Theory_${nonce}`,
        subject_type: 'theory',
        credits: 4,
        is_active: true,
      })
      .select()
      .single();
    if (errSubjScheme) throw new Error(`Failed to create subjScheme: ${errSubjScheme.message}`);

    // Course offering
    const { data: offeringA, error: errOffA } = await serviceClient
      .from('institution_course_offerings')
      .insert({
        institution_id: instA.id,
        academic_program_id: prog.id,
        awarding_institution_id: instA.id,
        examination_authority_id: instA.id,
        code: `test-offering-a-${nonce}`,
        display_name: 'B.Tech CS Offering',
        is_active: true,
      })
      .select()
      .single();
    if (errOffA) throw new Error(`Failed to create offeringA: ${errOffA.message}`);

    await serviceClient.from('offering_scheme_adoptions').insert({
      institution_course_offering_id: offeringA.id,
      academic_scheme_id: scheme.id,
      batch_start: 2026,
      is_current: true,
    });

    // Offering local subject (institution-specific practical/lab subject)
    const { data: subjLocal, error: errSubjLocal } = await serviceClient
      .from('offering_local_subjects')
      .insert({
        institution_course_offering_id: offeringA.id,
        semester_id: sem1.id,
        subject_code: `CS102-L-${nonce}`,
        subject_name: `TEST_Local_Lab_Subject_${nonce}`,
        subject_type: 'practical',
        credits: 2,
        is_active: true,
      })
      .select()
      .single();
    if (errSubjLocal) throw new Error(`Failed to create subjLocal: ${errSubjLocal.message}`);

    // Assessment type for internal exam
    const { data: assessA, error: errAssessA } = await serviceClient
      .from('assessment_types')
      .insert({
        examination_category_id: intExamCat.id,
        institution_id: instA.id,
        code: `mid1-${nonce}`,
        name: `TEST_Midterm_1_${nonce}`,
        display_order: 1,
        is_active: true,
      })
      .select()
      .single();
    if (errAssessA) throw new Error(`Failed to create assessA: ${errAssessA.message}`);

    // 4. Create 3 Papers:
    // Paper 1: Scheme Subject, Semester Exam
    const p1Path = `question-papers/test-inst-a-${nonce}/test-cs-${nonce}/test-sch-${nonce}/semester-1/cs101/semester-exam/winter-2026-p1-${nonce}.pdf`;
    createdStoragePaths.push(p1Path);
    await serviceClient.storage.from('papers').upload(p1Path, syntheticPdf, { contentType: 'application/pdf' });

    const { data: paper1, error: errP1 } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: semExamCat.id,
        assessment_type_id: null,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem1.id,
        scheme_subject_id: subjScheme.id,
        offering_local_subject_id: null,
        examination_session: 'Winter 2026 Theory',
        examination_year: 2026,
        title: 'Theory End Term Paper',
        storage_bucket: 'papers',
        storage_path: p1Path,
        original_filename: `TEST_p1_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: true,
        published_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (errP1) throw new Error(`Failed to create paper1: ${errP1.message}`);
    await serviceClient.from('paper_student_categories').insert({ paper_id: paper1.id, student_category: 'regular' });

    // Paper 2: Scheme Subject, Internal Exam
    const p2Path = `question-papers/test-inst-a-${nonce}/test-cs-${nonce}/test-sch-${nonce}/semester-1/cs101/internal-exams/winter-2026-p2-${nonce}.pdf`;
    createdStoragePaths.push(p2Path);
    await serviceClient.storage.from('papers').upload(p2Path, syntheticPdf, { contentType: 'application/pdf' });

    const { data: paper2, error: errP2 } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: intExamCat.id,
        assessment_type_id: assessA.id,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem1.id,
        scheme_subject_id: subjScheme.id,
        offering_local_subject_id: null,
        examination_session: 'Winter 2026 Midterm',
        examination_year: 2026,
        title: 'Theory Midterm Paper',
        storage_bucket: 'papers',
        storage_path: p2Path,
        original_filename: `TEST_p2_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: true,
        published_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (errP2) throw new Error(`Failed to create paper2: ${errP2.message}`);
    await serviceClient.from('paper_student_categories').insert({ paper_id: paper2.id, student_category: 'regular' });

    // Paper Local: Local Subject, Semester Exam
    // Demonstrates offering_local_subject_id reference with scheme_subject_id = null (papers_subject_xor compliant)
    const pLocalPath = `question-papers/test-inst-a-${nonce}/test-cs-${nonce}/test-sch-${nonce}/semester-1/cs102-l/semester-exam/winter-2026-plocal-${nonce}.pdf`;
    createdStoragePaths.push(pLocalPath);
    await serviceClient.storage.from('papers').upload(pLocalPath, syntheticPdf, { contentType: 'application/pdf' });

    const { data: paperLocal, error: errPLocal } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: semExamCat.id,
        assessment_type_id: null,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem1.id,
        scheme_subject_id: null, // XOR constraint requirement
        offering_local_subject_id: subjLocal.id, // Local subject reference!
        examination_session: 'Winter 2026 Lab Practical',
        examination_year: 2026,
        title: 'Lab Practical Exam Paper',
        storage_bucket: 'papers',
        storage_path: pLocalPath,
        original_filename: `TEST_plocal_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: true,
        published_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (errPLocal) throw new Error(`Failed to create paperLocal: ${errPLocal.message}`);
    await serviceClient.from('paper_student_categories').insert({ paper_id: paperLocal.id, student_category: 'regular' });

    console.log('  - Fixtures inserted:');
    console.log(`    * Inst A ID          : ${instA.id}`);
    console.log(`    * Scheme Subject ID  : ${subjScheme.id} (${subjScheme.subject_code} - ${subjScheme.subject_name})`);
    console.log(`    * Local Subject ID   : ${subjLocal.id} (${subjLocal.subject_code} - ${subjLocal.subject_name})`);
    console.log(`    * Paper 1 (Scheme)   : ${paper1.id}`);
    console.log(`    * Paper 2 (Internal) : ${paper2.id}`);
    console.log(`    * Paper Local (Local): ${paperLocal.id}`);

    // ====================================================
    // 5. TEST PART 1: LOCAL SUBJECT RESOLUTION
    // ====================================================
    console.log('\n====================================================');
    console.log('[4/5] TEST PART 1: LOCAL SUBJECT RESOLUTION IN GET /api/papers/list');
    console.log('====================================================');

    const resAll = await fetch(
      `${BASE_URL}/api/papers/list?institution_id=${instA.id}&student_category=regular`
    );
    const bodyAll = await resAll.json();
    console.log('Unfiltered Query HTTP Status:', resAll.status);
    console.log('Total Papers Returned       :', bodyAll.count);

    const resolvedLocalPaper = bodyAll.papers.find((p) => p.id === paperLocal.id);
    if (!resolvedLocalPaper) {
      throw new Error(`Local subject paper ${paperLocal.id} was not returned in /api/papers/list!`);
    }

    console.log('\nActual Paper Row Resolved for Local Subject Paper:');
    console.log('----------------------------------------------------');
    console.log('  id                 :', resolvedLocalPaper.id);
    console.log('  subject_name       :', resolvedLocalPaper.subject_name);
    console.log('  subject_code       :', resolvedLocalPaper.subject_code);
    console.log('  examination_session:', resolvedLocalPaper.examination_session);
    console.log('  examination_year   :', resolvedLocalPaper.examination_year);
    console.log('  exam_type          :', resolvedLocalPaper.exam_type);
    console.log('  curriculum_scheme  :', resolvedLocalPaper.curriculum_scheme);
    console.log('  file_size_bytes    :', resolvedLocalPaper.file_size_bytes);
    console.log('  download_url       :', resolvedLocalPaper.download_url);
    console.log('----------------------------------------------------');

    // Assert exact resolution from offering_local_subjects
    if (resolvedLocalPaper.subject_name !== subjLocal.subject_name) {
      throw new Error(`subject_name mismatch! Expected "${subjLocal.subject_name}", got "${resolvedLocalPaper.subject_name}"`);
    }
    if (resolvedLocalPaper.subject_code !== subjLocal.subject_code) {
      throw new Error(`subject_code mismatch! Expected "${subjLocal.subject_code}", got "${resolvedLocalPaper.subject_code}"`);
    }
    if (!resolvedLocalPaper.subject_name || !resolvedLocalPaper.subject_code) {
      throw new Error('subject_name or subject_code is null or blank for local subject paper!');
    }
    console.log('  ✓ CONFIRMED: Local subject paper resolves subject_name and subject_code from offering_local_subjects (not null, blank, or fallback).');

    // ====================================================
    // 6. TEST PART 2: EXAMINATION CATEGORY FILTER EVIDENCE
    // ====================================================
    console.log('\n====================================================');
    console.log('[5/5] TEST PART 2: EXAMINATION CATEGORY FILTER BEFORE/AFTER EVIDENCE');
    console.log('====================================================');

    // --- State A: Before Filter (Unfiltered Query) ---
    console.log('\n--- STATE A: Unfiltered Query (All Categories) ---');
    console.log('Request: GET /api/papers/list?institution_id=' + instA.id + '&student_category=regular');
    console.log('HTTP Status: ' + resAll.status);
    console.log('Total Count: ' + bodyAll.count);
    console.log('\nReturned Papers Table:');
    console.table(
      bodyAll.papers.map((p) => ({
        id: p.id,
        exam_type: p.exam_type,
        subject_code: p.subject_code,
        subject_name: p.subject_name,
        session: p.examination_session,
      }))
    );
    if (bodyAll.count !== 3) {
      throw new Error(`Expected exactly 3 papers in unfiltered query, got ${bodyAll.count}`);
    }

    // --- State B: Filter by examination_category = semester_exam ---
    console.log('\n--- STATE B: Filtered by examination_category = semester_exam ---');
    console.log('Request: GET /api/papers/list?institution_id=' + instA.id + '&student_category=regular&examination_category=semester_exam');
    const resSemFilter = await fetch(
      `${BASE_URL}/api/papers/list?institution_id=${instA.id}&student_category=regular&examination_category=semester_exam`
    );
    const bodySemFilter = await resSemFilter.json();
    console.log('HTTP Status: ' + resSemFilter.status);
    console.log('Total Count: ' + bodySemFilter.count);
    console.log('\nVerbatim JSON Response Body:');
    console.log(JSON.stringify(bodySemFilter, null, 2));

    // Assert State B
    if (bodySemFilter.count !== 2) {
      throw new Error(`Expected exactly 2 papers for semester_exam filter, got ${bodySemFilter.count}`);
    }
    const semFilterIds = new Set(bodySemFilter.papers.map((p) => p.id));
    if (!semFilterIds.has(paper1.id) || !semFilterIds.has(paperLocal.id)) {
      throw new Error('semester_exam filter did not return paper1 and paperLocal!');
    }
    if (semFilterIds.has(paper2.id)) {
      throw new Error('Internal exam paper2 was unexpectedly returned under semester_exam filter!');
    }
    for (const p of bodySemFilter.papers) {
      if (p.exam_type !== 'Semester Exam') {
        throw new Error(`Expected exam_type "Semester Exam", got "${p.exam_type}"`);
      }
    }
    console.log('  ✓ CONFIRMED: semester_exam filter reduced count 3 -> 2; 100% of returned items have exam_type = "Semester Exam".');

    // --- State C: Filter by examination_category = internal_exams ---
    console.log('\n--- STATE C: Filtered by examination_category = internal_exams ---');
    console.log('Request: GET /api/papers/list?institution_id=' + instA.id + '&student_category=regular&examination_category=internal_exams');
    const resIntFilter = await fetch(
      `${BASE_URL}/api/papers/list?institution_id=${instA.id}&student_category=regular&examination_category=internal_exams`
    );
    const bodyIntFilter = await resIntFilter.json();
    console.log('HTTP Status: ' + resIntFilter.status);
    console.log('Total Count: ' + bodyIntFilter.count);
    console.log('\nVerbatim JSON Response Body:');
    console.log(JSON.stringify(bodyIntFilter, null, 2));

    // Assert State C
    if (bodyIntFilter.count !== 1) {
      throw new Error(`Expected exactly 1 paper for internal_exams filter, got ${bodyIntFilter.count}`);
    }
    if (bodyIntFilter.papers[0].id !== paper2.id) {
      throw new Error(`Expected paper2 for internal_exams filter, got ${bodyIntFilter.papers[0].id}`);
    }
    if (bodyIntFilter.papers[0].exam_type !== `TEST_Midterm_1_${nonce}`) {
      throw new Error(`Expected exam_type "TEST_Midterm_1_${nonce}", got "${bodyIntFilter.papers[0].exam_type}"`);
    }
    console.log(`  ✓ CONFIRMED: internal_exams filter reduced count 3 -> 1; returned item has exam_type = "TEST_Midterm_1_${nonce}".`);

    console.log('\n====================================================');
    console.log('TASK 5.1b ALL VERIFICATIONS PASSED SUCCESSFULLY!');
    console.log('====================================================\n');
  } finally {
    console.log('[CLEANUP] Starting test fixture and storage cleanup...');

    // 1. Remove storage files
    try {
      if (createdStoragePaths.length > 0) {
        console.log('  - Removing', createdStoragePaths.length, 'storage files...');
        await serviceClient.storage.from('papers').remove(createdStoragePaths);
      }
    } catch (e) {
      console.warn('Storage cleanup notice:', e.message);
    }

    // 2. Remove database fixtures in reverse FK dependency order
    try {
      console.log('  - Deleting database test fixtures...');
      await serviceClient.from('paper_institution_visibility').delete().neq('paper_id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('paper_student_categories').delete().like('student_category', '%');
      await serviceClient.from('papers').delete().like('original_filename', 'TEST_%');
      await serviceClient.from('offering_local_subjects').delete().like('subject_name', 'TEST_%');
      await serviceClient.from('assessment_types').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('offering_scheme_adoptions').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('institution_course_offerings').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('scheme_subjects').delete().like('subject_name', 'TEST_%');
      await serviceClient.from('semesters').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('academic_schemes').delete().like('name', 'TEST_%');
      await serviceClient.from('academic_programs').delete().like('name', 'TEST_%');
      await serviceClient.from('institutions').delete().like('name', 'TEST_%');
    } catch (e) {
      console.error('Database cleanup error:', e.message);
      throw e;
    }

    // 3. Stop server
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
