import { NextResponse } from 'next/server';
import {
  buildDevAccessCookieOptions,
  DEV_ACCESS_HTTP_COOKIE,
  DEV_ACCESS_HTTPS_COOKIE,
  isDevelopmentDeployment,
  isHttpsRequest,
  protectDevelopmentResponse,
  verifyDevSameOriginRequest,
} from '@/lib/development-access.mjs';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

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

  const isHttps = isHttpsRequest(request);
  const response = NextResponse.json({ ok: true }, { status: 200 });
  response.cookies.set(
    DEV_ACCESS_HTTPS_COOKIE,
    '',
    buildDevAccessCookieOptions({ isHttps: true, maxAge: 0 })
  );
  response.cookies.set(
    DEV_ACCESS_HTTP_COOKIE,
    '',
    buildDevAccessCookieOptions({ isHttps, maxAge: 0 })
  );

  return protectDevelopmentResponse(response);
}
