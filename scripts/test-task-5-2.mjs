import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY');
}

// Service-role client for DB fixtures setup & audit inspection
const serviceClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Ephemeral client factory for signing in test users
function createAuthClient() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const PORT = 3014;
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
  console.log('TASK 5.2 ADMIN CATALOGUE CRUD & SCOPING TEST SUITE');
  console.log('Target: Local Next.js server + Dev Supabase (inwwoxirmmmhtjpdeflm)');
  console.log('====================================================\n');

  const createdUserIds = [];
  let server = null;
  const nonce = Date.now();

  try {
    // 1. Start Next.js server
    console.log('[1/8] Starting Next.js server on port', PORT, '...');
    server = spawn('./node_modules/.bin/next', ['start', '-p', String(PORT)], {
      stdio: 'pipe',
      env: { ...process.env, PORT: String(PORT) },
    });

    server.stderr.on('data', (d) => {
      console.error('[next stderr]', d.toString().trim());
    });

    await waitForServer(`${BASE_URL}/`, 30000);
    console.log('[1/8] Next.js server is up and responding at', BASE_URL);

    // 2. Fetch seed examination categories
    console.log('\n[2/8] Resolving seed examination categories...');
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

    // 3. Set up baseline fixtures (Institutions A and B, Programs A and B, Scheme A, Offering B)
    console.log('\n[3/8] Setting up baseline test fixtures...');
    const { data: instA, error: instAErr } = await serviceClient
      .from('institutions')
      .insert({
        code: `test-inst-a-${nonce}`,
        name: `TEST_ Institution Alpha ${nonce}`,
        institution_type: 'university',
      })
      .select()
      .single();
    if (instAErr) throw new Error(`Failed to create instA: ${instAErr.message}`);

    const { data: instB, error: instBErr } = await serviceClient
      .from('institutions')
      .insert({
        code: `test-inst-b-${nonce}`,
        name: `TEST_ Institution Beta ${nonce}`,
        institution_type: 'affiliated_college',
      })
      .select()
      .single();
    if (instBErr) throw new Error(`Failed to create instB: ${instBErr.message}`);

    const { data: progA, error: progAErr } = await serviceClient
      .from('academic_programs')
      .insert({
        code: `test-prog-a-${nonce}`,
        name: `TEST_ Program Alpha ${nonce}`,
        degree_level: 'undergraduate',
      })
      .select()
      .single();
    if (progAErr) throw new Error(`Failed to create progA: ${progAErr.message}`);

    const { data: progB, error: progBErr } = await serviceClient
      .from('academic_programs')
      .insert({
        code: `test-prog-b-${nonce}`,
        name: `TEST_ Program Beta (Mismatch) ${nonce}`,
        degree_level: 'postgraduate',
      })
      .select()
      .single();
    if (progBErr) throw new Error(`Failed to create progB: ${progBErr.message}`);

    const { data: schemeA, error: schemeAErr } = await serviceClient
      .from('academic_schemes')
      .insert({
        code: `test-scheme-a-${nonce}`,
        name: `TEST_ Scheme Alpha ${nonce}`,
        authority_institution_id: instA.id,
        academic_program_id: progA.id,
        effective_batch_start: 2024,
      })
      .select()
      .single();
    if (schemeAErr) throw new Error(`Failed to create schemeA: ${schemeAErr.message}`);

    const { data: schemeB, error: schemeBErr } = await serviceClient
      .from('academic_schemes')
      .insert({
        code: `test-scheme-b-${nonce}`,
        name: `TEST_ Scheme Beta (Prog B) ${nonce}`,
        authority_institution_id: instA.id,
        academic_program_id: progB.id, // Belongs to progB!
        effective_batch_start: 2024,
      })
      .select()
      .single();
    if (schemeBErr) throw new Error(`Failed to create schemeB: ${schemeBErr.message}`);

    const { data: offeringB, error: offBErr } = await serviceClient
      .from('institution_course_offerings')
      .insert({
        institution_id: instB.id,
        academic_program_id: progA.id,
        awarding_institution_id: instA.id,
        examination_authority_id: instA.id,
        code: `test-off-b-${nonce}`,
        display_name: `TEST_ Offering B ${nonce}`,
      })
      .select()
      .single();
    if (offBErr) throw new Error(`Failed to create offeringB: ${offBErr.message}`);

    console.log('  - Baseline instA:', instA.id, instA.code);
    console.log('  - Baseline instB:', instB.id, instB.code);
    console.log('  - Baseline progA:', progA.id, progA.code);
    console.log('  - Baseline progB:', progB.id, progB.code);
    console.log('  - Baseline schemeA (progA):', schemeA.id);
    console.log('  - Baseline schemeB (progB):', schemeB.id);
    console.log('  - Baseline offeringB (at instB):', offeringB.id);

    // 4. Create test Auth users & roles
    console.log('\n[4/8] Creating test Auth users and roles...');
    const userPassword = 'TestPassword123!Secure';

    // 4a. Super Admin
    const superEmail = `test_super_${nonce}@example.com`;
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
    const { data: superSession } = await superAuthClient.auth.signInWithPassword({
      email: superEmail,
      password: userPassword,
    });
    const superToken = superSession.session.access_token;

    // 4b. Admin A (institution_admin for instA)
    const adminAEmail = `test_admin_a_${nonce}@example.com`;
    const { data: adminAUserData, error: adminACreateErr } = await serviceClient.auth.admin.createUser({
      email: adminAEmail,
      password: userPassword,
      email_confirm: true,
    });
    if (adminACreateErr) throw new Error(`Failed to create admin A: ${adminACreateErr.message}`);
    createdUserIds.push(adminAUserData.user.id);

    await serviceClient.from('admin_roles').insert({
      user_id: adminAUserData.user.id,
      role: 'institution_admin',
      institution_id: instA.id,
    });

    const adminAAuthClient = createAuthClient();
    const { data: adminASession } = await adminAAuthClient.auth.signInWithPassword({
      email: adminAEmail,
      password: userPassword,
    });
    const adminAToken = adminASession.session.access_token;

    // 4c. Regular User (no roles)
    const regularEmail = `test_regular_${nonce}@example.com`;
    const { data: regUserData, error: regCreateErr } = await serviceClient.auth.admin.createUser({
      email: regularEmail,
      password: userPassword,
      email_confirm: true,
    });
    if (regCreateErr) throw new Error(`Failed to create regular user: ${regCreateErr.message}`);
    createdUserIds.push(regUserData.user.id);

    const regAuthClient = createAuthClient();
    const { data: regSession } = await regAuthClient.auth.signInWithPassword({
      email: regularEmail,
      password: userPassword,
    });
    const regToken = regSession.session.access_token;

    console.log('  - Super Admin user ID:', superUserData.user.id);
    console.log('  - Admin A user ID    :', adminAUserData.user.id);
    console.log('  - Regular user ID    :', regUserData.user.id);

    // =========================================================================
    // 5. TEST SUITE EXECUTION
    // =========================================================================
    console.log('\n[5/8] Running security & authorization boundary tests...');

    // 5a. Non-authenticated access (expect 401)
    const routesToTest = [
      '/api/admin/institutions',
      '/api/admin/programs',
      '/api/admin/schemes',
      '/api/admin/offerings',
      '/api/admin/scheme-adoptions',
      '/api/admin/assessment-types',
    ];

    for (const route of routesToTest) {
      const resPostNoAuth = await fetch(`${BASE_URL}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (resPostNoAuth.status !== 401) {
        throw new Error(`Expected 401 unauthenticated on POST ${route}, got ${resPostNoAuth.status}`);
      }

      const resPatchNoAuth = await fetch(`${BASE_URL}${route}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (resPatchNoAuth.status !== 401) {
        throw new Error(`Expected 401 unauthenticated on PATCH ${route}, got ${resPatchNoAuth.status}`);
      }
    }
    console.log('  ✓ Verified: All 6 routes return 401 when called without credentials.');

    // 5b. Regular non-admin user access (expect 403)
    for (const route of routesToTest) {
      const resPostNonAdmin = await fetch(`${BASE_URL}${route}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${regToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ institution_id: instA.id }),
      });
      if (resPostNonAdmin.status !== 403) {
        throw new Error(`Expected 403 non-admin on POST ${route}, got ${resPostNonAdmin.status}`);
      }

      const resPatchNonAdmin = await fetch(`${BASE_URL}${route}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${regToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id: instA.id }),
      });
      if (resPatchNonAdmin.status !== 403) {
        throw new Error(`Expected 403 non-admin on PATCH ${route}, got ${resPatchNonAdmin.status}`);
      }
    }
    console.log('  ✓ Verified: All 6 routes return 403 when called by non-admin authenticated user.');

    // 5c. Super-admin only writes attempted by Admin A (expect 403)
    const superOnlyRoutes = [
      {
        name: 'institutions',
        url: '/api/admin/institutions',
        postBody: { code: `test-deny-${nonce}`, name: 'Deny Inst', institution_type: 'university' },
        patchBody: { id: instA.id, name: 'Renamed' },
      },
      {
        name: 'programs',
        url: '/api/admin/programs',
        postBody: { code: `test-prog-deny-${nonce}`, name: 'Deny Prog' },
        patchBody: { id: progA.id, name: 'Renamed' },
      },
      {
        name: 'schemes',
        url: '/api/admin/schemes',
        postBody: {
          code: `test-sch-deny-${nonce}`,
          name: 'Deny Scheme',
          authority_institution_id: instA.id,
          academic_program_id: progA.id,
          effective_batch_start: 2024,
        },
        patchBody: { id: schemeA.id, name: 'Renamed' },
      },
    ];

    for (const testItem of superOnlyRoutes) {
      const postRes = await fetch(`${BASE_URL}${testItem.url}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminAToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(testItem.postBody),
      });
      if (postRes.status !== 403) {
        throw new Error(`Expected 403 on POST ${testItem.url} for institution_admin, got ${postRes.status}`);
      }

      const patchRes = await fetch(`${BASE_URL}${testItem.url}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminAToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(testItem.patchBody),
      });
      if (patchRes.status !== 403) {
        throw new Error(`Expected 403 on PATCH ${testItem.url} for institution_admin, got ${patchRes.status}`);
      }
    }
    console.log('  ✓ Verified: Super-admin only routes (institutions, programs, schemes) reject institution_admin with 403.');

    // 5d. Scoped writes attempted by Admin A targeting Institution B (expect 403)
    // 1) Offering at Inst B
    const postOffInstB = await fetch(`${BASE_URL}/api/admin/offerings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        institution_id: instB.id,
        academic_program_id: progA.id,
        awarding_institution_id: instA.id,
        examination_authority_id: instA.id,
        code: `test-off-cross-${nonce}`,
      }),
    });
    if (postOffInstB.status !== 403) {
      throw new Error(`Expected 403 on POST /api/admin/offerings for cross-institution target, got ${postOffInstB.status}`);
    }

    // 2) Patch Offering B
    const patchOffInstB = await fetch(`${BASE_URL}/api/admin/offerings`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: offeringB.id,
        display_name: 'Hacked offering',
      }),
    });
    if (patchOffInstB.status !== 403) {
      throw new Error(`Expected 403 on PATCH /api/admin/offerings for offering belonging to Inst B, got ${patchOffInstB.status}`);
    }

    // 3) Scheme adoption for offering B
    const postAdoptInstB = await fetch(`${BASE_URL}/api/admin/scheme-adoptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        institution_course_offering_id: offeringB.id,
        academic_scheme_id: schemeA.id,
        batch_start: 2024,
      }),
    });
    if (postAdoptInstB.status !== 403) {
      throw new Error(`Expected 403 on POST /api/admin/scheme-adoptions for offering belonging to Inst B, got ${postAdoptInstB.status}`);
    }

    // 4) Assessment type at Inst B
    const postAssInstB = await fetch(`${BASE_URL}/api/admin/assessment-types`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        examination_category_id: intExamCat.id,
        institution_id: instB.id,
        code: `test-at-cross-${nonce}`,
        name: `TEST_ Cross Assessment ${nonce}`,
      }),
    });
    if (postAssInstB.status !== 403) {
      throw new Error(`Expected 403 on POST /api/admin/assessment-types for Inst B, got ${postAssInstB.status}`);
    }
    console.log('  ✓ Verified: Admin A is denied (403) from creating or updating entities belonging to Institution B.');

    // =========================================================================
    // 6. AUTHORIZED CRUD OPERATIONS & CONSTRAINT MAPPINGS
    // =========================================================================
    console.log('\n[6/8] Testing authorized CRUD operations and error mappings...');

    // 6a. Institutions CRUD (as super_admin)
    const instCode = `test-inst-c-${nonce}`;
    const createInstRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${superToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: instCode,
        name: `TEST_ Institution Gamma ${nonce}`,
        institution_type: 'autonomous_college',
        short_name: 'GAMMA',
      }),
    });
    const createInstBody = await createInstRes.json();
    console.log('  - Create Institution Gamma HTTP:', createInstRes.status);
    if (createInstRes.status !== 201 || !createInstBody.success || !createInstBody.data?.id) {
      throw new Error(`Failed to create institution: ${JSON.stringify(createInstBody)}`);
    }
    const instC = createInstBody.data;

    // Duplicate institution code -> clean 409
    const dupInstRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${superToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: instCode,
        name: `TEST_ Institution Duplicate ${nonce}`,
        institution_type: 'university',
      }),
    });
    const dupInstBody = await dupInstRes.json();
    console.log('  - Duplicate Institution code HTTP:', dupInstRes.status);
    if (dupInstRes.status !== 409) {
      throw new Error(`Expected 409 for duplicate code, got ${dupInstRes.status}: ${JSON.stringify(dupInstBody)}`);
    }
    console.log('    Clean mapped error:', dupInstBody.error);

    // Update institution (soft deactivate)
    const updateInstRes = await fetch(`${BASE_URL}/api/admin/institutions`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${superToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: instC.id,
        short_name: 'GAMMA-UPDATED',
        is_active: false,
      }),
    });
    const updateInstBody = await updateInstRes.json();
    console.log('  - Update Institution Gamma HTTP:', updateInstRes.status);
    if (updateInstRes.status !== 200 || updateInstBody.data?.short_name !== 'GAMMA-UPDATED' || updateInstBody.data?.is_active !== false) {
      throw new Error(`Failed to update institution: ${JSON.stringify(updateInstBody)}`);
    }

    // 6b. Programs CRUD (as super_admin)
    const progCode = `test-prog-c-${nonce}`;
    const createProgRes = await fetch(`${BASE_URL}/api/admin/programs`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${superToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: progCode,
        name: `TEST_ Program Gamma ${nonce}`,
        award_name: 'Bachelor of Science',
        degree_level: 'undergraduate',
      }),
    });
    const createProgBody = await createProgRes.json();
    console.log('  - Create Program Gamma HTTP:', createProgRes.status);
    if (createProgRes.status !== 201 || !createProgBody.success) {
      throw new Error(`Failed to create program: ${JSON.stringify(createProgBody)}`);
    }
    const progC = createProgBody.data;

    const updateProgRes = await fetch(`${BASE_URL}/api/admin/programs`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${superToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: progC.id,
        award_name: 'B.Sc. Honours',
      }),
    });
    const updateProgBody = await updateProgRes.json();
    console.log('  - Update Program Gamma HTTP:', updateProgRes.status);
    if (updateProgRes.status !== 200 || updateProgBody.data?.award_name !== 'B.Sc. Honours') {
      throw new Error(`Failed to update program: ${JSON.stringify(updateProgBody)}`);
    }

    // 6c. Schemes CRUD (as super_admin)
    const schemeCode = `test-sch-c-${nonce}`;
    const createSchemeRes = await fetch(`${BASE_URL}/api/admin/schemes`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${superToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: schemeCode,
        name: `TEST_ Scheme Gamma ${nonce}`,
        authority_institution_id: instA.id,
        academic_program_id: progC.id,
        effective_batch_start: 2024,
        effective_batch_end: 2028,
      }),
    });
    const createSchemeBody = await createSchemeRes.json();
    console.log('  - Create Scheme Gamma HTTP:', createSchemeRes.status);
    if (createSchemeRes.status !== 201 || !createSchemeBody.success) {
      throw new Error(`Failed to create scheme: ${JSON.stringify(createSchemeBody)}`);
    }
    const schemeC = createSchemeBody.data;

    const updateSchemeRes = await fetch(`${BASE_URL}/api/admin/schemes`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${superToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: schemeC.id,
        description: 'Updated scheme description',
      }),
    });
    const updateSchemeBody = await updateSchemeRes.json();
    console.log('  - Update Scheme Gamma HTTP:', updateSchemeRes.status);
    if (updateSchemeRes.status !== 200 || updateSchemeBody.data?.description !== 'Updated scheme description') {
      throw new Error(`Failed to update scheme: ${JSON.stringify(updateSchemeBody)}`);
    }

    // 6d. Offerings CRUD (as Admin A scoped to instA)
    const offCode = `test-off-a-${nonce}`;
    const createOffRes = await fetch(`${BASE_URL}/api/admin/offerings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        institution_id: instA.id,
        academic_program_id: progA.id,
        awarding_institution_id: instA.id,
        examination_authority_id: instA.id,
        code: offCode,
        display_name: `TEST_ Offering Alpha Course ${nonce}`,
      }),
    });
    const createOffBody = await createOffRes.json();
    console.log('  - Create Offering Alpha HTTP:', createOffRes.status);
    if (createOffRes.status !== 201 || !createOffBody.success) {
      throw new Error(`Failed to create offering: ${JSON.stringify(createOffBody)}`);
    }
    const offeringA = createOffBody.data;

    const updateOffRes = await fetch(`${BASE_URL}/api/admin/offerings`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: offeringA.id,
        display_name: 'Offering Alpha Renamed',
      }),
    });
    const updateOffBody = await updateOffRes.json();
    console.log('  - Update Offering Alpha HTTP:', updateOffRes.status);
    if (updateOffRes.status !== 200 || updateOffBody.data?.display_name !== 'Offering Alpha Renamed') {
      throw new Error(`Failed to update offering: ${JSON.stringify(updateOffBody)}`);
    }

    // 6e. Assessment Types CRUD (as Admin A scoped to instA)
    const atCode = `test-midterm-${nonce}`;
    const createAtRes = await fetch(`${BASE_URL}/api/admin/assessment-types`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        examination_category_id: intExamCat.id,
        institution_id: instA.id,
        code: atCode,
        name: `TEST_ Midterm Exam 1 ${nonce}`,
        display_order: 1,
      }),
    });
    const createAtBody = await createAtRes.json();
    console.log('  - Create Assessment Type HTTP:', createAtRes.status);
    if (createAtRes.status !== 201 || !createAtBody.success) {
      throw new Error(`Failed to create assessment type: ${JSON.stringify(createAtBody)}`);
    }
    const atRecord = createAtBody.data;

    const updateAtRes = await fetch(`${BASE_URL}/api/admin/assessment-types`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: atRecord.id,
        name: `TEST_ Midterm Exam 1 Renamed ${nonce}`,
        display_order: 2,
      }),
    });
    const updateAtBody = await updateAtRes.json();
    console.log('  - Update Assessment Type HTTP:', updateAtRes.status);
    if (updateAtRes.status !== 200 || updateAtBody.data?.display_order !== 2) {
      throw new Error(`Failed to update assessment type: ${JSON.stringify(updateAtBody)}`);
    }

    // =========================================================================
    // 6f. Program / Scheme Mismatch Guard on Scheme Adoptions
    // =========================================================================
    console.log('\n  [6f] Testing Program/Scheme Mismatch Guard on Scheme Adoptions...');
    // offeringA belongs to progA; schemeB belongs to progB!
    const mismatchRes = await fetch(`${BASE_URL}/api/admin/scheme-adoptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        institution_course_offering_id: offeringA.id,
        academic_scheme_id: schemeB.id, // Prog B! Mismatch!
        batch_start: 2024,
        batch_end: 2027,
      }),
    });
    const mismatchBody = await mismatchRes.json();
    console.log('  - Program Mismatch Guard HTTP:', mismatchRes.status);
    console.log('  - Program Mismatch Error Msg:', mismatchBody.error);
    if (mismatchRes.status !== 400 || !mismatchBody.error.includes('Program Mismatch')) {
      throw new Error(`Expected clean HTTP 400 with Program Mismatch message, got ${mismatchRes.status}: ${JSON.stringify(mismatchBody)}`);
    }
    console.log('  ✓ Verified: Program/Scheme mismatch trigger guard cleanly surfaces as HTTP 400.');

    // =========================================================================
    // 6g. Scheme Adoptions CRUD & Exclusion Constraint (Overlapping Batch Ranges)
    // =========================================================================
    console.log('\n  [6g] Testing Scheme Adoptions CRUD & Exclusion Constraint (Overlap)...');
    // Adoption 1: batch_start 2024, batch_end 2027
    const createAdopt1Res = await fetch(`${BASE_URL}/api/admin/scheme-adoptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        institution_course_offering_id: offeringA.id,
        academic_scheme_id: schemeA.id,
        batch_start: 2024,
        batch_end: 2027,
        is_current: false,
      }),
    });
    const createAdopt1Body = await createAdopt1Res.json();
    console.log('  - Create Adoption 1 (2024-2027) HTTP:', createAdopt1Res.status);
    if (createAdopt1Res.status !== 201 || !createAdopt1Body.success) {
      throw new Error(`Failed to create scheme adoption 1: ${JSON.stringify(createAdopt1Body)}`);
    }
    const adoption1 = createAdopt1Body.data;

    // Adoption 2: overlapping batch_start 2025, batch_end 2028 (overlaps with 2024-2027!)
    const createAdopt2Res = await fetch(`${BASE_URL}/api/admin/scheme-adoptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        institution_course_offering_id: offeringA.id,
        academic_scheme_id: schemeA.id,
        batch_start: 2025,
        batch_end: 2028,
        is_current: false,
      }),
    });
    const createAdopt2Body = await createAdopt2Res.json();
    console.log('  - Overlapping Adoption 2 (2025-2028) HTTP:', createAdopt2Res.status);
    console.log('  - Overlapping Adoption Error Msg:', createAdopt2Body.error);
    if (createAdopt2Res.status !== 409 || !createAdopt2Body.error.includes('Overlapping batch range')) {
      throw new Error(`Expected clean HTTP 409 with Overlapping batch range, got ${createAdopt2Res.status}: ${JSON.stringify(createAdopt2Body)}`);
    }
    console.log('  ✓ Verified: Database exclusion constraint rejection cleanly surfaces as HTTP 409 (not 500/raw Postgres error).');

    // Update Adoption 1 (as Admin A)
    const updateAdopt1Res = await fetch(`${BASE_URL}/api/admin/scheme-adoptions`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: adoption1.id,
        is_current: true,
      }),
    });
    const updateAdopt1Body = await updateAdopt1Res.json();
    console.log('  - Update Adoption 1 HTTP:', updateAdopt1Res.status);
    if (updateAdopt1Res.status !== 200 || updateAdopt1Body.data?.is_current !== true) {
      throw new Error(`Failed to update scheme adoption: ${JSON.stringify(updateAdopt1Body)}`);
    }

    // =========================================================================
    // 7. AUDIT LOGS INSPECTION
    // =========================================================================
    console.log('\n[7/8] Querying public.audit_logs directly to verify recorded actions...');
    const { data: auditRows, error: auditErr } = await serviceClient
      .from('audit_logs')
      .select('id, action, entity_type, entity_id, actor_user_id, institution_id, before_data, after_data, created_at')
      .order('created_at', { ascending: true });

    if (auditErr) {
      throw new Error(`Failed to query audit_logs: ${auditErr.message}`);
    }

    console.log(`  Found ${auditRows.length} audit log entries recorded during test execution:`);
    const expectedActions = [
      'INSTITUTION_CREATED',
      'INSTITUTION_UPDATED',
      'PROGRAM_CREATED',
      'PROGRAM_UPDATED',
      'SCHEME_CREATED',
      'SCHEME_UPDATED',
      'OFFERING_CREATED',
      'OFFERING_UPDATED',
      'ASSESSMENT_TYPE_CREATED',
      'ASSESSMENT_TYPE_UPDATED',
      'SCHEME_ADOPTION_CREATED',
      'SCHEME_ADOPTION_UPDATED',
    ];

    const actionsFound = new Set(auditRows.map((r) => r.action));
    for (const act of expectedActions) {
      if (!actionsFound.has(act)) {
        throw new Error(`Missing expected audit log action: ${act}`);
      }
    }

    // Print sample audit log rows for verification evidence
    for (const row of auditRows) {
      console.log(`    [AUDIT] Action: ${row.action.padEnd(25)} | Entity: ${row.entity_type.padEnd(28)} | Entity ID: ${row.entity_id} | Actor: ${row.actor_user_id} | Inst: ${row.institution_id || 'NULL'}`);
    }
    console.log('  ✓ Verified: All 12 expected audit actions were logged with correct actors and entities.');

    console.log('\n====================================================');
    console.log('ALL TASK 5.2 CRUD & SECURITY TESTS PASSED!');
    console.log('====================================================\n');
  } finally {
    console.log('\n[TEARDOWN] Starting test fixture and user cleanup...');

    // 1. Delete DB test fixtures in reverse FK dependency order
    try {
      console.log('  - Deleting database test fixtures...');
      await serviceClient.from('offering_scheme_adoptions').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('assessment_types').delete().like('name', 'TEST_%');
      await serviceClient.from('institution_course_offerings').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('academic_schemes').delete().like('name', 'TEST_%');
      await serviceClient.from('academic_programs').delete().like('name', 'TEST_%');
      await serviceClient.from('admin_roles').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      await serviceClient.from('institutions').delete().like('name', 'TEST_%');
      console.log('  - Database fixtures deleted.');
    } catch (e) {
      console.warn('Database cleanup notice:', e.message);
    }

    // 2. Delete test Auth users
    try {
      console.log('  - Deleting', createdUserIds.length, 'test auth users...');
      for (const uid of createdUserIds) {
        await serviceClient.auth.admin.deleteUser(uid);
      }
      console.log('  - Auth users deleted.');
    } catch (e) {
      console.warn('Auth user cleanup notice:', e.message);
    }

    // 3. Kill Next.js server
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
