import { NextResponse } from 'next/server';
import { requireApiAdminSession } from '@/lib/admin/session.js';
import { FEATURE_FLAGS, readFeatureFlags } from '@/lib/feature-flags.js';
import { supabase } from '@/lib/supabase.js';
import { revalidatePublicCatalogue } from '@/lib/cache/public-cache.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'private, no-store, max-age=0' };

function response(data, status = 200) {
  return NextResponse.json(data, { status, headers });
}

async function authenticate(request) {
  const session = await requireApiAdminSession(request, {
    allowedRoles: ['super_admin'],
    fresh: true,
  });
  if (session.error) session.error.headers.set('Cache-Control', headers['Cache-Control']);
  return session;
}

export async function GET(request) {
  const session = await authenticate(request);
  if (session.error) return session.error;
  try {
    return response({ flags: await readFeatureFlags() });
  } catch {
    return response({ error: 'Feature flags unavailable.' }, 503);
  }
}

export async function PATCH(request) {
  const session = await authenticate(request);
  if (session.error) return session.error;
  const body = await request.json().catch(() => null);
  if (!body || Array.isArray(body) || typeof body !== 'object' ||
      Object.keys(body).length !== 2 || typeof body.key !== 'string' ||
      !Object.hasOwn(FEATURE_FLAGS, body.key) || typeof body.enabled !== 'boolean') {
    return response({ error: 'Invalid feature flag request.' }, 400);
  }

  try {
    const { data, error } = await supabase.rpc('set_feature_flag', {
      p_actor_id: session.userId,
      p_key: body.key,
      p_enabled: body.enabled,
    });
    if (error?.code === 'P0403') return response({ error: 'Forbidden.' }, 403);
    if (error || typeof data !== 'boolean') return response({ error: 'Feature flags unavailable.' }, 503);
    await revalidatePublicCatalogue({ includeFeatureFlags: true });
    return response({ key: body.key, enabled: data });
  } catch {
    return response({ error: 'Feature flags unavailable.' }, 503);
  }
}
