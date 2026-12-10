import { NextResponse } from 'next/server';
import { requireApiAdminSession } from '../../../../../../lib/admin/session.js';
import { AI_READ_ROLES } from '../../../../../../lib/admin/ai-analytics-guards.js';
import { getPaperIntelligenceDetailForSession } from '../../../../../../lib/admin/ai-analytics-service.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/admin/papers/[id]/intelligence
 * Returns per-paper AI intelligence, question hierarchy tree, processing history,
 * and resolved comparison group, strictly scoped to conducting_institution_id.
 */
export async function GET(request, { params }) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: AI_READ_ROLES,
    });
    if (auth.error) return auth.error;

    const result = await getPaperIntelligenceDetailForSession(auth, (await params)?.id);
    if (!result.allowed) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 403 }
      );
    }
    if (!result.found) {
      return NextResponse.json(
        { error: result.error || 'Paper not found.' },
        { status: result.status || 404 }
      );
    }

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/papers/[id]/intelligence:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
