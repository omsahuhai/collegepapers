export const ADMIN_ACCESS_COOKIE = 'cp_admin_access_token';
export const ADMIN_REFRESH_COOKIE = 'cp_admin_refresh_token';

export const ADMIN_LOGIN_PATH = '/admin/login';
export const ADMIN_UNAUTHORIZED_PATH = '/admin/unauthorized';
export const ADMIN_HOME_PATH = '/admin';

export const ADMIN_NAV_ITEMS = [
  {
    href: '/admin',
    label: 'Dashboard',
    description: 'Overview & operations summary',
    phaseTag: 'Task 8.2+',
    exact: true,
  },
  {
    href: '/admin/institutions',
    label: 'Institutions & Structure',
    description: 'Universities, colleges, schemes & subjects',
    phaseTag: 'Task 8.2',
  },
  {
    href: '/admin/papers',
    label: 'Papers',
    description: 'Upload queue, publish & D1a visibility',
    phaseTag: 'Task 8.3',
  },
  {
    href: '/admin/ai',
    label: 'AI Pipeline',
    description: 'Processing jobs, retries & token budgets',
    phaseTag: 'Task 8.4',
  },
  {
    href: '/admin/analytics',
    label: 'Analytics',
    description: 'Downloads, coverage & platform telemetry',
    phaseTag: 'Task 8.5',
  },
];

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
 * Guards state-changing auth endpoints against cross-origin browser submissions
 * while permitting direct same-host server/CLI requests without an Origin header.
 */
export function isSameOriginRequest(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;

  const hostHeader =
    request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (!hostHeader) return false;

  const expectedHost = hostHeader.split(',')[0].trim().toLowerCase();
  try {
    return new URL(origin).host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}
