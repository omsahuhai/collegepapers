import { NextResponse } from 'next/server';
import { isSameOriginRequest } from '@/lib/admin/constants.js';
import { requireApiAdminSession } from '@/lib/admin/session.js';
import { createTestingCookie, TESTING_COOKIE, TESTING_TTL } from '@/lib/analytics/testing-mode.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin requests are forbidden.' }, { status: 403 });
  }
  const auth = await requireApiAdminSession(request, { allowedRoles: ['super_admin'], fresh: true });
  if (auth.error) return auth.error;
  const body = await request.json().catch(() => null);
  if (typeof body?.enabled !== 'boolean') {
    return NextResponse.json({ error: 'Invalid testing mode setting.' }, { status: 400 });
  }
  const secret = process.env.TESTING_MODE_SIGNING_SECRET;
  if (body.enabled && !secret) {
    return NextResponse.json({ error: 'Testing mode is not configured.' }, { status: 503 });
  }
  const response = NextResponse.json({ ok: true, enabled: body.enabled }, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
  response.cookies.set(TESTING_COOKIE, body.enabled ? createTestingCookie(secret, new URL(request.url).hostname) : '', {
    httpOnly: true, secure: true, sameSite: 'lax', path: '/',
    maxAge: body.enabled ? TESTING_TTL : 0,
  });
  return response;
}
