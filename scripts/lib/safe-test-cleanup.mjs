import assert from 'node:assert/strict';
import { extractManagedLogoObjectPath } from '../../lib/admin/institution-logo-guards.js';
import { deriveSupabaseRef, LEGACY_REF, PROD_REF, validateSupabaseRef } from '../assert-dev-env.mjs';

const TEST_NAME_REGEX = /^(TEST_|test[_-])/;
const TEST_CODE_REGEX = /^test[-_]/i;
const TEST_EMAIL_REGEX = /^(test[_-]|probe_auth_)/i;
const TEST_STORAGE_REGEX = /^(incoming\/test[-_]|question-papers\/test[-_]|test[-_]papers\/)/i;

export function isTestNamedRecord(row, extraFields = []) {
  if (!row || typeof row !== 'object') return false;
  const candidateFields = [
    'name',
    'code',
    'subject_name',
    'original_filename',
    'display_name',
    'storage_path',
    ...extraFields,
  ];
  return candidateFields.some((field) => {
    const val = row[field];
    return typeof val === 'string' && (TEST_NAME_REGEX.test(val) || TEST_CODE_REGEX.test(val));
  });
}

export function isTestEmail(email) {
  return typeof email === 'string' && TEST_EMAIL_REGEX.test(email.trim());
}

export function isTestStoragePath(storagePath) {
  return typeof storagePath === 'string' && TEST_STORAGE_REGEX.test(storagePath.trim());
}

export function isTestLogoObjectPath(objectPath) {
  return typeof objectPath === 'string' && TEST_CODE_REGEX.test(objectPath.trim());
}

/**
 * Hard safety guard executed BEFORE any database or storage delete.
 * Throws loudly if any target record in a delete plan does not prove TEST_ ownership.
 */
export function assertSafeDeleteManifest({
  supabaseUrl = '',
  institutions = [],
  programs = [],
  schemes = [],
  users = [],
  adminRoles = [],
  papers = [],
  storagePaths = [],
  allowedIncomingPaths = [],
  logoStoragePaths = [],
  allowedLogoPaths = [],
} = {}) {
  if (supabaseUrl && [PROD_REF, LEGACY_REF].some((ref) => supabaseUrl.includes(ref))) {
    throw new Error('[SAFE CLEANUP ABORTED] Refusing cleanup against production Supabase ref.');
  }

  const instIdSet = new Set();
  for (const inst of institutions) {
    if (!isTestNamedRecord(inst)) {
      throw new Error(
        `[SAFE CLEANUP ABORTED] Refusing to delete non-TEST_ institution: ${JSON.stringify(inst)}`
      );
    }
    instIdSet.add(inst.id);
  }

  const progIdSet = new Set();
  for (const prog of programs) {
    if (!isTestNamedRecord(prog)) {
      throw new Error(
        `[SAFE CLEANUP ABORTED] Refusing to delete non-TEST_ program: ${JSON.stringify(prog)}`
      );
    }
    progIdSet.add(prog.id);
  }

  const schemeIdSet = new Set();
  for (const sch of schemes) {
    const ownedByTestRoot =
      instIdSet.has(sch.authority_institution_id) || progIdSet.has(sch.academic_program_id);
    if (!isTestNamedRecord(sch) && !ownedByTestRoot) {
      throw new Error(
        `[SAFE CLEANUP ABORTED] Refusing to delete non-TEST_ scheme: ${JSON.stringify(sch)}`
      );
    }
    schemeIdSet.add(sch.id);
  }

  const userIdSet = new Set();
  for (const u of users) {
    if (!isTestEmail(u.email)) {
      throw new Error(
        `[SAFE CLEANUP ABORTED] Refusing to delete non-TEST_ auth user: ${u.email || u.id}`
      );
    }
    userIdSet.add(u.id);
  }

  for (const roleRow of adminRoles) {
    const safeUser = userIdSet.has(roleRow.user_id);
    const safeInst = roleRow.institution_id && instIdSet.has(roleRow.institution_id);
    if (!safeUser && !safeInst) {
      throw new Error(
        `[SAFE CLEANUP ABORTED] Refusing to delete non-TEST_ admin_roles row id=${roleRow.id} user_id=${roleRow.user_id}`
      );
    }
  }

  const verifiedPaperStoragePaths = new Set();
  for (const p of papers) {
    const safeByInst = p.conducting_institution_id && instIdSet.has(p.conducting_institution_id);
    const safeByFile =
      (typeof p.original_filename === 'string' && TEST_NAME_REGEX.test(p.original_filename)) ||
      (typeof p.storage_path === 'string' && TEST_STORAGE_REGEX.test(p.storage_path));
    if (!safeByInst && !safeByFile) {
      throw new Error(
        `[SAFE CLEANUP ABORTED] Refusing to delete non-TEST_ paper row id=${p.id} (${p.original_filename || p.storage_path})`
      );
    }
    if (typeof p.storage_path === 'string' && p.storage_path.trim()) {
      verifiedPaperStoragePaths.add(p.storage_path.trim());
    }
  }

  const allowedIncomingSet = new Set(allowedIncomingPaths);
  for (const sp of storagePaths) {
    const allowed =
      isTestStoragePath(sp) ||
      verifiedPaperStoragePaths.has(sp) ||
      allowedIncomingSet.has(sp);
    if (!allowed) {
      throw new Error(
        `[SAFE CLEANUP ABORTED] Refusing to remove non-TEST_ storage object path: ${sp}`
      );
    }
  }

  const allowedLogoSet = new Set(allowedLogoPaths);
  for (const lp of logoStoragePaths) {
    const allowed = isTestLogoObjectPath(lp) || allowedLogoSet.has(lp);
    if (!allowed) {
      throw new Error(
        `[SAFE CLEANUP ABORTED] Refusing to remove non-TEST_ institution logo path: ${lp}`
      );
    }
  }

  return true;
}

