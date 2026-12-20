import 'server-only';
import crypto from 'node:crypto';
import { supabase } from './supabase.js';
import { writeAdminAuditLog } from './admin/audit.js';

export const PAPERS_STORAGE_BUCKET = 'papers';
export const MAX_FILE_SIZE_BYTES = 52428800; // 50 MiB

export { buildCanonicalStoragePath, normalizeSlug } from './paper-storage-identity.js';

/**
 * Verifies that the buffer starts with the PDF magic bytes (%PDF-).
 */
export function verifyPdfMagicBytes(buffer) {
  if (!buffer || buffer.length < 5) return false;
  const magic = buffer.subarray(0, 5).toString('ascii');
  return magic === '%PDF-';
}

/**
 * Computes a SHA-256 hexadecimal hash string for a buffer.
 */
export function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Verifies administrative authorization:
 * Caller must be super_admin OR (institution_admin / paper_editor scoped to target institution).
 */
export async function verifyAdminRole({ userId, institutionId }) {
  if (!userId) {
    return { authorized: false, reason: 'Missing user identification' };
  }

  const { data: roles, error } = await supabase
    .from('admin_roles')
    .select('role, institution_id')
    .eq('user_id', userId)
    .eq('is_active', true);

  if (error || !roles || roles.length === 0) {
    return { authorized: false, reason: 'No admin roles assigned to user' };
  }

  // 1. super_admin has global authority across all institutions
  const isSuperAdmin = roles.some((r) => r.role === 'super_admin');
  if (isSuperAdmin) {
    return { authorized: true, role: 'super_admin' };
  }

  // 2. institution_admin or paper_editor scoped to the target institution
  const matchingRole = roles.find(
    (r) =>
      (r.role === 'institution_admin' || r.role === 'paper_editor') &&
      r.institution_id === institutionId
  );

  if (matchingRole) {
    return { authorized: true, role: matchingRole.role };
  }

  return {
    authorized: false,
    reason: `User lacks required role for target institution ${institutionId}`,
  };
}

/**
 * Writes an append-only audit log entry using the shared admin audit logger.
 */
export async function writeAuditLog({
  actorUserId,
  institutionId,
  action,
  entityType = 'papers',
  entityId,
  beforeData = null,
  afterData = null,
}) {
  return writeAdminAuditLog({
    actorUserId,
    institutionId,
    action,
    entityType,
    entityId,
    beforeData,
    afterData,
  });
}

/**
 * Sweeps orphaned incoming/ objects older than cutoffMinutes.
 * Defaults to dry-run mode (reporting without deletion).
 */
export async function sweepOrphanedIncoming({ dryRun = true, olderThanMinutes = 60 } = {}) {
  // 1. List all objects currently in incoming/
  const { data: objects, error: listErr } = await supabase.storage
    .from(PAPERS_STORAGE_BUCKET)
    .list('incoming', { limit: 1000 });

  if (listErr) {
    throw new Error(`Failed to list storage objects: ${listErr.message}`);
  }

  if (!objects || objects.length === 0) {
    return {
      dry_run: dryRun,
      total_incoming_scanned: 0,
      orphans_found: 0,
      orphans: [],
      deleted: false,
    };
  }

  // 2. Fetch all active draft papers whose storage_path is under incoming/
  const { data: draftPapers, error: dbErr } = await supabase
    .from('papers')
    .select('id, storage_path, created_at')
    .like('storage_path', 'incoming/%');

  if (dbErr) {
    throw new Error(`Failed to query draft papers: ${dbErr.message}`);
  }

  const referencedPaths = new Set((draftPapers || []).map((p) => p.storage_path));
  const cutoffTime = Date.now() - olderThanMinutes * 60 * 1000;

  // 3. Identify unreferenced files older than cutoff
  const orphans = [];
  for (const obj of objects) {
    // Ignore folders or non-object entries
    if (!obj.name || obj.name === '.emptyFolderPlaceholder') continue;

    const fullPath = `incoming/${obj.name}`;
    const isReferenced = referencedPaths.has(fullPath);

    const createdAt = obj.created_at ? new Date(obj.created_at).getTime() : 0;
    const isOlderThanCutoff = createdAt < cutoffTime;

    if (!isReferenced && isOlderThanCutoff) {
      orphans.push({
        name: obj.name,
        path: fullPath,
        created_at: obj.created_at,
        size_bytes: obj.metadata?.size || null,
      });
    }
  }

  // 4. Delete if explicitly requested (not dry-run)
  let deleted = false;
  if (!dryRun && orphans.length > 0) {
    const pathsToRemove = orphans.map((o) => o.path);
    const { error: removeErr } = await supabase.storage
      .from(PAPERS_STORAGE_BUCKET)
      .remove(pathsToRemove);

    if (removeErr) {
      throw new Error(`Failed to remove orphaned storage files: ${removeErr.message}`);
    }
    deleted = true;
  }

  return {
    dry_run: dryRun,
    older_than_minutes: olderThanMinutes,
    total_incoming_scanned: objects.length,
    orphans_found: orphans.length,
    orphans,
    deleted,
  };
}
