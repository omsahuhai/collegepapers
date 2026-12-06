import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_REFRESH_COOKIE,
  ADMIN_SESSION_CACHE_COOKIE,
  ADMIN_SESSION_CACHE_TTL_SECONDS,
  buildCookieOptions,
  isHttpsRequest,
  isValidAdminRoleRecord,
} from './constants.js';
import {
  signVerifiedAdminSessionCookie,
  verifySignedAdminSessionCookie,
} from './session-cache.js';

function getPublicSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.'
    );
  }
  return { url, anonKey };
}

async function fetchSupabaseUser(url, anonKey, accessToken) {
  if (!accessToken) return null;
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user?.id ? user : null;
  } catch {
    return null;
  }
}

async function refreshSupabaseSession(url, anonKey, refreshToken) {
  if (!refreshToken) return null;
  try {
    const res = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.access_token || !data?.user?.id) return null;
    return data;
  } catch {
    return null;
  }
}

async function fetchOwnActiveAdminRoles(url, anonKey, accessToken, userId) {
  try {
    const query = new URLSearchParams({
      select: 'id,role,institution_id,is_active,institution:institutions(id,code,name,institution_type)',
      user_id: `eq.${userId}`,
      is_active: 'eq.true',
    });
    const res = await fetch(`${url}/rest/v1/admin_roles?${query.toString()}`, {
      method: 'GET',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (!res.ok) {
      return { ok: false, roles: [] };
    }
    const rows = await res.json();
    const validRoles = Array.isArray(rows)
      ? rows.filter((r) => isValidAdminRoleRecord(r))
      : [];
    return { ok: true, roles: validRoles };
  } catch {
    return { ok: false, roles: [] };
  }
}

export async function revokeSupabaseSession(accessToken, scope = 'local') {
  if (!accessToken) return;
  try {
    const { url, anonKey } = getPublicSupabaseConfig();
    await fetch(`${url}/auth/v1/logout?scope=${encodeURIComponent(scope)}`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      cache: 'no-store',
    });
  } catch {
    // Best-effort revocation; cookies are cleared regardless.
  }
}

const ROLE_PRIORITY = ['super_admin', 'institution_admin', 'paper_editor'];

function pickPrimaryRoleEdge(roles = []) {
  for (const candidate of ROLE_PRIORITY) {
    const match = roles.find((r) => r.role === candidate);
    if (match) return match;
  }
  return roles[0] || null;
}

/**
 * Verifies a request's Supabase Auth cookie and checks active admin_roles under RLS.
 * Fast-path trusts a short-lived (15s) HMAC-signed cache cookie bound to accessToken.
 * Returns one of:
 *   - { status: 'unauthenticated' }
 *   - { status: 'unauthorized', user, accessToken }
 *   - { status: 'authorized', user, role, institutionId, institution, roles, mustChangePassword, refreshedSession, signedCacheCookie, fromCache }
 */
export async function verifyAdminRequestEdge(
  accessToken,
  refreshToken,
  sessionCacheCookie = ''
) {
  if (!accessToken && !refreshToken) {
    return { status: 'unauthenticated' };
  }

  if (accessToken && sessionCacheCookie) {
    const cached = await verifySignedAdminSessionCookie(
      sessionCacheCookie,
      accessToken
    );
    if (cached) {
      return {
        status: 'authorized',
        user: cached.user,
        role: cached.role,
        institutionId: cached.institutionId,
        institution: cached.institution,
        roles: cached.roles,
        mustChangePassword: cached.mustChangePassword,
        refreshedSession: null,
        signedCacheCookie: null,
        fromCache: true,
      };
    }
  }

  const { url, anonKey } = getPublicSupabaseConfig();

  let activeAccessToken = accessToken;
  let refreshedSession = null;
  let user = await fetchSupabaseUser(url, anonKey, activeAccessToken);

  if (!user && refreshToken) {
    const refreshed = await refreshSupabaseSession(url, anonKey, refreshToken);
    if (refreshed) {
      activeAccessToken = refreshed.access_token;
      user = refreshed.user;
      refreshedSession = refreshed;
    }
  }

  if (!user) {
    return { status: 'unauthenticated' };
  }

  const { ok, roles } = await fetchOwnActiveAdminRoles(
    url,
    anonKey,
    activeAccessToken,
    user.id
  );

  if (!ok || roles.length === 0) {
    return {
      status: 'unauthorized',
      user,
      accessToken: activeAccessToken,
    };
  }

  const primary = pickPrimaryRoleEdge(roles);
  const role = primary.role;
  const institutionId = role === 'super_admin' ? null : primary.institution_id;
  const institution = role === 'super_admin' ? null : primary.institution || null;
  const mustChangePassword = Boolean(user.app_metadata?.must_change_password);

  const authSession = {
    status: 'authorized',
    userId: user.id,
    email: user.email || '',
    role,
    institutionId,
    institution,
    roles,
    mustChangePassword,
  };
  const signedCacheCookie = await signVerifiedAdminSessionCookie(
    authSession,
    activeAccessToken
  );

  return {
    status: 'authorized',
    user,
    role,
    institutionId,
    institution,
    roles,
    mustChangePassword,
    refreshedSession,
    signedCacheCookie,
    fromCache: false,
  };
}

export function setAdminSessionCacheCookie(response, request, signedCacheCookie) {
  if (!signedCacheCookie) return;
  const isHttps = isHttpsRequest(request);
  response.cookies.set(
    ADMIN_SESSION_CACHE_COOKIE,
    signedCacheCookie,
    buildCookieOptions({ isHttps, maxAge: ADMIN_SESSION_CACHE_TTL_SECONDS })
  );
}

export function setAdminAuthCookies(response, request, session) {
  const isHttps = isHttpsRequest(request);
  const accessMaxAge =
    typeof session.expires_in === 'number' && session.expires_in > 0
      ? session.expires_in
      : 3600;

  response.cookies.set(
    ADMIN_ACCESS_COOKIE,
    session.access_token,
    buildCookieOptions({ isHttps, maxAge: accessMaxAge })
  );

  if (session.refresh_token) {
    response.cookies.set(
      ADMIN_REFRESH_COOKIE,
      session.refresh_token,
      buildCookieOptions({ isHttps, maxAge: 60 * 60 * 24 * 7 })
    );
  }
}

export function clearAdminAuthCookies(response, request) {
  const isHttps = isHttpsRequest(request);
  response.cookies.set(
    ADMIN_ACCESS_COOKIE,
    '',
    buildCookieOptions({ isHttps, maxAge: 0 })
  );
  response.cookies.set(
    ADMIN_REFRESH_COOKIE,
    '',
    buildCookieOptions({ isHttps, maxAge: 0 })
  );
  response.cookies.set(
    ADMIN_SESSION_CACHE_COOKIE,
    '',
    buildCookieOptions({ isHttps, maxAge: 0 })
  );
}
