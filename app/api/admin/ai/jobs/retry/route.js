import { NextResponse } from 'next/server';
import { requireApiAdminSession } from '../../../../../../lib/admin/session.js';
import { AI_RETRY_ROLES } from '../../../../../../lib/admin/ai-analytics-guards.js';
import { retryAiProcessingJobForSession } from '../../../../../../lib/admin/ai-analytics-service.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * POST /api/admin/ai/jobs/retry
 * Manually re-enqueues a dead_letter or failed paper_extraction / group_analysis job.
 * Strictly restricted to super_admin; preserves failed job history and reuses Phase 7 enqueue RPCs.
 */
export async function POST(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: AI_RETRY_ROLES,
    });
    if (auth.error) return auth.error;

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const result = await retryAiProcessingJobForSession(
      auth,
      body?.job_id,
      auth.userId
    );

    if (!result.allowed) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 403 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        source_job_id: result.sourceJobId,
        new_job_id: result.newJobId,
        enqueue: result.enqueueResult,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error('Unhandled error in POST /api/admin/ai/jobs/retry:', err);
    return NextResponse.json({ error: 'Internal server error retrying AI job.' }, { status: 500 });
  }
}
