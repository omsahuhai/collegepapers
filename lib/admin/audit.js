import 'server-only';
import { supabase } from '../supabase.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PUBLIC_CATALOGUE_ENTITIES = new Set([
  'institutions',
  'institution_relationships',
  'academic_programs',
  'academic_schemes',
  'semesters',
  'scheme_subjects',
  'institution_course_offerings',
  'offering_scheme_adoptions',
  'offering_local_subjects',
]);

async function revalidatePublicCatalogueRoutes(entityType) {
  if (!PUBLIC_CATALOGUE_ENTITIES.has(entityType)) return;
  try {
    const { revalidatePath } = await import('next/cache');
    revalidatePath('/', 'page');
    revalidatePath('/institutions/[institution]', 'layout');
  } catch {
    // No-op when invoked from standalone Node scripts outside the Next.js server runtime.
  }
}

function normalizeOptionalUuid(value, fieldName) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw new Error(`Invalid UUID for audit log field '${fieldName}'.`);
  }
  return value.trim();
}

/**
 * Writes a permanent, append-only administrative audit entry to public.audit_logs.
 * Matches the canonical schema and insert pattern used across /api/papers/* and /api/admin/*.
 * (Rule #13: audit_logs rows are immutable and never deleted or updated.)
 */
export async function writeAdminAuditLog({
  actorUserId = null,
  institutionId = null,
  action,
  entityType,
  entityId = null,
  beforeData = null,
  afterData = null,
  createdAt = null,
}) {
  if (typeof action !== 'string' || action.trim().length === 0) {
    throw new Error("Audit log field 'action' must be a non-empty string.");
  }
  if (typeof entityType !== 'string' || entityType.trim().length === 0) {
    throw new Error("Audit log field 'entityType' must be a non-empty string.");
  }

  const row = {
    actor_user_id: normalizeOptionalUuid(actorUserId, 'actorUserId'),
    institution_id: normalizeOptionalUuid(institutionId, 'institutionId'),
    action: action.trim(),
    entity_type: entityType.trim(),
    entity_id: normalizeOptionalUuid(entityId, 'entityId'),
    before_data: beforeData ?? null,
    after_data: afterData ?? null,
  };

  if (createdAt !== null && createdAt !== undefined) {
    const parsedDate = createdAt instanceof Date ? createdAt : new Date(createdAt);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new Error("Audit log field 'createdAt' must be a valid timestamp.");
    }
    row.created_at = parsedDate.toISOString();
  }

  const { data, error } = await supabase
    .from('audit_logs')
    .insert([row])
    .select('id, actor_user_id, institution_id, action, entity_type, entity_id, before_data, after_data, created_at')
    .single();

  if (error) {
    console.error('Admin audit log write error:', error.message);
    return { ok: false, data: null, error: error.message };
  }

  await revalidatePublicCatalogueRoutes(row.entity_type);

  return { ok: true, data, error: null };
}

// Alias matching lib/papers-storage.js naming convention for drop-in consistency in Tasks 8.2+.
export const writeAuditLog = writeAdminAuditLog;
