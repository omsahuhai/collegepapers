import { NextResponse } from 'next/server';
import {
  buildDevAccessCookieOptions,
  checkDevAccessRateLimit,
  clearDevAccessFailures,
  createDevAccessCookie,
  credentialsMatch,
  DEV_ACCESS_FAILURE_DELAY_MS,
  DEV_ACCESS_HTTP_COOKIE,
  DEV_ACCESS_HTTPS_COOKIE,
  DEV_ACCESS_MAX_PASSWORD_LENGTH,
  DEV_ACCESS_TTL_SECONDS,
  getDevAccessCookieName,
  getDevelopmentAccessConfig,
  isDevelopmentDeployment,
  isHttpsRequest,
  protectDevelopmentResponse,
  recordDevAccessFailure,
  resolveRequestHostname,
  sanitizeDevRedirectPath,
  verifyDevSameOriginRequest,
} from '@/lib/development-access.mjs';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

function waitMs(ms) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request) {
  if (!isDevelopmentDeployment()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const sameOrigin = verifyDevSameOriginRequest(request);
  if (!sameOrigin.ok) {
    return protectDevelopmentResponse(
      NextResponse.json(
        { ok: false, error: `Forbidden: ${sameOrigin.reason}` },
        { status: 403 }
      )
    );
  }

  const config = getDevelopmentAccessConfig();
  if (!config.ok) {
    return protectDevelopmentResponse(
      NextResponse.json(
        { ok: false, error: 'Development access is not configured.' },
        { status: 503 }
      )
    );
  }

  const rateLimit = checkDevAccessRateLimit(request);
  if (!rateLimit.allowed) {
    return protectDevelopmentResponse(
      NextResponse.json(
        {
          ok: false,
          error: `Too many incorrect attempts. Try again in ${rateLimit.retryAfterSeconds} seconds.`,
          retryAfterSeconds: rateLimit.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) },
        }
      )
    );
  }

  const body = await request.json().catch(() => null);
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!password || password.length > DEV_ACCESS_MAX_PASSWORD_LENGTH) {
    return protectDevelopmentResponse(
      NextResponse.json(
        { ok: false, error: 'Enter a valid staging password.' },
        { status: 400 }
      )
    );
  }

  const matches = await credentialsMatch(password, config.password);
  if (!matches) {
    await waitMs(DEV_ACCESS_FAILURE_DELAY_MS);
    const failure = recordDevAccessFailure(request);
    if (failure.locked) {
      return protectDevelopmentResponse(
        NextResponse.json(
          {
            ok: false,
            error: `Too many incorrect attempts. Try again in ${failure.retryAfterSeconds} seconds.`,
            retryAfterSeconds: failure.retryAfterSeconds,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(failure.retryAfterSeconds) },
          }
        )
      );
    }

    return protectDevelopmentResponse(
      NextResponse.json(
        { ok: false, error: 'Incorrect staging password.' },
        { status: 401 }
      )
    );
  }

  const host = resolveRequestHostname(request);
  if (!host) {
    return protectDevelopmentResponse(
      NextResponse.json(
        { ok: false, error: 'Unable to determine request host.' },
        { status: 400 }
      )
    );
  }

  clearDevAccessFailures(request);

  const nowMs = Date.now();
  const signedCookie = await createDevAccessCookie({
    secret: config.signingSecret,
    password: config.password,
    host,
    nowMs,
    ttlSeconds: DEV_ACCESS_TTL_SECONDS,
  });

  const redirectTo = sanitizeDevRedirectPath(body?.next);
  const isHttps = isHttpsRequest(request);
  const cookieName = getDevAccessCookieName(request);

  const response = NextResponse.json(
    {
      ok: true,
      redirectTo,
      expiresAt: new Date(nowMs + DEV_ACCESS_TTL_SECONDS * 1000).toISOString(),
    },
    { status: 200 }
  );

  response.cookies.set(
    cookieName,
    signedCookie,
    buildDevAccessCookieOptions({ isHttps, maxAge: DEV_ACCESS_TTL_SECONDS })
  );

  if (isHttps) {
    response.cookies.set(
      DEV_ACCESS_HTTP_COOKIE,
      '',
      buildDevAccessCookieOptions({ isHttps: true, maxAge: 0 })
    );
  } else if (request.cookies?.get?.(DEV_ACCESS_HTTPS_COOKIE)?.value) {
    response.cookies.set(
      DEV_ACCESS_HTTPS_COOKIE,
      '',
      buildDevAccessCookieOptions({ isHttps: false, maxAge: 0 })
    );
  }

  return protectDevelopmentResponse(response);
}
