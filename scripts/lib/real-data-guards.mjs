import crypto from 'node:crypto';
import {
  deriveSupabaseRef,
  resolveSupabaseUrl,
  validateSupabaseRef,
} from '../assert-dev-env.mjs';
import {
  isTestLogoObjectPath,
  isTestNamedRecord,
  isTestStoragePath,
} from './safe-test-cleanup.mjs';
import { extractManagedLogoObjectPath } from '../../lib/admin/institution-logo-guards.js';

const TEST_NAME_REGEX = /^(TEST_|test[_-])/;

export const SNAPSHOT_TABLES = [
  { name: 'institutions', key: (r) => r.id },
  { name: 'institution_relationships', key: (r) => r.id },
  { name: 'academic_programs', key: (r) => r.id },
  { name: 'academic_schemes', key: (r) => r.id },
  { name: 'semesters', key: (r) => r.id },
  { name: 'scheme_subjects', key: (r) => r.id },
  { name: 'institution_course_offerings', key: (r) => r.id },
  { name: 'offering_scheme_adoptions', key: (r) => r.id },
  { name: 'offering_local_subjects', key: (r) => r.id },
  { name: 'assessment_types', key: (r) => r.id },
  { name: 'papers', key: (r) => r.id },
  { name: 'paper_student_categories', key: (r) => `${r.paper_id}:${r.student_category}` },
  { name: 'paper_institution_visibility', key: (r) => `${r.paper_id}:${r.institution_id}:${r.source}` },
  { name: 'paper_intelligence', key: (r) => r.id },
  { name: 'paper_questions', key: (r) => r.id },
  { name: 'paper_processing_jobs', key: (r) => r.id },
  { name: 'paper_comparison_groups', key: (r) => r.id },
  { name: 'question_clusters', key: (r) => r.id },
  { name: 'group_analytics', key: (r) => r.id },
];

const VOLATILE_TIMESTAMP_KEYS = new Set([
  'updated_at',
  'created_at',
  'lease_expires_at',
  'last_computed_at',
  'computed_at',
  'started_at',
  'finished_at',
  'processed_at',
]);

function canonicalizeValue(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const k of Object.keys(value).sort()) {
      if (VOLATILE_TIMESTAMP_KEYS.has(k)) continue;
      sorted[k] = canonicalizeValue(value[k]);
    }
    return sorted;
  }
  return value;
}

