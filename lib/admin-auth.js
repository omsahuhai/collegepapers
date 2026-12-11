import 'server-only';
import { supabase } from './supabase.js';
import { requireApiAdminSession } from './admin/session.js';
import { CODE_REGEX, UUID_REGEX } from './validation.js';

export { CODE_REGEX, UUID_REGEX };

/**
 * Maps PostgreSQL and database invariant errors into clean, structured HTTP responses.
 */
export function mapDatabaseError(error) {
  if (!error) return { status: 500, error: 'Unknown database error' };

  // 1. Exclusion constraint (overlapping batch ranges or relationship periods)
  if (
    error.code === '23P01' ||
    (error.message && (
      error.message.includes('offering_scheme_adoptions_no_overlap') ||
      error.message.includes('institution_relationships_no_overlap')
    ))
  ) {
    return {
      status: 409,
      error: error.message && error.message.includes('institution_relationships_no_overlap')
        ? 'Overlapping relationship period: an active relationship already covers this date range.'
        : 'Overlapping batch range: an active scheme adoption already covers this batch range.',
    };
  }

  // 2. Unique constraint violation
  if (error.code === '23505') {
    return {
      status: 409,
      error: `Duplicate entry: a record with this unique identifier or code already exists. (${error.details || error.message})`,
    };
  }

  // 3. Foreign key violation
  if (error.code === '23503') {
    return {
      status: 400,
      error: `Referenced entity not found or invalid foreign key reference. (${error.details || error.message})`,
    };
  }

  // 4. Invariant violation triggers or check constraints
  if (
    error.code === 'P0001' ||
    error.code === '23514' ||
    (error.message && (
      error.message.includes('Invariant Violation') ||
      error.message.includes('Academic Program Mismatch') ||
      error.message.includes('check constraint')
    ))
  ) {
    return {
      status: 400,
      error: error.message,
    };
  }

  return {
    status: 500,
    error: error.message || 'Database operation failed.',
  };
}

/**
 * Fetches active admin roles for a user.
 */
export async function getAdminRoles(userId) {
  if (!userId) return [];
  const { data: roles, error } = await supabase
    .from('admin_roles')
    .select('role, institution_id')
    .eq('user_id', userId)
    .eq('is_active', true);

  if (error || !roles) return [];
  return roles;
}

/**
 * Checks if caller is an active super_admin (via Bearer JWT or same-origin HttpOnly cookie).
 */
export async function requireSuperAdmin(request) {
  return requireApiAdminSession(request, { allowedRoles: ['super_admin'] });
}
