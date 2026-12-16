import { NextResponse } from 'next/server';
import { isPublicSearchHost } from './lib/seo/shared.mjs';
import {
  developmentAccessGate,
  developmentRequestHeaders,
  isDevelopmentDeployment,
  protectDevelopmentResponse,
} from './lib/development-access.mjs';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_CHANGE_PASSWORD_PATH,
  ADMIN_LOGIN_PATH,
  ADMIN_REFRESH_COOKIE,
  ADMIN_SESSION_CACHE_COOKIE,
  ADMIN_UNAUTHORIZED_PATH,
  canRoleAccessAdminPath,
  sanitizeAdminRedirectPath,
} from './lib/admin/constants.js';
import {
  clearAdminAuthCookies,
  revokeSupabaseSession,
  setAdminAuthCookies,
  setAdminSessionCacheCookie,
  verifyAdminRequestEdge,
} from './lib/admin/edge-auth.js';

function developmentForwardOptions(request) {
  return isDevelopmentDeployment()
    ? { request: { headers: developmentRequestHeaders(request) } }
    : undefined;
}

function buildUpdatedRequestHeaders(request, refreshedSession, signedCacheCookie) {
  const requestHeaders = developmentRequestHeaders(request);
  const cookiePairs = request.cookies
    .getAll()
    .filter(
      (c) =>
        c.name !== ADMIN_ACCESS_COOKIE &&
        c.name !== ADMIN_REFRESH_COOKIE &&
        c.name !== ADMIN_SESSION_CACHE_COOKIE
    )
    .map((c) => `${c.name}=${c.value}`);

  const activeAccess =
    refreshedSession?.access_token ||
    request.cookies.get(ADMIN_ACCESS_COOKIE)?.value;
  const activeRefresh =
    refreshedSession?.refresh_token ||
    request.cookies.get(ADMIN_REFRESH_COOKIE)?.value;
  const activeCache =
    signedCacheCookie ||
    request.cookies.get(ADMIN_SESSION_CACHE_COOKIE)?.value;

  if (activeAccess) cookiePairs.push(`${ADMIN_ACCESS_COOKIE}=${activeAccess}`);
  if (activeRefresh) cookiePairs.push(`${ADMIN_REFRESH_COOKIE}=${activeRefresh}`);
  if (activeCache) cookiePairs.push(`${ADMIN_SESSION_CACHE_COOKIE}=${activeCache}`);

  if (cookiePairs.length > 0) {
    requestHeaders.set('cookie', cookiePairs.join('; '));
  } else {
    requestHeaders.delete('cookie');
  }
  return requestHeaders;
}

function forwardOrNext(request, refreshedSession, signedCacheCookie) {
  if (refreshedSession || signedCacheCookie) {
    const requestHeaders = buildUpdatedRequestHeaders(
      request,
      refreshedSession,
      signedCacheCookie
    );
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    if (refreshedSession) {
      setAdminAuthCookies(res, request, refreshedSession);
    }
    if (signedCacheCookie) {
      setAdminSessionCacheCookie(res, request, signedCacheCookie);
    }
    return res;
  }
  return NextResponse.next(developmentForwardOptions(request));
}

