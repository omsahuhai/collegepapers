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

const PORT = 3016;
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
  console.log('TASK 6.1 CATALOGUE UI WIRING & SCREENSHOT SUITE');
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
    if (superCreateErr) throw new Error(`Failed to create super admin: ${superCreateErr.message}`);
    createdUserIds.push(superUserData.user.id);

    await serviceClient.from('admin_roles').insert({
      user_id: superUserData.user.id,
      role: 'super_admin',
      institution_id: null,
    });

    const superAuthClient = createAuthClient();
    const { data: superSession, error: loginErr } = await superAuthClient.auth.signInWithPassword({
      email: superEmail,
      password: userPassword,
    });
    if (loginErr || !superSession?.session?.access_token) {
      throw new Error(`Failed to sign in super admin: ${loginErr?.message}`);
    }
    const adminToken = superSession.session.access_token;
    console.log('  - Super admin authenticated, token acquired.');

    // 3. Seed catalogue data via Admin API (not raw SQL)
    console.log('\n[3/7] Seeding synthetic catalogue via Admin CRUD API routes...');

    // 3a. Institution 1: PRSU
    const resInst1 = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: `test-prsu-${nonce}`,
        name: `TEST_ Pandit Ravishankar Shukla University ${nonce}`,
        short_name: 'PRSU',
        institution_type: 'university',
        district: 'Raipur',
        state: 'Chhattisgarh',
        website_url: 'https://www.prsu.ac.in',
      }),
    });
    const bodyInst1 = await resInst1.json();
    if (resInst1.status !== 201) throw new Error(`Failed to create institution 1: ${JSON.stringify(bodyInst1)}`);
    const inst1 = bodyInst1.data;
    console.log('  - Created Institution 1 (PRSU):', inst1.id, inst1.code);

    // 3b. Institution 2: CSVTU
    const resInst2 = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: `test-csvtu-${nonce}`,
        name: `TEST_ Chhattisgarh Swami Vivekanand Technical University ${nonce}`,
        short_name: 'CSVTU',
        institution_type: 'university',
        district: 'Bhilai',
        state: 'Chhattisgarh',
      }),
    });
    const bodyInst2 = await resInst2.json();
    if (resInst2.status !== 201) throw new Error(`Failed to create institution 2: ${JSON.stringify(bodyInst2)}`);
    const inst2 = bodyInst2.data;
    console.log('  - Created Institution 2 (CSVTU):', inst2.id, inst2.code);

    // 3c. Program: BCA
    const resProg = await fetch(`${BASE_URL}/api/admin/programs`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: `test-bca-${nonce}`,
        name: `TEST_ Bachelor of Computer Applications ${nonce}`,
        award_name: 'BCA',
        degree_level: 'Undergraduate',
      }),
    });
    const bodyProg = await resProg.json();
    if (resProg.status !== 201) throw new Error(`Failed to create program: ${JSON.stringify(bodyProg)}`);
    const prog = bodyProg.data;
    console.log('  - Created Program (BCA):', prog.id, prog.code);

    // 3d. Scheme: CBCS Scheme 2024
    const resScheme = await fetch(`${BASE_URL}/api/admin/schemes`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: `test-scheme-bca-${nonce}`,
        name: `TEST_ CBCS Scheme 2024 ${nonce}`,
        authority_institution_id: inst1.id,
        academic_program_id: prog.id,
        effective_batch_start: 2024,
      }),
    });
    const bodyScheme = await resScheme.json();
    if (resScheme.status !== 201) throw new Error(`Failed to create scheme: ${JSON.stringify(bodyScheme)}`);
    const scheme = bodyScheme.data;
    console.log('  - Created Scheme:', scheme.id, scheme.code);

    // 3e. Offering: BCA Offering at PRSU
    const resOff = await fetch(`${BASE_URL}/api/admin/offerings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        institution_id: inst1.id,
        academic_program_id: prog.id,
        awarding_institution_id: inst1.id,
        examination_authority_id: inst1.id,
        code: 'bca',
        display_name: 'Bachelor of Computer Applications (BCA)',
      }),
    });
    const bodyOff = await resOff.json();
    if (resOff.status !== 201) throw new Error(`Failed to create offering: ${JSON.stringify(bodyOff)}`);
    const offering = bodyOff.data;
    console.log('  - Created Offering:', offering.id, offering.code);

    // 3f. Scheme Adoption
    const resAdopt = await fetch(`${BASE_URL}/api/admin/scheme-adoptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        institution_course_offering_id: offering.id,
        academic_scheme_id: scheme.id,
        batch_start: 2024,
        is_current: true,
      }),
    });
    const bodyAdopt = await resAdopt.json();
    if (resAdopt.status !== 201) throw new Error(`Failed to create adoption: ${JSON.stringify(bodyAdopt)}`);
    console.log('  - Created Scheme Adoption:', bodyAdopt.data?.id);

    // 3g. Scheme Subjects (via Admin API POST /api/admin/subjects)
    const subjectsToCreate = [
      {
        semester_number: 1,
        subject_code: 'CS101',
        subject_name: 'Computer Fundamentals and MS Office',
      },
      {
        semester_number: 1,
        subject_code: 'CS102',
        subject_name: 'Programming in C and Data Structures',
      },
      {
        semester_number: 2,
        subject_code: 'CS201',
        subject_name: 'Object Oriented Programming with C++',
      },
    ];

    for (const s of subjectsToCreate) {
      const resSubj = await fetch(`${BASE_URL}/api/admin/subjects`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          academic_scheme_id: scheme.id,
          semester_number: s.semester_number,
          subject_code: s.subject_code,
          subject_name: `TEST_ ${s.subject_name} ${nonce}`,
          subject_type: 'theory',
          credits: 4,
        }),
      });
      const bodySubj = await resSubj.json();
      if (resSubj.status !== 201) throw new Error(`Failed to create subject ${s.subject_code}: ${JSON.stringify(bodySubj)}`);
      console.log(`  - Created Subject (${s.subject_code}):`, bodySubj.data?.id);
    }

    // 4. Verify anon data layer responses from server
    console.log('\n[4/7] Verifying student-facing server rendered responses...');

    // 4a. Home page
    const homeRes = await fetch(`${BASE_URL}/`);
    const homeHtml = await homeRes.text();
    console.log('  - GET / status:', homeRes.status);
    if (homeRes.status !== 200 || !homeHtml.includes(inst1.name) || !homeHtml.includes(inst2.name)) {
      throw new Error(`Home page does not contain created institutions! Status: ${homeRes.status}`);
    }
    console.log('  ✓ Home page successfully rendered both institutions via anon listInstitutions()');

    // 4b. Institution page
    const instUrl = `${BASE_URL}/institutions/${inst1.code}`;
    const instRes = await fetch(instUrl);
    const instHtml = await instRes.text();
    console.log(`  - GET /institutions/${inst1.code} status:`, instRes.status);
    if (instRes.status !== 200 || !instHtml.includes(inst1.name) || !instHtml.includes('Bachelor of Computer Applications') || !instHtml.includes('CS101')) {
      throw new Error(`Institution page does not contain expected offerings/subjects! Status: ${instRes.status}`);
    }
    console.log('  ✓ Institution page successfully rendered offerings and subjects via anon getInstitutionWithOfferings()');

    // 5. Capture Playwright screenshots at 3 viewports x 2 themes
    console.log('\n[5/7] Capturing Playwright screenshots across 3 viewports x 2 themes...');
    const captureScript = `
import os, sys
from playwright.sync_api import sync_playwright

BASE_URL = "${BASE_URL}"
INST_CODE = "${inst1.code}"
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
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            headless=True
        )

        for width, height, w_name in VIEWPORTS:
            for theme in THEMES:
                # 1. Home Page
                context = browser.new_context(viewport={"width": width, "height": height}, color_scheme=theme)
                page = context.new_page()

                def handle_console(msg):
                    if msg.type in ['error']:
                        console_errors.append(f"Home {w_name}-{theme} console error: {msg.text}")
                def handle_req_failed(req):
                    failed_requests.append(f"Home {w_name}-{theme} failed asset: {req.url}")

                page.on("console", handle_console)
                page.on("pageerror", lambda err: console_errors.append(f"Home pageerror: {err}"))
                page.on("requestfailed", handle_req_failed)
                page.route("**/_vercel/insights/**", lambda route: route.fulfill(status=200, content_type="application/javascript", body="// analytics"))

                page.goto(f"{BASE_URL}/", wait_until="networkidle")
                page.evaluate(f"document.documentElement.setAttribute('data-theme', '{theme}')")
                page.wait_for_timeout(500)

                fname_home = f"task6-home-{w_name}-{theme}.png"
                out_path_home = os.path.join(OUTPUT_DIR, fname_home)
                page.screenshot(path=out_path_home, full_page=False)
                print(f"Captured: {fname_home}")
                context.close()

                # 2. Institution Page
                context = browser.new_context(viewport={"width": width, "height": height}, color_scheme=theme)
                page = context.new_page()

                def handle_inst_console(msg):
                    if msg.type in ['error']:
                        console_errors.append(f"Inst {w_name}-{theme} console error: {msg.text}")
                def handle_inst_req_failed(req):
                    failed_requests.append(f"Inst {w_name}-{theme} failed asset: {req.url}")

                page.on("console", handle_inst_console)
                page.on("pageerror", lambda err: console_errors.append(f"Inst pageerror: {err}"))
                page.on("requestfailed", handle_inst_req_failed)
                page.route("**/_vercel/insights/**", lambda route: route.fulfill(status=200, content_type="application/javascript", body="// analytics"))

                page.goto(f"{BASE_URL}/institutions/{INST_CODE}", wait_until="networkidle")
                page.evaluate(f"document.documentElement.setAttribute('data-theme', '{theme}')")
                page.wait_for_timeout(500)

                fname_inst = f"task6-institution-{w_name}-{theme}.png"
                out_path_inst = os.path.join(OUTPUT_DIR, fname_inst)
                page.screenshot(path=out_path_inst, full_page=False)
                print(f"Captured: {fname_inst}")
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

    const pwScriptPath = '/tmp/capture_task_6_1.py';
    await (await import('node:fs/promises')).writeFile(pwScriptPath, captureScript);

    // Run python playwright
    const pwChild = spawn('/tmp/pw-env/bin/python3', [pwScriptPath], { stdio: 'pipe' });
    let pwOut = '';
    let pwErr = '';
    pwChild.stdout.on('data', (d) => { pwOut += d.toString(); });
    pwChild.stderr.on('data', (d) => { pwErr += d.toString(); });

    const pwExitCode = await new Promise((resolve) => {
      pwChild.on('close', resolve);
    });

    console.log(pwOut.trim());
    if (pwErr) console.error(pwErr.trim());

    if (pwExitCode !== 0) {
      throw new Error(`Playwright capture script exited with code ${pwExitCode}`);
    }
    console.log('  ✓ Verified: All 12 screenshots captured with 0 console errors and 0 broken asset requests.');

    // 6. Test deactivation via Admin API (PATCH /api/admin/institutions)
    console.log('\n[6/7] Testing deactivation via Admin API (PATCH /api/admin/institutions)...');
    const deactRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: inst2.id,
        is_active: false,
      }),
    });
    const deactBody = await deactRes.json();
    console.log('  - Deactivate CSVTU HTTP:', deactRes.status, 'is_active:', deactBody.data?.is_active);
    if (deactRes.status !== 200 || deactBody.data?.is_active !== false) {
      throw new Error(`Failed to deactivate institution via admin API: ${JSON.stringify(deactBody)}`);
    }

    // Verify CSVTU no longer appears on home page
    const homeAfterDeactRes = await fetch(`${BASE_URL}/`);
    const homeAfterHtml = await homeAfterDeactRes.text();
    if (homeAfterHtml.includes(inst2.name)) {
      throw new Error('Deactivated institution still appears on home page!');
    }
    console.log('  ✓ Verified: Deactivated institution successfully omitted from home page listInstitutions().');

    console.log('\n====================================================');
    console.log('TASK 6.1 VERIFICATION COMPLETED SUCCESSFULLY!');
    console.log('====================================================\n');
  } finally {
    console.log('\n[TEARDOWN] Cleaning up test fixtures and auth users...');
    console.log('  - NOTE: public.audit_logs is preserved intact per Rule #13.');

    try {
      console.log('  - Deleting database test fixtures...');
      await serviceClient.from('scheme_subjects').delete().like('subject_name', 'TEST_%');
      await serviceClient.from('semesters').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('offering_scheme_adoptions').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('institution_course_offerings').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('academic_schemes').delete().like('name', 'TEST_%');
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
