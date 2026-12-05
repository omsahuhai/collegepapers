export const ADMIN_ACCESS_COOKIE = 'cp_admin_access_token';
export const ADMIN_REFRESH_COOKIE = 'cp_admin_refresh_token';

export const ADMIN_LOGIN_PATH = '/admin/login';
export const ADMIN_UNAUTHORIZED_PATH = '/admin/unauthorized';
export const ADMIN_CHANGE_PASSWORD_PATH = '/admin/change-password';
export const ADMIN_HOME_PATH = '/admin';

export const ADMIN_ENVIRONMENT_DEV_REF = 'inwwoxirmmmhtjpdeflm';
export const ADMIN_ENVIRONMENT_PROD_REF = 'osdqszlyyhetdnlargrn';

export const VALID_ADMIN_ROLES = ['super_admin', 'institution_admin', 'paper_editor'];

export function deriveSupabaseRefFromUrl(supabaseUrl) {
  if (typeof supabaseUrl !== 'string' || !supabaseUrl.trim()) return null;
  const trimmed = supabaseUrl.trim();
  try {
    const hostParts = new URL(trimmed).hostname.split('.');
    if (hostParts.length >= 3 && hostParts[1] === 'supabase' && hostParts[2] === 'co') {
      return hostParts[0].toLowerCase();
    }
  } catch {
    // Fall back to regex parse below
  }
  const match = trimmed.match(/^https?:\/\/([^.]+)\.supabase\.co/i);
  return match ? match[1].toLowerCase() : null;
}

/**
 * Resolves the persistent Admin Shell environment indicator from the Supabase URL
 * without exposing the raw project ref or any credentials to the UI.
 */
export function resolveAdminEnvironmentBadge(
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
) {
  const ref = deriveSupabaseRefFromUrl(supabaseUrl);
  if (ref === ADMIN_ENVIRONMENT_DEV_REF) {
    return {
      key: 'development',
      label: 'DEVELOPMENT',
      bannerText: 'DEVELOPMENT ENVIRONMENT',
    };
  }
  if (ref && /^[a-z0-9]{10,}$/i.test(ref)) {
    return {
      key: 'production',
      label: 'PRODUCTION',
      bannerText: 'PRODUCTION ENVIRONMENT',
    };
  }
  return {
    key: 'unknown',
    label: 'UNKNOWN',
    bannerText: 'UNKNOWN ENVIRONMENT',
  };
}

export const ADMIN_NAV_ITEMS = [
  {
    href: '/admin',
    label: 'Dashboard',
    description: 'Overview, KPIs, needs-attention alerts & recent activity',
    phaseTag: 'Active',
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
    exact: true,
    isLive: true,
  },
  {
    href: '/admin/institutions',
    label: 'Institutions & Colleges',
    description: 'Universities, colleges & affiliation relationships',
    phaseTag: 'Active',
    allowedRoles: ['super_admin', 'institution_admin'],
    isLive: true,
  },
  {
    href: '/admin/curriculum',
    label: 'Curriculum & Structure',
    description: 'Programs, schemes, semesters, offerings, adoptions & assessment types',
    phaseTag: 'Active',
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
    isLive: true,
  },
  {
    href: '/admin/papers',
    label: 'Papers',
    description: 'Upload queue, publish & D1a visibility',
    phaseTag: 'Active',
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
    isLive: true,
  },
  {
    href: '/admin/ai',
    label: 'AI Pipeline',
    description: 'Processing jobs, retries & token budgets',
    phaseTag: 'Active',
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
    isLive: true,
  },
  {
    href: '/admin/analytics',
    label: 'Analytics',
    description: 'Comparison groups, clusters & AI usage trends',
    phaseTag: 'Active',
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
    isLive: true,
  },
  {
    href: '/admin/audit',
    label: 'Audit Logs',
    description: 'Append-only activity history, redacted diffs & export',
    phaseTag: 'Active',
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
    isLive: true,
  },
  {
    href: '/admin/health',
    label: 'System Health',
    description: 'Worker cron heartbeat, net HTTP ticks & config status',
    phaseTag: 'Active',
    allowedRoles: ['super_admin'],
    isLive: true,
  },
  {
    href: '/admin/roles',
    label: 'Admins & Roles',
    description: 'Invite helpers, scope access & revoke sessions',
    phaseTag: 'Active',
    allowedRoles: ['super_admin'],
    isLive: true,
  },
  {
    href: '/admin/account',
    label: 'My Account',
    description: 'Profile scope, password rotation & active sessions',
    phaseTag: 'Active',
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
    isLive: true,
  },
];

export function canRoleAccessAdminPath(role, pathname) {
  if (!role || !VALID_ADMIN_ROLES.includes(role)) return false;
  if (pathname === ADMIN_CHANGE_PASSWORD_PATH) return true;
  if (pathname === ADMIN_HOME_PATH) return true;

  const matched = ADMIN_NAV_ITEMS.find(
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