export function hashRowContent(row) {
  const canonical = JSON.stringify(canonicalizeValue(row));
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function computeTableDigest(rows, keyFn = (r) => r.id) {
  const rowHashes = {};
  for (const row of rows) {
    const key = String(keyFn(row));
    rowHashes[key] = hashRowContent(row);
  }
  const sortedKeys = Object.keys(rowHashes).sort();
  const combined = sortedKeys.map((k) => `${k}=${rowHashes[k]}`).join('\n');
  const sha256 = crypto.createHash('sha256').update(combined).digest('hex');
  return {
    count: sortedKeys.length,
    sha256,
    rowHashes,
  };
}

/**
 * Pure classifier separating synthetic TEST_ fixtures from real data across all 19 tables + storage.
 */
export function partitionRealVsTestDataset(
  rawTables = {},
  storageObjects = [],
  logoStorageObjects = [],
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
) {
  const testInstIds = new Set();
  const testInstLogoPaths = new Set();
  for (const row of rawTables.institutions || []) {
    if (isTestNamedRecord(row)) {
      testInstIds.add(row.id);
      const managedLogoPath = extractManagedLogoObjectPath(row.logo_url, supabaseUrl);
      if (managedLogoPath) testInstLogoPaths.add(managedLogoPath);
    }
  }

  const testProgIds = new Set();
  for (const row of rawTables.academic_programs || []) {
    if (isTestNamedRecord(row)) testProgIds.add(row.id);
  }

  const testSchemeIds = new Set();
  for (const row of rawTables.academic_schemes || []) {
    if (
      isTestNamedRecord(row) ||
      testInstIds.has(row.authority_institution_id) ||
      testProgIds.has(row.academic_program_id)
    ) {
      testSchemeIds.add(row.id);
    }
  }

  const testSemesterIds = new Set();
  for (const row of rawTables.semesters || []) {
    if (testSchemeIds.has(row.academic_scheme_id)) testSemesterIds.add(row.id);
  }

  const testSchemeSubjectIds = new Set();
  for (const row of rawTables.scheme_subjects || []) {
    if (isTestNamedRecord(row) || testSchemeIds.has(row.academic_scheme_id)) {
      testSchemeSubjectIds.add(row.id);
    }
  }

  const testOfferingIds = new Set();
  for (const row of rawTables.institution_course_offerings || []) {
    if (
      isTestNamedRecord(row) ||
      testInstIds.has(row.institution_id) ||
      testProgIds.has(row.academic_program_id)
    ) {
      testOfferingIds.add(row.id);
    }
  }

  const testLocalSubjectIds = new Set();
  for (const row of rawTables.offering_local_subjects || []) {
    if (
      isTestNamedRecord(row) ||
      testOfferingIds.has(row.institution_course_offering_id) ||
      testSemesterIds.has(row.semester_id)
    ) {
      testLocalSubjectIds.add(row.id);
    }
  }

  const testAssessTypeIds = new Set();
  for (const row of rawTables.assessment_types || []) {
    if (isTestNamedRecord(row) || testInstIds.has(row.institution_id)) {
      testAssessTypeIds.add(row.id);
    }
  }

  const testPaperIds = new Set();
  const testPaperStoragePaths = new Set();
  for (const row of rawTables.papers || []) {
    const isTestPaper =
      (typeof row.original_filename === 'string' && TEST_NAME_REGEX.test(row.original_filename)) ||
      isTestStoragePath(row.storage_path) ||
      testInstIds.has(row.conducting_institution_id) ||
      testProgIds.has(row.academic_program_id) ||
      testSchemeIds.has(row.academic_scheme_id) ||
      testSemesterIds.has(row.semester_id) ||
      (row.scheme_subject_id && testSchemeSubjectIds.has(row.scheme_subject_id)) ||
      (row.offering_local_subject_id && testLocalSubjectIds.has(row.offering_local_subject_id)) ||
      (row.assessment_type_id && testAssessTypeIds.has(row.assessment_type_id));
    if (isTestPaper) {
      testPaperIds.add(row.id);
      if (row.storage_path) testPaperStoragePaths.add(row.storage_path);
    }
  }

  const testIntelIds = new Set();
  for (const row of rawTables.paper_intelligence || []) {
    if (testPaperIds.has(row.paper_id)) testIntelIds.add(row.id);
  }

  const testGroupIds = new Set();
  for (const row of rawTables.paper_comparison_groups || []) {
    const isTestGroup =
      testInstIds.has(row.conducting_institution_id) ||
      testProgIds.has(row.academic_program_id) ||
      testSchemeIds.has(row.academic_scheme_id) ||
      testSemesterIds.has(row.semester_id) ||
      (row.scheme_subject_id && testSchemeSubjectIds.has(row.scheme_subject_id)) ||
      (row.offering_local_subject_id && testLocalSubjectIds.has(row.offering_local_subject_id)) ||
      (row.assessment_type_id && testAssessTypeIds.has(row.assessment_type_id));
    if (isTestGroup) testGroupIds.add(row.id);
  }

  const isTestPredicates = {
    institutions: (r) => testInstIds.has(r.id),
    institution_relationships: (r) =>
      testInstIds.has(r.parent_institution_id) || testInstIds.has(r.child_institution_id),
    academic_programs: (r) => testProgIds.has(r.id),
    academic_schemes: (r) => testSchemeIds.has(r.id),
    semesters: (r) => testSemesterIds.has(r.id),
    scheme_subjects: (r) => testSchemeSubjectIds.has(r.id),
    institution_course_offerings: (r) => testOfferingIds.has(r.id),
    offering_scheme_adoptions: (r) =>
      testOfferingIds.has(r.institution_course_offering_id) ||
      testSchemeIds.has(r.academic_scheme_id),
    offering_local_subjects: (r) => testLocalSubjectIds.has(r.id),
    assessment_types: (r) => testAssessTypeIds.has(r.id),
    papers: (r) => testPaperIds.has(r.id),
    paper_student_categories: (r) => testPaperIds.has(r.paper_id),
    paper_institution_visibility: (r) =>
      testPaperIds.has(r.paper_id) || testInstIds.has(r.institution_id),
    paper_intelligence: (r) => testIntelIds.has(r.id),
    paper_questions: (r) => testIntelIds.has(r.paper_intelligence_id),
    paper_processing_jobs: (r) =>
      (r.paper_id && testPaperIds.has(r.paper_id)) ||
      (r.target_comparison_group_id && testGroupIds.has(r.target_comparison_group_id)),
    paper_comparison_groups: (r) => testGroupIds.has(r.id),
    question_clusters: (r) => testGroupIds.has(r.comparison_group_id),
    group_analytics: (r) => testGroupIds.has(r.comparison_group_id),
  };

  const realTables = {};
  const testTables = {};
  for (const { name } of SNAPSHOT_TABLES) {
    const rows = rawTables[name] || [];
    const pred = isTestPredicates[name];
    realTables[name] = [];
    testTables[name] = [];
    for (const row of rows) {
      if (pred(row)) {
        testTables[name].push(row);
      } else {
        realTables[name].push(row);
      }
    }
  }

  const realStorage = [];
  const testStorage = [];
  for (const obj of storageObjects || []) {
    const objPath = obj.path || obj.name;
    if (isTestStoragePath(objPath) || testPaperStoragePaths.has(objPath)) {
      testStorage.push(obj);
    } else {
      realStorage.push(obj);
    }
  }

  const realLogoStorage = [];
  const testLogoStorage = [];
  for (const obj of logoStorageObjects || []) {
    const objPath = obj.path || obj.name;
    if (isTestLogoObjectPath(objPath) || testInstLogoPaths.has(objPath)) {
      testLogoStorage.push(obj);
    } else {
      realLogoStorage.push(obj);
    }
  }

  return {
    realTables,
    testTables,
    realStorage,
    testStorage,
    realLogoStorage,
    testLogoStorage,
  };
}

export function evaluateSafeToRunTests({
  supabaseUrl,
  expectedRef,
  activeJobs = [],
  papers = [],
  groups = [],
  institutions = [],
  programs = [],
  schemes = [],
} = {}) {
  const ref = deriveSupabaseRef(supabaseUrl);
  const envCheck = validateSupabaseRef(ref, expectedRef);
  if (!envCheck.ok) {
    return {
      ok: false,
      reason: `[TEST GUARD ABORTED] ${envCheck.error}`,
      blockingJobs: [],
    };
  }

  const { testTables } = partitionRealVsTestDataset(
    {
      institutions,
      academic_programs: programs,
      academic_schemes: schemes,
      papers,
      paper_comparison_groups: groups,
      paper_processing_jobs: activeJobs,
    },
    []
  );

  const testJobIds = new Set((testTables.paper_processing_jobs || []).map((j) => j.id));
  const blockingJobs = (activeJobs || []).filter(
    (j) => (j.status === 'pending' || j.status === 'processing') && !testJobIds.has(j.id)
  );

  if (blockingJobs.length > 0) {
    const summary = blockingJobs
      .slice(0, 5)
      .map(
        (j) =>
          `job=${j.id} type=${j.job_type} status=${j.status} scheduled_at=${j.scheduled_at || 'now'}`
      )
      .join('; ');
    return {
      ok: false,
      reason:
        `[TEST GUARD ABORTED] Found ${blockingJobs.length} active non-TEST_ paper_processing_jobs ` +
        `(${summary}). Real AI queue work is in flight — wait for the queue to drain and verify ` +
        `/admin/ai has no pending/processing real jobs before running tests.`,
      blockingJobs,
    };
  }

  return { ok: true, ref, blockingJobs: [] };
}

export function buildRealDataSnapshotFromData(
  rawTables = {},
  storageObjects = [],
  logoStorageObjects = [],
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
) {
  const { realTables, realStorage, realLogoStorage } = partitionRealVsTestDataset(
    rawTables,
    storageObjects,
    logoStorageObjects,
    supabaseUrl
  );
  const tables = {};
  for (const { name, key } of SNAPSHOT_TABLES) {
    tables[name] = computeTableDigest(realTables[name] || [], key);
  }
  const storage = computeTableDigest(
    realStorage.map((o) => ({
      path: o.path || o.name,
      size: o.size ?? o.metadata?.size ?? null,
      mimetype: o.mimetype ?? o.metadata?.mimetype ?? null,
    })),
    (o) => o.path
  );
  const logoStorage = computeTableDigest(
    realLogoStorage.map((o) => ({
      path: o.path || o.name,
      size: o.size ?? o.metadata?.size ?? null,
      mimetype: o.mimetype ?? o.metadata?.mimetype ?? null,
    })),
    (o) => o.path
  );
  return {
    capturedAt: new Date().toISOString(),
    tables,
    storage,
    logoStorage,
  };
}

export function diffRealDataSnapshots(beforeSnapshot, afterSnapshot) {
  const diffs = [];
  const checkEntry = (label, beforeEntry, afterEntry) => {
    if (!beforeEntry || !afterEntry) {
      diffs.push({ table: label, reason: 'missing snapshot entry' });
      return;
    }
    if (beforeEntry.count === afterEntry.count && beforeEntry.sha256 === afterEntry.sha256) {
      return;
    }
    const beforeKeys = new Set(Object.keys(beforeEntry.rowHashes || {}));
    const afterKeys = new Set(Object.keys(afterEntry.rowHashes || {}));
    const added = [];
    const removed = [];
    const modified = [];
    for (const k of afterKeys) {
      if (!beforeKeys.has(k)) added.push(k);
      else if (beforeEntry.rowHashes[k] !== afterEntry.rowHashes[k]) modified.push(k);
    }
    for (const k of beforeKeys) {
      if (!afterKeys.has(k)) removed.push(k);
    }
    diffs.push({
      table: label,
      beforeCount: beforeEntry.count,
      afterCount: afterEntry.count,
      beforeSha256: beforeEntry.sha256,
      afterSha256: afterEntry.sha256,
      added: added.slice(0, 5),
      removed: removed.slice(0, 5),
      modified: modified.slice(0, 5),
    });
  };

  for (const { name } of SNAPSHOT_TABLES) {
    checkEntry(name, beforeSnapshot?.tables?.[name], afterSnapshot?.tables?.[name]);
  }
  checkEntry('storage:papers', beforeSnapshot?.storage, afterSnapshot?.storage);
  if (beforeSnapshot?.logoStorage || afterSnapshot?.logoStorage) {
    checkEntry('storage:institution-logos', beforeSnapshot?.logoStorage, afterSnapshot?.logoStorage);
  }
  return diffs;
}

async function fetchAllRows(client, tableName) {
  const pageSize = 1000;
  const rows = [];
  let offset = 0;
  while (true) {
    const { data, error } = await client
      .from(tableName)
      .select('*')
      .range(offset, offset + pageSize - 1);
    if (error) {
      throw new Error(`Failed reading ${tableName} for real-data snapshot: ${error.message}`);
    }
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    offset += pageSize;
  }
  return rows;
}

export async function listAllBucketObjects(client, bucket = 'papers', prefix = '') {
  const results = [];
  let offset = 0;
  const limit = 100;
  while (true) {
    const { data, error } = await client.storage.from(bucket).list(prefix, {
      limit,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });
    if (error) {
      throw new Error(`Failed listing storage bucket "${bucket}" prefix "${prefix}": ${error.message}`);
    }
    if (!data || data.length === 0) break;
    for (const item of data) {
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) {
        // Folder entry in Supabase Storage list()
        const nested = await listAllBucketObjects(client, bucket, fullPath);
        results.push(...nested);
      } else {
        results.push({
          path: fullPath,
          id: item.id,
          size: item.metadata?.size ?? null,
          mimetype: item.metadata?.mimetype ?? null,
        });
      }
    }
    if (data.length < limit) break;
    offset += limit;
  }
  return results;
}

