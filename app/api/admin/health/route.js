import { NextResponse } from 'next/server';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { SYSTEM_HEALTH_ROLES } from '../../../../lib/admin/system-guards.js';
import { getSystemHealthForSession } from '../../../../lib/admin/system-health-service.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/admin/health
 * super_admin-only worker cron heartbeat, net HTTP response statuses/timeouts,
 * queue lag, and Vault/env presence checks (never exposes any secret values).
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: SYSTEM_HEALTH_ROLES,
    });
    if (auth.error) return auth.error;

    const result = await getSystemHealthForSession(auth);
    if (!result.allowed) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 403 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        ...result,
      },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/health:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
