import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { supabase } from '../supabase.js';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_LOGIN_PATH,
  ADMIN_UNAUTHORIZED_PATH,
} from './constants.js';

const ROLE_PRIORITY = ['super_admin', 'institution_admin', 'paper_editor'];

export function pickPrimaryRole(roles = []) {
  for (const candidate of ROLE_PRIORITY) {
    if (roles.some((r) => r.role === candidate)) {
      return candidate;
    }
  }
  return roles[0]?.role || null;
}

/**
 * Per-request cached server verification of the admin cookie session against Supabase Auth
 * and public.admin_roles. Never trusts client state or unverified JWT payloads.
 */
export const getAdminSession = cache(async () => {
  const cookieStore = cookies();
  const accessToken = cookieStore.get(ADMIN_ACCESS_COOKIE)?.value || '';

  if (!accessToken) {
    return { status: 'unauthenticated', user: null, roles: [], primaryRole: null };
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser(accessToken);
  if (userErr || !userData?.user?.id) {
    return { status: 'unauthenticated', user: null, roles: [], primaryRole: null };
  }

  const { data: roles, error: rolesErr } = await supabase
    .from('admin_roles')
    .select('role, institution_id')
    .eq('user_id', userData.user.id);

  if (rolesErr || !roles || roles.length === 0) {
    // Defense-in-depth: revoke session immediately if an authenticated non-admin reaches server rendering.
    await supabase.auth.admin.signOut(accessToken, 'local').catch(() => {});
    return {
      status: 'unauthorized',
      user: userData.user,
      roles: [],
      primaryRole: null,
    };
  }

  return {
    status: 'authorized',
    user: {
      id: userData.user.id,
      email: userData.user.email || '',
    },
    roles,
    primaryRole: pickPrimaryRole(roles),
  };
});

/**
 * Server Component guard called by the admin layout and every protected admin page.
 */
export async function requireAdminSession() {
  const session = await getAdminSession();

  if (session.status === 'unauthenticated') {
    redirect(ADMIN_LOGIN_PATH);
  }

  if (session.status === 'unauthorized') {
    redirect(ADMIN_UNAUTHORIZED_PATH);
  }

  return session;
}
