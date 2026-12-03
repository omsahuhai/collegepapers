import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import { supabase } from '../supabase.js';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_CHANGE_PASSWORD_PATH,
  ADMIN_LOGIN_PATH,
  ADMIN_UNAUTHORIZED_PATH,
  isValidAdminRoleRecord,
  verifyCookieCsrf,
} from './constants.js';

const ROLE_PRIORITY = ['super_admin', 'institution_admin', 'paper_editor'];

export function pickPrimaryRoleRecord(roles = []) {
  for (const candidate of ROLE_PRIORITY) {
    const match = roles.find((r) => r.role === candidate);
    if (match) return match;
  }
  return roles[0] || null;
}

async function resolveVerifiedAdminFromToken(
  accessToken,
  { revokeUnauthorized = false } = {}
) {
  if (!accessToken) {
    return {
      status: 'unauthenticated',
      userId: null,
      email: '',
      role: null,
      institutionId: null,
      institution: null,
      mustChangePassword: false,
      user: null,
      roles: [],
      primaryRole: null,
    };
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser(accessToken);
  if (userErr || !userData?.user?.id) {
    return {
      status: 'unauthenticated',
      userId: null,
      email: '',
      role: null,
      institutionId: null,
      institution: null,
      mustChangePassword: false,
      user: null,
      roles: [],
      primaryRole: null,
    };
  }

  const { data: rawRoles, error: rolesErr } = await supabase
    .from('admin_roles')
    .select(
      'id, role, institution_id, is_active, institution:institutions(id, code, name, institution_type)'
    )
    .eq('user_id', userData.user.id)
    .eq('is_active', true);

  const activeRoles = (!rolesErr && Array.isArray(rawRoles) ? rawRoles : []).filter(
    (r) => isValidAdminRoleRecord(r)
  );

  if (rolesErr || activeRoles.length === 0) {
    if (revokeUnauthorized) {
      await supabase.auth.admin.signOut(accessToken, 'local').catch(() => {});
    }
    return {
      status: 'unauthorized',
      userId: userData.user.id,
      email: userData.user.email || '',
      role: null,
      institutionId: null,
      institution: null,
      mustChangePassword: false,
      user: { id: userData.user.id, email: userData.user.email || '' },
      roles: [],
      primaryRole: null,
    };
  }

  const primaryRecord = pickPrimaryRoleRecord(activeRoles);
  const role = primaryRecord.role;
  const institutionId = role === 'super_admin' ? null : primaryRecord.institution_id;
  const institution = role === 'super_admin' ? null : primaryRecord.institution || null;
  const mustChangePassword = Boolean(userData.user.app_metadata?.must_change_password);

  return {
    status: 'authorized',
    userId: userData.user.id,
    email: userData.user.email || '',
    role,
    institutionId,
    institution,
    mustChangePassword,
    accessToken,
    user: {
      id: userData.user.id,
      email: userData.user.email || '',
    },
    roles: activeRoles,
    primaryRole: role,
  };
}

/**
 * Per-request cached server verification of the admin cookie session against Supabase Auth
 * and public.admin_roles. Carries normalized { userId, role, institutionId } scope.
 */
export const getAdminSession = cache(async () => {
  const cookieStore = cookies();
  const accessToken = cookieStore.get(ADMIN_ACCESS_COOKIE)?.value || '';
  return resolveVerifiedAdminFromToken(accessToken, {
    revokeUnauthorized: true,
  });
});

/**
 * Server Component guard called by the admin layout and every protected admin page.
 * Returns { userId, email, role, institutionId, institution, mustChangePassword, ... }.
 */
export async function requireAdminSession({
  allowedRoles = null,
  allowPendingPasswordChange = false,
} = {}) {
  const session = await getAdminSession();

  if (session.status === 'unauthenticated') {
    redirect(ADMIN_LOGIN_PATH);
  }

  if (session.status === 'unauthorized') {
    redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=not_admin`);
  }

  if (session.mustChangePassword && !allowPendingPasswordChange) {
    redirect(ADMIN_CHANGE_PASSWORD_PATH);
  }

  if (
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(session.role)
  ) {
    redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=forbidden`);
  }

  return session;
}

