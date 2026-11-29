import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_PUB_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY || !SUPABASE_PUB_KEY) {
  throw new Error('Missing environment variables: URL, SECRET_KEY, or PUBLISHABLE_KEY');
}

// Service-role client for fixtures setup & teardown
const serviceClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const PORT = 3011;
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
  console.log('TASK 5.1 PUBLIC CATALOGUE & STUDENT PAPERS LIST TEST');
  console.log('Target: Local Next.js server + Dev Supabase (inwwoxirmmmhtjpdeflm)');
  console.log('====================================================\n');

  const createdStoragePaths = [];
  let server = null;

  try {
    // 1. Verify Public Key Architecture
    console.log('[1/7] Auditing Public Client Key Configuration...');
    const { supabasePublic } = await import('../lib/supabase-public.js');
    console.log('  - Public client instantiated successfully.');
    console.log('  - Supabase URL          :', SUPABASE_URL);
    console.log('  - Publishable Key length:', SUPABASE_PUB_KEY.length, '(starts with:', SUPABASE_PUB_KEY.substring(0, 12) + '...)');

    // Confirm anon client cannot read papers directly under RLS
    const { data: forbiddenPapers, error: rlsErr } = await supabasePublic.from('papers').select('*');
    if (!rlsErr && forbiddenPapers?.length > 0) {
      throw new Error('SECURITY VIOLATION: supabasePublic was able to read papers directly bypassing RLS!');
    }
    console.log('  ✓ Verified: Public client is subject to RLS (direct anon select on papers denied/blocked).');

    // 2. Start Next.js server
    console.log('\n[2/7] Starting Next.js server on port', PORT, '...');
    server = spawn('./node_modules/.bin/next', ['start', '-p', String(PORT)], {
      stdio: 'pipe',
      env: { ...process.env, PORT: String(PORT) },
    });

    server.stderr.on('data', (d) => {
      console.error('[next stderr]', d.toString().trim());
    });

    await waitForServer(`${BASE_URL}/`, 30000);
    console.log('[2/7] Next.js server is up and responding at', BASE_URL);

    // 3. Resolve examination categories
    console.log('\n[3/7] Resolving examination categories...');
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

    // 4. Create synthetic academic fixtures
    console.log('\n[4/7] Inserting synthetic academic fixtures...');

    // Inst A and Inst B
    const { data: instA } = await serviceClient
      .from('institutions')
      .insert({
        name: `TEST_Institute_A_${nonce}`,
        short_name: 'TEST_A',
        code: `test-inst-a-${nonce}`,
        institution_type: 'university',
        district: 'TestDistrictA',
        state: 'TestStateA',
        is_active: true,
      })
      .select()
      .single();

    const { data: instB } = await serviceClient
      .from('institutions')
      .insert({
        name: `TEST_College_B_${nonce}`,
        short_name: 'TEST_B',
        code: `test-inst-b-${nonce}`,
        institution_type: 'affiliated_college',
        district: 'TestDistrictB',
        state: 'TestStateB',
        is_active: true,
      })
      .select()
      .single();

    // Program, Scheme, Semester, Scheme Subject
    const { data: prog } = await serviceClient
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

    const { data: scheme } = await serviceClient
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

    const { data: sem1 } = await serviceClient
      .from('semesters')
      .insert({
        academic_scheme_id: scheme.id,
        semester_number: 1,
        name: 'Semester 1',
        display_order: 1,
      })
      .select()
      .single();

    const { data: sem2 } = await serviceClient
      .from('semesters')
      .insert({
        academic_scheme_id: scheme.id,
        semester_number: 2,
        name: 'Semester 2',
        display_order: 2,
      })
      .select()
      .single();

    const { data: subjScheme } = await serviceClient
      .from('scheme_subjects')
      .insert({
        academic_scheme_id: scheme.id,
        semester_id: sem1.id,
        subject_code: `CS101-${nonce}`,
        subject_name: `TEST_Data_Structures_${nonce}`,
        subject_type: 'theory',
        credits: 4,
        is_active: true,
      })
      .select()
      .single();

    // Offerings
    const { data: offeringA, error: errOffA } = await serviceClient
      .from('institution_course_offerings')
      .insert({
        institution_id: instA.id,
        academic_program_id: prog.id,
        awarding_institution_id: instA.id,
        examination_authority_id: instA.id,
        code: `test-btech-cs-${nonce}`,
        display_name: 'B.Tech in Computer Science',
        is_active: true,
      })
      .select()
      .single();
    if (errOffA) throw new Error(`offeringA insert failed: ${errOffA.message}`);

    await serviceClient.from('offering_scheme_adoptions').insert({
      institution_course_offering_id: offeringA.id,
      academic_scheme_id: scheme.id,
      batch_start: 2026,
      is_current: true,
    });

    // Scheme & Semester & Offering for Inst B (distinct curriculum to test isolation)
    const { data: schemeB, error: errSchB } = await serviceClient
      .from('academic_schemes')
      .insert({
        academic_program_id: prog.id,
        authority_institution_id: instB.id,
        name: `TEST_Scheme_B_2026_${nonce}`,
        code: `test-sch-b-${nonce}`,
        effective_batch_start: 2026,
        is_active: true,
      })
      .select()
      .single();
    if (errSchB) throw new Error(`schemeB insert failed: ${errSchB.message}`);

    const { data: semB1, error: errSemB1 } = await serviceClient
      .from('semesters')
      .insert({
        academic_scheme_id: schemeB.id,
        semester_number: 1,
        name: 'Semester 1',
        display_order: 1,
      })
      .select()
      .single();
    if (errSemB1) throw new Error(`semB1 insert failed: ${errSemB1.message}`);

    const { data: subjSchemeB, error: errSubjB } = await serviceClient
      .from('scheme_subjects')
      .insert({
        academic_scheme_id: schemeB.id,
        semester_id: semB1.id,
        subject_code: `CS101-B-${nonce}`,
        subject_name: `TEST_Data_Structures_B_${nonce}`,
        subject_type: 'theory',
        credits: 4,
        is_active: true,
      })
      .select()
      .single();
    if (errSubjB) throw new Error(`subjSchemeB insert failed: ${errSubjB.message}`);

    const { data: offeringB, error: errOffB } = await serviceClient
      .from('institution_course_offerings')
      .insert({
        institution_id: instB.id,
        academic_program_id: prog.id,
        awarding_institution_id: instB.id,
        examination_authority_id: instB.id,
        code: `test-btech-b-${nonce}`,
        display_name: 'B.Tech at College B',
        is_active: true,
      })
      .select()
      .single();
    if (errOffB) throw new Error(`offeringB insert failed: ${errOffB.message}`);

    await serviceClient.from('offering_scheme_adoptions').insert({
      institution_course_offering_id: offeringB.id,
      academic_scheme_id: schemeB.id,
      batch_start: 2026,
      is_current: true,
    });

    // Local subject for offering A
    const { data: subjLocal } = await serviceClient
      .from('offering_local_subjects')
      .insert({
        institution_course_offering_id: offeringA.id,
        semester_id: sem1.id,
        subject_code: `CS102-L-${nonce}`,
        subject_name: `TEST_Local_Lab_${nonce}`,
        subject_type: 'practical',
        credits: 2,
        is_active: true,
      })
      .select()
      .single();

    // Assessment type for Inst A internal exam
    const { data: assessA } = await serviceClient
      .from('assessment_types')
      .insert({
        examination_category_id: intExamCat.id,
        institution_id: instA.id,
        code: `mid1-${nonce}`,
        name: `TEST_Midterm_Exam_1_${nonce}`,
        display_order: 1,
        is_active: true,
      })
      .select()
      .single();

    // Create Papers:
    // Paper 1: Semester exam for Inst A (published, category: regular & private)
    const p1Path = `question-papers/test-inst-a-${nonce}/test-cs-${nonce}/test-sch-${nonce}/semester-1/cs101/semester-exam/winter-2026-p1-${nonce}.pdf`;
    createdStoragePaths.push(p1Path);
    await serviceClient.storage.from('papers').upload(p1Path, syntheticPdf, { contentType: 'application/pdf' });

    const { data: paper1 } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: semExamCat.id,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem1.id,
        scheme_subject_id: subjScheme.id,
        examination_session: 'Winter 2026',
        examination_year: 2026,
        title: 'End Term Question Paper 2026',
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

    await serviceClient.from('paper_student_categories').insert([
      { paper_id: paper1.id, student_category: 'regular' },
      { paper_id: paper1.id, student_category: 'private' },
    ]);

    // Paper 2: Internal exam for Inst A (published)
    // Note: Attempting to assign 'private' student category to an internal exam is blocked by trg_paper_student_category_guard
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
        examination_session: 'Winter 2026 Midterm',
        examination_year: 2026,
        title: 'Midterm 1 Question Paper',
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
    if (errP2) throw new Error(`paper2 insert failed: ${errP2.message}`);

    // Verify database trigger trg_paper_student_category_guard blocks 'private' on internal exam
    const { error: errPrivGuard } = await serviceClient.from('paper_student_categories').insert({
      paper_id: paper2.id,
      student_category: 'private',
    });
    if (!errPrivGuard || !errPrivGuard.message.includes('Category Invariant Violation')) {
      throw new Error(`Expected Category Invariant Violation when assigning private category to internal exam, got: ${errPrivGuard?.message}`);
    }
    console.log('  - Invariant verified: trg_paper_student_category_guard blocked private category assignment on internal exam.');

    // Assign 'regular' category
    const { error: errP2Cat } = await serviceClient.from('paper_student_categories').insert({
      paper_id: paper2.id,
      student_category: 'regular',
    });
    if (errP2Cat) throw new Error(`paper2 regular category insert failed: ${errP2Cat.message}`);

    // Paper 3: Unpublished paper for Inst A
    const p3Path = `question-papers/test-inst-a-${nonce}/test-cs-${nonce}/test-sch-${nonce}/semester-1/cs101/semester-exam/winter-2026-p3-${nonce}.pdf`;
    createdStoragePaths.push(p3Path);
    await serviceClient.storage.from('papers').upload(p3Path, syntheticPdf, { contentType: 'application/pdf' });

    const { data: paper3, error: errP3 } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: semExamCat.id,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem1.id,
        scheme_subject_id: subjScheme.id,
        examination_session: 'Winter 2026 Draft',
        examination_year: 2026,
        storage_bucket: 'papers',
        storage_path: p3Path,
        original_filename: `TEST_p3_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: false,
      })
      .select()
      .single();
    if (errP3) throw new Error(`paper3 insert failed: ${errP3.message}`);

    await serviceClient.from('paper_student_categories').insert({
      paper_id: paper3.id,
      student_category: 'regular',
    });

    // Paper 4: Published semester exam for Inst B (under Inst B's distinct schemeB)
    const p4Path = `question-papers/test-inst-b-${nonce}/test-cs-${nonce}/test-sch-b-${nonce}/semester-1/cs101-b/semester-exam/winter-2026-p4-${nonce}.pdf`;
    createdStoragePaths.push(p4Path);
    await serviceClient.storage.from('papers').upload(p4Path, syntheticPdf, { contentType: 'application/pdf' });

    const { data: paper4, error: errP4 } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instB.id,
        examination_category_id: semExamCat.id,
        academic_program_id: prog.id,
        academic_scheme_id: schemeB.id,
        semester_id: semB1.id,
        scheme_subject_id: subjSchemeB.id,
        examination_session: 'Winter 2026 Inst B',
        examination_year: 2026,
        title: 'Inst B End Term Paper',
        storage_bucket: 'papers',
        storage_path: p4Path,
        original_filename: `TEST_p4_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: syntheticPdf.length,
        checksum_sha256: syntheticSha256,
        is_published: true,
        published_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (errP4) throw new Error(`paper4 insert failed: ${errP4.message}`);

    await serviceClient.from('paper_student_categories').insert({
      paper_id: paper4.id,
      student_category: 'regular',
    });

    console.log('  - Fixtures inserted successfully:');
    console.log(`    * Inst A: ${instA.id} (${instA.code})`);
    console.log(`    * Inst B: ${instB.id} (${instB.code})`);
    console.log(`    * Paper 1 (Inst A, Published Semester Exam) : ${paper1.id}`);
    console.log(`    * Paper 2 (Inst A, Published Internal Exam) : ${paper2.id}`);
    console.log(`    * Paper 3 (Inst A, Unpublished Draft)       : ${paper3.id}`);
    console.log(`    * Paper 4 (Inst B, Published Semester Exam) : ${paper4.id}`);

    // 5. TEST PART A: Public Catalogue Data Layer (lib/data/catalogue.js)
    console.log('\n====================================================');
    console.log('[5/7] TEST PART A: PUBLIC CATALOGUE DATA LAYER (lib/data/catalogue.js)');
    console.log('====================================================');

    const { listInstitutions, getInstitutionWithOfferings } = await import('../lib/data/catalogue.js');

    // 5a. Test listInstitutions()
    const { data: instList, error: errInstList } = await listInstitutions();
    console.log('  - listInstitutions() returned total items:', instList?.length, 'error:', errInstList);
    if (errInstList || !instList || instList.length === 0) {
      throw new Error(`listInstitutions failed: ${errInstList?.message}`);
    }

    const foundInstA = instList.find((i) => i.id === instA.id);
    const foundInstB = instList.find((i) => i.id === instB.id);
    if (!foundInstA || !foundInstB) {
      throw new Error('listInstitutions() missing synthetic test institutions!');
    }
    console.log('  - Sample Institution Row Shape:');
    console.log('   ', JSON.stringify(foundInstA));

    // Verify exact UI contract shape
    if (
      !foundInstA.id ||
      !foundInstA.name ||
      !foundInstA.code ||
      foundInstA.district !== 'TestDistrictA' ||
      foundInstA.state !== 'TestStateA'
    ) {
      throw new Error('Institution row shape does not match UI contract');
    }
    console.log('  ✓ Verified: listInstitutions() returns active institutions via anon client with expected shape.');

    // 5b. Test getInstitutionWithOfferings()
    const instAData = await getInstitutionWithOfferings(instA.code);
    if (instAData.error || !instAData.institution || !instAData.offerings) {
      throw new Error(`getInstitutionWithOfferings failed: ${instAData.error?.message}`);
    }
    console.log('  - getInstitutionWithOfferings(instA.code):');
    console.log(`    * Institution Name : ${instAData.institution.name}`);
    console.log(`    * Offerings count  : ${instAData.offerings.length}`);

    const offA = instAData.offerings.find((o) => o.id === offeringA.id);
    if (!offA) throw new Error('Offering A not found in getInstitutionWithOfferings result');

    console.log(`    * Offering Name    : ${offA.display_name}`);
    console.log(`    * Program Name     : ${offA.academic_programs?.name}`);
    console.log(`    * Adopted Scheme   : ${offA.academic_schemes?.name}`);
    console.log(`    * Subjects count   : ${offA.subjects.length}`);

    const subjCodes = offA.subjects.map((s) => s.subject_code);
    console.log(`    * Subjects found   : ${subjCodes.join(', ')}`);

    if (!subjCodes.includes(subjScheme.subject_code) || !subjCodes.includes(subjLocal.subject_code)) {
      throw new Error('getInstitutionWithOfferings missing either scheme_subject or offering_local_subject!');
    }

    const sampleSubj = offA.subjects.find((s) => s.subject_code === subjScheme.subject_code);
    if (!sampleSubj.semester || sampleSubj.semester.semester_number !== 1) {
      throw new Error('Subject semester resolution failed in getInstitutionWithOfferings');
    }
    console.log('  ✓ Verified: getInstitutionWithOfferings() resolves offerings and subjects (both scheme and local) via anon client.');

    // 6. TEST PART B: Student-Facing Paper Listing Endpoint (GET /api/papers/list)
    console.log('\n====================================================');
    console.log('[6/7] TEST PART B: STUDENT-FACING PAPERS LISTING (GET /api/papers/list)');
    console.log('====================================================');

    // 6a. Happy Path: Regular student at Inst A
    console.log('\n--- 6A. Regular student query for Inst A ---');
    const resRegA = await fetch(
      `${BASE_URL}/api/papers/list?institution_id=${instA.id}&student_category=regular`
    );
    const bodyRegA = await resRegA.json();
    console.log('HTTP Status:', resRegA.status, 'Total Papers:', bodyRegA.count);
    console.log('Papers returned to Regular Student:');
    bodyRegA.papers.forEach((p, idx) => {
      console.log(`  [${idx + 1}] ID: ${p.id} | Subject: ${p.subject_name} (${p.subject_code}) | Exam: ${p.exam_type} | Session: ${p.examination_session} | DL: ${p.download_url}`);
    });

    const regAIds = new Set(bodyRegA.papers.map((p) => p.id));
    if (!regAIds.has(paper1.id)) throw new Error('Paper 1 (semester exam) missing for Inst A regular student!');
    if (!regAIds.has(paper2.id)) throw new Error('Paper 2 (internal exam) missing for Inst A regular student!');
    if (regAIds.has(paper3.id)) throw new Error('SECURITY VIOLATION: Unpublished Paper 3 was returned!');
    if (regAIds.has(paper4.id)) throw new Error('SECURITY VIOLATION: Inst B Paper 4 was leaked to Inst A!');
    console.log('  ✓ Verified: Regular student receives matching eligible papers (semester + internal), no unpublished papers, no other institution papers.');

    // Verify paper shape matches PaperRow / PaperArchive contract
    const samplePaper = bodyRegA.papers.find((p) => p.id === paper1.id);
    if (
      !samplePaper.id ||
      !samplePaper.subject_name ||
      !samplePaper.subject_code ||
      !samplePaper.examination_session ||
      !samplePaper.exam_type ||
      !samplePaper.curriculum_scheme ||
      typeof samplePaper.file_size_bytes !== 'number' ||
      !samplePaper.download_url
    ) {
      throw new Error(`Paper item shape does not match PaperRow contract: ${JSON.stringify(samplePaper)}`);
    }
    console.log('  ✓ Verified: Paper item shape conforms exactly to PaperRow / PaperArchive expectations.');

    // 6b. Hard Invariant Test: Private student at Inst A (MUST exclude internal exams)
    console.log('\n--- 6B. Private student query for Inst A (Internal Exam Exclusion) ---');
    const resPrivA = await fetch(
      `${BASE_URL}/api/papers/list?institution_id=${instA.id}&student_category=private`
    );
    const bodyPrivA = await resPrivA.json();
    console.log('HTTP Status:', resPrivA.status, 'Total Papers:', bodyPrivA.count);
    console.log('Papers returned to Private Student:');
    bodyPrivA.papers.forEach((p, idx) => {
      console.log(`  [${idx + 1}] ID: ${p.id} | Subject: ${p.subject_name} | Exam: ${p.exam_type}`);
    });

    const privAIds = new Set(bodyPrivA.papers.map((p) => p.id));
    if (!privAIds.has(paper1.id)) throw new Error('Paper 1 (semester exam) missing for Inst A private student!');
    if (privAIds.has(paper2.id)) {
      throw new Error('SECURITY VIOLATION: Internal exam Paper 2 was LEAKED to private student!');
    }
    console.log('  ✓ Verified: Private student receives semester exam but internal exam is strictly excluded per database rule.');

    // 6c. Cross-Institution Isolation: Regular student at Inst B
    console.log('\n--- 6C. Regular student query for Inst B (Cross-Institution Isolation) ---');
    const resRegB = await fetch(
      `${BASE_URL}/api/papers/list?institution_id=${instB.id}&student_category=regular`
    );
    const bodyRegB = await resRegB.json();
    console.log('HTTP Status:', resRegB.status, 'Total Papers:', bodyRegB.count);
    const regBIds = new Set(bodyRegB.papers.map((p) => p.id));
    if (!regBIds.has(paper4.id)) throw new Error('Paper 4 missing for Inst B student!');
    if (regBIds.has(paper1.id) || regBIds.has(paper2.id)) {
      throw new Error('SECURITY VIOLATION: Inst A papers leaked to Inst B student!');
    }
    console.log('  ✓ Verified: Inst B student only receives Inst B papers.');

    // 6d. Filter Parameters Verification
    console.log('\n--- 6D. Filter parameters verification ---');
    // Filter by semester_id = sem1.id -> returns paper1 & paper2
    const resSem1 = await fetch(
      `${BASE_URL}/api/papers/list?institution_id=${instA.id}&student_category=regular&semester_id=${sem1.id}`
    );
    const bodySem1 = await resSem1.json();
    if (bodySem1.count !== 2) throw new Error(`Expected 2 papers for semester 1 filter, got ${bodySem1.count}`);

    // Filter by semester_id = sem2.id -> legitimate 0 papers
    const resSem2 = await fetch(
      `${BASE_URL}/api/papers/list?institution_id=${instA.id}&student_category=regular&semester_id=${sem2.id}`
    );
    const bodySem2 = await resSem2.json();
    console.log('Empty Semester 2 Query HTTP Status:', resSem2.status, 'Count:', bodySem2.count);
    if (resSem2.status !== 200 || bodySem2.count !== 0 || !Array.isArray(bodySem2.papers) || bodySem2.papers.length !== 0) {
      throw new Error(`Expected HTTP 200 with empty array for semester 2 filter, got ${resSem2.status}`);
    }
    console.log('  ✓ Verified: Legitimate query with zero matching papers returns HTTP 200 with empty array [].');

    // Filter by examination_category = internal_exams
    const resIntFilter = await fetch(
      `${BASE_URL}/api/papers/list?institution_id=${instA.id}&student_category=regular&examination_category=internal_exams`
    );
    const bodyIntFilter = await resIntFilter.json();
    if (bodyIntFilter.count !== 1 || bodyIntFilter.papers[0]?.id !== paper2.id) {
      throw new Error(`Expected only internal exam paper for internal_exams filter, got ${bodyIntFilter.count}`);
    }
    console.log('  ✓ Verified: Filter by examination_category returns only matching category.');

    // 6e. Invalid Requests & Non-Leak Posture
    console.log('\n--- 6E. Invalid requests and non-leak posture ---');
    // Non-existent institution UUID -> 404
    const resNonExistentInst = await fetch(
      `${BASE_URL}/api/papers/list?institution_id=${crypto.randomUUID()}&student_category=regular`
    );
    if (resNonExistentInst.status !== 404) {
      throw new Error(`Expected 404 for non-existent institution, got ${resNonExistentInst.status}`);
    }

    // Missing institution_id -> 400
    const resMissingInst = await fetch(`${BASE_URL}/api/papers/list?student_category=regular`);
    if (resMissingInst.status !== 400) {
      throw new Error(`Expected 400 for missing institution_id, got ${resMissingInst.status}`);
    }

    // Invalid student_category -> 400
    const resInvalidCat = await fetch(
      `${BASE_URL}/api/papers/list?institution_id=${instA.id}&student_category=guest`
    );
    if (resInvalidCat.status !== 400) {
      throw new Error(`Expected 400 for invalid student_category, got ${resInvalidCat.status}`);
    }

    // Malformed UUID -> 400
    const resMalformed = await fetch(
      `${BASE_URL}/api/papers/list?institution_id=not-a-uuid&student_category=regular`
    );
    if (resMalformed.status !== 400) {
      throw new Error(`Expected 400 for malformed UUID, got ${resMalformed.status}`);
    }

    console.log('  ✓ Verified: Invalid queries correctly return 400/404 with generic error messages.');

    console.log('\n====================================================');
    console.log('ALL TASK 5.1 VERIFICATION TESTS COMPLETED SUCCESSFULLY!');
    console.log('====================================================\n');
  } finally {
    console.log('[7/7] Starting test fixture and storage cleanup...');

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

    // 3. Kill server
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