/**
 * Resolves only proven TEST_ fixtures in dev and deletes them in strict reverse FK order
 * after passing assertSafeDeleteManifest(). Never touches public.audit_logs or real rows.
 */
export async function cleanupVerifiedTestFixtures(
  client,
  {
    institutionIds = [],
    programIds = [],
    schemeIds = [],
    paperIds = [],
    userIds = [],
    storagePaths = [],
    logoPaths = [],
    discoverByTestPrefixes = true,
    includeEmailPrefixes = ['test_admin_', 'test_user_', 'probe_auth_'],
  } = {}
) {
  assert.ok(client, 'Supabase client is required for safe cleanup.');

  // Verify the real client as well as configuration before the first remote
  // query. TEST_ provenance alone never authorizes either real-data project.
  const expectedDevRef = process.env.COLLEGEPAPERS_DEV_SUPABASE_REF || '';
  const supabaseUrl = client.supabaseUrl;
  const targetCheck = validateSupabaseRef(deriveSupabaseRef(supabaseUrl), expectedDevRef);
  const configuredCheck = validateSupabaseRef(
    deriveSupabaseRef(process.env.NEXT_PUBLIC_SUPABASE_URL), expectedDevRef
  );
  const v2Url = process.env.NEXT_PUBLIC_V2_SUPABASE_URL;
  if (!targetCheck.ok || !configuredCheck.ok || targetCheck.ref !== configuredCheck.ref ||
      (v2Url && deriveSupabaseRef(v2Url) !== targetCheck.ref)) {
    throw new Error('[SAFE CLEANUP ABORTED] Client and configuration must identify the explicitly approved isolated development project.');
  }

  // 1. Discover verified root TEST_ institutions
  const instOrClauses = ['name.ilike.TEST_%', 'code.ilike.test-%'];
  if (institutionIds.length > 0) {
    instOrClauses.push(`id.in.(${institutionIds.join(',')})`);
  }
  const { data: instRows = [] } = await client
    .from('institutions')
    .select('id, name, code, logo_url')
    .or(
      discoverByTestPrefixes
        ? instOrClauses.join(',')
        : `id.in.(${institutionIds.join(',') || '00000000-0000-0000-0000-000000000000'})`
    );

  // 2. Discover verified root TEST_ programs
  const progOrClauses = ['name.ilike.TEST_%', 'code.ilike.test-%'];
  if (programIds.length > 0) {
    progOrClauses.push(`id.in.(${programIds.join(',')})`);
  }
  const { data: progRows = [] } = await client
    .from('academic_programs')
    .select('id, name, code')
    .or(
      discoverByTestPrefixes
        ? progOrClauses.join(',')
        : `id.in.(${programIds.join(',') || '00000000-0000-0000-0000-000000000000'})`
    );

  const verifiedInstIds = (instRows || []).map((r) => r.id);
  const verifiedProgIds = (progRows || []).map((r) => r.id);

  // 3. Discover verified TEST_ schemes
  const schemeFilters = discoverByTestPrefixes ? ['name.ilike.TEST_%', 'code.ilike.test-%'] : [];
  if (schemeIds.length > 0) schemeFilters.push(`id.in.(${schemeIds.join(',')})`);
  if (verifiedInstIds.length > 0) {
    schemeFilters.push(`authority_institution_id.in.(${verifiedInstIds.join(',')})`);
  }
  if (verifiedProgIds.length > 0) {
    schemeFilters.push(`academic_program_id.in.(${verifiedProgIds.join(',')})`);
  }
  const { data: schemeRows = [] } = await client
    .from('academic_schemes')
    .select('id, name, code, authority_institution_id, academic_program_id')
    .or(schemeFilters.join(',') || 'id.in.(00000000-0000-0000-0000-000000000000)');
  const verifiedSchemeIds = (schemeRows || []).map((r) => r.id);

  // 4. Resolve synthetic TEST_ auth users & admin_roles ONLY for those users
  const explicitUserSet = new Set(userIds);
  let targetUsers;
  if (discoverByTestPrefixes) {
    const { data: authList } = await client.auth.admin.listUsers({ page: 1, perPage: 1000 });
    targetUsers = (authList?.users || []).filter((u) => {
      if (explicitUserSet.has(u.id)) return true;
      return includeEmailPrefixes.some((prefix) =>
        String(u.email || '').toLowerCase().startsWith(prefix.toLowerCase())
      );
    });
  } else {
    // Persistent development cleanup reads only the accounts this run created.
    targetUsers = [];
    for (const id of explicitUserSet) {
      const { data, error } = await client.auth.admin.getUserById(id);
      if (error) throw error;
      if (!data?.user) throw new Error(`[SAFE CLEANUP ABORTED] Created auth user ${id} was not found.`);
      targetUsers.push(data.user);
    }
  }
  const verifiedUserIds = targetUsers.map((u) => u.id);

  let targetAdminRoles = [];
  if (verifiedUserIds.length > 0 || verifiedInstIds.length > 0) {
    const roleFilters = [];
    if (verifiedUserIds.length > 0) roleFilters.push(`user_id.in.(${verifiedUserIds.join(',')})`);
    if (verifiedInstIds.length > 0) roleFilters.push(`institution_id.in.(${verifiedInstIds.join(',')})`);
    const { data: roleRows = [] } = await client
      .from('admin_roles')
      .select('id, user_id, institution_id, role')
      .or(roleFilters.join(','));
    targetAdminRoles = roleRows || [];
  }

  // 5. Resolve TEST_ papers scoped by explicit IDs, conducting inst, filename, or test path
  const paperFilters = discoverByTestPrefixes
    ? ['original_filename.ilike.TEST_%', 'storage_path.ilike.test-papers/%']
    : [];
  if (paperIds.length > 0) paperFilters.push(`id.in.(${paperIds.join(',')})`);
  if (verifiedInstIds.length > 0) {
    paperFilters.push(`conducting_institution_id.in.(${verifiedInstIds.join(',')})`);
  }
  const { data: paperRows = [] } = await client
    .from('papers')
    .select('id, original_filename, storage_path, conducting_institution_id')
    .or(paperFilters.join(',') || 'id.in.(00000000-0000-0000-0000-000000000000)');
  const verifiedPaperIds = (paperRows || []).map((r) => r.id);

  const explicitIncomingCandidates = storagePaths.filter(
    (sp) => typeof sp === 'string' && sp.startsWith('incoming/') && !isTestStoragePath(sp)
  );
  const allowedIncomingPaths = [];
  if (explicitIncomingCandidates.length > 0) {
    const { data: incomingOwners = [] } = await client
      .from('papers')
      .select('id, original_filename, storage_path, conducting_institution_id')
      .in('storage_path', explicitIncomingCandidates);
    const ownerByPath = new Map((incomingOwners || []).map((r) => [r.storage_path, r]));
    for (const sp of explicitIncomingCandidates) {
      const owner = ownerByPath.get(sp);
      if (!owner) {
        // Unfinalized intent upload explicitly created by this test run
        allowedIncomingPaths.push(sp);
      } else if (
        verifiedInstIds.includes(owner.conducting_institution_id) ||
        TEST_NAME_REGEX.test(owner.original_filename || '')
      ) {
        allowedIncomingPaths.push(sp);
      }
    }
  }

  const verifiedPaperStorageSet = new Set(
    (paperRows || []).map((p) => p.storage_path).filter(Boolean)
  );
  const uniqueStoragePaths = Array.from(
    new Set([
      ...storagePaths.filter(Boolean),
      ...(paperRows || [])
        .map((p) => p.storage_path)
        .filter((sp) => isTestStoragePath(sp) || verifiedPaperStorageSet.has(sp)),
    ])
  );

  const verifiedInstLogoPaths = (instRows || [])
    .map((inst) => extractManagedLogoObjectPath(inst.logo_url, supabaseUrl))
    .filter(Boolean);
  const uniqueLogoPaths = Array.from(
    new Set([...logoPaths.filter(Boolean), ...verifiedInstLogoPaths])
  );

  // HARD SAFETY GUARD BEFORE EXECUTING ANY DELETE!
  assertSafeDeleteManifest({
    supabaseUrl,
    institutions: instRows || [],
    programs: progRows || [],
    schemes: schemeRows || [],
    users: targetUsers,
    adminRoles: targetAdminRoles,
    papers: paperRows || [],
    storagePaths: uniqueStoragePaths,
    allowedIncomingPaths,
    logoStoragePaths: uniqueLogoPaths,
    allowedLogoPaths: verifiedInstLogoPaths,
  });

  // 6. Execute scoped deletes in strict reverse FK order (audit_logs untouched per Rule #13)
  if (uniqueStoragePaths.length > 0) {
    await client.storage.from(storageBucketOrDefault(client)).remove(uniqueStoragePaths).catch(() => {});
  }
  if (uniqueLogoPaths.length > 0) {
    await client.storage.from('institution-logos').remove(uniqueLogoPaths).catch(() => {});
  }

  if (verifiedPaperIds.length > 0) {
    await client.from('paper_institution_visibility').delete().in('paper_id', verifiedPaperIds);
    await client.from('paper_processing_jobs').delete().in('paper_id', verifiedPaperIds);
    await client.from('paper_intelligence').delete().in('paper_id', verifiedPaperIds);
    await client.from('paper_student_categories').delete().in('paper_id', verifiedPaperIds);
    await client.from('papers').delete().in('id', verifiedPaperIds);
  }

  // Scope offerings to verified TEST_ institutions or programs
  let verifiedOfferingIds = [];
  if (verifiedInstIds.length > 0 || verifiedProgIds.length > 0) {
    const offFilters = [];
    if (verifiedInstIds.length > 0) offFilters.push(`institution_id.in.(${verifiedInstIds.join(',')})`);
    if (verifiedProgIds.length > 0) offFilters.push(`academic_program_id.in.(${verifiedProgIds.join(',')})`);
    const { data: offRows = [] } = await client
      .from('institution_course_offerings')
      .select('id')
      .or(offFilters.join(','));
    verifiedOfferingIds = (offRows || []).map((r) => r.id);
  }

  if (verifiedInstIds.length > 0) {
    await client.from('paper_comparison_groups').delete().in('conducting_institution_id', verifiedInstIds);
  }

  if (verifiedOfferingIds.length > 0) {
    await client
      .from('offering_local_subjects')
      .delete()
      .in('institution_course_offering_id', verifiedOfferingIds);
    await client
      .from('offering_scheme_adoptions')
      .delete()
      .in('institution_course_offering_id', verifiedOfferingIds);
  }
  if (verifiedSchemeIds.length > 0) {
    await client.from('offering_scheme_adoptions').delete().in('academic_scheme_id', verifiedSchemeIds);
    await client.from('scheme_subjects').delete().in('academic_scheme_id', verifiedSchemeIds);
    await client.from('semesters').delete().in('academic_scheme_id', verifiedSchemeIds);
  }

  if (verifiedInstIds.length > 0) {
    await client.from('assessment_types').delete().in('institution_id', verifiedInstIds);
  }

  if (verifiedOfferingIds.length > 0) {
    await client.from('institution_course_offerings').delete().in('id', verifiedOfferingIds);
  }
  if (verifiedSchemeIds.length > 0) {
    await client.from('academic_schemes').delete().in('id', verifiedSchemeIds);
  }
  if (verifiedProgIds.length > 0) {
    await client.from('academic_programs').delete().in('id', verifiedProgIds);
  }

  if (verifiedInstIds.length > 0) {
    await client
      .from('institution_relationships')
      .delete()
      .or(
        `parent_institution_id.in.(${verifiedInstIds.join(',')}),child_institution_id.in.(${verifiedInstIds.join(',')})`
      );
  }

  if (targetAdminRoles.length > 0) {
    await client
      .from('admin_roles')
      .delete()
      .in(
        'id',
        targetAdminRoles.map((r) => r.id)
      );
  }

  for (const uid of verifiedUserIds) {
    await client.from('profiles').delete().eq('id', uid);
    await client.auth.admin.deleteUser(uid).catch(() => {});
  }

  if (verifiedInstIds.length > 0) {
    await client.from('institutions').delete().in('id', verifiedInstIds);
  }
}

function storageBucketOrDefault() {
  return 'papers';
}
