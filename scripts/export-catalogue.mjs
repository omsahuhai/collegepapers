import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv, deriveSupabaseRef } from './assert-dev-env.mjs';
import { listAllBucketObjects } from './lib/real-data-guards.mjs';
import { extractManagedLogoObjectPath } from '../lib/admin/institution-logo-guards.js';

export const EXPORT_TABLES_IN_FK_ORDER = [
  'institutions',
  'institution_relationships',
  'academic_programs',
  'academic_schemes',
  'semesters',
  'scheme_subjects',
  'institution_course_offerings',
  'offering_scheme_adoptions',
  'offering_local_subjects',
  'examination_categories',
  'assessment_types',
  'papers',
  'paper_student_categories',
  'paper_institution_visibility',
  'paper_intelligence',
  'paper_questions',
  'paper_comparison_groups',
  'question_clusters',
  'group_analytics',
];

export const EXCLUDED_TABLES = [
  'audit_logs',
  'auth.users',
  'admin_roles',
  'profiles',
  'bookmarks',
  'visitor_identities',
  'ai_quota_daily',
  'ai_usage_ledger',
  'ai_provider_budget_daily',
  'paper_processing_jobs',
];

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

async function fetchAllRows(client, tableName) {
  const rows = [];
  let offset = 0;
  while (true) {
    const { data, error } = await client
      .from(tableName)
      .select('*')
      .range(offset, offset + 999);
    if (error) {
      throw new Error(`Export failed querying ${tableName}: ${error.message}`);
    }
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < 1000) break;
    offset += 1000;
  }
  return rows;
}

function getMigrationInfo() {
  const dir = path.join(process.cwd(), 'supabase', 'migrations');
  if (!fs.existsSync(dir)) return { count: 0, latest: null };
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  return {
    count: files.length,
    latest: files.length > 0 ? files[files.length - 1] : null,
  };
}

async function main() {
  loadEnvFiles();
  if (!assertDevEnv()) {
    process.exit(1);
  }

  const withFiles = process.argv.includes('--with-files');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error('[export:catalogue] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }

  const client = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const exportDir = path.join(process.cwd(), 'backups', `export-${timestamp}`);
  const dataDir = path.join(exportDir, 'data');
  fs.mkdirSync(dataDir, { recursive: true });

  const tableCounts = {};
  let institutionsRows = [];
  let papersRows = [];

  for (const table of EXPORT_TABLES_IN_FK_ORDER) {
    const rows = await fetchAllRows(client, table);
    tableCounts[table] = rows.length;
    if (table === 'institutions') {
      institutionsRows = rows;
    }
    if (table === 'papers') {
      papersRows = rows;
    }
    fs.writeFileSync(
      path.join(dataDir, `${table}.json`),
      JSON.stringify(rows, null, 2),
      'utf8'
    );
  }

  const paperByPath = new Map(
    papersRows.filter((p) => p.storage_path).map((p) => [p.storage_path, p])
  );
  const instByCode = new Map(
    institutionsRows.filter((inst) => inst.code).map((inst) => [inst.code, inst])
  );
  const instByLogoPath = new Map();
  for (const inst of institutionsRows) {
    const managedPath = extractManagedLogoObjectPath(inst.logo_url, url);
    if (managedPath) instByLogoPath.set(managedPath, inst);
  }

  const [bucketObjects, logoObjects] = await Promise.all([
    listAllBucketObjects(client, 'papers'),
    listAllBucketObjects(client, 'institution-logos'),
  ]);

  const storageManifest = bucketObjects.map((obj) => {
    const owner = paperByPath.get(obj.path);
    return {
      path: obj.path,
      size: obj.size,
      mimetype: obj.mimetype,
      paper_id: owner?.id || null,
      checksum_sha256: owner?.checksum_sha256 || null,
    };
  });

  const logoManifest = logoObjects.map((obj) => {
    const codePrefix = obj.path.split('/')[0] || null;
    const owner = instByLogoPath.get(obj.path) || (codePrefix ? instByCode.get(codePrefix) : null);
    return {
      path: obj.path,
      size: obj.size,
      mimetype: obj.mimetype,
      institution_id: owner?.id || null,
      institution_code: owner?.code || codePrefix,
    };
  });

  if (withFiles && bucketObjects.length > 0) {
    const filesDir = path.join(exportDir, 'files');
    for (const obj of bucketObjects) {
      const { data: blob, error: dlErr } = await client.storage
        .from('papers')
        .download(obj.path);
      if (dlErr || !blob) {
        throw new Error(`Failed downloading storage object ${obj.path}: ${dlErr?.message || 'empty'}`);
      }
      const targetPath = path.join(filesDir, obj.path);
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      const buf = Buffer.from(await blob.arrayBuffer());
      fs.writeFileSync(targetPath, buf);
    }
  }

  if (withFiles && logoObjects.length > 0) {
    const logoFilesDir = path.join(exportDir, 'files', 'institution-logos');
    for (const obj of logoObjects) {
      const { data: blob, error: dlErr } = await client.storage
        .from('institution-logos')
        .download(obj.path);
      if (dlErr || !blob) {
        throw new Error(
          `Failed downloading logo object ${obj.path}: ${dlErr?.message || 'empty'}`
        );
      }
      const targetPath = path.join(logoFilesDir, obj.path);
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      const buf = Buffer.from(await blob.arrayBuffer());
      fs.writeFileSync(targetPath, buf);
    }
  }

  const migrationInfo = getMigrationInfo();
  const manifest = {
    exported_at: new Date().toISOString(),
    supabase_ref: deriveSupabaseRef(url),
    schema_migrations_count: migrationInfo.count,
    schema_migrations_latest: migrationInfo.latest,
    fk_restore_order: EXPORT_TABLES_IN_FK_ORDER,
    excluded_tables: EXCLUDED_TABLES,
    table_counts: tableCounts,
    storage_bucket: 'papers',
    storage_object_count: storageManifest.length,
    storage_files_included: withFiles,
    storage_objects: storageManifest,
    logo_storage_bucket: 'institution-logos',
    logo_storage_object_count: logoManifest.length,
    logo_storage_objects: logoManifest,
  };

  fs.writeFileSync(
    path.join(exportDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  console.log(`\n[export:catalogue] Export complete: ${path.relative(process.cwd(), exportDir)}`);
  console.log(`  Tables exported: ${EXPORT_TABLES_IN_FK_ORDER.length} (schema latest: ${migrationInfo.latest})`);
  console.log(
    `  Papers rows: ${tableCounts.papers}, Storage objects: ${storageManifest.length}, ` +
      `Logo objects: ${logoManifest.length} (files downloaded: ${withFiles})`
  );
}

main().catch((err) => {
  console.error('[export:catalogue] ERROR:', err.message);
  process.exit(1);
});
