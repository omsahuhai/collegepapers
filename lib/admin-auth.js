import 'server-only';
import { NextResponse } from 'next/server';
import { supabase } from './supabase.js';
import { extractAdminUserId, writeAuditLog } from './papers-storage.js';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const CODE_REGEX = /^[a-z0-9][a-z0-9_-]*$/;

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
 * Fetches admin roles for a user.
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
 * Checks if user is a super_admin.
 */
export async function requireSuperAdmin(request) {
  const userId = await extractAdminUserId(request);
  if (!userId) {
    return {
      error: NextResponse.json(
        { error: 'Authentication required. Provide a valid Bearer token.' },
        { status: 401 }
      ),
    };
  }

  const roles = await getAdminRoles(userId);
  const isSuperAdmin = roles.some((r) => r.role === 'super_admin');
  if (!isSuperAdmin) {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: Super admin privileges required.' },
        { status: 403 }
      ),
    };
  }

  return { userId, roles };
}

/**
 * Checks if user is super_admin OR institution_admin for the target institution.
 */
export async function requireInstitutionAdmin(request, targetInstitutionId) {
  const userId = await extractAdminUserId(request);
  if (!userId) {
    return {
      error: NextResponse.json(
        { error: 'Authentication required. Provide a valid Bearer token.' },
        { status: 401 }
      ),
    };
  }

  const roles = await getAdminRoles(userId);
  if (!roles || roles.length === 0) {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: No administrative privileges.' },
        { status: 403 }
      ),
    };
  }

  // super_admin has global authority
  if (roles.some((r) => r.role === 'super_admin')) {
    return { userId, role: 'super_admin', roles };
  }

  // institution_admin scoped to targetInstitutionId
  const matchingRole = roles.find(
    (r) => r.role === 'institution_admin' && r.institution_id === targetInstitutionId
  );
  if (matchingRole) {
    return { userId, role: 'institution_admin', roles };
  }

  return {
    error: NextResponse.json(
      { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
      { status: 403 }
    ),
  };
}

/**
 * Verifies that the caller has any administrative role.
 */
export async function requireAnyAdmin(request) {
  const userId = await extractAdminUserId(request);
  if (!userId) {
    return {
      error: NextResponse.json(
        { error: 'Authentication required. Provide a valid Bearer token.' },
        { status: 401 }
      ),
    };
  }

  const roles = await getAdminRoles(userId);
  if (!roles || roles.length === 0) {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: No administrative privileges.' },
        { status: 403 }
      ),
    };
  }

  return { userId, roles };
}

/**
 * Checks if a set of roles has authority over an institution.
 */
export function hasInstitutionAuthority(roles, targetInstitutionId) {
  if (!roles || roles.length === 0) return false;
  if (roles.some((r) => r.role === 'super_admin')) return true;
  return roles.some(
    (r) => r.role === 'institution_admin' && r.institution_id === targetInstitutionId
  );
}
