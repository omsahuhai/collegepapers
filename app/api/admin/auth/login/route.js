import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { supabase } from '../../../../../lib/supabase.js';
import {
  isSameOriginRequest,
  isValidAdminRoleRecord,
} from '../../../../../lib/admin/constants.js';
import {
  clearAdminAuthCookies,
  setAdminAuthCookies,
  setAdminSessionCacheCookie,
} from '../../../../../lib/admin/edge-auth.js';
import { signVerifiedAdminSessionCookie } from '../../../../../lib/admin/session-cache.js';
import {
  pickPrimaryRoleRecord,
  primeAdminSessionCache,
} from '../../../../../lib/admin/session.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const LoginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

function createEphemeralAuthClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.'
    );
  }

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
        { error: 'Cross-origin login requests are forbidden.' },
        { status: 403 }
      );
    }

    let rawBody;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body.' },
        { status: 400 }
      );
    }

    const parsed = LoginSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Email and password are required.',
        },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;
    const authClient = createEphemeralAuthClient();
    const { data, error: signInErr } = await authClient.auth.signInWithPassword({
      email,
      password,
    });

    if (signInErr || !data?.user?.id || !data?.session?.access_token) {
      const res = NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
      clearAdminAuthCookies(res, request);
      return res;
    }

    const { data: rawRoles, error: rolesErr } = await supabase
      .from('admin_roles')
      .select(
        'id, role, institution_id, is_active, institution:institutions(id, code, name, institution_type)'
      )
      .eq('user_id', data.user.id)
      .eq('is_active', true);

    if (rolesErr) {
      await supabase.auth.admin
        .signOut(data.session.access_token, 'local')
        .catch(() => {});
      const res = NextResponse.json(
        { error: 'Unable to verify admin privileges. Please try again.' },
        { status: 500 }
      );
      clearAdminAuthCookies(res, request);
      return res;
    }

    const roles = (rawRoles || []).filter((r) => isValidAdminRoleRecord(r));

    if (roles.length === 0) {
      // Never leave a valid-but-unauthorized (or revoked) Supabase session active.
      await supabase.auth.admin
        .signOut(data.session.access_token, 'global')
        .catch(() => {});
      const res = NextResponse.json(
        {
          error:
            'Not authorized. This account does not have active admin panel access.',
        },
        { status: 403 }
      );
      clearAdminAuthCookies(res, request);
      return res;
    }

    const mustChangePassword = Boolean(
      data.user.app_metadata?.must_change_password
    );
    const primaryRecord = pickPrimaryRoleRecord(roles);
    const primaryRole = primaryRecord.role;
    const institutionId =
      primaryRole === 'super_admin' ? null : primaryRecord.institution_id;
    const institution =
      primaryRole === 'super_admin' ? null : primaryRecord.institution || null;

    const cachedSession = {
      status: 'authorized',
      userId: data.user.id,
      email: data.user.email || '',
      role: primaryRole,
      institutionId,
      institution,
      mustChangePassword,
      accessToken: data.session.access_token,
      user: {
        id: data.user.id,
        email: data.user.email || '',
      },
      roles,
      primaryRole,
      fromCache: true,
    };
    primeAdminSessionCache(cachedSession, data.session.access_token);
    const signedCacheCookie = await signVerifiedAdminSessionCookie(
      cachedSession,
      data.session.access_token
    );

    const res = NextResponse.json(
      {
        ok: true,
        mustChangePassword,
        user: {
          id: data.user.id,
          email: data.user.email,
        },
        roles,
      },
      { status: 200 }
    );
    setAdminAuthCookies(res, request, data.session);
    setAdminSessionCacheCookie(res, request, signedCacheCookie);
    return res;
  } catch (err) {
    console.error('Admin login error:', err);
    return NextResponse.json(
      { error: 'Internal server error during sign in.' },
      { status: 500 }
    );
  }
}
