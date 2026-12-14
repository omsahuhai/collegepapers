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
  assert.equal(res.status, 200, `Login failed for ${email}`);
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
  const createdUserIds = [];
  const testRollupDates = [];
  let testPartitionName = null;
  let testPartitionDates = [];
  let originalRetentionSetting = null;
  let server = null;

  await assertSafeToRunTests(serviceClient);
  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);

  try {
    const started = await startServer(3035);
    server = started.proc;
    const baseUrl = started.baseUrl;

    // ------------------------------------------------------------------
    // 1. app_settings lockdown + retention_days seed + bulk file removal check
    // ------------------------------------------------------------------
    console.log('\n[1/5] Verifying app_settings lockdown, seed value, and BulkPaperUploadWizard removal...');
    const { error: anonAppSettingsErr } = await anonClient
      .from('app_settings')
      .select('*')
      .limit(1);
    assert.ok(anonAppSettingsErr, 'Anon SELECT on app_settings must be blocked');

    const { data: seedRow, error: seedErr } = await serviceClient
      .from('app_settings')
      .select('key, value')
      .eq('key', 'retention_days')
      .maybeSingle();
    assert.ifError(seedErr);
    assert.equal(seedRow?.value, '21', 'app_settings retention_days seed row must be 21');
    originalRetentionSetting = seedRow?.value ?? '21';

    assert.equal(
      fs.existsSync(path.join(process.cwd(), 'app/admin/(panel)/papers/BulkPaperUploadWizard.jsx')),
      false,
      'BulkPaperUploadWizard.jsx must be deleted'
    );
    console.log('  ✓ app_settings locked down, seeded to 21, and BulkPaperUploadWizard.jsx absent.');

    // ------------------------------------------------------------------
    // 2. Seed TEST_ institutions + admin users + verify empty state first
    // ------------------------------------------------------------------
    console.log('\n[2/5] Seeding TEST_ institutions & admins, verifying empty-state User Analytics...');
    const { data: instRows, error: instErr } = await serviceClient
      .from('institutions')
      .insert([
        {
          name: `TEST_92_Inst_A_${nonce}`,
          short_name: 'T92A',
          code: `test-92-a-${nonce}`,
          institution_type: 'autonomous_college',
          is_active: true,
        },
        {
          name: `TEST_92_Inst_B_${nonce}`,
          short_name: 'T92B',
          code: `test-92-b-${nonce}`,
          institution_type: 'autonomous_college',
          is_active: true,
        },
      ])
      .select('id, code, name');
    assert.ifError(instErr);
    const instA = instRows[0];
    const instB = instRows[1];
    createdInstitutionIds.push(instA.id, instB.id);

    const password = `Test92_${crypto.randomBytes(8).toString('hex')}!9`;
    const superEmail = `test_92_super_${nonce}@example.com`;
    const adminAEmail = `test_92_admin_a_${nonce}@example.com`;
    const editorAEmail = `test_92_editor_a_${nonce}@example.com`;

    const createAdminUser = async (email, role, institutionId) => {
      const { data: created, error: createErr } = await serviceClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: { must_change_password: false },
      });
      assert.ifError(createErr);
      createdUserIds.push(created.user.id);
      const { error: roleErr } = await serviceClient.from('admin_roles').insert({
        user_id: created.user.id,
        role,
        institution_id: institutionId,
        is_active: true,
      });
      assert.ifError(roleErr);
      return created.user.id;
    };

    await createAdminUser(superEmail, 'super_admin', null);
    await createAdminUser(adminAEmail, 'institution_admin', instA.id);
    await createAdminUser(editorAEmail, 'paper_editor', instA.id);

    const superCookie = await loginAdminCookie(baseUrl, superEmail, password);
    const adminACookie = await loginAdminCookie(baseUrl, adminAEmail, password);
    const editorACookie = await loginAdminCookie(baseUrl, editorAEmail, password);

    // Empty-state check (when rollups are empty right now)
    const emptyDashRes = await fetch(`${baseUrl}/api/admin/dashboard`, {
      headers: { Cookie: adminACookie },
    });
    assert.equal(emptyDashRes.status, 200);
    const emptyDashJson = await emptyDashRes.json();
    assert.equal(emptyDashJson.userAnalytics.hasData, false);

    const emptySsrRes = await fetch(`${baseUrl}/admin`, {
      headers: { Cookie: adminACookie },
    });
    assert.equal(emptySsrRes.status, 200);
    const emptySsrHtml = await emptySsrRes.text();
    assert.ok(emptySsrHtml.includes('User Analytics'), 'Dashboard SSR must include User Analytics heading');
    assert.ok(emptySsrHtml.includes('No tracking data yet'), 'Empty rollups must show No tracking data yet');
    console.log('  ✓ Empty-state "No tracking data yet" rendered cleanly on Dashboard SSR & API.');

    // ------------------------------------------------------------------
    // 3. Role scoping + suppression bucket proof on Dashboard API & SSR
    // ------------------------------------------------------------------
    console.log('\n[3/5] Verifying role scoping & suppression bucket preservation...');
    const todayIst = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
    const rollupDay = addDaysIso(todayIst, -1);
    testRollupDates.push(rollupDay);

    const instATargetLabel = `TEST_92_Target_InstA_${nonce}`;
    const instBTargetLabel = `TEST_92_Target_InstB_${nonce}`;
    const globalTargetLabel = `TEST_92_Target_Global_${nonce}`;
    const searchExposedTerm = `test92_dbms_${nonce}`;

    const { error: intInsErr } = await serviceClient.from('daily_interaction_rollups').insert([
      {
        rollup_date: rollupDay,
        event_type: 'page_view',
        target_type: 'institution',
        target_ref_id: instA.id,
        target_label: instATargetLabel,
        institution_id: instA.id,
        hit_count: 11,
        distinct_visitor_count: 5,
      },
      {
        rollup_date: rollupDay,
        event_type: 'click',
        target_type: 'institution',
        target_ref_id: instB.id,
        target_label: instBTargetLabel,
        institution_id: instB.id,
        hit_count: 29,
        distinct_visitor_count: 9,
      },
      {
        rollup_date: rollupDay,
        event_type: 'search',
        target_type: 'global',
        target_ref_id: null,
        target_label: globalTargetLabel,
        institution_id: null,
        hit_count: 7,
        distinct_visitor_count: 4,
      },
    ]);
    assert.ifError(intInsErr);

    const { error: searchInsErr } = await serviceClient.from('daily_search_term_rollups').insert([
      {
        rollup_date: rollupDay,
        normalized_term: searchExposedTerm,
        hit_count: 12,
        distinct_visitor_count: 4,
        is_suppressed_bucket: false,
      },
      {
        rollup_date: rollupDay,
        normalized_term: 'other',
        hit_count: 6,
        distinct_visitor_count: 2,
        is_suppressed_bucket: true,
      },
    ]);
    assert.ifError(searchInsErr);

    // Super admin sees global + suppression bucket as-is
    const superDashRes = await fetch(`${baseUrl}/api/admin/dashboard`, {
      headers: { Cookie: superCookie },
    });
    assert.equal(superDashRes.status, 200);
    const superDashJson = await superDashRes.json();
    assert.equal(superDashJson.userAnalytics.hasData, true);
    assert.equal(superDashJson.userAnalytics.searchTermsVisible, true);
    assert.ok(
      superDashJson.userAnalytics.topTargets.some((t) => t.label === instATargetLabel && t.hit_count === 11)
    );
    assert.ok(
      superDashJson.userAnalytics.topTargets.some((t) => t.label === instBTargetLabel && t.hit_count === 29)
    );
    assert.deepEqual(superDashJson.userAnalytics.suppressedSearchBucket, {
      normalized_term: 'other',
      hit_count: 6,
      is_suppressed_bucket: true,
    });

    const superSsrHtml = await (
      await fetch(`${baseUrl}/admin`, { headers: { Cookie: superCookie } })
    ).text();
    assert.ok(superSsrHtml.includes(searchExposedTerm));
    assert.ok(superSsrHtml.includes('Privacy bucket (&lt;3 visitors/day)'));

    // Scoped roles: institution_admin & paper_editor see ONLY Inst A, never Inst B / NULL / search terms,
    // and crafted ?institution_id=instB.id returns 403!
    const scopingProof = {};
    for (const [roleLabel, cookie] of [
      ['institution_admin', adminACookie],
      ['paper_editor', editorACookie],
    ]) {
      const ownRes = await fetch(`${baseUrl}/api/admin/dashboard`, {
        headers: { Cookie: cookie },
      });
      assert.equal(ownRes.status, 200);
      const ownJson = await ownRes.json();
      assert.equal(ownJson.userAnalytics.hasData, true);
      assert.equal(ownJson.userAnalytics.searchTermsVisible, false);
      assert.deepEqual(ownJson.userAnalytics.topSearchTerms, []);
      assert.equal(ownJson.userAnalytics.totalInteractionHits, 11);
      assert.deepEqual(
        ownJson.userAnalytics.topTargets.map((t) => t.label),
        [instATargetLabel]
      );
      const serialized = JSON.stringify(ownJson.userAnalytics);
      assert.equal(serialized.includes(instBTargetLabel), false, `${roleLabel} leaked Inst B target`);
      assert.equal(serialized.includes(globalTargetLabel), false, `${roleLabel} leaked global target`);
      assert.equal(serialized.includes(searchExposedTerm), false, `${roleLabel} leaked global search term`);

      const craftedRes = await fetch(`${baseUrl}/api/admin/dashboard?institution_id=${instB.id}`, {
        headers: { Cookie: cookie },
      });
      assert.equal(craftedRes.status, 403, `${roleLabel} crafted cross-inst query must return 403`);
      const craftedJson = await craftedRes.json();

      scopingProof[roleLabel] = {
        own_status: ownRes.status,
        own_hits: ownJson.userAnalytics.totalInteractionHits,
        own_targets: ownJson.userAnalytics.topTargets.map((t) => `${t.label}:${t.hit_count}`),
        search_terms_visible: ownJson.userAnalytics.searchTermsVisible,
        crafted_cross_inst_status: craftedRes.status,
        crafted_cross_inst_error: craftedJson.error,
      };
    }
    console.log('  ✓ Role-scoping proof:', JSON.stringify(scopingProof));

    // Confirm /admin/papers and /admin/edit have no Bulk Upload UI
    for (const route of ['/admin/papers', '/admin/edit']) {
      const res = await fetch(`${baseUrl}${route}`, { headers: { Cookie: superCookie } });
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.equal(html.includes('Bulk Upload'), false, `${route} must not contain Bulk Upload`);
    }

    // ------------------------------------------------------------------
    // 4. Retention function reads retention_days from app_settings (+ fallback)
    // ------------------------------------------------------------------
    console.log('\n[4/5] Verifying drop_expired_analytics_partitions() reads retention_days from app_settings...');
    // Pick a target date 26 IST days ago so its Mon..Sun week ended >= 20 days ago and <= 26 days ago.
    // Wait: find a date whose ISO week end_date is between 22 and 27 days ago!
    const seedOldDate = addDaysIso(todayIst, -30);
    const { data: partMeta, error: partErr } = await serviceClient.rpc(
      'create_analytics_partition_for_date',
      { p_date: seedOldDate }
    );
    assert.ifError(partErr);
    testPartitionName = partMeta.partition_name;

    // Compute exact days since partMeta.end_date so we choose higher/lower retention values cleanly
    const endDateMs = new Date(`${partMeta.end_date}T00:00:00Z`).getTime();
    const todayMs = new Date(`${todayIst}T00:00:00Z`).getTime();
    const ageDays = Math.round((todayMs - endDateMs) / 86400000);
    const highRetention = String(Math.max(ageDays + 5, 35));
    const lowRetention = String(Math.max(14, ageDays - 2));

    testPartitionDates = [];
    for (let i = 0; i < 7; i += 1) {
      const d = addDaysIso(partMeta.start_date, i);
      testPartitionDates.push(d);
      const { error: rErr } = await serviceClient.rpc('run_daily_analytics_rollup', { p_target_date: d });
      assert.ifError(rErr);
    }

    // (a) Update app_settings retention_days to highRetention -> partition MUST NOT be dropped
    await serviceClient
      .from('app_settings')
      .update({ value: highRetention })
      .eq('key', 'retention_days');
    const { data: sweepHigh, error: sweepHighErr } = await serviceClient.rpc(
      'drop_expired_analytics_partitions'
    );
    assert.ifError(sweepHighErr);
    assert.equal(sweepHigh.retention_days, Number(highRetention));
    assert.equal(
      sweepHigh.dropped.some((d) => d.partition_name === testPartitionName),
      false,
      'Partition newer than app_settings retention_days must not be dropped'
    );

    // (b) Update app_settings retention_days to lowRetention (e.g. 25 < ageDays 28) -> picks up setting & drops!
    await serviceClient
      .from('app_settings')
      .update({ value: lowRetention })
      .eq('key', 'retention_days');
    const { data: sweepLow, error: sweepLowErr } = await serviceClient.rpc(
      'drop_expired_analytics_partitions'
    );
    assert.ifError(sweepLowErr);
    assert.equal(sweepLow.retention_days, Number(lowRetention));
    assert.ok(
      sweepLow.dropped.some((d) => d.partition_name === testPartitionName),
      'Partition older than updated app_settings retention_days must be dropped'
    );

    // (c) Delete retention_days row temporarily -> verify safe fallback to 21
    await serviceClient.from('app_settings').delete().eq('key', 'retention_days');
    const { data: sweepFallback, error: sweepFallbackErr } = await serviceClient.rpc(
      'drop_expired_analytics_partitions'
    );
    assert.ifError(sweepFallbackErr);
    assert.equal(sweepFallback.retention_days, 21, 'Missing retention_days must safely fall back to 21');

    console.log(
      '  ✓ Retention-setting-read proof:',
      JSON.stringify({
        partition: testPartitionName,
        end_date: partMeta.end_date,
        age_days: ageDays,
        with_high_setting: {
          setting: highRetention,
          retention_days_used: sweepHigh.retention_days,
          dropped_count: sweepHigh.dropped.length,
        },
        with_updated_low_setting: {
          setting: lowRetention,
          retention_days_used: sweepLow.retention_days,
          dropped: sweepLow.dropped.map((d) => d.partition_name),
        },
        with_absent_row_fallback: {
          retention_days_used: sweepFallback.retention_days,
        },
      })
    );
  } finally {
    console.log('\n[5/5] Cleaning up TEST_ fixtures & restoring retention_days=21...');
    try {
      await serviceClient
        .from('app_settings')
        .upsert({ key: 'retention_days', value: originalRetentionSetting || '21' }, { onConflict: 'key' });
    } catch {}

    if (testPartitionName) {
      try {
        const { data: reg } = await serviceClient
          .from('analytics_partition_registry')
          .select('dropped_at')
          .eq('partition_name', testPartitionName)
          .maybeSingle();
        if (reg && reg.dropped_at === null) {
          for (const d of testPartitionDates) {
            await serviceClient.rpc('run_daily_analytics_rollup', { p_target_date: d });
          }
          await serviceClient.rpc('drop_expired_analytics_partitions', { p_retention_days: 14 });
        }
      } catch {}
      await serviceClient
        .from('analytics_partition_registry')
        .delete()
        .eq('partition_name', testPartitionName);
    }

    const allDates = Array.from(new Set([...testRollupDates, ...testPartitionDates]));
    if (allDates.length > 0) {
      await serviceClient.from('daily_interaction_rollups').delete().in('rollup_date', allDates);
      await serviceClient.from('daily_search_term_rollups').delete().in('rollup_date', allDates);
      await serviceClient.from('analytics_rollup_runs').delete().in('rollup_date', allDates);
    }

    await cleanupVerifiedTestFixtures(serviceClient, {
      institutionIds: createdInstitutionIds,
      userIds: createdUserIds,
      includeEmailPrefixes: ['test_92_'],
    });
    if (server) server.kill('SIGTERM');
  }

  await assertRealDataUnchanged(serviceClient, __realDataSnapshot);
  console.log('  ✓ Real data (PRSU, SAGEMMC, real paper) verified 100% untouched.');
}

run().catch((err) => {
  console.error('\nTASK 9.2 FAILED:', err);
  process.exit(1);
});
