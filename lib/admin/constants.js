import { getPublicSupabaseUrl, isProductionEnvironment } from '../supabase-public-config.js';

export const ADMIN_ACCESS_COOKIE = 'cp_admin_access_token';
export const ADMIN_REFRESH_COOKIE = 'cp_admin_refresh_token';
export const ADMIN_SESSION_CACHE_COOKIE = 'cp_admin_session_cache';
export const ADMIN_SESSION_CACHE_TTL_SECONDS = 15;

export const ADMIN_LOGIN_PATH = '/admin/login';
export const ADMIN_UNAUTHORIZED_PATH = '/admin/unauthorized';
export const ADMIN_CHANGE_PASSWORD_PATH = '/admin/change-password';
export const ADMIN_HOME_PATH = '/admin';

export const ADMIN_ENVIRONMENT_DEV_REF = 'ezbssbftfoxedcgshpjn';
export const ADMIN_ENVIRONMENT_PROD_REF = 'inwwoxirmmmhtjpdeflm';

export const VALID_ADMIN_ROLES = ['super_admin', 'institution_admin', 'paper_editor'];

export function deriveSupabaseRefFromUrl(supabaseUrl) {
  if (typeof supabaseUrl !== 'string' || !supabaseUrl.trim()) return null;
  try {
    const url = new URL(supabaseUrl.trim());
    const match = /^([a-z0-9]+)\.supabase\.co$/.exec(url.hostname);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        url.pathname === '/' && !url.search && !url.hash && match) return match[1];
  } catch {
    return null;
  }
  return null;
}

/**
 * Resolves the persistent Admin Shell environment indicator from the Supabase URL
 * without exposing the raw project ref or any credentials to the UI.
 */
export function resolveAdminEnvironmentBadge({
  serverUrl = getPublicSupabaseUrl(),
  publicUrl = getPublicSupabaseUrl(),
  productionSelected = isProductionEnvironment(),
} = {}) {
  const serverRef = deriveSupabaseRefFromUrl(serverUrl);
  const publicRef = deriveSupabaseRefFromUrl(publicUrl);
  if (serverRef && serverRef === publicRef && productionSelected &&
      serverRef === ADMIN_ENVIRONMENT_PROD_REF) {
    return {
      key: 'production',
      label: 'PRODUCTION',
      bannerText: 'PRODUCTION ENVIRONMENT',
    };
  }
  if (serverRef && serverRef === publicRef && !productionSelected &&
      serverRef === ADMIN_ENVIRONMENT_DEV_REF) {
    return {
      key: 'development',
      label: 'DEVELOPMENT',
      bannerText: 'DEVELOPMENT ENVIRONMENT',
    };
  }
  return {
    key: 'unknown',
    label: 'UNKNOWN',
    bannerText: 'UNKNOWN ENVIRONMENT',
  };
}

export const ADMIN_NAV_ITEMS = [
  { href: '/admin', label: 'Overview', allowedRoles: VALID_ADMIN_ROLES, exact: true },
  { href: '/admin/papers', label: 'Papers', allowedRoles: VALID_ADMIN_ROLES },
  { href: '/admin/institutions', label: 'Institutions', allowedRoles: ['super_admin', 'institution_admin'] },
  { href: '/admin/curriculum', label: 'Curriculum', allowedRoles: VALID_ADMIN_ROLES },
  { href: '/admin/edit', label: 'Academic workspace', allowedRoles: VALID_ADMIN_ROLES },
  { href: '/admin/analytics', label: 'Analytics', allowedRoles: VALID_ADMIN_ROLES },
  { href: '/admin/ai', label: 'AI Management', allowedRoles: VALID_ADMIN_ROLES },
  { href: '/admin/audit', label: 'Audit logs', allowedRoles: VALID_ADMIN_ROLES },
  { href: '/admin/health', label: 'System health', allowedRoles: ['super_admin'] },
  { href: '/admin/feature-flags', label: 'Feature flags', allowedRoles: ['super_admin'] },
  { href: '/admin/roles', label: 'Admin roles', allowedRoles: ['super_admin'] },
  { href: '/admin/account', label: 'Account', allowedRoles: VALID_ADMIN_ROLES },
];

