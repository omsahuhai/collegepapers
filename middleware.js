import { NextResponse } from 'next/server';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_CHANGE_PASSWORD_PATH,
  ADMIN_LOGIN_PATH,
  ADMIN_REFRESH_COOKIE,
  ADMIN_UNAUTHORIZED_PATH,
  canRoleAccessAdminPath,
  sanitizeAdminRedirectPath,
} from './lib/admin/constants.js';
import {
  clearAdminAuthCookies,
  revokeSupabaseSession,
  setAdminAuthCookies,
  verifyAdminRequestEdge,
} from './lib/admin/edge-auth.js';

function buildRefreshedRequestHeaders(request, session) {
  const requestHeaders = new Headers(request.headers);
  const cookiePairs = request.cookies
    .getAll()
    .filter(
      (c) =>
        c.name !== ADMIN_ACCESS_COOKIE && c.name !== ADMIN_REFRESH_COOKIE
    )
    .map((c) => `${c.name}=${c.value}`);

  cookiePairs.push(`${ADMIN_ACCESS_COOKIE}=${session.access_token}`);
  if (session.refresh_token) {
    cookiePairs.push(`${ADMIN_REFRESH_COOKIE}=${session.refresh_token}`);
  }
  requestHeaders.set('cookie', cookiePairs.join('; '));
  return requestHeaders;
}

function forwardOrNext(request, refreshedSession) {
  if (refreshedSession) {
    const requestHeaders = buildRefreshedRequestHeaders(request, refreshedSession);
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    setAdminAuthCookies(res, request, refreshedSession);
    return res;
  }
  return NextResponse.next();
}

export async function middleware(request) {
  const { pathname, search } = request.nextUrl;
  const accessToken = request.cookies.get(ADMIN_ACCESS_COOKIE)?.value || '';
  const refreshToken = request.cookies.get(ADMIN_REFRESH_COOKIE)?.value || '';

  if (pathname === ADMIN_UNAUTHORIZED_PATH) {
    return NextResponse.next();
  }

  if (pathname === ADMIN_LOGIN_PATH) {
    if (!accessToken && !refreshToken) {
      return NextResponse.next();
    }

    const verification = await verifyAdminRequestEdge(accessToken, refreshToken);
    if (verification.status === 'authorized') {
      const target = verification.mustChangePassword
        ? ADMIN_CHANGE_PASSWORD_PATH
        : sanitizeAdminRedirectPath(request.nextUrl.searchParams.get('next'));
      const res = NextResponse.redirect(new URL(target, request.url), 307);
      if (verification.refreshedSession) {
        setAdminAuthCookies(res, request, verification.refreshedSession);
      }
      return res;
    }

    if (verification.status === 'unauthorized') {
      await revokeSupabaseSession(verification.accessToken, 'local');
    }

    const res = NextResponse.next();
    clearAdminAuthCookies(res, request);
    return res;
  }

  // All other /admin and /admin/* routes require a verified, active admin_roles entry.
  const verification = await verifyAdminRequestEdge(accessToken, refreshToken);

  if (verification.status === 'unauthenticated') {
    const loginUrl = new URL(ADMIN_LOGIN_PATH, request.url);
    const requestedPath = `${pathname}${search || ''}`;
    if (requestedPath && requestedPath !== '/admin') {
      loginUrl.searchParams.set('next', requestedPath);
    }
    const res = NextResponse.redirect(loginUrl, 307);
    if (accessToken || refreshToken) {
      clearAdminAuthCookies(res, request);
    }
    return res;
  }

  if (verification.status === 'unauthorized') {
    await revokeSupabaseSession(verification.accessToken, 'local');
    const unauthorizedUrl = new URL(ADMIN_UNAUTHORIZED_PATH, request.url);
    unauthorizedUrl.searchParams.set('reason', 'not_admin');
    const res = NextResponse.rewrite(unauthorizedUrl, { status: 403 });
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
    return res;
  }

  if (!canRoleAccessAdminPath(verification.role, pathname)) {
    const forbiddenUrl = new URL(ADMIN_UNAUTHORIZED_PATH, request.url);
    forbiddenUrl.searchParams.set('reason', 'forbidden');
    const res = NextResponse.rewrite(forbiddenUrl, { status: 403 });
    if (verification.refreshedSession) {
      setAdminAuthCookies(res, request, verification.refreshedSession);
    }
    return res;
  }

  return forwardOrNext(request, verification.refreshedSession);
}

export const config = {
  matcher: ['/admin', '/admin/:path*'],
};
