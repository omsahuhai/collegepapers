import { NextResponse } from 'next/server';
import { getClientIp } from '@/lib/validation.js';
import { VISITOR_COOKIE_NAME } from '@/lib/ai/visitor-constants.js';
import { ingestAnalyticsEventBatch } from '@/lib/analytics/ingest.js';
import { TESTING_COOKIE, verifyTestingCookie } from '@/lib/analytics/testing-mode.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store, max-age=0' };

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, error: 'Invalid JSON request body.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (verifyTestingCookie(request.cookies.get(TESTING_COOKIE)?.value, process.env.TESTING_MODE_SIGNING_SECRET, new URL(request.url).hostname)) {
      return NextResponse.json({ ok: true, accepted: 0 }, { status: 202, headers: NO_STORE_HEADERS });
    }

    const visitorCookieId = request.cookies.get(VISITOR_COOKIE_NAME)?.value || null;
    const clientIp = getClientIp(request);

    const result = await ingestAnalyticsEventBatch({
      events: body.events,
      visitorCookieId,
      clientIp,
    });

    const response = NextResponse.json(result.body, {
      status: result.status,
      headers: NO_STORE_HEADERS,
    });

    if (result.identityId && result.isNewCookie) {
      response.cookies.set(VISITOR_COOKIE_NAME, result.identityId, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
        secure: process.env.NODE_ENV === 'production',
      });
    }

    return response;
  } catch (error) {
    console.error('Analytics events route exception:', error);
    return NextResponse.json(
      { ok: false, error: 'Unable to process analytics event batch.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
