#!/usr/bin/env node
/**
 * Task 8.6 — Admin Dashboard, Audit Log Viewer, System Health, My Account E2E Suite
 *
 * Run with:
 *   node --conditions=react-server tests/integration/admin-dashboard-audit-health-and-account.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from '../../scripts/assert-dev-env.mjs';
import { cleanupVerifiedTestFixtures } from '../../scripts/lib/safe-test-cleanup.mjs';
import { ADMIN_NAV_ITEMS } from '../../lib/admin/constants.js';
import { getKolkataDateString } from '../../lib/admin/ai-analytics-guards.js';
import { assertSafeToRunTests, captureRealDataSnapshot, assertRealDataUnchanged } from '../../scripts/lib/real-data-guards.mjs';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    if (!k || process.env[k] !== undefined) continue;
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    process.env[k] = v;
  }
}

loadEnvFile(path.join(process.cwd(), '.env'));
loadEnvFile(path.join(process.cwd(), '.env.local'));

if (!assertDevEnv(process.env, process.cwd())) {
  process.exit(1);
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

const serviceClient = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function createAnonClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const PORT = 3028;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: 'manual' });
      if (res.status < 500) return;
    } catch {
      // waiting
    }
    await sleep(250);
  }
  throw new Error(`Server did not respond at ${url} within ${timeoutMs}ms`);
}

function parseSetCookies(res) {
  const rawList =
    typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const jar = new Map();
  for (const header of rawList) {
    const [pair] = header.split(';').map((s) => s.trim());
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    jar.set(pair.slice(0, eqIdx), pair.slice(eqIdx + 1));
  }
  return jar;
}

async function loginCookie(email, password) {
  const res = await fetch(`${BASE_URL}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  const jar = parseSetCookies(res);
  return {
    cookieHeader: `cp_admin_access_token=${jar.get('cp_admin_access_token')}; cp_admin_refresh_token=${jar.get('cp_admin_refresh_token')}`,
    accessToken: jar.get('cp_admin_access_token'),
  };
}

async function run() {
  console.log('====================================================');
  console.log('TASK 8.6 ADMIN DASHBOARD, AUDIT, HEALTH & ACCOUNT SUITE');
  console.log('Target: Local Next.js server + Dev Ref inwwoxirmmmhtjpdeflm');
  console.log('====================================================\n');

  const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdUserIds = [];
  const createdInstitutionIds = [];
  const createdProgramIds = [];
  const createdSchemeIds = [];
  const createdPaperIds = [];
  let createdBudgetSnapshot = null;
  let server = null;

  const pass = `Test86_${crypto.randomBytes(10).toString('hex')}!9`;
  const superEmail = `test_86_super_${nonce}@example.com`;
  const adminAEmail = `test_86_admin_a_${nonce}@example.com`;
  const editorAEmail = `test_86_editor_a_${nonce}@example.com`;
  const adminBEmail = `test_86_admin_b_${nonce}@example.com`;

  await assertSafeToRunTests(serviceClient);

  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);

  try {
    const { writeAdminAuditLog } = await import('../../lib/admin/audit.js');
    console.log('[1/8] Booting Next.js production server...');
    server = spawn('npm', ['run', 'start', '--', '-p', String(PORT)], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForServer(`${BASE_URL}/admin/login`);
    console.log('  ✓ Server ready at', BASE_URL);

    // ------------------------------------------------------------------
    // 2. Seed synthetic TEST_ institutions, curriculum, papers, jobs,
    //    >=32 audit entries (including redacted secret test row), & budget
    // ------------------------------------------------------------------
    console.log('\n[2/8] Seeding TEST_ fixtures & 34 synthetic audit entries...');
    const { data: instRows, error: instErr } = await serviceClient
      .from('institutions')
      .insert([
        {
          code: `test-86-insta-${nonce}`,
          name: `TEST_ 86 Inst Alpha ${nonce}`,
          short_name: 'T86A',
          institution_type: 'autonomous_college',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
        {
          code: `test-86-instb-${nonce}`,
          name: `TEST_ 86 Inst Beta ${nonce}`,
          short_name: 'T86B',
          institution_type: 'autonomous_college',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
      ])
      .select('id, code, name');
    assert.ifError(instErr);
    const instA = instRows.find((r) => r.code.includes('insta'));
    const instB = instRows.find((r) => r.code.includes('instb'));
    createdInstitutionIds.push(instA.id, instB.id);

    const provisionUser = async (email, role, institutionId) => {
      const { data: uData, error: uErr } = await serviceClient.auth.admin.createUser({
        email,
        password: pass,
        email_confirm: true,
        app_metadata: { must_change_password: false },
      });
      assert.ifError(uErr);
      createdUserIds.push(uData.user.id);
      const { error: rErr } = await serviceClient.from('admin_roles').insert({
        user_id: uData.user.id,
        role,
        institution_id: institutionId,
        is_active: true,
      });
      assert.ifError(rErr);
      const session = await loginCookie(email, pass);
      return { id: uData.user.id, email, ...session };
    };

    const superUser = await provisionUser(superEmail, 'super_admin', null);
    const adminA = await provisionUser(adminAEmail, 'institution_admin', instA.id);
    const editorA = await provisionUser(editorAEmail, 'paper_editor', instA.id);
    const adminB = await provisionUser(adminBEmail, 'institution_admin', instB.id);

    // Seed program, scheme, semester, subject, exam category
    const [{ data: progRow, error: progErr }, { data: semCat, error: catErr }] = await Promise.all([
      serviceClient
        .from('academic_programs')
        .insert({
          code: `test-86-prog-${nonce}`,
          name: `TEST_ 86 Program ${nonce}`,
          degree_level: 'undergraduate',
          award_name: 'B.Tech',
          is_active: true,
        })
        .select('id, code')
        .single(),
      serviceClient
        .from('examination_categories')
        .select('id')
        .eq('category_code', 'semester_exam')
        .single(),
    ]);
    assert.ifError(progErr);
    assert.ifError(catErr);
    createdProgramIds.push(progRow.id);

    const { data: schemeRow, error: schErr } = await serviceClient
      .from('academic_schemes')
      .insert({
        authority_institution_id: instA.id,
        academic_program_id: progRow.id,
        code: `test-86-sch-${nonce}`,
        name: `TEST_ 86 Scheme ${nonce}`,
        effective_batch_start: 2022,
        is_active: true,
      })
      .select('id, code')
      .single();
    assert.ifError(schErr);
    createdSchemeIds.push(schemeRow.id);

    const { data: semRow, error: semErr } = await serviceClient
      .from('semesters')
      .insert({
        academic_scheme_id: schemeRow.id,
        semester_number: 1,
        name: 'Semester 1',
        display_order: 1,
      })
      .select('id')
      .single();
    assert.ifError(semErr);

    const { data: subjRow, error: subjErr } = await serviceClient
      .from('scheme_subjects')
      .insert({
        academic_scheme_id: schemeRow.id,
        semester_id: semRow.id,
        subject_code: `TEST86CS-${nonce}`,
        subject_name: `TEST_ 86 Algorithms ${nonce}`,
        is_active: true,
      })
      .select('id, subject_code')
      .single();
    assert.ifError(subjErr);

    const nowIso = new Date().toISOString();
    const tenDaysAgoIso = new Date(Date.now() - 10 * 86400_000).toISOString();
    const { data: papers, error: papersErr } = await serviceClient
      .from('papers')
      .insert([
        {
          conducting_institution_id: instA.id,
          examination_category_id: semCat.id,
          academic_program_id: progRow.id,
          academic_scheme_id: schemeRow.id,
          semester_id: semRow.id,
          scheme_subject_id: subjRow.id,
          examination_year: 2024,
          examination_session: 'Nov-Dec 2024',
          original_filename: `TEST_86_Alpha_Pub_${nonce}.pdf`,
          storage_bucket: 'papers',
          storage_path: `question-papers/${instA.code}/${progRow.code}/${schemeRow.code}/semester-1/test-86-a-pub.pdf`,
          mime_type: 'application/pdf',
          checksum_sha256: crypto.createHash('sha256').update(`pub-${nonce}`).digest('hex'),
          file_size_bytes: 1024,
          is_published: true,
          published_at: nowIso,
          created_at: nowIso,
        },
        {
          conducting_institution_id: instA.id,
          examination_category_id: semCat.id,
          academic_program_id: progRow.id,
          academic_scheme_id: schemeRow.id,
          semester_id: semRow.id,
          scheme_subject_id: subjRow.id,
          examination_year: 2023,
          examination_session: 'Nov-Dec 2023',
          original_filename: `TEST_86_Alpha_Draft_${nonce}.pdf`,
          storage_bucket: 'papers',
          storage_path: `incoming/test-86-a-draft-${nonce}.pdf`,
          mime_type: 'application/pdf',
          checksum_sha256: null,
          file_size_bytes: 1024,
          is_published: false,
          published_at: null,
          created_at: tenDaysAgoIso,
        },
        {
          conducting_institution_id: instB.id,
          examination_category_id: semCat.id,
          academic_program_id: progRow.id,
          academic_scheme_id: schemeRow.id,
          semester_id: semRow.id,
          scheme_subject_id: subjRow.id,
          examination_year: 2024,
          examination_session: 'Nov-Dec 2024',
          original_filename: `TEST_86_Beta_Pub_${nonce}.pdf`,
          storage_bucket: 'papers',
          storage_path: `question-papers/${instB.code}/${progRow.code}/${schemeRow.code}/semester-1/test-86-b-pub.pdf`,
          mime_type: 'application/pdf',
          checksum_sha256: crypto.createHash('sha256').update(`pubb-${nonce}`).digest('hex'),
          file_size_bytes: 1024,
          is_published: true,
          published_at: nowIso,
          created_at: nowIso,
        },
      ])
      .select('id, conducting_institution_id');
    assert.ifError(papersErr);
    createdPaperIds.push(...papers.map((p) => p.id));
    const paperAPub = papers[0];
    const paperBPub = papers[2];

    const { error: grpErr } = await serviceClient.from('paper_comparison_groups').insert([
      {
        conducting_institution_id: instA.id,
        examination_category_id: semCat.id,
        academic_program_id: progRow.id,
        academic_scheme_id: schemeRow.id,
        semester_id: semRow.id,
        scheme_subject_id: subjRow.id,
        needs_recompute: true,
      },
      {
        conducting_institution_id: instB.id,
        examination_category_id: semCat.id,
        academic_program_id: progRow.id,
        academic_scheme_id: schemeRow.id,
        semester_id: semRow.id,
        scheme_subject_id: subjRow.id,
        needs_recompute: false,
      },
    ]);
    assert.ifError(grpErr);

    // Budget snapshot for super_admin KPI verification
    const todayStr = getKolkataDateString();
    const { data: existingBudget } = await serviceClient
      .from('ai_provider_budget_daily')
      .select('tokens_used')
      .eq('budget_date', todayStr)
      .maybeSingle();
    createdBudgetSnapshot = {
      existed: Boolean(existingBudget),
      tokens_used: existingBudget?.tokens_used ?? 0,
    };
    await serviceClient.from('ai_provider_budget_daily').upsert(
      { budget_date: todayStr, tokens_used: 4321 },
      { onConflict: 'budget_date' }
    );

    // Seed 34 audit log rows spanning instA, instB, editorA, adminA, superUser + secret redaction probe
    const leakedSecretValues = [
      `SecretPass86_${nonce}!`,
      `TempPwd86_${nonce}!`,
      `sk-secret-api-key-${nonce}`,
      `jwt-secret-token-${nonce}`,
    ];
    for (let i = 1; i <= 34; i += 1) {
      const ts = new Date(Date.now() - i * 60_000).toISOString();
      const isInstB = i % 7 === 0;
      const isEditorActor = i <= 15 && !isInstB;
      const isSecretRow = i === 1;
      await writeAdminAuditLog({
        actorUserId: isInstB ? adminB.id : isEditorActor ? editorA.id : adminA.id,
        institutionId: isInstB ? instB.id : instA.id,
        action: isSecretRow ? `TEST_86_SECRET_PROBE_${nonce}` : `TEST_86_ACTION_${nonce}`,
        entityType: isSecretRow ? 'admin_roles' : 'papers',
        entityId: paperAPub.id,
        beforeData: isSecretRow
          ? {
              password: leakedSecretValues[0],
              must_change_password: true,
              marker: `TEST_86_${nonce}`,
            }
          : { seq: i, label: isInstB ? `TEST_B_${nonce}` : `TEST_A_${nonce}` },
        afterData: isSecretRow
          ? {
              temporaryPassword: leakedSecretValues[1],
              api_key: leakedSecretValues[2],
              access_token: leakedSecretValues[3],
              must_change_password: false,
            }
          : { seq: i + 100, marker: `TEST_86_${nonce}` },
        createdAt: ts,
      });
    }
    console.log('  ✓ Seeded TEST_ institutions, papers, groups, budget & 34 audit entries.');

    // ------------------------------------------------------------------
    // 3. Part A: Role-Scoped Dashboard + Env Badge + Zero Coming Soon Nav
    // ------------------------------------------------------------------
    console.log('\n[3/8] Testing Part A: Dashboard KPIs, Attention Queue, Scoping & Env Badge...');
    const superDashRes = await fetch(`${BASE_URL}/api/admin/dashboard`, {
      headers: { Cookie: superUser.cookieHeader },
    });
    assert.equal(superDashRes.status, 200);
    const superDash = await superDashRes.json();
    assert.ok(superDash.kpis.papers.total >= 3);
    assert.equal(superDash.kpis.globalBudget.tokens_used_today, 4321);
    assert.ok(superDash.kpis.activeAdminCount >= 4);
    assert.ok(superDash.queryCount <= 8);

    const adminADashRes = await fetch(`${BASE_URL}/api/admin/dashboard`, {
      headers: { Cookie: adminA.cookieHeader },
    });
    assert.equal(adminADashRes.status, 200);
    const adminADash = await adminADashRes.json();
    assert.equal(adminADash.isGlobal, false);
    assert.equal(adminADash.kpis.papers.total, 2);
    assert.equal(adminADash.kpis.papers.published, 1);
    assert.equal(adminADash.kpis.papers.draft, 1);
    assert.equal(adminADash.kpis.groupsNeedingRecompute, 1);
    assert.equal(adminADash.kpis.globalBudget, null);
    assert.equal(adminADash.kpis.activeAdminCount, null);
    assert.ok(adminADash.queryCount <= 8);
    assert.ok(
      adminADash.needsAttention.some((item) => item.kind === 'stale_draft_paper'),
      'Expected >7d draft paper in Needs Attention'
    );
    assert.equal(
      JSON.stringify(adminADash.recentActivity).includes(instB.id),
      false,
      'institution_admin must never see Inst B audit entries in Dashboard Recent Activity'
    );

    const editorADashRes = await fetch(`${BASE_URL}/api/admin/dashboard`, {
      headers: { Cookie: editorA.cookieHeader },
    });
    assert.equal(editorADashRes.status, 200);
    const editorADash = await editorADashRes.json();
    assert.equal(editorADash.kpis.globalBudget, null);
    assert.equal(editorADash.kpis.activeAdminCount, null);
    assert.ok(
      editorADash.recentActivity.every((row) => row.actor_user_id === editorA.id),
      'paper_editor dashboard recent activity must contain own actions only'
    );

    // Every nav item must be live (zero Coming Soon anywhere across accessible routes)
    for (const item of ADMIN_NAV_ITEMS) {
      assert.equal(item.isLive, true);
      const pageRes = await fetch(`${BASE_URL}${item.href}`, {
        headers: { Cookie: superUser.cookieHeader },
        redirect: 'manual',
      });
      assert.equal(pageRes.status, 200, `Expected 200 for ${item.href}`);
      const html = await pageRes.text();
      assert.equal(/Coming Soon/i.test(html), false, `${item.href} must not show Coming Soon`);
      assert.ok(html.includes('ENV: DEVELOPMENT'), `${item.href} missing persistent DEVELOPMENT badge`);
      assert.equal(
        html.includes('inwwoxirmmmhtjpdeflm'),
        false,
        `${item.href} must not expose raw Supabase project ref`
      );
    }
    console.log('  ✓ Dashboard scoping, Needs Attention, Env Badge & all live nav routes verified.');

    // ------------------------------------------------------------------
    // 4. Part B: Audit Log Viewer Filters, Keyset Pagination, Redaction & CSV
    // ------------------------------------------------------------------
    console.log('\n[4/8] Testing Part B: Audit scoping, keyset pagination, redaction & CSV export...');
    // Keyset pagination across >=32 rows (limit=10)
    const seenIds = new Set();
    let cursor = '';
    for (let page = 1; page <= 4; page += 1) {
      const params = new URLSearchParams({
        action: `TEST_86_ACTION_${nonce}`,
        limit: '10',
      });
      if (cursor) params.set('cursor', cursor);
      const res = await fetch(`${BASE_URL}/api/admin/audit?${params.toString()}`, {
        headers: { Cookie: superUser.cookieHeader },
      });
      assert.equal(res.status, 200);
      const pageJson = await res.json();
      assert.ok(pageJson.items.length > 0, `Expected items on page ${page}`);
      for (const item of pageJson.items) {
        assert.equal(seenIds.has(item.id), false, `Duplicate audit row id=${item.id} on page ${page}`);
        seenIds.add(item.id);
      }
      cursor = pageJson.nextCursor || '';
      if (!pageJson.hasMore) break;
    }
    assert.equal(seenIds.size, 33, 'Expected all 33 filtered TEST_86_ACTION rows paginated without duplicates');

    // Verify date range (from/to), actor_user_id, and entity_type filters
    const todayDate = new Date().toISOString().slice(0, 10);
    const filteredAuditRes = await fetch(
      `${BASE_URL}/api/admin/audit?from=${todayDate}&to=${todayDate}&actor_user_id=${editorA.id}&entity_type=papers&action=TEST_86_ACTION_${nonce}&limit=50`,
      { headers: { Cookie: superUser.cookieHeader } }
    );
    assert.equal(filteredAuditRes.status, 200);
    const filteredAuditJson = await filteredAuditRes.json();
    assert.equal(filteredAuditJson.items.length, 12);
    assert.ok(filteredAuditJson.items.every((r) => r.actor_user_id === editorA.id && r.entity_type === 'papers'));

    // Secret redaction check on /api/admin/audit, /admin/audit SSR & /api/admin/audit/export CSV
    const redactionApiRes = await fetch(
      `${BASE_URL}/api/admin/audit?action=TEST_86_SECRET_PROBE_${nonce}`,
      { headers: { Cookie: superUser.cookieHeader } }
    );
    assert.equal(redactionApiRes.status, 200);
    const redactionJson = await redactionApiRes.json();
    assert.equal(redactionJson.items.length, 1);
    const secretItem = redactionJson.items[0];
    assert.equal(secretItem.before_data.password, '[REDACTED]');
    assert.equal(secretItem.before_data.must_change_password, true);
    assert.equal(secretItem.after_data.temporaryPassword, '[REDACTED]');
    assert.equal(secretItem.after_data.api_key, '[REDACTED]');
    assert.equal(secretItem.after_data.access_token, '[REDACTED]');
    assert.equal(secretItem.after_data.must_change_password, false);
    const pwDiff = (secretItem.diff_rows || []).find((d) => d.field === 'password');
    assert.equal(pwDiff?.before, '[REDACTED]');
    const keyDiff = (secretItem.diff_rows || []).find((d) => d.field === 'api_key');
    assert.equal(keyDiff?.after, '[REDACTED]');

    const redactionSsrRes = await fetch(
      `${BASE_URL}/admin/audit?action=TEST_86_SECRET_PROBE_${nonce}`,
      { headers: { Cookie: superUser.cookieHeader } }
    );
    assert.equal(redactionSsrRes.status, 200);
    const redactionSsrHtml = await redactionSsrRes.text();
    for (const rawSecret of leakedSecretValues) {
      assert.equal(redactionSsrHtml.includes(rawSecret), false, `SSR audit viewer leaked ${rawSecret}`);
    }

    // Crafted cross-scope probes for institution_admin & paper_editor
    const adminBCrossProbe = await fetch(
      `${BASE_URL}/api/admin/audit?institution_id=${instA.id}`,
      { headers: { Cookie: adminB.cookieHeader } }
    );
    assert.equal(adminBCrossProbe.status, 403);

    const adminAOwnAudit = await fetch(`${BASE_URL}/api/admin/audit?limit=50`, {
      headers: { Cookie: adminA.cookieHeader },
    });
    assert.equal(adminAOwnAudit.status, 200);
    const adminAOwnJson = await adminAOwnAudit.json();
    assert.ok(adminAOwnJson.items.every((r) => r.institution_id === instA.id));

    const editorACrossActor = await fetch(
      `${BASE_URL}/api/admin/audit?actor_user_id=${adminA.id}`,
      { headers: { Cookie: editorA.cookieHeader } }
    );
    assert.equal(editorACrossActor.status, 403);

    const editorAOwnAudit = await fetch(`${BASE_URL}/api/admin/audit?limit=50`, {
      headers: { Cookie: editorA.cookieHeader },
    });
    assert.equal(editorAOwnAudit.status, 200);
    const editorAOwnJson = await editorAOwnAudit.json();
    assert.ok(editorAOwnJson.items.every((r) => r.actor_user_id === editorA.id));

    // Read-only guarantee: no DELETE/PATCH allowed
    const deleteAuditRes = await fetch(`${BASE_URL}/api/admin/audit`, {
      method: 'DELETE',
      headers: { Cookie: superUser.cookieHeader, Origin: BASE_URL },
    });
    assert.equal(deleteAuditRes.status, 405);

    // CSV export: 403 for scoped roles, 200 + redacted + self-audited for super_admin
    for (const cookie of [adminA.cookieHeader, editorA.cookieHeader]) {
      const forbiddenExport = await fetch(`${BASE_URL}/api/admin/audit/export`, {
        headers: { Cookie: cookie },
      });
      assert.equal(forbiddenExport.status, 403);
    }

    const csvRes = await fetch(
      `${BASE_URL}/api/admin/audit/export?action=TEST_86_SECRET_PROBE_${nonce}`,
      { headers: { Cookie: superUser.cookieHeader } }
    );
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') || '', /text\/csv/);
    const csvText = await csvRes.text();
    for (const rawSecret of leakedSecretValues) {
      assert.equal(csvText.includes(rawSecret), false, `CSV export leaked ${rawSecret}`);
    }
    assert.ok(csvText.includes('[REDACTED]'));

    const { data: exportLogRows } = await serviceClient
      .from('audit_logs')
      .select('action, actor_user_id')
      .eq('action', 'AUDIT_LOGS_EXPORTED')
      .eq('actor_user_id', superUser.id)
      .order('created_at', { ascending: false })
      .limit(1);
    assert.equal(exportLogRows?.length, 1, 'CSV export must write AUDIT_LOGS_EXPORTED audit entry');
    console.log('  ✓ Audit filters, keyset pagination, redaction, 403 scoping & CSV export verified.');

    // ------------------------------------------------------------------
    // 5. Part C: System Health RPC privileges, secret scan & green/red states
    // ------------------------------------------------------------------
    console.log('\n[5/8] Testing Part C: System Health RBAC, RPC lockdown, secret scan & heartbeat colors...');
    for (const [label, cookie] of [
      ['institution_admin', adminA.cookieHeader],
      ['paper_editor', editorA.cookieHeader],
    ]) {
      const apiRes = await fetch(`${BASE_URL}/api/admin/health`, {
        headers: { Cookie: cookie },
      });
      assert.equal(apiRes.status, 403, `${label} must get 403 on /api/admin/health`);

      const uiRes = await fetch(`${BASE_URL}/admin/health`, {
        headers: { Cookie: cookie },
        redirect: 'manual',
      });
      assert.equal(uiRes.status, 403, `${label} must get 403 on /admin/health`);
    }

    // Direct PostgREST execution denial check for anon and authenticated JWT
    const anonRpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/admin_worker_health`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    assert.ok(
      anonRpcRes.status === 401 || anonRpcRes.status === 403,
      `Expected 401/403 calling admin_worker_health with anon, got ${anonRpcRes.status}`
    );

    const authRpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/admin_worker_health`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${adminA.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    assert.ok(
      authRpcRes.status === 401 || authRpcRes.status === 403,
      `Expected 401/403 calling admin_worker_health with authenticated JWT, got ${authRpcRes.status}`
    );

    const healthyRes = await fetch(`${BASE_URL}/api/admin/health`, {
      headers: { Cookie: superUser.cookieHeader },
    });
    assert.equal(healthyRes.status, 200);
    const healthyJson = await healthyRes.json();
    assert.equal(healthyJson.workerStatus.level, 'green');
    assert.equal(healthyJson.queryCount, 1);
    assert.equal(healthyJson.cronJob?.jobname, 'ai_paper_worker_tick');
    assert.ok(healthyJson.cronRuns.length > 0);
    assert.equal(
      healthyJson.vaultSecrets.find((v) => v.name === 'ai_worker_secret')?.exists,
      true
    );
    assert.equal(
      healthyJson.vaultSecrets.find((v) => v.name === 'vercel_protection_bypass')?.exists,
      true
    );

    // Scan output for runtime secret material
    const serializedHealth = JSON.stringify(healthyJson);
    for (const secretCandidate of [
      SUPABASE_SECRET_KEY,
      process.env.GEMINI_API_KEY,
      process.env.AI_WORKER_SECRET,
      process.env.VISITOR_IP_HASH_SALT,
    ]) {
      if (secretCandidate && secretCandidate.length >= 6) {
        assert.equal(serializedHealth.includes(secretCandidate), false, 'Health payload leaked secret!');
      }
    }

    // Simulated unhealthy case: insert TEST_ old pending job (45m old) -> heartbeat flips RED!
    const oldTs = new Date(Date.now() - 45 * 60_000).toISOString();
    const { data: stuckJob, error: stuckErr } = await serviceClient
      .from('paper_processing_jobs')
      .insert({
        paper_id: paperBPub.id,
        job_type: 'paper_extraction',
        status: 'pending',
        attempt_count: 0,
        created_at: oldTs,
        scheduled_at: oldTs,
      })
      .select('id')
      .single();
    assert.ifError(stuckErr);

    const unhealthyRes = await fetch(`${BASE_URL}/api/admin/health`, {
      headers: { Cookie: superUser.cookieHeader },
    });
    assert.equal(unhealthyRes.status, 200);
    const unhealthyJson = await unhealthyRes.json();
    assert.equal(unhealthyJson.workerStatus.level, 'red');
    assert.ok(unhealthyJson.queueStats.oldest_due_pending_age_seconds >= 2600);

    await serviceClient.from('paper_processing_jobs').delete().eq('id', stuckJob.id);

    const recoveredRes = await fetch(`${BASE_URL}/api/admin/health`, {
      headers: { Cookie: superUser.cookieHeader },
    });
    assert.equal(recoveredRes.status, 200);
    assert.equal((await recoveredRes.json()).workerStatus.level, 'green');
    console.log('  ✓ Health privilege lockdown, secret scan & green->red->green transitions verified.');

    // ------------------------------------------------------------------
    // 6. Part D: My Account, Voluntary Password Change & Revoke Other Devices
    // ------------------------------------------------------------------
    console.log('\n[6/8] Testing Part D: My Account, password rotation & revoke-other-sessions...');
    for (const [email, scopeText, cookie] of [
      [superEmail, 'Global · All Institutions', superUser.cookieHeader],
      [adminAEmail, instA.name, adminA.cookieHeader],
      [editorAEmail, instA.name, editorA.cookieHeader],
    ]) {
      const acctRes = await fetch(`${BASE_URL}/admin/account`, {
        headers: { Cookie: cookie },
      });
      assert.equal(acctRes.status, 200);
      const html = await acctRes.text();
      assert.ok(html.includes(email));
      assert.ok(html.includes(scopeText));
    }

    // Create two concurrent sessions for editorA, then revoke other devices from session2
    const rotatedPass = `Rotated86_${crypto.randomBytes(8).toString('hex')}!7`;
    const pwRes = await fetch(`${BASE_URL}/api/admin/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: editorA.cookieHeader,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        currentPassword: pass,
        newPassword: rotatedPass,
        confirmPassword: rotatedPass,
      }),
    });
    assert.equal(pwRes.status, 200);

    const device1 = await loginCookie(editorAEmail, rotatedPass);
    const device2 = await loginCookie(editorAEmail, rotatedPass);

    const revokeOthersRes = await fetch(
      `${BASE_URL}/api/admin/account/revoke-other-sessions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: device2.cookieHeader,
          Origin: BASE_URL,
        },
      }
    );
    assert.equal(revokeOthersRes.status, 200);

    // device2 remains valid while device1 is invalidated server-side
    const device2Check = await fetch(`${BASE_URL}/api/admin/dashboard`, {
      headers: { Cookie: device2.cookieHeader },
    });
    assert.equal(device2Check.status, 200, 'Current session must stay alive');

    const device1Check = await fetch(`${BASE_URL}/api/admin/dashboard`, {
      headers: { Cookie: device1.cookieHeader },
    });
    assert.equal(device1Check.status, 401, 'Other session must be immediately invalidated');

    const { data: revokeOtherLog } = await serviceClient
      .from('audit_logs')
      .select('action, actor_user_id')
      .eq('action', 'ADMIN_OTHER_SESSIONS_REVOKED')
      .eq('actor_user_id', editorA.id)
      .limit(1);
    assert.equal(revokeOtherLog?.length, 1);

    // Ensure direct anon Auth client doesn't leak anything unexpected either
    const anonCheck = createAnonClient();
    const { data: getUserAfterRevoke } = await anonCheck.auth.getUser(device1.accessToken);
    assert.equal(getUserAfterRevoke?.user ?? null, null);
    console.log('  ✓ My Account, password change & revoke-other-sessions verified.');

    // ------------------------------------------------------------------
    // 7. Public Portal & Phase 7 AI Smoke Check
    // ------------------------------------------------------------------
    console.log('\n[7/8] Smoke checking public portal & Phase 7 AI route...');
    const homeRes = await fetch(`${BASE_URL}/`);
    assert.equal(homeRes.status, 200);
    const aiRes = await fetch(
      `${BASE_URL}/api/ai/paper-analysis?paper_id=${paperAPub.id}&institution=${instA.id}&category=regular`
    );
    assert.equal(aiRes.status, 403);
    console.log('  ✓ Public homepage and Phase 7 AI route unaffected.');

    console.log('\n====================================================');
    console.log('ALL TASK 8.6 VERIFICATION TESTS PASSED!');
    console.log('====================================================\n');
  } finally {
    console.log('[8/8] Cleaning up all synthetic TEST_ fixtures (preserving audit_logs)...');
    try {
      if (createdBudgetSnapshot) {
        const todayStr = getKolkataDateString();
        if (!createdBudgetSnapshot.existed) {
          await serviceClient.from('ai_provider_budget_daily').delete().eq('budget_date', todayStr);
        } else {
          await serviceClient
            .from('ai_provider_budget_daily')
            .update({ tokens_used: createdBudgetSnapshot.tokens_used })
            .eq('budget_date', todayStr);
        }
      }
      await cleanupVerifiedTestFixtures(serviceClient, {
        institutionIds: createdInstitutionIds,
        programIds: createdProgramIds,
        schemeIds: createdSchemeIds,
        paperIds: createdPaperIds,
        userIds: createdUserIds,
        includeEmailPrefixes: ['test_86_', 'test_admin_', 'test_user_', 'probe_auth_'],
      });
      console.log('  ✓ Safe cleanup complete.');
    } catch (cleanErr) {
      console.error('Cleanup warning:', cleanErr.message);
    }
    if (server) {
      server.kill('SIGTERM');
    }
  
      await assertRealDataUnchanged(serviceClient, __realDataSnapshot, 'admin-dashboard-audit-health-and-account.mjs');
    }
}

run().catch((err) => {
  console.error('TASK 8.6 SUITE FAILED:', err);
  process.exit(1);
});