async function adminProxy(request) {
  const { pathname, search } = request.nextUrl;
  const accessToken = request.cookies.get(ADMIN_ACCESS_COOKIE)?.value || '';
  const refreshToken = request.cookies.get(ADMIN_REFRESH_COOKIE)?.value || '';
  const sessionCacheCookie =
    request.cookies.get(ADMIN_SESSION_CACHE_COOKIE)?.value || '';

  if (pathname === ADMIN_UNAUTHORIZED_PATH) {
    return NextResponse.next(developmentForwardOptions(request));
  }

  if (pathname === ADMIN_LOGIN_PATH) {
    if (!accessToken && !refreshToken) {
      return NextResponse.next(developmentForwardOptions(request));
    }

    const verification = await verifyAdminRequestEdge(
      accessToken,
      refreshToken,
      sessionCacheCookie
    );
    if (verification.status === 'authorized') {
      const target = verification.mustChangePassword
        ? ADMIN_CHANGE_PASSWORD_PATH
        : sanitizeAdminRedirectPath(request.nextUrl.searchParams.get('next'));
      const res = NextResponse.redirect(new URL(target, request.url), 307);
      if (verification.refreshedSession) {
        setAdminAuthCookies(res, request, verification.refreshedSession);
      }
      if (verification.signedCacheCookie) {
        setAdminSessionCacheCookie(res, request, verification.signedCacheCookie);
      }
      return res;
    }

    if (verification.status === 'unauthorized') {
      await revokeSupabaseSession(verification.accessToken, 'local');
    }

    const res = NextResponse.next(developmentForwardOptions(request));
    clearAdminAuthCookies(res, request);
    return res;
  }

  // All other /admin and /admin/* routes require a verified, active admin_roles entry.
  const verification = await verifyAdminRequestEdge(
    accessToken,
    refreshToken,
    sessionCacheCookie
  );

  if (verification.status === 'unauthenticated') {
    const loginUrl = new URL(ADMIN_LOGIN_PATH, request.url);
    const requestedPath = `${pathname}${search || ''}`;
    if (requestedPath && requestedPath !== '/admin') {
      loginUrl.searchParams.set('next', requestedPath);
    }
    const res = NextResponse.redirect(loginUrl, 307);
    if (accessToken || refreshToken || sessionCacheCookie) {
      clearAdminAuthCookies(res, request);
    }
    return res;
  }

  if (verification.status === 'unauthorized') {
    await revokeSupabaseSession(verification.accessToken, 'local');
    const unauthorizedUrl = new URL(ADMIN_UNAUTHORIZED_PATH, request.url);
    unauthorizedUrl.searchParams.set('reason', 'not_admin');
    const res = NextResponse.rewrite(unauthorizedUrl, {
      status: 403,
      ...developmentForwardOptions(request),
    });
    clearAdminAuthCookies(res, request);
    return res;
  }

  if (
    verification.mustChangePassword &&
    pathname !== ADMIN_CHANGE_PASSWORD_PATH
  ) {
    const res = NextResponse.redirect(
      new URL(ADMIN_CHANGE_PASSWORD_PATH, request.url),
      307
    );
    if (verification.refreshedSession) {
      setAdminAuthCookies(res, request, verification.refreshedSession);
    }
    if (verification.signedCacheCookie) {
      setAdminSessionCacheCookie(res, request, verification.signedCacheCookie);
    }
    return res;
  }

  if (!canRoleAccessAdminPath(verification.role, pathname)) {
    const forbiddenUrl = new URL(ADMIN_UNAUTHORIZED_PATH, request.url);
    forbiddenUrl.searchParams.set('reason', 'forbidden');
    const res = NextResponse.rewrite(forbiddenUrl, {
      status: 403,
      ...developmentForwardOptions(request),
    });
    if (verification.refreshedSession) {
      setAdminAuthCookies(res, request, verification.refreshedSession);
    }
    if (verification.signedCacheCookie) {
      setAdminSessionCacheCookie(res, request, verification.signedCacheCookie);
    }
    return res;
  }

  return forwardOrNext(
    request,
    verification.refreshedSession,
    verification.signedCacheCookie
  );
}

export async function proxy(request) {
  const blocked = await developmentAccessGate(request);
  if (blocked) return blocked;

  const pathname = request.nextUrl.pathname;
  const response = pathname === '/admin' || pathname.startsWith('/admin/')
    ? await adminProxy(request)
    : NextResponse.next(developmentForwardOptions(request));

  if (isDevelopmentDeployment()) {
    return protectDevelopmentResponse(response);
  }

  if (
    !isPublicSearchHost(request.headers.get('host')) ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/api' ||
    pathname.startsWith('/api/')
  ) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }

  return response;
}

export const config = {
  // Include assets and APIs: protecting only HTML would expose development data.
  matcher: ['/:path*'],
};
