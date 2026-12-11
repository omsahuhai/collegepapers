import { NextResponse } from 'next/server';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { getAdminDashboardForSession } from '../../../../lib/admin/dashboard-service.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/admin/dashboard
 * Returns role-scoped KPIs, needs-attention alerts, and recent redacted activity.
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request);
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const requestedInstitutionId = searchParams.get('institution_id') || null;

    const result = await getAdminDashboardForSession(auth, {
      requestedInstitutionId,
    });
    if (!result.allowed) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 403 }
      );
    }

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/dashboard:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