export const ADMIN_SECONDARY_ROUTE_RULES = [
  {
    href: '/admin/feature-flags',
    allowedRoles: ['super_admin'],
  },
  {
    href: '/admin/institutions',
    allowedRoles: ['super_admin', 'institution_admin'],
  },
  {
    href: '/admin/curriculum',
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
  },
  {
    href: '/admin/papers',
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
  },
  {
    href: '/admin/analytics',
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
  },
  {
    href: '/admin/audit',
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
  },
  {
    href: '/admin/health',
    allowedRoles: ['super_admin'],
  },
  {
    href: '/admin/roles',
    allowedRoles: ['super_admin'],
  },
  {
    href: '/admin/account',
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
  },
];

export function canRoleAccessAdminPath(role, pathname) {
  if (!role || !VALID_ADMIN_ROLES.includes(role)) return false;
  if (pathname === ADMIN_CHANGE_PASSWORD_PATH) return true;
  if (pathname === ADMIN_HOME_PATH) return true;

  const matched = [...ADMIN_NAV_ITEMS, ...ADMIN_SECONDARY_ROUTE_RULES].find(
    (item) =>
      !item.exact &&
      (pathname === item.href || pathname.startsWith(`${item.href}/`))
  );
  if (!matched) {
    // Fail closed for any unrecognized /admin/* sub-route.
    return role === 'super_admin';
  }
  return matched.allowedRoles.includes(role);
}

/**
 * Validates that an admin_roles row respects role-to-institution scope invariants.
 */
export function isValidAdminRoleRecord(record) {
  if (!record || record.is_active !== true) return false;
  if (record.role === 'super_admin') {
    return record.institution_id === null || record.institution_id === undefined;
  }
  if (record.role === 'institution_admin' || record.role === 'paper_editor') {
    return Boolean(record.institution_id);
  }
  return false;
}

/**
 * Restricts post-login redirects strictly to in-panel /admin paths to prevent open redirects.
 */
export function sanitizeAdminRedirectPath(nextPath) {
  if (typeof nextPath !== 'string') return ADMIN_HOME_PATH;
  const trimmed = nextPath.trim();
  if (
    !trimmed.startsWith('/admin') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/admin/login') ||
    trimmed.startsWith('/admin/unauthorized')
  ) {
    return ADMIN_HOME_PATH;
  }
  return trimmed;
}

export function isHttpsRequest(request) {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return process.env.NODE_ENV === 'production';
  }
}

export function buildCookieOptions({ isHttps, maxAge }) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(isHttps),
    path: '/',
    maxAge,
  };
}

/**
 * Validates that a cookie-authenticated request originated from the same host.
 * Rejects forged cross-site requests via Sec-Fetch-Site, Origin, and Referer checks.
 * Returns { ok: true } for same-origin browser requests or direct server calls without browser cross-site headers.
 */
export function verifyCookieCsrf(request) {
  const secFetchSite = (request.headers.get('sec-fetch-site') || '')
    .trim()
    .toLowerCase();
  if (secFetchSite === 'cross-site') {
    return { ok: false, reason: 'Cross-site requests are forbidden.' };
  }

  const hostHeader =
    request.headers.get('x-forwarded-host') || request.headers.get('host');
  const expectedHost = hostHeader
    ? hostHeader.split(',')[0].trim().toLowerCase()
    : '';

  const origin = request.headers.get('origin');
  if (origin) {
    if (!expectedHost) {
      return {
        ok: false,
        reason: 'Unable to verify host for Origin validation.',
      };
    }
    try {
      if (new URL(origin).host.toLowerCase() !== expectedHost) {
        return { ok: false, reason: 'Cross-origin requests are forbidden.' };
      }
    } catch {
      return { ok: false, reason: 'Invalid Origin header.' };
    }
  } else {
    const referer = request.headers.get('referer');
    if (referer) {
      if (!expectedHost) {
        return {
          ok: false,
          reason: 'Unable to verify host for Referer validation.',
        };
      }
      try {
        if (new URL(referer).host.toLowerCase() !== expectedHost) {
          return {
            ok: false,
            reason: 'Cross-site Referer requests are forbidden.',
          };
        }
      } catch {
        return { ok: false, reason: 'Invalid Referer header.' };
      }
    }
  }

  return { ok: true };
}

/**
 * Guards state-changing auth endpoints against cross-origin browser submissions.
 */
export function isSameOriginRequest(request) {
  return verifyCookieCsrf(request).ok;
}