/**
 * Extracts either a Bearer JWT (Authorization: Bearer ...) or a same-origin HttpOnly admin cookie.
 * Explicit Authorization headers never fall back to cookies, and cookie requests must pass CSRF checks.
 */
export function extractApiAuthToken(request) {
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (!token) {
      return { ok: false, status: 401, error: 'Authentication required. Provide a valid Bearer token or sign in.' };
    }
    return { ok: true, token, authMethod: 'bearer' };
  }

  if (authHeader.trim().length > 0) {
    return { ok: false, status: 401, error: 'Authentication required. Provide a valid Bearer token or sign in.' };
  }

  const cookieToken = request.cookies?.get?.(ADMIN_ACCESS_COOKIE)?.value || '';
  if (!cookieToken) {
    return { ok: false, status: 401, error: 'Authentication required. Provide a valid Bearer token or sign in.' };
  }

  const csrf = verifyCookieCsrf(request);
  if (!csrf.ok) {
    return { ok: false, status: 403, error: `Forbidden: ${csrf.reason}` };
  }

  return { ok: true, token: cookieToken, authMethod: 'cookie' };
}

/**
 * Resolves the verified Supabase Auth user ID from either Bearer JWT or CSRF-checked HttpOnly cookie.
 */
export async function resolveApiAdminUserId(request) {
  const extracted = extractApiAuthToken(request);
  if (!extracted.ok) return null;

  const { data: { user }, error } = await supabase.auth.getUser(extracted.token);
  if (error || !user?.id) return null;
  return user.id;
}

/**
 * Reusable server-side guard for /api/admin/*, /api/papers/*, and /api/upload/* route handlers.
 * Accepts either Authorization: Bearer <jwt> or a same-origin HttpOnly admin cookie.
 */
export async function requireApiAdminSession(
  request,
  {
    allowedRoles = null,
    targetInstitutionId = null,
    allowPendingPasswordChange = false,
  } = {}
) {
  const extracted = extractApiAuthToken(request);
  if (!extracted.ok) {
    return {
      error: NextResponse.json(
        { error: extracted.error },
        { status: extracted.status }
      ),
    };
  }

  const session = await resolveVerifiedAdminFromToken(extracted.token, {
    revokeUnauthorized: extracted.authMethod === 'cookie',
  });

  if (session.status === 'unauthenticated') {
    return {
      error: NextResponse.json(
        { error: 'Authentication required. Provide a valid Bearer token or sign in.' },
        { status: 401 }
      ),
    };
  }

  if (session.status === 'unauthorized') {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: No administrative privileges.' },
        { status: 403 }
      ),
    };
  }

  if (session.mustChangePassword && !allowPendingPasswordChange) {
    return {
      error: NextResponse.json(
        { error: 'Password change required before accessing admin APIs.' },
        { status: 403 }
      ),
    };
  }

  if (
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(session.role)
  ) {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges.' },
        { status: 403 }
      ),
    };
  }

  if (targetInstitutionId && !canAccessInstitution(session, targetInstitutionId)) {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      ),
    };
  }

  return {
    ...session,
    authMethod: extracted.authMethod,
  };
}

/**
 * Data-access-layer boundary helper for institution_admin & paper_editor scoping.
 */
export function canAccessInstitution(session, targetInstitutionId) {
  if (!session || session.status !== 'authorized') return false;
  if (session.role === 'super_admin') return true;
  if (!session.institutionId || !targetInstitutionId) return false;
  return session.institutionId === targetInstitutionId;
}

/**
 * Resolves the effective institution scope at the data-access layer.
 * Scoped roles can never override or read another institution's ID.
 */
export function resolveScopedInstitutionId(session, requestedInstitutionId = null) {
  if (!session || session.status !== 'authorized') {
    return { allowed: false, institutionId: null };
  }
  if (session.role === 'super_admin') {
    return { allowed: true, institutionId: requestedInstitutionId || null };
  }
  if (!session.institutionId) {
    return { allowed: false, institutionId: null };
  }
  if (
    requestedInstitutionId &&
    requestedInstitutionId !== session.institutionId
  ) {
    return { allowed: false, institutionId: null };
  }
  return { allowed: true, institutionId: session.institutionId };
}
