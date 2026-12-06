import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { supabase } from '../../../../../lib/supabase.js';
import { writeAdminAuditLog } from '../../../../../lib/admin/audit.js';
import {
  ADMIN_SESSION_CACHE_COOKIE,
  buildCookieOptions,
  isHttpsRequest,
  isSameOriginRequest,
} from '../../../../../lib/admin/constants.js';
import {
  setAdminAuthCookies,
  setAdminSessionCacheCookie,
} from '../../../../../lib/admin/edge-auth.js';
import { signVerifiedAdminSessionCookie } from '../../../../../lib/admin/session-cache.js';
import {
  invalidateAdminSessionCache,
  primeAdminSessionCache,
  requireApiAdminSession,
} from '../../../../../lib/admin/session.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const ChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.'),
    newPassword: z
      .string()
      .min(12, 'New password must be at least 12 characters long.'),
    confirmPassword: z.string().min(1, 'Please confirm your new password.'),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: 'New password and confirmation do not match.',
    path: ['confirmPassword'],
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    message: 'New password must differ from your temporary password.',
    path: ['newPassword'],
  });

function createEphemeralAuthClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (targetUrl, options = {}) =>
        fetch(targetUrl, { ...options, cache: 'no-store' }),
    },
  });
}

export async function POST(request) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json(
        { error: 'Cross-origin requests are forbidden.' },
        { status: 403 }
      );
    }

    const session = await requireApiAdminSession(request, {
      allowPendingPasswordChange: true,
    });
    if (session.error) return session.error;

    let rawBody;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body.' },
        { status: 400 }
      );
    }

    const parsed = ChangePasswordSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid password payload.' },
        { status: 400 }
      );
    }

    const authClient = createEphemeralAuthClient();
    const { data: verifyData, error: verifyErr } =
      await authClient.auth.signInWithPassword({
        email: session.email,
        password: parsed.data.currentPassword,
      });

    if (verifyErr || !verifyData?.user?.id) {
      return NextResponse.json(
        { error: 'Current password is incorrect.' },
        { status: 401 }
      );
    }

    const { data: existingUserData } = await supabase.auth.admin.getUserById(
      session.userId
    );
    const existingAppMeta = existingUserData?.user?.app_metadata || {};

    const { error: updateErr } = await supabase.auth.admin.updateUserById(
      session.userId,
      {
        password: parsed.data.newPassword,
        app_metadata: {
          ...existingAppMeta,
          must_change_password: false,
        },
      }
    );

    if (updateErr) {
      return NextResponse.json(
        { error: `Failed updating password: ${updateErr.message}` },
        { status: 500 }
      );
    }

    // Revoke prior session tokens and mint a fresh session with updated app_metadata.
    invalidateAdminSessionCache({ userId: session.userId });
    const { error: revokeErr } = await supabase.rpc('revoke_user_auth_sessions', {
      p_user_id: session.userId,
    });
    if (revokeErr) {
      console.warn('Non-fatal session cleanup warning:', revokeErr.message);
    }

    const { data: freshSignIn, error: freshErr } =
      await authClient.auth.signInWithPassword({
        email: session.email,
        password: parsed.data.newPassword,
      });

    await writeAdminAuditLog({
      actorUserId: session.userId,
      institutionId: session.institutionId,
      action: 'ADMIN_PASSWORD_CHANGED',
      entityType: 'admin_roles',
      entityId: session.roles[0]?.id || null,
      beforeData: { must_change_password: session.mustChangePassword },
      afterData: { must_change_password: false },
    });

    const res = NextResponse.json({ ok: true }, { status: 200 });
    if (!freshErr && freshSignIn?.session) {
      setAdminAuthCookies(res, request, freshSignIn.session);
      const refreshedSessionObj = {
        ...session,
        mustChangePassword: false,
        accessToken: freshSignIn.session.access_token,
        fromCache: true,
      };
      primeAdminSessionCache(refreshedSessionObj, freshSignIn.session.access_token);
      const signedCache = await signVerifiedAdminSessionCookie(
        refreshedSessionObj,
        freshSignIn.session.access_token
      );
      setAdminSessionCacheCookie(res, request, signedCache);
    } else {
      res.cookies.set(
        ADMIN_SESSION_CACHE_COOKIE,
        '',
        buildCookieOptions({ isHttps: isHttpsRequest(request), maxAge: 0 })
      );
    }
    return res;
  } catch (err) {
    console.error('POST /api/admin/auth/change-password error:', err);
    return NextResponse.json(
      { error: 'Internal server error changing password.' },
      { status: 500 }
    );
  }
}
