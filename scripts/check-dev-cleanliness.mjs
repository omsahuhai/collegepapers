import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from './assert-dev-env.mjs';
import { isTestEmail } from './lib/safe-test-cleanup.mjs';
import {
  SNAPSHOT_TABLES,
  listAllBucketObjects,
  partitionRealVsTestDataset,
} from './lib/real-data-guards.mjs';

function loadEnvFiles() {
  for (const fname of ['.env', '.env.local']) {
    const envPath = path.join(process.cwd(), fname);
    if (!fs.existsSync(envPath)) continue;
    for (const rawLine of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const idx = line.indexOf('=');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      let val = line.slice(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

async function fetchAll(client, tableName) {
  const rows = [];
  let offset = 0;
  while (true) {
    const { data, error } = await client
      .from(tableName)
      .select('*')
      .range(offset, offset + 999);
    if (error) {
      throw new Error(`Query failed on ${tableName}: ${error.message}`);
    }
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < 1000) break;
    offset += 1000;
  }
  return rows;
}

async function main() {
  loadEnvFiles();
  if (!assertDevEnv()) {
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error('[check-dev-cleanliness] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }

  const client = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const rawTables = {};
  for (const { name } of SNAPSHOT_TABLES) {
    rawTables[name] = await fetchAll(client, name);
  }
  const [storageObjects, logoStorageObjects] = await Promise.all([
    listAllBucketObjects(client, 'papers'),
    listAllBucketObjects(client, 'institution-logos'),
  ]);
  const {
    realTables,
    testTables,
    realStorage,
    testStorage,
    realLogoStorage,
    testLogoStorage,
  } = partitionRealVsTestDataset(rawTables, storageObjects, logoStorageObjects, url);

  // Check synthetic auth users
  const { data: authList, error: authErr } = await client.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (authErr) throw authErr;
  const testAuthUsers = (authList?.users || []).filter((u) => isTestEmail(u.email));

  // Check permanent seed rows + audit_logs trigger integrity
  const { count: examCatCount, error: examCatErr } = await client
    .from('examination_categories')
    .select('*', { count: 'exact', head: true });
  if (examCatErr) throw examCatErr;

  const { data: firstAudit, count: auditCount, error: auditErr } = await client
    .from('audit_logs')
    .select('id', { count: 'exact' })
    .limit(1);
  if (auditErr) throw auditErr;

  let auditTriggerIntact = false;
  if (firstAudit && firstAudit.length > 0) {
    const { error: probeErr } = await client
      .from('audit_logs')
      .delete()
      .eq('id', firstAudit[0].id);
    auditTriggerIntact = Boolean(probeErr);
  } else {
    auditTriggerIntact = true;
  }

  const leftoverSummary = [];
  for (const { name } of SNAPSHOT_TABLES) {
    if ((testTables[name] || []).length > 0) {
      leftoverSummary.push(`${name}: ${testTables[name].length}`);
    }
  }
  if (testStorage.length > 0) leftoverSummary.push(`storage(papers): ${testStorage.length}`);
  if (testLogoStorage.length > 0) {
    leftoverSummary.push(`storage(institution-logos): ${testLogoStorage.length}`);
  }
  if (testAuthUsers.length > 0) leftoverSummary.push(`auth.users(test): ${testAuthUsers.length}`);

  console.log('\n[check-dev-cleanliness] Real (non-TEST_) data summary:');
  console.log(
    `  institutions=${realTables.institutions.length}, programs=${realTables.academic_programs.length}, ` +
      `schemes=${realTables.academic_schemes.length}, papers=${realTables.papers.length}, ` +
      `jobs=${realTables.paper_processing_jobs.length}, storage=${realStorage.length}, ` +
      `logos=${realLogoStorage.length}`
  );
  console.log(
    `  examination_categories=${examCatCount}, audit_logs=${auditCount}, ` +
      `audit_trigger_intact=${auditTriggerIntact}`
  );

  if (examCatCount !== 2) {
    console.error(`[check-dev-cleanliness] ERROR: Expected examination_categories=2, got ${examCatCount}.`);
    process.exit(1);
  }
  if (!auditTriggerIntact) {
    console.error('[check-dev-cleanliness] ERROR: audit_logs immutability check failed!');
    process.exit(1);
  }
  if (leftoverSummary.length > 0) {
    console.error(
      `[check-dev-cleanliness] ERROR: Found leftover TEST_ fixtures: ${leftoverSummary.join(', ')}`
    );
    process.exit(1);
  }

  console.log('[check-dev-cleanliness] OK: Zero TEST_ fixtures remain; real data & audit_logs intact.');
}

main().catch((err) => {
  console.error('[check-dev-cleanliness] FATAL:', err.message);
  process.exit(1);
});