export async function assertSafeToRunTests(client) {
  const supabaseUrl = resolveSupabaseUrl(process.env, process.cwd());
  const refCheck = validateSupabaseRef(deriveSupabaseRef(supabaseUrl));
  if (!refCheck.ok) {
    throw new Error(`[TEST GUARD ABORTED] ${refCheck.error}`);
  }
  if (!client) {
    throw new Error('[TEST GUARD ABORTED] Supabase service client is required.');
  }
  if (deriveSupabaseRef(client.supabaseUrl) !== refCheck.ref) {
    throw new Error('[TEST GUARD ABORTED] Supabase client and configured development project do not match.');
  }

  const { data: activeJobs = [], error: jobsErr } = await client
    .from('paper_processing_jobs')
    .select('id, job_type, status, paper_id, target_comparison_group_id, scheduled_at')
    .in('status', ['pending', 'processing']);
  if (jobsErr) {
    throw new Error(`[TEST GUARD ABORTED] Unable to inspect paper_processing_jobs: ${jobsErr.message}`);
  }

  if (!activeJobs || activeJobs.length === 0) {
    return { ok: true, ref: refCheck.ref };
  }

  const paperIds = [...new Set(activeJobs.map((j) => j.paper_id).filter(Boolean))];
  const groupIds = [...new Set(activeJobs.map((j) => j.target_comparison_group_id).filter(Boolean))];

  const [papersRes, groupsRes, instsRes, progsRes, schemesRes] = await Promise.all([
    paperIds.length
      ? client
          .from('papers')
          .select('id, original_filename, storage_path, conducting_institution_id, academic_program_id, academic_scheme_id')
          .in('id', paperIds)
      : Promise.resolve({ data: [] }),
    groupIds.length
      ? client
          .from('paper_comparison_groups')
          .select('id, conducting_institution_id, academic_program_id, academic_scheme_id')
          .in('id', groupIds)
      : Promise.resolve({ data: [] }),
    client.from('institutions').select('id, name, code'),
    client.from('academic_programs').select('id, name, code'),
    client.from('academic_schemes').select('id, name, code, authority_institution_id, academic_program_id'),
  ]);

  const verdict = evaluateSafeToRunTests({
    supabaseUrl,
    activeJobs,
    papers: papersRes.data || [],
    groups: groupsRes.data || [],
    institutions: instsRes.data || [],
    programs: progsRes.data || [],
    schemes: schemesRes.data || [],
  });

  if (!verdict.ok) {
    throw new Error(verdict.reason);
  }
  return verdict;
}

