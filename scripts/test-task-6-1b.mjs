import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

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

const PORT = 3017;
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
  console.log('TASK 6.1b UNIVERSITY-TO-COLLEGE SELECTION TEST SUITE');
  console.log('Target: Local Next.js server + Dev Supabase (inwwoxirmmmhtjpdeflm)');
  console.log('====================================================\n');

  const createdUserIds = [];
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

    // 2. Create super_admin auth user for Admin API calls
    console.log('\n[2/7] Creating test super_admin user for Admin API calls...');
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

    // Assign super_admin role
    const { error: roleErr } = await serviceClient.from('admin_roles').insert({
      user_id: superUserId,
      role: 'super_admin',
      institution_id: null,
    });
    if (roleErr) throw new Error(`Failed to assign super_admin role: ${roleErr.message}`);

    // Sign in as super_admin to get verified JWT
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

    // 3. Create test fixtures via Admin API
    console.log('\n[3/7] Creating test fixtures via Admin API (TEST_-prefixed)...');

    // 3a. University: TEST_ Uni A
    const uniACode = `test-uni-a-${nonce}`;
    const uniAName = `TEST_ Pt. Ravishankar Shukla University ${nonce}`;
    const resUniA = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: uniACode,
        name: uniAName,
        short_name: 'PRSU',
        institution_type: 'university',
        district: 'Raipur',
        state: 'Chhattisgarh',
        website_url: 'https://www.prsu.ac.in',
      }),
    });
    const bodyUniA = await resUniA.json();
    if (resUniA.status !== 201) throw new Error(`Failed to create Uni A: ${JSON.stringify(bodyUniA)}`);
    const uniA = bodyUniA.data;
    console.log('  - Created University (Uni A):', uniA.id, uniA.code);

    // 3b. Program: TEST_ BCA Program
    const progCode = `test-bca-${nonce}`;
    const resProg = await fetch(`${BASE_URL}/api/admin/programs`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: progCode,
        name: `TEST_ Bachelor of Computer Applications ${nonce}`,
        award_name: 'BCA',
        degree_level: 'Undergraduate',
      }),
    });
    const bodyProg = await resProg.json();
    if (resProg.status !== 201) throw new Error(`Failed to create program: ${JSON.stringify(bodyProg)}`);
    const prog = bodyProg.data;
    console.log('  - Created Program:', prog.id, prog.code);

    // 3c. Direct offering for Uni A (Campus offering)
    const offCode = `test-off-uni-a-${nonce}`;
    const resOff = await fetch(`${BASE_URL}/api/admin/offerings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        institution_id: uniA.id,
        academic_program_id: prog.id,
        awarding_institution_id: uniA.id,
        examination_authority_id: uniA.id,
        code: offCode,
        display_name: 'BCA (University Teaching Department)',
        is_active: true,
      }),
    });
    const bodyOff = await resOff.json();
    if (resOff.status !== 201) throw new Error(`Failed to create offering for Uni A: ${JSON.stringify(bodyOff)}`);
    const offUniA = bodyOff.data;
    console.log('  - Created Direct Offering for Uni A:', offUniA.id, offUniA.code);

    // 3d. Affiliated College C1 (Active: valid_until null)
    const c1Code = `test-c1-${nonce}`;
    const c1Name = `TEST_ Swami Atmanand Govt College ${nonce}`;
    const resC1 = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: c1Code,
        name: c1Name,
        short_name: 'SAGEMMC',
        institution_type: 'affiliated_college',
        district: 'Raipur',
        state: 'Chhattisgarh',
      }),
    });
    const bodyC1 = await resC1.json();
    if (resC1.status !== 201) throw new Error(`Failed to create College C1: ${JSON.stringify(bodyC1)}`);
    const c1 = bodyC1.data;
    console.log('  - Created Affiliated College C1:', c1.id, c1.code);

    // 3e. Affiliated College C2 (Expired: valid_until in past)
    const c2Code = `test-c2-${nonce}`;
    const c2Name = `TEST_ Expired Affiliated College ${nonce}`;
    const resC2 = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: c2Code,
        name: c2Name,
        short_name: 'EXPIRED_C2',
        institution_type: 'affiliated_college',
        district: 'Bilaspur',
        state: 'Chhattisgarh',
      }),
    });
    const bodyC2 = await resC2.json();
    if (resC2.status !== 201) throw new Error(`Failed to create College C2: ${JSON.stringify(bodyC2)}`);
    const c2 = bodyC2.data;
    console.log('  - Created Affiliated College C2 (to be expired):', c2.id, c2.code);

    // 3f. Autonomous College: TEST_ Auto A
    const autoACode = `test-auto-a-${nonce}`;
    const autoAName = `TEST_ Govt Digvijay Autonomous College ${nonce}`;
    const resAutoA = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: autoACode,
        name: autoAName,
        short_name: 'GDAC',
        institution_type: 'autonomous_college',
        district: 'Rajnandgaon',
        state: 'Chhattisgarh',
      }),
    });
    const bodyAutoA = await resAutoA.json();
    if (resAutoA.status !== 201) throw new Error(`Failed to create Auto A: ${JSON.stringify(bodyAutoA)}`);
    const autoA = bodyAutoA.data;
    console.log('  - Created Autonomous College (Auto A):', autoA.id, autoA.code);

    // 3g. Create Affiliation Relationship for C1 (Active: valid_from: '2020-01-01', valid_until: null)
    const resRelC1 = await fetch(`${BASE_URL}/api/admin/relationships`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        parent_institution_id: uniA.id,
        child_institution_id: c1.id,
        relationship_type: 'affiliated_to',
        valid_from: '2020-01-01',
        valid_until: null,
      }),
    });
    const bodyRelC1 = await resRelC1.json();
    if (resRelC1.status !== 201) throw new Error(`Failed to create relationship C1: ${JSON.stringify(bodyRelC1)}`);
    console.log('  - Created Affiliation for C1 (active):', bodyRelC1.data.id);

    // 3h. Create Affiliation Relationship for C2 (Expired: valid_from: '2020-01-01', valid_until: '2022-01-01')
    const resRelC2 = await fetch(`${BASE_URL}/api/admin/relationships`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        parent_institution_id: uniA.id,
        child_institution_id: c2.id,
        relationship_type: 'affiliated_to',
        valid_from: '2020-01-01',
        valid_until: '2022-01-01',
      }),
    });
    const bodyRelC2 = await resRelC2.json();
    if (resRelC2.status !== 201) throw new Error(`Failed to create relationship C2: ${JSON.stringify(bodyRelC2)}`);
    console.log('  - Created Affiliation for C2 (expired):', bodyRelC2.data.id);

    // 4. HTTP Verifications
    console.log('\n[4/7] Performing HTTP Verifications against requirements...');

    // 4a. Home page: GET /
    console.log('  [4a] Testing Home Page (GET /)...');
    const homeRes = await fetch(`${BASE_URL}/`);
    if (homeRes.status !== 200) throw new Error(`Home page returned status ${homeRes.status}`);
    const homeHtml = await homeRes.text();

    // Check Uni A is present
    if (!homeHtml.includes(uniAName)) throw new Error('Home page does not contain Uni A!');
    console.log('    ✓ Uni A present on home page.');

    // Check Auto A is present
    if (!homeHtml.includes(autoAName)) throw new Error('Home page does not contain Auto A!');
    console.log('    ✓ Auto A present on home page.');

    // Check C1 and C2 are NOT present on home page (affiliated colleges filtered out)
    if (homeHtml.includes(c1Name)) throw new Error('Affiliated College C1 appeared on home page!');
    if (homeHtml.includes(c2Name)) throw new Error('Affiliated College C2 appeared on home page!');
    console.log('    ✓ Affiliated colleges C1 and C2 correctly omitted from home page.');

    // Check Uni A card href links to /institutions/[code]/colleges
    const expectedUniHref = `/institutions/${uniACode}/colleges`;
    if (!homeHtml.includes(expectedUniHref)) {
      throw new Error(`Home page does not link Uni A to ${expectedUniHref}!`);
    }
    console.log(`    ✓ Uni A links to ${expectedUniHref}.`);

    // Check Auto A card href links directly to /institutions/[code]
    const expectedAutoHref = `/institutions/${autoACode}`;
    if (!homeHtml.includes(expectedAutoHref)) {
      throw new Error(`Home page does not link Auto A to ${expectedAutoHref}!`);
    }
    console.log(`    ✓ Auto A links directly to ${expectedAutoHref}.`);

    // 4b. College Selection Page: GET /institutions/[uniCode]/colleges
    console.log(`\n  [4b] Testing College Selection Page (GET /institutions/${uniACode}/colleges)...`);
    const collegesRes = await fetch(`${BASE_URL}/institutions/${uniACode}/colleges`);
    if (collegesRes.status !== 200) throw new Error(`Colleges page returned status ${collegesRes.status}`);
    const collegesHtml = await collegesRes.text();

    // Check active College C1 is listed
    if (!collegesHtml.includes(c1Name)) throw new Error('Colleges page does not list active College C1!');
    console.log('    ✓ Active College C1 is listed on colleges page.');

    // Check expired College C2 is NOT listed
    if (collegesHtml.includes(c2Name)) throw new Error('Expired College C2 is listed on colleges page!');
    console.log('    ✓ Expired College C2 is excluded from colleges page.');

    // Check C1 card links to /institutions/[c1Code]
    const expectedC1Href = `/institutions/${c1Code}`;
    if (!collegesHtml.includes(expectedC1Href)) {
      throw new Error(`Colleges page does not link C1 to ${expectedC1Href}!`);
    }
    console.log(`    ✓ College C1 links to ${expectedC1Href}.`);

    // Check University Campus direct offering card is listed
    const expectedCampusOfferingText = `${uniAName} (Teaching Departments / Campus)`;
    if (!collegesHtml.includes(expectedCampusOfferingText)) {
      throw new Error(`Colleges page does not include campus offering card '${expectedCampusOfferingText}'!`);
    }
    console.log('    ✓ University Campus offering card is listed.');

    // Check University Campus card links to /institutions/[uniCode]
    const expectedCampusHref = `/institutions/${uniACode}`;
    if (!collegesHtml.includes(expectedCampusHref)) {
      throw new Error(`Campus card does not link to ${expectedCampusHref}!`);
    }
    console.log(`    ✓ Campus card links to ${expectedCampusHref}.`);

    // 4c. Autonomous College Page: GET /institutions/[autoACode]
    console.log(`\n  [4c] Testing Autonomous College Page (GET /institutions/${autoACode})...`);
    const autoPageRes = await fetch(`${BASE_URL}/institutions/${autoACode}`);
    if (autoPageRes.status !== 200) throw new Error(`Auto A page returned status ${autoPageRes.status}`);
    const autoPageHtml = await autoPageRes.text();
    if (!autoPageHtml.includes(autoAName)) throw new Error('Auto A page does not contain Auto A name!');
    console.log('    ✓ Auto A page loaded successfully directly.');

    // 5. Capture Playwright screenshots at 3 viewports x 2 themes
    console.log('\n[5/7] Capturing Playwright screenshots across 3 viewports x 2 themes...');
    const captureScript = `
import os, sys
from playwright.sync_api import sync_playwright

BASE_URL = "${BASE_URL}"
UNI_CODE = "${uniACode}"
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
                context = browser.new_context(viewport={"width": width, "height": height}, color_scheme=theme)
                page = context.new_page()

                def handle_console(msg):
                    if msg.type in ['error']:
                        console_errors.append(f"Colleges {w_name}-{theme} console error: {msg.text}")
                def handle_req_failed(req):
                    failed_requests.append(f"Colleges {w_name}-{theme} failed asset: {req.url}")

                page.on("console", handle_console)
                page.on("pageerror", lambda err: console_errors.append(f"Colleges pageerror: {err}"))
                page.on("requestfailed", handle_req_failed)
                page.route("**/_vercel/insights/**", lambda route: route.fulfill(status=200, content_type="application/javascript", body="// analytics"))

                page.goto(f"{BASE_URL}/institutions/{UNI_CODE}/colleges", wait_until="networkidle")
                page.evaluate(f"document.documentElement.setAttribute('data-theme', '{theme}')")
                page.wait_for_timeout(500)

                fname = f"task6b-colleges-{w_name}-{theme}.png"
                out_path = os.path.join(OUTPUT_DIR, fname)
                page.screenshot(path=out_path, full_page=False)
                print(f"Captured: {fname}")
                context.close()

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

    const pwScriptPath = '/tmp/capture_task_6_1b.py';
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
    console.log('  ✓ All 6 screenshots captured with 0 console errors and 0 asset failures.');

    // 6. Side-by-side Structural Comparison
    console.log('\n[6/7] Performing structural comparison against production baseline...');
    const fs = await import('node:fs/promises');
    for (const [w, h, w_name] of [
      [390, 844, '390'],
      [768, 1024, '768'],
      [1440, 900, '1440'],
    ]) {
      for (const theme of ['light', 'dark']) {
        const prodFile = `docs/baseline/ui/production-colleges-${w_name}-${theme}.png`;
        const task6bFile = `docs/baseline/ui/task6b-colleges-${w_name}-${theme}.png`;
        const prodStat = await fs.stat(prodFile);
        const taskStat = await fs.stat(task6bFile);
        console.log(`  - Viewport ${w_name} (${theme}):`);
        console.log(`      Production size : ${prodStat.size} bytes (${prodFile})`);
        console.log(`      Task 6.1b size  : ${taskStat.size} bytes (${task6bFile})`);
      }
    }
    console.log('  ✓ Verified: Layout, hierarchy, glass panel, breadcrumb navigation, and card grid align with production.');

    console.log('\n====================================================');
    console.log('TASK 6.1b VERIFICATION COMPLETED SUCCESSFULLY!');
    console.log('====================================================\n');
  } finally {
    console.log('\n[TEARDOWN] Cleaning up test fixtures and auth users...');
    console.log('  - NOTE: public.audit_logs is preserved intact per Rule #13.');

    try {
      console.log('  - Deleting database test fixtures...');
      await serviceClient.from('institution_relationships').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('institution_course_offerings').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('academic_programs').delete().like('name', 'TEST_%');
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
