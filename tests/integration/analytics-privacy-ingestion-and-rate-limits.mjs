import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from '../../scripts/assert-dev-env.mjs';
import { cleanupVerifiedTestFixtures } from '../../scripts/lib/safe-test-cleanup.mjs';
import {
  assertRealDataUnchanged,
  assertSafeToRunTests,
  captureRealDataSnapshot,
} from '../../scripts/lib/real-data-guards.mjs';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvFile(path.join(process.cwd(), '.env'));
loadEnvFile(path.join(process.cwd(), '.env.local'));
if (!assertDevEnv()) process.exit(1);

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

const anonClient = createClient(supabaseUrl, anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const serviceClient = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function startServer(port) {
  const proc = spawn('npx', ['next', 'start', '-p', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${baseUrl}/admin/login`);
      if (res.status === 200) return { proc, baseUrl };
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  proc.kill('SIGTERM');
  throw new Error(`Next server failed on port ${port}`);
}

async function loginAdminCookie(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return cookies.map((c) => c.split(';')[0]).join('; ');
}

function addDaysIso(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

async function run() {
  const nonce = `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const createdInstitutionIds = [];
  const createdProgramIds = [];
  const createdSchemeIds = [];
  const createdPaperIds = [];
  const createdStoragePaths = [];
  const createdUserIds = [];
  const createdVisitorIds = [];
  const testRollupDates = [];
  let testOldPartitionName = null;
  let server = null;

  await assertSafeToRunTests(serviceClient);
  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);

  try {
    const started = await startServer(3034);
    server = started.proc;
    const baseUrl = started.baseUrl;

    // ------------------------------------------------------------------
    // 1. ANON/CLIENT LOCKDOWN CHECK
    // ------------------------------------------------------------------
    console.log('\n[1/7] Verifying anon privilege & RLS lockdown across Task 9.1 tables and RPCs...');
    for (const table of [
      'analytics_events',
      'analytics_ingest_rate_limits',
      'analytics_partition_registry',
      'analytics_rollup_runs',
      'daily_interaction_rollups',
      'daily_search_term_rollups',
      'visitor_consents',
      'marketing_leads',
      'user_profiles',
    ]) {
      const { error: selErr } = await anonClient.from(table).select('*').limit(1);
      assert.ok(selErr, `Anon SELECT must fail on ${table}`);
    }
    const { error: rpcAnonErr } = await anonClient.rpc('run_daily_analytics_rollup', {
      p_target_date: '2026-01-01',
    });
    assert.ok(rpcAnonErr, 'Anon execute must fail on run_daily_analytics_rollup');
    const { error: purgeAnonErr } = await anonClient.rpc('purge_visitor_data', {
      p_visitor_identity_id: '11111111-1111-4111-8111-111111111111',
    });
    assert.ok(purgeAnonErr, 'Anon execute must fail on purge_visitor_data');
    console.log('  ✓ Zero anon table/RPC exposure verified.');

    // ------------------------------------------------------------------
    // 2. BATCH INGEST ROUTE + TWO-LAYER SCRUB/TRUNCATION + RATE CEILING
    // ------------------------------------------------------------------
    console.log('[2/7] Verifying /api/analytics/events batch ingest, rate ceiling & two-layer PII scrub...');
    const oversizelabel = `L_${'a'.repeat(220)}`;
    const oversizeQuery = `${'q'.repeat(280)} student.demo@college.edu +91 98765-43210 ${'z'.repeat(60)}`;

    const anonymousRes = await fetch(`${baseUrl}/api/analytics/events`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: [{ event_type: 'page_view', page_path: '/' }] }),
    });
    assert.equal(anonymousRes.status, 403);
    const { data: apiVisitorId, error: visitorErr } = await serviceClient.rpc('get_or_create_visitor_identity', {
      p_ip_hash: `test_91_api_${nonce}`,
    });
    assert.ifError(visitorErr);
    createdVisitorIds.push(apiVisitorId);
    const { error: apiConsentErr } = await serviceClient.from('visitor_consents').insert({
      visitor_identity_id: apiVisitorId, analytics_granted_at: new Date().toISOString(),
    });
    assert.ifError(apiConsentErr);
    const visitorCookiePair = `cp_visitor_id=${apiVisitorId}`;

    const batchRes = await fetch(`${baseUrl}/api/analytics/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: visitorCookiePair },
      body: JSON.stringify({
        events: [
          {
            event_type: 'page_view',
            page_path: '/institutions/sagemmc',
          },
          {
            event_type: 'click',
            target_type: 'selection_card',
            target_label: oversizelabel,
            page_path: '/institutions/sagemmc',
          },
          {
            event_type: 'search',
            page_path: '/institutions/sagemmc/bca/3/CASE-01',
            search_query: oversizeQuery,
          },
        ],
      }),
    });
    assert.equal(batchRes.status, 202);
    const batchJson = await batchRes.json();
    assert.equal(batchJson.ok, true);
    assert.equal(batchJson.accepted, 3);

    const { data: apiStoredEvents } = await serviceClient
      .from('analytics_events')
      .select('event_type, target_label, search_query')
      .eq('visitor_identity_id', apiVisitorId)
      .order('created_at', { ascending: true });
    assert.equal(apiStoredEvents.length, 3);
    assert.equal(apiStoredEvents[1].target_label.length, 160);
    // Layer 1 check (API scrub)
    const apiSearchEvent = apiStoredEvents[2].search_query;
    assert.ok(apiSearchEvent.length <= 300);
    assert.equal(apiSearchEvent.includes('student.demo@college.edu'), false);

    // Layer 1 with non-truncated email + phone
    const cleanPiiApiRes = await fetch(`${baseUrl}/api/analytics/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: visitorCookiePair },
      body: JSON.stringify({
        events: [
          {
            event_type: 'search',
            page_path: '/search',
            search_query: 'notes foo.bar@uni.edu 9876543210 +91 98765-43210 2025 CASE-01',
          },
        ],
      }),
    });
    assert.equal(cleanPiiApiRes.status, 202);

    // Layer 2 check: bypass API and insert raw PII + oversized text directly via service_role
    const { data: dbBackstopRow, error: dbBackstopErr } = await serviceClient
      .from('analytics_events')
      .insert([
        {
          visitor_identity_id: apiVisitorId,
          event_type: 'search',
          target_type: 't'.repeat(100),
          target_label: 'n'.repeat(200),
          page_path: `/${'p'.repeat(550)}`,
          search_query: 'raw bypass lead@example.com call (555) 123-4567 year 2025',
        },
      ])
      .select('target_type, target_label, page_path, search_query')
      .single();
    assert.ifError(dbBackstopErr);
    assert.equal(dbBackstopRow.target_type.length, 64);
    assert.equal(dbBackstopRow.target_label.length, 160);
    assert.equal(dbBackstopRow.page_path.length, 500);
    assert.equal(
      dbBackstopRow.search_query,
      'raw bypass [REDACTED_EMAIL] call [REDACTED_PHONE] year 2025'
    );

    // Lightweight per-visitor-per-minute ceiling (default 120/min: already at 4, +2 batches of 50 = 104, next batch of 25 = 129 -> 429)
    for (const count of [50, 50]) {
      const rOk = await fetch(`${baseUrl}/api/analytics/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: visitorCookiePair },
        body: JSON.stringify({
          events: Array.from({ length: count }, () => ({
            event_type: 'page_view',
            page_path: '/rate-check',
          })),
        }),
      });
      assert.equal(rOk.status, 202);
    }
    const rRateLimited = await fetch(`${baseUrl}/api/analytics/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: visitorCookiePair },
      body: JSON.stringify({
        events: Array.from({ length: 25 }, () => ({
          event_type: 'page_view',
          page_path: '/rate-check',
        })),
      }),
    });
    assert.equal(rRateLimited.status, 429);
    console.log('  ✓ Batch ingest, two-layer email/phone scrub, truncation, and 429 rate ceiling verified.');

    // ------------------------------------------------------------------
    // 3. TASK 8.10 DELETE INTERACTION PROOF (analytics NEVER blocks delete)
    // ------------------------------------------------------------------
    console.log('[3/7] Verifying Task 8.10 deletes succeed with analytics rows attached...');
    const pass = `Test91_${crypto.randomBytes(8).toString('hex')}!9`;
    const superEmail = `test_91_super_${nonce}@example.com`;
    const { data: superAuth } = await serviceClient.auth.admin.createUser({
      email: superEmail,
      password: pass,
      email_confirm: true,
      user_metadata: { must_change_password: false },
    });
    createdUserIds.push(superAuth.user.id);
    await serviceClient
      .from('admin_roles')
      .insert([{ user_id: superAuth.user.id, institution_id: null, role: 'super_admin' }]);
    const superCookie = await loginAdminCookie(baseUrl, superEmail, pass);

    const { data: testInst } = await serviceClient
      .from('institutions')
      .insert({
        code: `test-91-inst-${nonce}`,
        name: `TEST_Inst91_${nonce}`,
        institution_type: 'university',
      })
      .select()
      .single();
    createdInstitutionIds.push(testInst.id);

    const { data: testProg } = await serviceClient
      .from('academic_programs')
      .insert({ code: `test-91-prog-${nonce}`, name: `TEST_Prog91_${nonce}` })
      .select()
      .single();
    createdProgramIds.push(testProg.id);

    const { data: testSch } = await serviceClient
      .from('academic_schemes')
      .insert({
        code: `test-91-sch-${nonce}`,
        name: `TEST_Sch91_${nonce}`,
        authority_institution_id: testInst.id,
        academic_program_id: testProg.id,
        effective_batch_start: 2025,
      })
      .select()
      .single();
    createdSchemeIds.push(testSch.id);

    const { data: testSem } = await serviceClient
      .from('semesters')
      .insert({
        academic_scheme_id: testSch.id,
        semester_number: 1,
        name: 'Semester 1',
        display_order: 1,
      })
      .select()
      .single();

    const { data: testSubj } = await serviceClient
      .from('scheme_subjects')
      .insert({
        academic_scheme_id: testSch.id,
        semester_id: testSem.id,
        subject_code: `T91-${nonce}`,
        subject_name: `TEST_Subj91_${nonce}`,
      })
      .select()
      .single();

    const { data: examCat } = await serviceClient
      .from('examination_categories')
      .select('id')
      .eq('category_code', 'semester_exam')
      .single();

    const testPdfPath = `question-papers/${testInst.code}/${testProg.code}/${testSch.code}/semester-1/t91/2025.pdf`;
    createdStoragePaths.push(testPdfPath);
    await serviceClient.storage
      .from('papers')
      .upload(testPdfPath, Buffer.from('%PDF-1.4\n%%EOF\n'), { contentType: 'application/pdf' });

    const { data: testPaper } = await serviceClient
      .from('papers')
      .insert({
        title: `TEST_Paper91_${nonce}`,
        conducting_institution_id: testInst.id,
        examination_category_id: examCat.id,
        paper_variant: 'main',
        academic_program_id: testProg.id,
        academic_scheme_id: testSch.id,
        semester_id: testSem.id,
        scheme_subject_id: testSubj.id,
        examination_year: 2025,
        examination_session: 'Winter 2025',
        original_filename: `TEST_Paper91_${nonce}.pdf`,
        storage_bucket: 'papers',
        storage_path: testPdfPath,
        is_published: false,
      })
      .select()
      .single();
    createdPaperIds.push(testPaper.id);

    // Attach loose analytics rows targeting both testInst and testPaper
    await serviceClient.from('analytics_events').insert([
      {
        visitor_identity_id: apiVisitorId,
        event_type: 'page_view',
        target_type: 'institution',
        target_ref_id: testInst.id,
        target_label: testInst.name,
        page_path: `/institutions/${testInst.code}`,
      },
      {
        visitor_identity_id: apiVisitorId,
        event_type: 'click',
        target_type: 'paper',
        target_ref_id: testPaper.id,
        target_label: testPaper.title,
        page_path: `/institutions/${testInst.code}`,
      },
    ]);

    // Delete leaf-to-root (paper -> subject -> semester -> scheme -> program -> institution) via Task 8.10 endpoints!
    const delPaperRes = await fetch(`${baseUrl}/api/papers/delete`, {
      method: 'DELETE',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paper_id: testPaper.id,
        confirm: true,
        confirm_name: testPaper.title,
      }),
    });
    const delPaperJson = await delPaperRes.json();
    assert.equal(delPaperRes.status, 200);

    for (const [ep, id, name] of [
      ['/api/admin/subjects', testSubj.id, testSubj.subject_name],
      ['/api/admin/semesters', testSem.id, testSem.name],
      ['/api/admin/schemes', testSch.id, testSch.name],
      ['/api/admin/programs', testProg.id, testProg.name],
      ['/api/admin/institutions', testInst.id, testInst.name],
    ]) {
      const r = await fetch(`${baseUrl}${ep}`, {
        method: 'DELETE',
        headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, confirm_name: name }),
      });
      assert.equal(r.status, 200, `Expected 200 deleting ${ep} even with analytics referencing it`);
    }
    const { data: danglingRefCheck } = await serviceClient
      .from('analytics_events')
      .select('id, target_ref_id')
      .eq('target_ref_id', testInst.id);
    assert.equal(danglingRefCheck.length, 1, 'Analytics event preserved with loose ref after catalogue delete');
    console.log(
      '  ✓ Task 8.10 interaction proof:',
      JSON.stringify({
        paper_delete_status: delPaperRes.status,
        institution_delete_with_analytics_status: 200,
        remaining_analytics_rows_for_deleted_inst: danglingRefCheck.length,
        paper_delete_ok: delPaperJson.ok,
      })
    );

    // ------------------------------------------------------------------
    // 4. CONSENT CARRY-FORWARD + MARKETING LEADS GUARD + PURGE RPC
    // ------------------------------------------------------------------
    console.log('[4/7] Verifying visitor_consents, link_guest_identity_to_account, marketing_leads trigger & purge RPC...');
    const { data: consentVisitorId } = await serviceClient.rpc('get_or_create_visitor_identity', {
      p_ip_hash: `test_91_hash_${nonce}`,
    });
    createdVisitorIds.push(consentVisitorId);

    // Marketing insert BEFORE consent row -> blocked by trigger
    const { error: noConsentLeadErr } = await serviceClient.from('marketing_leads').insert([
      { visitor_identity_id: consentVisitorId, email: 'test@example.com' },
    ]);
    assert.ok(noConsentLeadErr, 'marketing_leads insert must be blocked without consent');
    assert.match(noConsentLeadErr.message, /Consent Invariant Violation/);

    // Insert consent with marketing REVOKED -> still blocked
    const nowIso = new Date().toISOString();
    await serviceClient.from('visitor_consents').insert([
      {
        visitor_identity_id: consentVisitorId,
        analytics_granted_at: nowIso,
        ai_conversation_processing_granted_at: nowIso,
        marketing_third_party_granted_at: nowIso,
        marketing_third_party_revoked_at: nowIso,
      },
    ]);
    const { error: revokedLeadErr } = await serviceClient.from('marketing_leads').insert([
      { visitor_identity_id: consentVisitorId, email: 'test@example.com' },
    ]);
    assert.ok(revokedLeadErr, 'marketing_leads insert must be blocked when revoked_at is set');

    // Existing link_guest_identity_to_account carries visitor_consents forward automatically (same PK visitor_identity_id)
    const syntheticAccountId = crypto.randomUUID();
    const { data: linkRes, error: linkErr } = await serviceClient.rpc(
      'link_guest_identity_to_account',
      {
        p_visitor_identity_id: consentVisitorId,
        p_account_id: syntheticAccountId,
      }
    );
    assert.ifError(linkErr);
    assert.equal(linkRes.linked, true);

    const { data: consentAfterLink } = await serviceClient
      .from('visitor_consents')
      .select('analytics_granted_at, ai_conversation_processing_granted_at')
      .eq('visitor_identity_id', consentVisitorId)
      .single();
    assert.ok(consentAfterLink.analytics_granted_at);
    assert.ok(consentAfterLink.ai_conversation_processing_granted_at);

    // Clear revoked_at -> active marketing_third_party consent -> insert succeeds
    await serviceClient
      .from('visitor_consents')
      .update({ marketing_third_party_revoked_at: null })
      .eq('visitor_identity_id', consentVisitorId);

    const { data: leadRow, error: leadOkErr } = await serviceClient
      .from('marketing_leads')
      .insert([{ visitor_identity_id: consentVisitorId, full_name: 'TEST Lead', email: 'test_lead@example.com' }])
      .select('id')
      .single();
    assert.ifError(leadOkErr);
    assert.ok(leadRow.id);

    // Also add 1 analytics event for consentVisitorId, then verify purge_visitor_data deletes all + nulls ip_hash
    await serviceClient.from('analytics_events').insert([
      { visitor_identity_id: consentVisitorId, event_type: 'page_view', page_path: '/' },
    ]);
    const { data: purgeRes, error: purgeErr } = await serviceClient.rpc('purge_visitor_data', {
      p_visitor_identity_id: consentVisitorId,
    });
    assert.ifError(purgeErr);
    assert.equal(purgeRes.deleted_events, 1);
    assert.equal(purgeRes.deleted_leads, 1);
    assert.equal(purgeRes.deleted_consents, 1);
    const { data: purgedIdentity } = await serviceClient
      .from('visitor_identities')
      .select('ip_hash, linked_account_id')
      .eq('id', consentVisitorId)
      .single();
    assert.equal(purgedIdentity.ip_hash, null);
    assert.equal(purgedIdentity.linked_account_id, null);
    console.log('  ✓ Consent trigger, link_guest_identity_to_account carry-forward & purge_visitor_data verified.');

    // ------------------------------------------------------------------
    // 5. DAILY ROLLUP + K-ANONYMITY (<3 -> 'other') + PARTITION RETENTION DROP SAFETY
    // ------------------------------------------------------------------
    console.log('[5/7] Verifying k-anonymity search suppression & partition drop safety...');
    // Compute a historical date 28 IST days ago so its week (Mon..Sun) ended >= 22 days ago (> 21 day retention)
    const nowIst = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
    const seedOldDate = addDaysIso(nowIst, -35);

    const { data: oldPartMeta, error: oldPartErr } = await serviceClient.rpc(
      'create_analytics_partition_for_date',
      { p_date: seedOldDate }
    );
    assert.ifError(oldPartErr);
    testOldPartitionName = oldPartMeta.partition_name;

    const oldWeekDates = [];
    for (let i = 0; i < 7; i += 1) {
      const d = addDaysIso(oldPartMeta.start_date, i);
      oldWeekDates.push(d);
      testRollupDates.push(d);
    }

    const vIds = [];
    for (let i = 0; i < 3; i += 1) {
      const { data: vId } = await serviceClient.rpc('get_or_create_visitor_identity', {
        p_ip_hash: `test_91_k_${i}_${nonce}`,
      });
      vIds.push(vId);
      createdVisitorIds.push(vId);
    }
    const { error: rollupConsentErr } = await serviceClient.from('visitor_consents').insert(
      vIds.map((id) => ({ visitor_identity_id: id, analytics_granted_at: new Date().toISOString() }))
    );
    assert.ifError(rollupConsentErr);

    const testDay = oldWeekDates[0];
    const eventTs = `${testDay}T06:30:00Z`; // 12:00 IST cleanly inside testDay
    // 3 distinct visitors search "dbms" (4 hits total); 1 visitor searches singleton; 2 search pair term (7 total search hits)
    const { error: oldInsErr } = await serviceClient.from('analytics_events').insert([
      { visitor_identity_id: vIds[0], event_type: 'search', page_path: '/search', search_query: 'DBMS', created_at: eventTs },
      { visitor_identity_id: vIds[0], event_type: 'search', page_path: '/search', search_query: ' dbms ', created_at: eventTs },
      { visitor_identity_id: vIds[1], event_type: 'search', page_path: '/search', search_query: 'dbms', created_at: eventTs },
      { visitor_identity_id: vIds[2], event_type: 'search', page_path: '/search', search_query: 'dbms', created_at: eventTs },
      { visitor_identity_id: vIds[0], event_type: 'search', page_path: '/search', search_query: 'rare_singleton_term', created_at: eventTs },
      { visitor_identity_id: vIds[0], event_type: 'search', page_path: '/search', search_query: 'pair_only_term', created_at: eventTs },
      { visitor_identity_id: vIds[1], event_type: 'search', page_path: '/search', search_query: 'pair_only_term', created_at: eventTs },
      { visitor_identity_id: vIds[0], event_type: 'click', target_type: 'institution', target_label: 'SAGEMMC', page_path: '/institutions/sagemmc', created_at: eventTs },
    ]);
    assert.ifError(oldInsErr);

    // Run rollup for ONLY day 0 of 7
    const { data: rollupSummary, error: rollupErr } = await serviceClient.rpc(
      'run_daily_analytics_rollup',
      { p_target_date: testDay }
    );
    assert.ifError(rollupErr);

    const { data: searchRows } = await serviceClient
      .from('daily_search_term_rollups')
      .select('normalized_term, hit_count, distinct_visitor_count, is_suppressed_bucket')
      .eq('rollup_date', testDay)
      .order('normalized_term', { ascending: true });

    assert.equal(searchRows.length, 2);
    const dbmsRow = searchRows.find((r) => r.normalized_term === 'dbms');
    const otherRow = searchRows.find((r) => r.normalized_term === 'other');
    assert.equal(dbmsRow.hit_count, 4);
    assert.equal(dbmsRow.distinct_visitor_count, 3);
    assert.equal(dbmsRow.is_suppressed_bucket, false);
    assert.equal(otherRow.hit_count, 3);
    assert.equal(otherRow.distinct_visitor_count, 2);
    assert.equal(otherRow.is_suppressed_bucket, true);
    assert.equal(
      searchRows.reduce((s, r) => s + r.hit_count, 0),
      rollupSummary.search_total_hits
    );
    console.log(
      '  ✓ Search k-anonymity suppression proof:',
      JSON.stringify({ summary: rollupSummary, search_term_rows: searchRows })
    );

    // Partition drop BEFORE rolling up remaining 6 days -> MUST REFUSE!
    const { data: refusedDrop, error: refusedDropErr } = await serviceClient.rpc(
      'drop_expired_analytics_partitions',
      { p_retention_days: 21 }
    );
    assert.ifError(refusedDropErr);
    const skippedTarget = refusedDrop.skipped.find((s) => s.partition_name === testOldPartitionName);
    assert.ok(skippedTarget, 'Must refuse dropping partition while any day lacks completed rollup');
    assert.equal(skippedTarget.missing_dates.length, 6);

    // Roll up remaining 6 days of that old week, then sweep MUST DROP it!
    for (const d of oldWeekDates.slice(1)) {
      const { error: dErr } = await serviceClient.rpc('run_daily_analytics_rollup', { p_target_date: d });
      assert.ifError(dErr);
    }

    const { data: allowedDrop, error: allowedDropErr } = await serviceClient.rpc(
      'drop_expired_analytics_partitions',
      { p_retention_days: 21 }
    );
    assert.ifError(allowedDropErr);
    assert.ok(
      allowedDrop.dropped.some((d) => d.partition_name === testOldPartitionName),
      'Must drop expired partition once all 7 days are rolled up'
    );
    console.log(
      '  ✓ Partition retention safety proof:',
      JSON.stringify({ before_complete_rollups: skippedTarget, after_complete_rollups: allowedDrop })
    );
  } finally {
    console.log('[6/7] Cleaning up TEST_ fixtures & synthetic analytics rows...');
    if (testOldPartitionName) {
      try {
        const { data: regRow } = await serviceClient
          .from('analytics_partition_registry')
          .select('dropped_at')
          .eq('partition_name', testOldPartitionName)
          .maybeSingle();
        if (regRow && regRow.dropped_at === null) {
          for (const d of testRollupDates) {
            await serviceClient.rpc('run_daily_analytics_rollup', { p_target_date: d });
          }
          await serviceClient.rpc('drop_expired_analytics_partitions', { p_retention_days: 21 });
        }
      } catch {}
      await serviceClient
        .from('analytics_partition_registry')
        .delete()
        .eq('partition_name', testOldPartitionName);
    }
    if (testRollupDates.length > 0) {
      await serviceClient.from('daily_interaction_rollups').delete().in('rollup_date', testRollupDates);
      await serviceClient.from('daily_search_term_rollups').delete().in('rollup_date', testRollupDates);
      await serviceClient.from('analytics_rollup_runs').delete().in('rollup_date', testRollupDates);
    }
    if (createdVisitorIds.length > 0) {
      await serviceClient.from('analytics_events').delete().in('visitor_identity_id', createdVisitorIds);
      await serviceClient.from('visitor_consents').delete().in('visitor_identity_id', createdVisitorIds);
      await serviceClient.from('marketing_leads').delete().in('visitor_identity_id', createdVisitorIds);
      await serviceClient.from('analytics_ingest_rate_limits').delete().in('visitor_identity_id', createdVisitorIds);
      await serviceClient.from('visitor_identities').delete().in('id', createdVisitorIds);
    }

    await cleanupVerifiedTestFixtures(serviceClient, {
      institutionIds: createdInstitutionIds,
      programIds: createdProgramIds,
      schemeIds: createdSchemeIds,
      paperIds: createdPaperIds,
      storagePaths: createdStoragePaths,
      userIds: createdUserIds,
    });
    if (server) server.kill('SIGTERM');
  }

  console.log('[7/7] Checking real data integrity...');
  await assertRealDataUnchanged(serviceClient, __realDataSnapshot);
  console.log('  ✓ Real data (PRSU, SAGEMMC, real paper) verified 100% untouched.');
}

run().catch((err) => {
  console.error('\nTASK 9.1 FAILED:', err);
  process.exit(1);
});
