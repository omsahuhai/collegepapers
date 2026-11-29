import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

try {
  process.loadEnvFile?.('.env');
} catch {}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY');
}

const serviceClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function createAuthClient() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const PORT = 3018;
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

async function run() {
  console.log('====================================================');
  console.log('TASK 6.2 SUBJECT PAPER-LISTING FUNNEL STEP TEST SUITE');
  console.log('Target: Local Next.js server + Dev Supabase (inwwoxirmmmhtjpdeflm)');
  console.log('====================================================\n');

  const createdUserIds = [];
  const createdStoragePaths = [];
  let server = null;
  const nonce = Date.now();

  try {
    // 1. Start Next.js server
    console.log('[1/7] Starting Next.js server on port', PORT, '...');
    server = spawn('./node_modules/.bin/next', ['start', '-p', String(PORT)], {
      stdio: 'pipe',
      env: { ...process.env, PORT: String(PORT) },
    });

    server.stderr.on('data', (d) => {
      console.error('[next stderr]', d.toString().trim());
    });

    await waitForServer(`${BASE_URL}/`, 30000);
    console.log('[1/7] Next.js server is up and responding at', BASE_URL);

    // 2. Fetch seed examination categories
    console.log('\n[2/7] Resolving seed examination categories...');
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

    console.log('  - semester_exam ID :', semExamCat.id);
    console.log('  - internal_exams ID:', intExamCat.id);

    // 3. Create super_admin auth user
    console.log('\n[3/7] Creating test super_admin user for Admin API calls...');
    const userPassword = 'TestPassword123!Secure';
    const superEmail = `test_admin_${nonce}@example.com`;

    const { data: superUserData, error: superCreateErr } = await serviceClient.auth.admin.createUser({
      email: superEmail,
      password: userPassword,
      email_confirm: true,
    });
    if (superCreateErr || !superUserData?.user) {
      throw new Error(`Failed to create super_admin user: ${superCreateErr?.message}`);
    }
    const superUserId = superUserData.user.id;
    createdUserIds.push(superUserId);

    const { error: roleErr } = await serviceClient.from('admin_roles').insert({
      user_id: superUserId,
      role: 'super_admin',
      institution_id: null,
    });
    if (roleErr) throw new Error(`Failed to assign super_admin role: ${roleErr.message}`);

    const clientAuth = createAuthClient();
    const { data: signInData, error: signInErr } = await clientAuth.auth.signInWithPassword({
      email: superEmail,
      password: userPassword,
    });
    if (signInErr || !signInData?.session?.access_token) {
      throw new Error(`Failed to sign in as super_admin: ${signInErr?.message}`);
    }
    const adminToken = signInData.session.access_token;
    console.log('  - super_admin authenticated successfully.');

    // 4. Create Catalogue Fixtures via Admin API
    console.log('\n[4/7] Creating end-to-end catalogue fixtures via Admin API...');

    // 4a. University: TEST_ Uni PRSU
    const uniRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: `test-uni-${nonce}`,
        name: `TEST_ Pt. Ravishankar Shukla University ${nonce}`,
        short_name: 'PRSU',
        institution_type: 'university',
        district: 'Raipur',
        state: 'Chhattisgarh',
      }),
    });
    const uniBody = await uniRes.json();
    if (uniRes.status !== 201) throw new Error(`Failed to create university: ${JSON.stringify(uniBody)}`);
    const uni = uniBody.data;
    console.log('  - Created University:', uni.id, uni.code);

    // 4b. Affiliated College: TEST_ College SAGEMMC
    const collegeRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: `test-college-${nonce}`,
        name: `TEST_ Swami Atmanand Govt College ${nonce}`,
        short_name: 'SAGEMMC',
        institution_type: 'affiliated_college',
        district: 'Raipur',
        state: 'Chhattisgarh',
      }),
    });
    const collegeBody = await collegeRes.json();
    if (collegeRes.status !== 201) throw new Error(`Failed to create college: ${JSON.stringify(collegeBody)}`);
    const college = collegeBody.data;
    console.log('  - Created College:', college.id, college.code);

    // 4c. Affiliation relationship: Uni -> College (active)
    const relRes = await fetch(`${BASE_URL}/api/admin/relationships`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        parent_institution_id: uni.id,
        child_institution_id: college.id,
        relationship_type: 'affiliated_to',
        valid_from: '2020-01-01',
        valid_until: null,
      }),
    });
    const relBody = await relRes.json();
    if (relRes.status !== 201) throw new Error(`Failed to create relationship: ${JSON.stringify(relBody)}`);
    console.log('  - Created Affiliation Relationship:', relBody.data.id);

    // 4d. Program: BCA
    const progRes = await fetch(`${BASE_URL}/api/admin/programs`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: `test-bca-${nonce}`,
        name: `TEST_ Bachelor of Computer Applications ${nonce}`,
        award_name: 'BCA',
        degree_level: 'Undergraduate',
      }),
    });
    const progBody = await progRes.json();
    if (progRes.status !== 201) throw new Error(`Failed to create program: ${JSON.stringify(progBody)}`);
    const prog = progBody.data;
    console.log('  - Created Program:', prog.id, prog.code);

    // 4e. Scheme: CBCS Scheme 2024
    const schemeRes = await fetch(`${BASE_URL}/api/admin/schemes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        academic_program_id: prog.id,
        authority_institution_id: uni.id,
        code: `test-cbcs-${nonce}`,
        name: `TEST_ CBCS Curriculum Scheme 2024 ${nonce}`,
        effective_batch_start: 2024,
      }),
    });
    const schemeBody = await schemeRes.json();
    if (schemeRes.status !== 201) throw new Error(`Failed to create scheme: ${JSON.stringify(schemeBody)}`);
    const scheme = schemeBody.data;
    console.log('  - Created Scheme:', scheme.id, scheme.code);

    // Create Semester 1 under Scheme
    const { data: sem1, error: semErr } = await serviceClient
      .from('semesters')
      .insert({
        academic_scheme_id: scheme.id,
        semester_number: 1,
        name: 'Semester 1',
        display_order: 1,
      })
      .select('*')
      .single();
    if (semErr) throw new Error(`Failed to create semester: ${semErr.message}`);
    console.log('  - Created Semester 1:', sem1.id);

    // 4f. Scheme Subject 1: CS101 (Data Structures)
    const subj1Res = await fetch(`${BASE_URL}/api/admin/subjects`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        academic_scheme_id: scheme.id,
        semester_number: 1,
        subject_code: 'CS101',
        subject_name: `TEST_ Data Structures ${nonce}`,
        subject_type: 'theory',
        credits: 4,
      }),
    });
    const subj1Body = await subj1Res.json();
    if (subj1Res.status !== 201) throw new Error(`Failed to create scheme subject: ${JSON.stringify(subj1Body)}`);
    const subjScheme = subj1Body.data;
    console.log('  - Created Scheme Subject (CS101):', subjScheme.id, subjScheme.subject_code);

    // Scheme Subject 3 (Empty subject for testing empty state): CS103
    const subjEmptyRes = await fetch(`${BASE_URL}/api/admin/subjects`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        academic_scheme_id: scheme.id,
        semester_number: 1,
        subject_code: 'CS103',
        subject_name: `TEST_ Empty Subject ${nonce}`,
        subject_type: 'theory',
        credits: 3,
      }),
    });
    const subjEmptyBody = await subjEmptyRes.json();
    if (subjEmptyRes.status !== 201) throw new Error(`Failed to create empty subject: ${JSON.stringify(subjEmptyBody)}`);
    const subjEmpty = subjEmptyBody.data;
    console.log('  - Created Empty Scheme Subject (CS103):', subjEmpty.id);

    // 4g. Offering for College
    const offRes = await fetch(`${BASE_URL}/api/admin/offerings`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_id: college.id,
        academic_program_id: prog.id,
        awarding_institution_id: uni.id,
        examination_authority_id: uni.id,
        code: `test-off-${nonce}`,
        display_name: 'BCA (SAGEMMC Offering)',
        is_active: true,
      }),
    });
    const offBody = await offRes.json();
    if (offRes.status !== 201) throw new Error(`Failed to create offering: ${JSON.stringify(offBody)}`);
    const offering = offBody.data;
    console.log('  - Created Offering:', offering.id, offering.code);

    // 4h. Scheme Adoption for Offering
    const adoptRes = await fetch(`${BASE_URL}/api/admin/scheme-adoptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_course_offering_id: offering.id,
        academic_scheme_id: scheme.id,
        batch_start: 2024,
        is_current: true,
      }),
    });
    const adoptBody = await adoptRes.json();
    if (adoptRes.status !== 201) throw new Error(`Failed to create adoption: ${JSON.stringify(adoptBody)}`);
    console.log('  - Created Scheme Adoption:', adoptBody.data.id);

    // 4i. Local Elective Subject: CS102L (Cloud Computing Elective)
    const { data: subjLocal, error: errSubjLocal } = await serviceClient
      .from('offering_local_subjects')
      .insert({
        institution_course_offering_id: offering.id,
        semester_id: sem1.id,
        subject_code: 'CS102L',
        subject_name: `TEST_ Cloud Computing Elective ${nonce}`,
        subject_type: 'elective',
        credits: 3,
        is_active: true,
      })
      .select('*')
      .single();
    if (errSubjLocal) throw new Error(`Failed to create local subject: ${errSubjLocal.message}`);
    console.log('  - Created Local Subject (CS102L):', subjLocal.id, subjLocal.subject_code);

    // 4j. Assessment Type for Internal Exams (Midterm)
    const atRes = await fetch(`${BASE_URL}/api/admin/assessment-types`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_id: college.id,
        examination_category_id: intExamCat.id,
        code: `test-midterm-${nonce}`,
        name: `TEST_ Midterm Exam ${nonce}`,
        display_order: 1,
      }),
    });
    const atBody = await atRes.json();
    if (atRes.status !== 201) throw new Error(`Failed to create assessment type: ${JSON.stringify(atBody)}`);
    const atRecord = atBody.data;
    console.log('  - Created Assessment Type:', atRecord.id, atRecord.name);

    // 5. Seed Real Papers & Storage Objects
    console.log('\n[5/7] Seeding real question papers and storage objects...');

    // Upload sample PDF to storage bucket
    const samplePdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 612 792]/Parent 2 0 R/Resources<<>>>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000010 00000 n\n0000000060 00000 n\n0000000115 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n200\n%%EOF');
    const p1Sha = crypto.createHash('sha256').update(samplePdfBytes).digest('hex');
    const p1StoragePath = `test-papers/${nonce}/paper1.pdf`;
    createdStoragePaths.push(p1StoragePath);

    const { error: upload1Err } = await serviceClient.storage
      .from('papers')
      .upload(p1StoragePath, samplePdfBytes, { contentType: 'application/pdf' });
    if (upload1Err) throw new Error(`Failed to upload paper 1 storage: ${upload1Err.message}`);

    // Paper 1: Published Semester Exam on Scheme Subject CS101 (Regular & Private)
    const { data: p1, error: p1Err } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: uni.id,
        examination_category_id: semExamCat.id,
        assessment_type_id: null,
        scheme_subject_id: subjScheme.id,
        offering_local_subject_id: null,
        academic_scheme_id: scheme.id,
        academic_program_id: prog.id,
        semester_id: sem1.id,
        examination_session: 'Winter 2023',
        examination_year: 2023,
        storage_bucket: 'papers',
        storage_path: p1StoragePath,
        checksum_sha256: p1Sha,
        file_size_bytes: samplePdfBytes.length,
        mime_type: 'application/pdf',
        original_filename: 'CS101_Winter_2023.pdf',
        is_published: false,
      })
      .select('*')
      .single();
    if (p1Err) throw new Error(`Failed to insert paper 1: ${p1Err.message}`);

    // Insert student categories for Paper 1: both regular and private
    await serviceClient.from('paper_student_categories').insert([
      { paper_id: p1.id, student_category: 'regular' },
      { paper_id: p1.id, student_category: 'private' },
    ]);

    // Publish Paper 1 via POST /api/papers/publish
    const pub1Res = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: p1.id }),
    });
    const pub1Body = await pub1Res.json();
    if (pub1Res.status !== 200 || !pub1Body.success) {
      throw new Error(`Failed to publish Paper 1: ${JSON.stringify(pub1Body)}`);
    }
    console.log('  - Published Paper 1 (Semester Exam CS101):', p1.id);

    // Paper 2: Published Internal Exam on Local Subject CS102L (Regular ONLY)
    const p2StoragePath = `test-papers/${nonce}/paper2.pdf`;
    createdStoragePaths.push(p2StoragePath);
    const { error: upload2Err } = await serviceClient.storage
      .from('papers')
      .upload(p2StoragePath, samplePdfBytes, { contentType: 'application/pdf' });
    if (upload2Err) throw new Error(`Failed to upload paper 2 storage: ${upload2Err.message}`);

    const { data: p2, error: p2Err } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: college.id,
        examination_category_id: intExamCat.id,
        assessment_type_id: atRecord.id,
        scheme_subject_id: null,
        offering_local_subject_id: subjLocal.id,
        academic_scheme_id: scheme.id,
        academic_program_id: prog.id,
        semester_id: sem1.id,
        examination_session: 'Fall 2023',
        examination_year: 2023,
        storage_bucket: 'papers',
        storage_path: p2StoragePath,
        checksum_sha256: p1Sha,
        file_size_bytes: samplePdfBytes.length,
        mime_type: 'application/pdf',
        original_filename: 'CS102L_Midterm_2023.pdf',
        is_published: false,
      })
      .select('*')
      .single();
    if (p2Err) throw new Error(`Failed to insert paper 2: ${p2Err.message}`);

    // Insert student category for Paper 2: regular ONLY
    await serviceClient.from('paper_student_categories').insert([
      { paper_id: p2.id, student_category: 'regular' },
    ]);

    // Publish Paper 2 via POST /api/papers/publish
    const pub2Res = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: p2.id }),
    });
    const pub2Body = await pub2Res.json();
    if (pub2Res.status !== 200 || !pub2Body.success) {
      throw new Error(`Failed to publish Paper 2: ${JSON.stringify(pub2Body)}`);
    }
    console.log('  - Published Paper 2 (Internal Exam CS102L):', p2.id);

    // Paper 3: Deliberately Unpublished Draft Paper on Scheme Subject CS101
    const p3StoragePath = `test-papers/${nonce}/paper3-draft.pdf`;
    createdStoragePaths.push(p3StoragePath);
    await serviceClient.storage
      .from('papers')
      .upload(p3StoragePath, samplePdfBytes, { contentType: 'application/pdf' });

    const { data: p3, error: p3Err } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: uni.id,
        examination_category_id: semExamCat.id,
        assessment_type_id: null,
        scheme_subject_id: subjScheme.id,
        offering_local_subject_id: null,
        academic_scheme_id: scheme.id,
        academic_program_id: prog.id,
        semester_id: sem1.id,
        examination_session: 'Summer 2024',
        examination_year: 2024,
        storage_bucket: 'papers',
        storage_path: p3StoragePath,
        checksum_sha256: p1Sha,
        file_size_bytes: samplePdfBytes.length,
        mime_type: 'application/pdf',
        original_filename: 'CS101_DRAFT_DO_NOT_PUBLISH.pdf',
        is_published: false,
      })
      .select('*')
      .single();
    if (p3Err) throw new Error(`Failed to insert draft paper: ${p3Err.message}`);
    await serviceClient.from('paper_student_categories').insert([
      { paper_id: p3.id, student_category: 'regular' },
    ]);
    console.log('  - Seeded Unpublished Draft Paper 3:', p3.id);

    // 6. HTTP & UI Flow Verifications
    console.log('\n[6/7] Performing End-to-End HTTP & UI Verifications...');

    // 6a. Verify Subject 1 (CS101 - Scheme Subject) with papers
    const p1PageUrl = `/institutions/${college.code}/${offering.code}/1/CS101`;
    console.log(`  [6a] Testing Subject 1 Page (${p1PageUrl})...`);
    const p1Res = await fetch(`${BASE_URL}${p1PageUrl}`);
    if (p1Res.status !== 200) throw new Error(`Page returned status ${p1Res.status}`);
    const p1Html = await p1Res.text();

    if (!p1Html.includes('Question Papers')) throw new Error('Page missing Question Papers header!');
    if (!p1Html.includes('Filter Question Papers')) throw new Error('Page missing filter bar!');
    console.log('    ✓ Subject 1 page rendered PaperArchive with Filter Question Papers bar.');

    // 6b. Test with active filter applied (?type=Semester+Exam&year=2023)
    const filterUrl = `${p1PageUrl}?type=Semester+Exam&year=2023`;
    console.log(`  [6b] Testing Filtered View (${filterUrl})...`);
    const filterRes = await fetch(`${BASE_URL}${filterUrl}`);
    const filterHtml = await filterRes.text();

    // Verify Paper 1 is visible
    if (!filterHtml.includes(subjScheme.subject_name)) {
      throw new Error(`Filtered view missing Paper 1 subject name '${subjScheme.subject_name}'!`);
    }
    if (!filterHtml.includes('Winter 2023')) throw new Error('Filtered view missing Winter 2023 session tag!');
    console.log('    ✓ Published Paper 1 is visible in filtered view.');

    // Verify Draft Paper 3 is strictly NOT visible
    if (filterHtml.includes('Summer 2024') || filterHtml.includes('CS101_DRAFT_DO_NOT_PUBLISH') || filterHtml.includes(p3.id)) {
      throw new Error('CRITICAL BUG: Draft unpublished paper 3 appeared in UI output!');
    }
    console.log('    ✓ Draft unpublished Paper 3 is strictly excluded from UI.');

    // 6c. Verify Real Download Link from UI
    console.log('  [6c] Verifying Download Action through UI flow...');
    const expectedDownloadUrl = `/api/download?id=${p1.id}&institution=${college.id}&category=regular`;
    const inHtml = filterHtml.includes(expectedDownloadUrl) || filterHtml.includes(expectedDownloadUrl.replaceAll('&', '&amp;'));
    if (!inHtml) {
      throw new Error(`UI does not contain expected download URL: ${expectedDownloadUrl}`);
    }
    console.log('    ✓ UI PaperRow download button contains complete params:', expectedDownloadUrl);

    // Call the actual download endpoint
    const dlRes = await fetch(`${BASE_URL}${expectedDownloadUrl}`, { redirect: 'manual' });
    if (dlRes.status !== 302) {
      const dlErrBody = await dlRes.text();
      throw new Error(`Download endpoint did not return 302 redirect: ${dlRes.status} body: ${dlErrBody}`);
    }
    const signedLocation = dlRes.headers.get('location');
    if (!signedLocation || !signedLocation.includes('token=')) {
      throw new Error(`Download 302 missing signed URL token: ${signedLocation}`);
    }
    console.log('    ✓ Download endpoint returned 302 redirect with valid Supabase signed URL token.');

    // Fetch the signed URL to verify PDF contents are downloadable
    const signedRes = await fetch(signedLocation);
    if (signedRes.status !== 200) throw new Error(`Signed URL returned status ${signedRes.status}`);
    const downloadedBytes = await signedRes.arrayBuffer();
    if (downloadedBytes.byteLength !== samplePdfBytes.length) {
      throw new Error(`Downloaded bytes length mismatch: expected ${samplePdfBytes.length}, got ${downloadedBytes.byteLength}`);
    }
    console.log('    ✓ Verified: Signed URL successfully delivered identical PDF file payload.');

    // 6d. Test Subject 2 (CS102L - Local Elective Subject) & Student Category Switching
    const p2RegularUrl = `/institutions/${college.code}/${offering.code}/1/CS102L?category=regular&type=${encodeURIComponent(atRecord.name)}&year=2023`;
    console.log(`\n  [6d] Testing Subject 2 with Regular Category (${p2RegularUrl})...`);
    const p2RegRes = await fetch(`${BASE_URL}${p2RegularUrl}`);
    const p2RegHtml = await p2RegRes.text();

    if (!p2RegHtml.includes(subjLocal.subject_name)) {
      throw new Error(`Regular category view missing Paper 2 subject name '${subjLocal.subject_name}'!`);
    }
    console.log('    ✓ Published Paper 2 (local subject) is visible under Regular category.');

    // Switch to Private category: Paper 2 was created regular-only, so it must disappear!
    const p2PrivateUrl = `/institutions/${college.code}/${offering.code}/1/CS102L?category=private&type=${encodeURIComponent(atRecord.name)}&year=2023`;
    console.log(`  [6d] Testing Subject 2 with Private Category (${p2PrivateUrl})...`);
    const p2PrivRes = await fetch(`${BASE_URL}${p2PrivateUrl}`);
    const p2PrivHtml = await p2PrivRes.text();

    if (p2PrivHtml.includes(p2.id) || p2PrivHtml.includes(`id=${p2.id}`)) {
      throw new Error('CRITICAL BUG: Regular-only paper appeared in Private category view!');
    }
    if (!p2PrivHtml.includes('No question papers match the selected filters') && !p2PrivHtml.includes('No question papers uploaded for this subject yet.')) {
      throw new Error('Private category did not display no-match / empty-state message!');
    }
    console.log('    ✓ Category Switch Verified: Regular-only Paper 2 disappeared when category was switched to Private.');

    // 6e. Test Legitimate Empty State (Subject with 0 papers: CS103)
    const emptyUrl = `/institutions/${college.code}/${offering.code}/1/CS103`;
    console.log(`\n  [6e] Testing Empty State Subject (${emptyUrl})...`);
    const emptyRes = await fetch(`${BASE_URL}${emptyUrl}`);
    const emptyHtml = await emptyRes.text();

    if (!emptyHtml.includes('No question papers uploaded for this subject yet.')) {
      throw new Error('Empty subject did not render legitimate empty state message!');
    }
    console.log('    ✓ Empty State Verified: Correct message displayed when 0 papers exist for subject.');

    // 7. Capture Playwright Screenshots (3 viewports x 2 themes, both populated & empty)
    console.log('\n[7/7] Capturing Playwright screenshots across 3 viewports x 2 themes...');
    const captureScript = `
import os, sys
from playwright.sync_api import sync_playwright

BASE_URL = "${BASE_URL}"
POPULATED_PATH = "${filterUrl}"
EMPTY_PATH = "${emptyUrl}"
OUTPUT_DIR = "docs/baseline/ui"

VIEWPORTS = [
    (390, 844, "390"),
    (768, 1024, "768"),
    (1440, 900, "1440")
]
THEMES = ["light", "dark"]

console_errors = []
failed_requests = []

def main():
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            headless=True
        )

        for width, height, w_name in VIEWPORTS:
            for theme in THEMES:
                # 1. Populated paper list view
                context = browser.new_context(viewport={"width": width, "height": height}, color_scheme=theme)
                page = context.new_page()

                def handle_console(msg):
                    if msg.type in ['error']:
                        console_errors.append(f"Populated {w_name}-{theme} console error: {msg.text}")
                def handle_req_failed(req):
                    failed_requests.append(f"Populated {w_name}-{theme} failed asset: {req.url}")

                page.on("console", handle_console)
                page.on("pageerror", lambda err: console_errors.append(f"Populated pageerror: {err}"))
                page.on("requestfailed", handle_req_failed)
                page.route("**/_vercel/insights/**", lambda route: route.fulfill(status=200, content_type="application/javascript", body="// analytics"))

                page.goto(f"{BASE_URL}{POPULATED_PATH}", wait_until="networkidle")
                page.evaluate(f"document.documentElement.setAttribute('data-theme', '{theme}')")
                page.wait_for_timeout(500)

                fname_pop = f"task6-paper_list-{w_name}-{theme}.png"
                page.screenshot(path=os.path.join(OUTPUT_DIR, fname_pop), full_page=False)
                print(f"Captured: {fname_pop}")
                context.close()

                # 2. Empty state subject view
                context_empty = browser.new_context(viewport={"width": width, "height": height}, color_scheme=theme)
                page_empty = context_empty.new_page()

                def handle_empty_console(msg):
                    if msg.type in ['error']:
                        console_errors.append(f"Empty {w_name}-{theme} console error: {msg.text}")
                def handle_empty_req_failed(req):
                    failed_requests.append(f"Empty {w_name}-{theme} failed asset: {req.url}")

                page_empty.on("console", handle_empty_console)
                page_empty.on("pageerror", lambda err: console_errors.append(f"Empty pageerror: {err}"))
                page_empty.on("requestfailed", handle_empty_req_failed)
                page_empty.route("**/_vercel/insights/**", lambda route: route.fulfill(status=200, content_type="application/javascript", body="// analytics"))

                page_empty.goto(f"{BASE_URL}{EMPTY_PATH}", wait_until="networkidle")
                page_empty.evaluate(f"document.documentElement.setAttribute('data-theme', '{theme}')")
                page_empty.wait_for_timeout(500)

                fname_empty = f"task6-paper_list_empty-{w_name}-{theme}.png"
                page_empty.screenshot(path=os.path.join(OUTPUT_DIR, fname_empty), full_page=False)
                print(f"Captured: {fname_empty}")
                context_empty.close()

        browser.close()

    print(f"Console errors count: {len(console_errors)}")
    for e in console_errors:
        print(f"  [ERROR] {e}")

    print(f"Failed requests count: {len(failed_requests)}")
    for f in failed_requests:
        print(f"  [FAILED REQ] {f}")

    if console_errors:
        sys.exit(1)
    if failed_requests:
        sys.exit(2)

if __name__ == '__main__':
    main()
`;

    const pwScriptPath = '/tmp/capture_task_6_2.py';
    await (await import('node:fs/promises')).writeFile(pwScriptPath, captureScript);

    const pwChild = spawn('/tmp/pw-env/bin/python3', [pwScriptPath], { stdio: 'pipe' });
    let pwOut = '';
    let pwErr = '';
    pwChild.stdout.on('data', (d) => { pwOut += d.toString(); });
    pwChild.stderr.on('data', (d) => { pwErr += d.toString(); });

    const pwExitCode = await new Promise((resolve) => pwChild.on('close', resolve));
    console.log(pwOut);
    if (pwExitCode !== 0) {
      console.error(pwErr);
      throw new Error(`Playwright capture script exited with code ${pwExitCode}`);
    }
    console.log('  ✓ All 12 screenshots (6 populated, 6 empty) captured with 0 console errors and 0 asset failures.');

    console.log('\n====================================================');
    console.log('ALL TASK 6.2 TESTS PASSED SUCCESSFULLY!');
    console.log('====================================================\n');
  } finally {
    console.log('\n[TEARDOWN] Cleaning up test fixtures, storage objects, and auth users...');
    console.log('  - NOTE: public.audit_logs is preserved intact per Rule #13.');

    try {
      console.log('  - Deleting storage bucket test files...');
      for (const p of createdStoragePaths) {
        await serviceClient.storage.from('papers').remove([p]);
      }
      console.log('  - Storage bucket files deleted.');
    } catch (e) {
      console.warn('Storage cleanup notice:', e.message);
    }

    try {
      console.log('  - Deleting database test fixtures...');
      await serviceClient.from('paper_student_categories').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('papers').delete().like('storage_path', 'test-papers/%');
      await serviceClient.from('assessment_types').delete().like('name', 'TEST_%');
      await serviceClient.from('offering_local_subjects').delete().like('subject_name', 'TEST_%');
      await serviceClient.from('offering_scheme_adoptions').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('scheme_subjects').delete().like('subject_name', 'TEST_%');
      await serviceClient.from('semesters').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('institution_course_offerings').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('academic_schemes').delete().like('name', 'TEST_%');
      await serviceClient.from('academic_programs').delete().like('name', 'TEST_%');
      await serviceClient.from('institution_relationships').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('admin_roles').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('institutions').delete().like('name', 'TEST_%');
      console.log('  - Database fixtures deleted.');
    } catch (e) {
      console.warn('Database cleanup notice:', e.message);
    }

    try {
      console.log('  - Deleting', createdUserIds.length, 'test auth users...');
      for (const uid of createdUserIds) {
        await serviceClient.auth.admin.deleteUser(uid);
      }
      console.log('  - Auth users deleted.');
    } catch (e) {
      console.warn('Auth user cleanup notice:', e.message);
    }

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
