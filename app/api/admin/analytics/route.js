import { NextResponse } from 'next/server';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { AI_READ_ROLES } from '../../../../lib/admin/ai-analytics-guards.js';
import { getAnalyticsConsoleForSession } from '../../../../lib/admin/ai-analytics-service.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/admin/analytics
 * Returns scoped paper_comparison_groups, per-group analytics & question clusters drill-down,
 * and (for super_admin) system-wide aggregated AI quota & ledger snapshot.
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: AI_READ_ROLES,
    });
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const institutionId = searchParams.get('institution_id') || null;
    const selectedGroupId = searchParams.get('group') || null;

    const result = await getAnalyticsConsoleForSession(auth, {
      institutionId,
      selectedGroupId,
    });

    if (!result.allowed) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 403 }
      );
    }

    if (selectedGroupId && result.selectedGroupNotFound) {
      return NextResponse.json(
        { error: 'Comparison group not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/analytics:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