export async function captureRealDataSnapshot(client) {
  const rawTables = {};
  for (const { name } of SNAPSHOT_TABLES) {
    rawTables[name] = await fetchAllRows(client, name);
  }
  const [storageObjects, logoStorageObjects] = await Promise.all([
    listAllBucketObjects(client, 'papers'),
    listAllBucketObjects(client, 'institution-logos'),
  ]);
  const supabaseUrl = resolveSupabaseUrl(process.env, process.cwd());
  return buildRealDataSnapshotFromData(rawTables, storageObjects, logoStorageObjects, supabaseUrl);
}

export async function assertRealDataUnchanged(client, beforeSnapshot, contextLabel = 'test run') {
  const afterSnapshot = await captureRealDataSnapshot(client);
  const diffs = diffRealDataSnapshots(beforeSnapshot, afterSnapshot);
  if (diffs.length > 0) {
    const details = diffs
      .map(
        (d) =>
          `${d.table}: before=${d.beforeCount} (${d.beforeSha256?.slice(0, 8)}) ` +
          `after=${d.afterCount} (${d.afterSha256?.slice(0, 8)}) ` +
          `added=${JSON.stringify(d.added)} removed=${JSON.stringify(d.removed)} modified=${JSON.stringify(d.modified)}`
      )
      .join('\n  ');
    throw new Error(
      `[REAL-DATA INTEGRITY FAILURE] Non-TEST_ data changed during ${contextLabel}:\n  ${details}`
    );
  }
  return { ok: true, diffs: [] };
}
