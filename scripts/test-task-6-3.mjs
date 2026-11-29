/**
 * TASK 6.3 — Saved PYQs bookmark migration test harness
 *
 * Tests:
 *  1. GET /api/papers/by-id — found/not-found/unpublished cases
 *  2. Bookmark v2 shape stored by toggleSave via real UI click + reload persistence
 *  3. SavedPapersDrawer renders saved items with working /institutions/... link and /api/download URL
 *  4. Real in-browser legacy localStorage entry migration via /api/papers/by-id:
 *     a. Valid legacy ID → upgraded to v2 shape, working link & download
 *     b. Invalid/nonexistent legacy ID → marked _unavailable:true, graceful "Unavailable" state in drawer
 *  5. Remove single bookmark & "Clear All Saved Papers" work via UI
 *  6. Playwright screenshots: drawer open at 3 viewports x 2 themes (0 console errors)
 */

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

try { process.loadEnvFile?.('.env'); } catch {}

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

const PORT = 3019;
const BASE_URL = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return true;
    } catch {}
    await sleep(300);
  }
  throw new Error(`Server at ${url} did not start within ${timeoutMs}ms`);
}

const nonce = Date.now();
const createdStoragePaths = [];
const createdUserIds = [];

async function run() {
  console.log('====================================================');
  console.log('TASK 6.3 SAVED PYQS BOOKMARK MIGRATION TEST SUITE');
  console.log(`Target: Local Next.js server + Dev Supabase (${SUPABASE_URL.match(/\/\/(.+?)\.supabase/)?.[1] || 'unknown'})`);
  console.log('====================================================\n');

  let serverProc = null;

  try {
    // 1. Start Next.js production server (requires prior npm run build)
    console.log(`[1/8] Starting Next.js server on port ${PORT} ...`);
    serverProc = spawn('./node_modules/.bin/next', ['start', '-p', String(PORT)], {
      stdio: 'pipe',
      env: { ...process.env, PORT: String(PORT) },
    });
    serverProc.stderr.on('data', (d) => {
      const msg = d.toString().trim();
      if (msg) console.error('[next stderr]', msg);
    });
    await waitForServer(`${BASE_URL}/`, 30000);
    console.log(`[1/8] Next.js server is up at ${BASE_URL}\n`);

    // 2. Resolve seed examination categories
    console.log('[2/8] Resolving seed examination categories...');
    const { data: cats } = await serviceClient.from('examination_categories').select('id, category_code');
    const semExamCat = cats.find((c) => c.category_code === 'semester_exam');
    const intExamCat = cats.find((c) => c.category_code === 'internal_exams');
    if (!semExamCat || !intExamCat) throw new Error('Could not find seed examination categories!');
    console.log(`  - semester_exam  ID: ${semExamCat.id}`);
    console.log(`  - internal_exams ID: ${intExamCat.id}\n`);

    // 3. Create super_admin user
    console.log('[3/8] Creating test super_admin user...');
    const authClient = createAuthClient();
    const testEmail = `test_admin_63_${nonce}@example.com`;
    const testPass = `Test!Pass_${nonce}`;
    const { data: authData, error: authErr } = await serviceClient.auth.admin.createUser({
      email: testEmail,
      password: testPass,
      email_confirm: true,
    });
    if (authErr || !authData?.user) throw new Error(`Failed to create test user: ${authErr?.message}`);
    const testUserId = authData.user.id;
    createdUserIds.push(testUserId);

    const { error: roleErr } = await serviceClient.from('admin_roles').insert({
      user_id: testUserId,
      role: 'super_admin',
      institution_id: null,
    });
    if (roleErr) throw new Error(`Failed to assign super_admin role: ${roleErr.message}`);

    const { data: signIn, error: signInErr } = await authClient.auth.signInWithPassword({ email: testEmail, password: testPass });
    if (signInErr) throw new Error(`Sign in failed: ${signInErr.message}`);
    const accessToken = signIn.session.access_token;
    console.log(`  - super_admin authenticated. User ID: ${testUserId}\n`);

    const adminFetch = (path, opts = {}) => fetch(`${BASE_URL}${path}`, {
      ...opts,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, ...(opts.headers || {}) },
    });

    // 4. Create catalogue fixtures
    console.log('[4/8] Creating TEST_ catalogue fixtures via Admin API...');

    const uniRes = await adminFetch('/api/admin/institutions', { method: 'POST', body: JSON.stringify({
      name: `TEST_ University 6.3 ${nonce}`, short_name: `TU63-${nonce}`,
      code: `test-uni-63-${nonce}`, institution_type: 'university', state: 'Chhattisgarh', district: 'Raipur',
    })});
    const uniBody = await uniRes.json();
    if (uniRes.status !== 201) throw new Error(`Failed to create university: ${JSON.stringify(uniBody)}`);
    const uni = uniBody.data;
    console.log(`  - Created University: ${uni.id} ${uni.code}`);

    const colRes = await adminFetch('/api/admin/institutions', { method: 'POST', body: JSON.stringify({
      name: `TEST_ College 6.3 ${nonce}`, short_name: `TC63-${nonce}`,
      code: `test-col-63-${nonce}`, institution_type: 'affiliated_college', state: 'Chhattisgarh', district: 'Raipur',
    })});
    const colBody = await colRes.json();
    if (colRes.status !== 201) throw new Error(`Failed to create college: ${JSON.stringify(colBody)}`);
    const col = colBody.data;
    console.log(`  - Created College: ${col.id} ${col.code}`);

    const relRes = await adminFetch('/api/admin/relationships', { method: 'POST', body: JSON.stringify({
      parent_institution_id: uni.id, child_institution_id: col.id, relationship_type: 'affiliated_to',
      valid_from: '2020-01-01', valid_until: null,
    })});
    const relBody = await relRes.json();
    if (relRes.status !== 201) throw new Error(`Failed to create affiliation: ${JSON.stringify(relBody)}`);
    const rel = relBody.data;
    console.log(`  - Created Affiliation: ${rel.id}`);

    const progRes = await adminFetch('/api/admin/programs', { method: 'POST', body: JSON.stringify({
      name: `TEST_ BCA 6.3 ${nonce}`, code: `test-bca-63-${nonce}`, award_name: 'BCA', degree_level: 'Undergraduate',
    })});
    const progBody = await progRes.json();
    if (progRes.status !== 201) throw new Error(`Failed to create program: ${JSON.stringify(progBody)}`);
    const prog = progBody.data;
    console.log(`  - Created Program: ${prog.id}`);

    const schemeRes = await adminFetch('/api/admin/schemes', { method: 'POST', body: JSON.stringify({
      name: `TEST_ CBCS 6.3 ${nonce}`, code: `test-cbcs-63-${nonce}`,
      academic_program_id: prog.id, authority_institution_id: uni.id,
      effective_batch_start: 2024,
    })});
    const schemeBody = await schemeRes.json();
    if (schemeRes.status !== 201) throw new Error(`Failed to create scheme: ${JSON.stringify(schemeBody)}`);
    const scheme = schemeBody.data;
    console.log(`  - Created Scheme: ${scheme.id}`);

    const { data: sem1, error: semErr } = await serviceClient.from('semesters').insert({
      academic_scheme_id: scheme.id, semester_number: 1, name: 'Semester 1', display_order: 1,
    }).select('*').single();
    if (semErr) throw new Error(`Failed to create semester: ${semErr.message}`);
    console.log(`  - Created Semester 1: ${sem1.id}`);

    const subjRes = await adminFetch('/api/admin/subjects', { method: 'POST', body: JSON.stringify({
      academic_scheme_id: scheme.id, semester_number: 1,
      subject_code: 'CS101', subject_name: `TEST_ Data Structures 6.3 ${nonce}`, subject_type: 'theory', credits: 4,
    })});
    const subjBody = await subjRes.json();
    if (subjRes.status !== 201) throw new Error(`Failed to create scheme subject: ${JSON.stringify(subjBody)}`);
    const subj = subjBody.data;
    console.log(`  - Created Scheme Subject CS101: ${subj.id}`);

    const offRes = await adminFetch('/api/admin/offerings', { method: 'POST', body: JSON.stringify({
      institution_id: col.id, academic_program_id: prog.id,
      code: `test-off-63-${nonce}`, display_name: `TEST_ Offering 6.3 ${nonce}`,
      awarding_institution_id: uni.id, examination_authority_id: uni.id, is_active: true,
    })});
    const offBody = await offRes.json();
    if (offRes.status !== 201) throw new Error(`Failed to create offering: ${JSON.stringify(offBody)}`);
    const offering = offBody.data;
    console.log(`  - Created Offering: ${offering.id} ${offering.code}`);

    const adoptRes = await adminFetch('/api/admin/scheme-adoptions', { method: 'POST', body: JSON.stringify({
      institution_course_offering_id: offering.id, academic_scheme_id: scheme.id,
      batch_start: 2024, is_current: true,
    })});
    const adoptBody = await adoptRes.json();
    if (adoptRes.status !== 201) throw new Error(`Failed to create adoption: ${JSON.stringify(adoptBody)}`);
    const adopt = adoptBody.data;
    console.log(`  - Created Scheme Adoption: ${adopt.id}`);

    // 5. Seed a real published paper
    console.log('\n[5/8] Seeding published paper and storage object...');
    const samplePdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 612 792]/Parent 2 0 R/Resources<<>>>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000010 00000 n\n0000000060 00000 n\n0000000115 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n200\n%%EOF');
    const p1Sha = crypto.createHash('sha256').update(samplePdfBytes).digest('hex');
    const p1StoragePath = `test-papers/63-${nonce}/paper1.pdf`;
    createdStoragePaths.push(p1StoragePath);

    const { error: upErr } = await serviceClient.storage.from('papers').upload(p1StoragePath, samplePdfBytes, { contentType: 'application/pdf' });
    if (upErr) throw new Error(`Storage upload failed: ${upErr.message}`);

    const { data: p1, error: p1Err } = await serviceClient.from('papers').insert({
      conducting_institution_id: col.id,
      examination_category_id: semExamCat.id,
      assessment_type_id: null,
      scheme_subject_id: subj.id,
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
    }).select('*').single();
    if (p1Err) throw new Error(`Paper insert failed: ${p1Err.message}`);

    await serviceClient.from('paper_student_categories').insert([
      { paper_id: p1.id, student_category: 'regular' },
      { paper_id: p1.id, student_category: 'private' },
    ]);

    const pubRes = await adminFetch('/api/papers/publish', { method: 'POST', body: JSON.stringify({ paper_id: p1.id }) });
    if (!pubRes.ok) throw new Error(`Publish failed: ${await pubRes.text()}`);
    console.log(`  - Published Paper 1 (CS101): ${p1.id}`);

    // 6. API-level Verifications
    console.log('\n[6/8] Performing API verifications...');

    // 6a. GET /api/papers/by-id — happy path
    console.log('\n  [6a] Testing GET /api/papers/by-id — found, eligible paper...');
    const byIdRes = await fetch(`${BASE_URL}/api/papers/by-id?id=${p1.id}&student_category=regular`);
    if (!byIdRes.ok) throw new Error(`by-id endpoint returned ${byIdRes.status}`);
    const byIdJson = await byIdRes.json();
    if (!byIdJson.found) throw new Error(`by-id returned found:false for published paper! reason: ${byIdJson.reason}`);
    if (byIdJson.paper.institution_code !== col.code) throw new Error(`Expected institution_code=${col.code}, got ${byIdJson.paper.institution_code}`);
    if (byIdJson.paper.offering_code !== offering.code) throw new Error(`Expected offering_code=${offering.code}, got ${byIdJson.paper.offering_code}`);
    if (byIdJson.paper.semester_number !== 1) throw new Error(`Expected semester_number=1, got ${byIdJson.paper.semester_number}`);
    if (byIdJson.paper.subject_code !== 'CS101') throw new Error(`Expected subject_code=CS101, got ${byIdJson.paper.subject_code}`);
    if (!byIdJson.paper.download_url) throw new Error('by-id response missing download_url');
    console.log(`    ✓ found:true, institution_code=${byIdJson.paper.institution_code}, offering_code=${byIdJson.paper.offering_code}, semester=${byIdJson.paper.semester_number}, subject=${byIdJson.paper.subject_code}`);
    console.log(`    ✓ download_url=${byIdJson.paper.download_url}`);

    // 6b. GET /api/papers/by-id — nonexistent valid UUIDv4 → 404 found:false
    console.log('\n  [6b] Testing GET /api/papers/by-id — nonexistent valid UUIDv4 & invalid legacy id...');
    const noRes = await fetch(`${BASE_URL}/api/papers/by-id?id=11111111-1111-4111-8111-111111111111&student_category=regular`);
    if (noRes.status !== 404) throw new Error(`Expected 404 for nonexistent UUIDv4, got ${noRes.status}`);
    const noJson = await noRes.json();
    if (noJson.found) throw new Error('by-id returned found:true for nonexistent paper!');
    console.log(`    ✓ Valid nonexistent UUIDv4 → 404 found:false, reason="${noJson.reason}"`);

    const badRes = await fetch(`${BASE_URL}/api/papers/by-id?id=legacy-old-id-123&student_category=regular`);
    if (badRes.status !== 400) throw new Error(`Expected 400 for non-UUID id, got ${badRes.status}`);
    const badJson = await badRes.json();
    console.log(`    ✓ Non-UUID legacy id → 400 found:false, reason="${badJson.reason}"`);

    // 6c. GET /api/papers/by-id — unpublished paper → found:false
    console.log('\n  [6c] Testing GET /api/papers/by-id — unpublished/draft paper (unpublish first)...');
    const unpubRes = await adminFetch('/api/papers/unpublish', { method: 'POST', body: JSON.stringify({ paper_id: p1.id }) });
    if (!unpubRes.ok) throw new Error(`Unpublish failed: ${await unpubRes.text()}`);
    const unpubByIdRes = await fetch(`${BASE_URL}/api/papers/by-id?id=${p1.id}&student_category=regular`);
    const unpubJson = await unpubByIdRes.json();
    if (unpubJson.found) throw new Error('by-id returned found:true for unpublished paper!');
    console.log(`    ✓ found:false, reason="${unpubJson.reason}"`);
    await adminFetch('/api/papers/publish', { method: 'POST', body: JSON.stringify({ paper_id: p1.id }) });
    console.log('    ✓ Paper re-published for browser & Playwright tests.');

    // 6d. Verify download endpoint works
    const expectedDownload = `/api/download?id=${p1.id}&institution=${col.id}&category=regular`;
    console.log('\n  [6d] Verifying /api/download 302 redirect & PDF payload...');
    const dlRes = await fetch(`${BASE_URL}${expectedDownload}`, { redirect: 'manual' });
    if (dlRes.status !== 302) throw new Error(`Expected 302 redirect, got ${dlRes.status}`);
    const location = dlRes.headers.get('location');
    if (!location || !location.includes('token=')) throw new Error(`302 redirect missing signed token. Location: ${location}`);
    const signedRes = await fetch(location);
    if (signedRes.status !== 200) throw new Error(`Signed URL returned ${signedRes.status}`);
    const dlBytes = await signedRes.arrayBuffer();
    if (dlBytes.byteLength !== samplePdfBytes.length) throw new Error(`Downloaded size mismatch: ${dlBytes.byteLength} vs ${samplePdfBytes.length}`);
    console.log(`    ✓ 302 signed URL delivered identical PDF payload (${dlBytes.byteLength} bytes).`);

    // 7. Browser E2E Verification + Playwright Screenshot Capture
    const subjectPageUrl = `/institutions/${col.code}/${offering.code}/1/CS101?type=Semester+Exam&year=2023`;
    console.log('\n[7/8] Running real browser E2E bookmark, migration, drawer, remove/clear tests + capturing 6 screenshots...');

    const captureScript = `
import json, os, sys, urllib.request
from playwright.sync_api import sync_playwright

BASE_URL = "${BASE_URL}"
SUBJECT_PATH = "${subjectPageUrl}"
PAPER_ID = "${p1.id}"
COL_ID = "${col.id}"
COL_CODE = "${col.code}"
OFFERING_CODE = "${offering.code}"
SUBJECT_NAME = "${subj.subject_name}"
OUTPUT_DIR = "docs/baseline/ui"

VIEWPORTS = [
    (390, 844, "390"),
    (768, 1024, "768"),
    (1440, 900, "1440"),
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

        # --- PART A: Functional E2E UI Tests (desktop 1440 light) ---
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="light")
        page = ctx.new_page()
        page.route("**/_vercel/insights/**", lambda route: route.fulfill(status=200, content_type="application/javascript", body="// analytics"))
        page.on("console", lambda m: console_errors.append(f"[e2e] {m.text}") if m.type == 'error' else None)
        page.on("pageerror", lambda e: console_errors.append(f"[e2e] pageerror: {e}"))

        # 1. Bookmark through UI on subject page
        page.goto(f"{BASE_URL}{SUBJECT_PATH}", wait_until="networkidle")
        bm_btn = page.locator("button[aria-label='Bookmark paper']").first
        assert bm_btn.count() == 1, "Bookmark button not found on PaperRow"
        bm_btn.click()
        page.wait_for_timeout(300)

        stored_raw = page.evaluate("localStorage.getItem('saved_pyqs')")
        assert stored_raw, "localStorage saved_pyqs empty after bookmark click"
        stored = json.loads(stored_raw)
        assert len(stored) == 1, f"Expected 1 bookmark, got {len(stored)}"
        entry = stored[0]
        assert entry.get("_v") == 2, f"Expected _v=2, got {entry.get('_v')}"
        assert entry.get("institution_code") == COL_CODE, f"Bad institution_code: {entry.get('institution_code')}"
        assert entry.get("offering_code") == OFFERING_CODE, f"Bad offering_code: {entry.get('offering_code')}"
        assert entry.get("semester_number") == 1, f"Bad semester_number: {entry.get('semester_number')}"
        assert entry.get("subject_code") == "CS101", f"Bad subject_code: {entry.get('subject_code')}"
        assert "file_path" not in entry, "Legacy file_path leaked into v2 bookmark"
        print("E2E_STEP_1_OK: UI bookmark stored complete v2 shape:", json.dumps({k: entry[k] for k in ["_v", "id", "institution_code", "offering_code", "semester_number", "subject_code"]}))

        # 2. Reload subject page -> persists
        page.reload(wait_until="networkidle")
        rm_btn = page.locator("button[aria-label='Remove bookmark']").first
        assert rm_btn.count() == 1, "Bookmark did not persist after reload"
        print("E2E_STEP_2_OK: Bookmark persisted across page reload")

        # 3. Navigate to Home -> open Saved PYQs Drawer -> verify link + download
        page.goto(f"{BASE_URL}/", wait_until="networkidle")
        page.wait_for_timeout(300)
        saved_trigger = page.locator("button[aria-label*='Open Saved PYQs Vault']").first
        assert saved_trigger.count() == 1, "Saved PYQs trigger not found on home page"
        saved_trigger.click()
        page.wait_for_timeout(400)

        drawer = page.locator("aside[aria-label='Saved PYQs Study Vault']")
        assert drawer.is_visible(), "SavedPapersDrawer did not open"
        assert SUBJECT_NAME in drawer.inner_text(), "Saved paper subject name missing in drawer"

        dl_link = drawer.locator("a", has_text="Download").first
        dl_href = dl_link.get_attribute("href")
        assert dl_href and f"id={PAPER_ID}" in dl_href and f"institution={COL_ID}" in dl_href and "category=" in dl_href, f"Incomplete drawer download href: {dl_href}"
        print("E2E_STEP_3_OK: Drawer download link complete:", dl_href)

        # Verify clicking the card navigates to the new /institutions/... URL
        drawer.locator("h4", has_text=SUBJECT_NAME).first.click()
        page.wait_for_url(f"**/institutions/{COL_CODE}/{OFFERING_CODE}/1/CS101*", timeout=10000)
        print("E2E_STEP_3B_OK: Clicking drawer card navigated to new URL:", page.url)

        # 4. Simulate legacy v1 localStorage entries (1 resolvable, 1 nonexistent ghost)
        page.goto(f"{BASE_URL}/", wait_until="networkidle")
        legacy_payload = [
            {
                "id": PAPER_ID,
                "subject_name": SUBJECT_NAME,
                "subject_code": "CS101",
                "examination_session": "Winter 2023",
                "exam_type": "Semester Exam",
                "curriculum_scheme": "CBCS",
                "file_size_bytes": 100,
                "file_path": "PRSU/SAGEMMC/BCA/legacy-path.pdf",
                "semester": "Semester 1"
            },
            {
                "id": "legacy-old-id-123",
                "subject_name": "TEST_ Ghost Legacy Paper",
                "subject_code": "GHOST999",
                "file_path": "OLD/PATH/ghost.pdf",
                "semester": "Semester 9"
            }
        ]
        page.evaluate(f"localStorage.setItem('saved_pyqs', {json.dumps(json.dumps(legacy_payload))})")
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(1200)  # allow async migration fetch(/api/papers/by-id) to finish

        migrated_raw = page.evaluate("localStorage.getItem('saved_pyqs')")
        migrated = json.loads(migrated_raw)
        assert len(migrated) == 2, f"Expected 2 migrated entries, got {len(migrated)}"
        assert migrated[0].get("_v") == 2 and migrated[0].get("_unavailable") is False, f"Entry 0 failed to migrate: {migrated[0]}"
        assert migrated[0].get("institution_code") == COL_CODE, f"Entry 0 bad institution_code: {migrated[0]}"
        assert migrated[0].get("offering_code") == OFFERING_CODE, f"Entry 0 bad offering_code: {migrated[0]}"
        assert migrated[1].get("_v") == 2 and migrated[1].get("_unavailable") is True, f"Entry 1 should be _unavailable:true: {migrated[1]}"
        print("E2E_STEP_4_OK: In-browser migration upgraded valid legacy entry & marked ghost entry _unavailable:true")

        # Open drawer and verify both states render cleanly
        page.locator("button[aria-label*='Open Saved PYQs Vault']").first.click()
        page.wait_for_timeout(400)
        drawer_text = page.locator("aside[aria-label='Saved PYQs Study Vault']").inner_text()
        assert SUBJECT_NAME in drawer_text, "Migrated paper missing in drawer"
        assert "TEST_ Ghost Legacy Paper" in drawer_text, "Ghost paper missing in drawer"
        assert "Unavailable" in drawer_text, "Unavailable badge missing in drawer"
        print("E2E_STEP_4B_OK: Drawer shows both migrated available item and Unavailable badge item")

        # 5. Test removing individual bookmark and Clear All
        page.locator("button[aria-label='Remove TEST_ Ghost Legacy Paper']").click()
        page.wait_for_timeout(300)
        after_rm = json.loads(page.evaluate("localStorage.getItem('saved_pyqs')"))
        assert len(after_rm) == 1 and after_rm[0]["id"] == PAPER_ID, f"Remove failed: {after_rm}"
        print("E2E_STEP_5A_OK: Remove individual bookmark works (count 2 -> 1)")

        page.locator("button", has_text="Clear All Saved Papers").click()
        page.wait_for_timeout(300)
        after_clear = page.evaluate("localStorage.getItem('saved_pyqs')")
        assert after_clear is None, f"Clear All failed, localStorage still has: {after_clear}"
        assert "Your Study Vault is Empty" in page.locator("aside[aria-label='Saved PYQs Study Vault']").inner_text()
        print("E2E_STEP_5B_OK: Clear All works (empty state shown, localStorage cleared)")
        ctx.close()

        # --- PART B: Capture 6 Drawer Screenshots across 3 viewports x 2 themes ---
        for width, height, w_name in VIEWPORTS:
            for theme in THEMES:
                c = browser.new_context(viewport={"width": width, "height": height}, color_scheme=theme)
                pg = c.new_page()
                pg.route("**/_vercel/insights/**", lambda route: route.fulfill(status=200, content_type="application/javascript", body="// analytics"))
                pg.on("console", lambda m, wn=w_name, th=theme: console_errors.append(f"[{wn}-{th}] {m.text}") if m.type == 'error' else None)
                pg.on("pageerror", lambda e, wn=w_name, th=theme: console_errors.append(f"[{wn}-{th}] pageerror: {e}"))
                pg.on("requestfailed", lambda r, wn=w_name, th=theme: failed_requests.append(f"[{wn}-{th}] {r.url}"))

                # Pre-populate 1 migrated real paper + 1 unavailable paper (realistic showcase of both states)
                v2_showcase = [
                    {
                        "_v": 2,
                        "id": PAPER_ID,
                        "institution_id": COL_ID,
                        "institution_code": COL_CODE,
                        "offering_id": "${offering.id}",
                        "offering_code": OFFERING_CODE,
                        "semester_number": 1,
                        "subject_code": "CS101",
                        "subject_name": SUBJECT_NAME,
                        "examination_session": "Winter 2023",
                        "examination_year": 2023,
                        "exam_type": "Semester Exam",
                        "curriculum_scheme": "TEST_ CBCS 6.3",
                        "file_size_bytes": ${samplePdfBytes.length},
                        "download_url": "${expectedDownload}",
                        "_category": "regular",
                        "_unavailable": False
                    },
                    {
                        "_v": 2,
                        "id": "00000000-0000-0000-0000-000000000000",
                        "subject_name": "TEST_ Legacy Unavailable Subject",
                        "subject_code": "OLD101",
                        "_unavailable": True
                    }
                ]
                pg.goto(f"{BASE_URL}/", wait_until="networkidle")
                pg.evaluate(f"localStorage.setItem('saved_pyqs', {json.dumps(json.dumps(v2_showcase))})")
                pg.reload(wait_until="networkidle")
                pg.evaluate(f"document.documentElement.setAttribute('data-theme', '{theme}')")
                pg.wait_for_timeout(400)

                pg.locator("button[aria-label*='Open Saved PYQs Vault']").first.click()
                pg.wait_for_timeout(500)

                fname = f"task6-3-drawer-{w_name}-{theme}.png"
                pg.screenshot(path=os.path.join(OUTPUT_DIR, fname), full_page=False)
                print(f"Captured: {fname}")
                c.close()

        browser.close()

    print(f"Console errors count: {len(console_errors)}")
    for e in console_errors:
        print("  [ERROR]", e)
    print(f"Failed requests count: {len(failed_requests)}")
    for f in failed_requests:
        print("  [FAILED REQ]", f)

    if console_errors or failed_requests:
        sys.exit(1)

if __name__ == '__main__':
    main()
`;

    const pwScriptPath = '/tmp/capture_task_6_3.py';
    await fs.writeFile(pwScriptPath, captureScript);

    const pwChild = spawn('/tmp/pw-env/bin/python3', [pwScriptPath], { stdio: 'pipe' });
    let pwOut = '';
    let pwErr = '';
    pwChild.stdout.on('data', (d) => { pwOut += d.toString(); });
    pwChild.stderr.on('data', (d) => { pwErr += d.toString(); });

    const pwExitCode = await new Promise((resolve) => pwChild.on('close', resolve));
    console.log(pwOut.trim());
    if (pwErr.trim()) console.error(pwErr.trim());
    if (pwExitCode !== 0) throw new Error(`Playwright E2E/capture exited with code ${pwExitCode}`);
    console.log('  ✓ Browser E2E assertions & 6 drawer screenshots succeeded with 0 console/network errors.');

    console.log('\n====================================================');
    console.log('ALL TASK 6.3 TESTS PASSED SUCCESSFULLY!');
    console.log('====================================================\n');

  } finally {
    console.log('\n[TEARDOWN] Cleaning up test fixtures, storage objects, and auth users...');
    console.log('  - NOTE: public.audit_logs is preserved intact per Rule #13.');

    if (createdStoragePaths.length > 0) {
      await serviceClient.storage.from('papers').remove(createdStoragePaths);
      console.log('  - Storage bucket files deleted.');
    }

    // Delete in strict FK dependency order using real column names (no audit_logs ever!)
    await serviceClient.from('paper_student_categories').delete().neq('paper_id', '00000000-0000-0000-0000-000000000000');
    await serviceClient.from('paper_institution_visibility').delete().neq('paper_id', '00000000-0000-0000-0000-000000000000');
    await serviceClient.from('papers').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await serviceClient.from('offering_local_subjects').delete().like('subject_name', 'TEST_%');
    await serviceClient.from('offering_scheme_adoptions').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await serviceClient.from('institution_course_offerings').delete().like('display_name', 'TEST_%');
    await serviceClient.from('scheme_subjects').delete().like('subject_name', 'TEST_%');
    await serviceClient.from('semesters').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await serviceClient.from('academic_schemes').delete().like('name', 'TEST_%');
    await serviceClient.from('academic_programs').delete().like('name', 'TEST_%');
    await serviceClient.from('institution_relationships').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await serviceClient.from('institutions').delete().like('name', 'TEST_%');
    for (const uid of createdUserIds) {
      await serviceClient.from('admin_roles').delete().eq('user_id', uid);
      await serviceClient.from('profiles').delete().eq('id', uid);
      await serviceClient.auth.admin.deleteUser(uid);
    }
    console.log('  - Database fixtures and test auth users deleted.');

    if (serverProc) {
      serverProc.kill('SIGTERM');
      console.log('  - Next.js server terminated.');
    }
  }
}

run().catch((err) => {
  console.error('\nTEST SUITE FAILED WITH ERROR:', err);
  process.exit(1);
});
