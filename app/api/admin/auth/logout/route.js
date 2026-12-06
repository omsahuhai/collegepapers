import { NextResponse } from 'next/server';
import { supabase } from '../../../../../lib/supabase.js';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_LOGIN_PATH,
  isSameOriginRequest,
} from '../../../../../lib/admin/constants.js';
import { clearAdminAuthCookies } from '../../../../../lib/admin/edge-auth.js';
import { invalidateAdminSessionCache } from '../../../../../lib/admin/session.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

export async function POST(request) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json(
        { error: 'Cross-origin logout requests are forbidden.' },
        { status: 403 }
      );
    }

    const accessToken = request.cookies.get(ADMIN_ACCESS_COOKIE)?.value || '';
    if (accessToken) {
      invalidateAdminSessionCache({ accessToken });
      await supabase.auth.admin.signOut(accessToken, 'local').catch(() => {});
    }

    const accept = request.headers.get('accept') || '';
    const contentType = request.headers.get('content-type') || '';
    const wantsHtmlRedirect =
      accept.includes('text/html') &&
      !contentType.includes('application/json');

    const res = wantsHtmlRedirect
      ? NextResponse.redirect(new URL(ADMIN_LOGIN_PATH, request.url), 303)
      : NextResponse.json({ ok: true }, { status: 200 });

    clearAdminAuthCookies(res, request);
    return res;
  } catch (err) {
    console.error('Admin logout error:', err);
    const res = NextResponse.json(
      { error: 'Internal server error during sign out.' },
      { status: 500 }
    );
    clearAdminAuthCookies(res, request);
    return res;
  }
}
