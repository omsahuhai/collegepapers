import { NextResponse } from 'next/server';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { AI_READ_ROLES } from '../../../../lib/admin/ai-analytics-guards.js';
import { getAiPipelineDashboardForSession } from '../../../../lib/admin/ai-analytics-service.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/admin/ai
 * Returns AI job queue health, dead-letter review list, recent jobs, and (for super_admin)
 * global Gemini daily budget consumption.
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: AI_READ_ROLES,
    });
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const institutionId = searchParams.get('institution_id') || null;

    const result = await getAiPipelineDashboardForSession(auth, { institutionId });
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
    console.error('Unhandled error in GET /api/admin/ai:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
