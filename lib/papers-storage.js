import 'server-only';
import crypto from 'node:crypto';
import { supabase } from './supabase.js';

export const PAPERS_STORAGE_BUCKET = 'papers';
export const MAX_FILE_SIZE_BYTES = 52428800; // 50 MiB

/**
 * Normalizes a string into a URL-friendly slug.
 */
export function normalizeSlug(str = '') {
  return str
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_]/g, '')
    .replace(/-+/g, '-');
}

/**
 * Builds the canonical storage path according to ADR-01 and docs/database-v2/STORAGE.md:
 * question-papers/{authority-code}/{program-code}/{scheme-code}/semester-{n}/{subject-code}/{category}/{session}/{assessment-code?}.pdf
 */
export function buildCanonicalStoragePath({
  authorityCode,
  programCode,
  schemeCode,
  semesterNumber,
  subjectCode,
  categoryCode,
  session,
  assessmentCode = null,
}) {
  const authSeg = normalizeSlug(authorityCode || 'univ');
  const progSeg = normalizeSlug(programCode || 'prog');
  const schemeSeg = normalizeSlug(schemeCode || 'scheme');
  const semSeg = `semester-${semesterNumber}`;
  const subjSeg = normalizeSlug(subjectCode || 'subject');
  const catSeg = categoryCode === 'internal_exams' ? 'internal-exams' : 'semester-exam';
  const sessionSeg = normalizeSlug(session || 'archive');

  let filename;
  if (assessmentCode) {
    filename = `${sessionSeg}/${normalizeSlug(assessmentCode)}.pdf`;
  } else {
    filename = `${sessionSeg}.pdf`;
  }

  return `question-papers/${authSeg}/${progSeg}/${schemeSeg}/${semSeg}/${subjSeg}/${catSeg}/${filename}`;
}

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
 * Extracts and verifies the authenticated admin user ID from a Supabase Auth Bearer JWT.
 * Never trusts client-supplied headers.
 */
export async function extractAdminUserId(request) {
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (!error && user?.id) {
      return user.id;
    }
  }

  return null;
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
 * Writes an append-only audit log entry using the service_role client.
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
  try {
    const { error } = await supabase.from('audit_logs').insert([
      {
        actor_user_id: actorUserId || null,
        institution_id: institutionId || null,
        action,
        entity_type: entityType,
        entity_id: entityId || null,
        before_data: beforeData,
        after_data: afterData,
      },
    ]);
    if (error) {
      console.error('Audit log write error:', error.message);
    }
  } catch (err) {
    console.error('Audit log exception:', err);
  }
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
