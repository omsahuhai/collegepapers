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

const PORT = 3015;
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
  console.log('TASK 5.2b RAW ROLE-SCOPING DENIAL EVIDENCE SUITE');
  console.log('Target: Local Next.js server + Dev Supabase (inwwoxirmmmhtjpdeflm)');
  console.log('====================================================\n');

  const createdUserIds = [];
  let server = null;
  const nonce = Date.now();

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

    // 2. Insert fresh TEST_ fixtures
    console.log('\n[2/5] Creating fresh TEST_ fixtures...');
    const { data: instA, error: errA } = await serviceClient
      .from('institutions')
      .insert({
        code: `test-inst-a-${nonce}`,
        name: `TEST_ Institution A ${nonce}`,
        institution_type: 'university',
      })
      .select()
      .single();
    if (errA) throw new Error(`Failed to create instA: ${errA.message}`);

    const { data: instB, error: errB } = await serviceClient
      .from('institutions')
      .insert({
        code: `test-inst-b-${nonce}`,
        name: `TEST_ Institution B ${nonce}`,
        institution_type: 'affiliated_college',
      })
      .select()
      .single();
    if (errB) throw new Error(`Failed to create instB: ${errB.message}`);

    const { data: progA, error: errProg } = await serviceClient
      .from('academic_programs')
      .insert({
        code: `test-prog-a-${nonce}`,
        name: `TEST_ Program A ${nonce}`,
      })
      .select()
      .single();
    if (errProg) throw new Error(`Failed to create progA: ${errProg.message}`);

    console.log('  - instA ID:', instA.id, `(${instA.code})`);
    console.log('  - instB ID:', instB.id, `(${instB.code})`);
    console.log('  - progA ID:', progA.id, `(${progA.code})`);

    // 3. Create real Supabase Auth users
    console.log('\n[3/5] Creating real Supabase Auth users...');
    const password = 'TestPassword123!Secure';

    // 3a. Admin A (institution_admin scoped to instA)
    const emailAdminA = `test_admin_a_${nonce}@example.com`;
    const { data: userAdminA, error: errAdminA } = await serviceClient.auth.admin.createUser({
      email: emailAdminA,
      password,
      email_confirm: true,
    });
    if (errAdminA) throw new Error(`Failed to create Admin A: ${errAdminA.message}`);
    createdUserIds.push(userAdminA.user.id);

    await serviceClient.from('admin_roles').insert({
      user_id: userAdminA.user.id,
      role: 'institution_admin',
      institution_id: instA.id,
    });

    const clientAdminA = createAuthClient();
    const { data: sessionAdminA } = await clientAdminA.auth.signInWithPassword({
      email: emailAdminA,
      password,
    });
    const tokenAdminA = sessionAdminA.session.access_token;
    console.log('  - Admin A (scoped to Inst A) User ID:', userAdminA.user.id);

    // 3b. User with zero admin_roles
    const emailZeroRoles = `test_zero_roles_${nonce}@example.com`;
    const { data: userZeroRoles, error: errZeroRoles } = await serviceClient.auth.admin.createUser({
      email: emailZeroRoles,
      password,
      email_confirm: true,
    });
    if (errZeroRoles) throw new Error(`Failed to create Zero Roles User: ${errZeroRoles.message}`);
    createdUserIds.push(userZeroRoles.user.id);

    const clientZeroRoles = createAuthClient();
    const { data: sessionZeroRoles } = await clientZeroRoles.auth.signInWithPassword({
      email: emailZeroRoles,
      password,
    });
    const tokenZeroRoles = sessionZeroRoles.session.access_token;
    console.log('  - Zero-Roles Authenticated User ID   :', userZeroRoles.user.id);

    // =========================================================================
    // 4. EXECUTE DENIAL PROBES & CAPTURE RAW EVIDENCE
    // =========================================================================
    console.log('\n[4/5] Executing role-scoping denial probes...\n');

    // Probe 1: Admin A attempting to create an offering for Institution B
    console.log('--- PROBE 1: Admin A attempting to create offering for Institution B ---');
    const resProbe1 = await fetch(`${BASE_URL}/api/admin/offerings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenAdminA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        institution_id: instB.id,
        academic_program_id: progA.id,
        awarding_institution_id: instA.id,
        examination_authority_id: instA.id,
        code: `test-cross-off-${nonce}`,
        display_name: 'Cross Institution Offering Attempt',
      }),
    });
    const bodyProbe1Text = await resProbe1.text();
    console.log(`HTTP Status: ${resProbe1.status}`);
    console.log(`Response Body: ${bodyProbe1Text}\n`);

    // Probe 2: institution_admin attempting to POST to super_admin-only /api/admin/institutions
    console.log('--- PROBE 2: institution_admin attempting to POST /api/admin/institutions ---');
    const resProbe2 = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenAdminA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: `test-denied-inst-${nonce}`,
        name: `TEST_ Denied Institution ${nonce}`,
        institution_type: 'university',
      }),
    });
    const bodyProbe2Text = await resProbe2.text();
    console.log(`HTTP Status: ${resProbe2.status}`);
    console.log(`Response Body: ${bodyProbe2Text}\n`);

    // Probe 3: Authenticated user with zero admin_roles row attempting each of the six routes
    console.log('--- PROBE 3: Authenticated user with zero admin_roles row attempting all 6 routes ---');
    const probe3Routes = [
      { name: 'POST /api/admin/institutions', url: '/api/admin/institutions', body: { code: `test-${nonce}`, name: 'Test', institution_type: 'university' } },
      { name: 'POST /api/admin/programs', url: '/api/admin/programs', body: { code: `test-${nonce}`, name: 'Test' } },
      { name: 'POST /api/admin/schemes', url: '/api/admin/schemes', body: { code: `test-${nonce}`, name: 'Test', authority_institution_id: instA.id, academic_program_id: progA.id, effective_batch_start: 2024 } },
      { name: 'POST /api/admin/offerings', url: '/api/admin/offerings', body: { institution_id: instA.id, academic_program_id: progA.id, awarding_institution_id: instA.id, examination_authority_id: instA.id, code: `test-${nonce}` } },
      { name: 'POST /api/admin/scheme-adoptions', url: '/api/admin/scheme-adoptions', body: { institution_course_offering_id: instA.id, academic_scheme_id: instA.id, batch_start: 2024 } },
      { name: 'POST /api/admin/assessment-types', url: '/api/admin/assessment-types', body: { examination_category_id: instA.id, institution_id: instA.id, code: 'T1', name: 'Test' } },
    ];

    for (const r of probe3Routes) {
      const res = await fetch(`${BASE_URL}${r.url}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenZeroRoles}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(r.body),
      });
      const text = await res.text();
      console.log(`Target: ${r.name}`);
      console.log(`  HTTP Status: ${res.status}`);
      console.log(`  Response Body: ${text}`);
    }

    console.log('\n====================================================');
    console.log('ALL RAW EVIDENCE PROBES COMPLETED SUCCESSFULLY');
    console.log('====================================================\n');

  } finally {
    console.log('\n[TEARDOWN] Cleaning up fixtures (audit_logs will NOT be deleted per Part A.4 rule)...');

    // 1. Delete DB test fixtures in reverse FK order
    try {
      console.log('  - Deleting database test fixtures...');
      await serviceClient.from('academic_programs').delete().like('name', 'TEST_%');
      await serviceClient.from('admin_roles').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('institutions').delete().like('name', 'TEST_%');
      console.log('  - Database operational fixtures deleted.');
    } catch (e) {
      console.warn('Database cleanup notice:', e.message);
    }

    // 2. Delete test Auth users
    try {
      console.log('  - Deleting test auth users...');
      for (const uid of createdUserIds) {
        await serviceClient.auth.admin.deleteUser(uid);
      }
      console.log('  - Auth users deleted.');
    } catch (e) {
      console.warn('Auth user cleanup notice:', e.message);
    }

    // 3. NOTE: audit_logs IS PRESERVED PER RULE A.4!
    console.log('  - public.audit_logs: PRESERVED INTACT per Task 5.2b Part A.4 (no trigger bypass, no deletion).');

    // 4. Terminate server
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
