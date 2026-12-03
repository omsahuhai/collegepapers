import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import {
  extractAdminUserId,
  verifyAdminRole,
  writeAuditLog,
} from '../../../../lib/papers-storage.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * POST /api/papers/unpublish
 * Unpublishes an active question paper.
 * Sets is_published=false, published_at=null. Does not delete file or row.
 * Restricted to super_admin or institution_admin/paper_editor for conducting_institution_id.
 */
export async function POST(request) {
  try {
    const userId = await extractAdminUserId(request);
    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication required. Provide a valid Bearer token.' },
        { status: 401 }
      );
    }

    // 1. Verify user holds any administrative role
    const { data: userRoles, error: rolesErr } = await supabase
      .from('admin_roles')
      .select('role, institution_id')
      .eq('user_id', userId)
      .eq('is_active', true);

    if (rolesErr || !userRoles || userRoles.length === 0) {
      return NextResponse.json(
        { error: 'Forbidden: No administrative privileges.' },
        { status: 403 }
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const paperId = body.paper_id;
    if (!paperId || !UUID_REGEX.test(paperId)) {
      return NextResponse.json(
        { error: "Field 'paper_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    // 2. Fetch paper record
    const { data: paper, error: fetchErr } = await supabase
      .from('papers')
      .select('*')
      .eq('id', paperId)
      .single();

    if (fetchErr || !paper) {
      return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
    }

    // 3. Verify admin permissions for this specific institution
    const isSuperAdmin = userRoles.some((r) => r.role === 'super_admin');
    const isInstitutionAuthorized = userRoles.some(
      (r) =>
        (r.role === 'institution_admin' || r.role === 'paper_editor') &&
        r.institution_id === paper.conducting_institution_id
    );

    if (!isSuperAdmin && !isInstitutionAuthorized) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
    }

    // 3. Check if already unpublished
    if (!paper.is_published) {
      return NextResponse.json({ error: 'Paper is already unpublished.' }, { status: 400 });
    }

    // 4. Flip is_published = false, published_at = null
    const now = new Date().toISOString();
    const { data: unpublishedPaper, error: updateErr } = await supabase
      .from('papers')
      .update({
        is_published: false,
        published_at: null,
        updated_at: now,
      })
      .eq('id', paperId)
      .select()
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 400 });
    }

    // 5. Write append-only audit log
    await writeAuditLog({
      actorUserId: userId,
      institutionId: paper.conducting_institution_id,
      action: 'PAPER_UNPUBLISHED',
      entityId: paperId,
      beforeData: { is_published: true, published_at: paper.published_at },
      afterData: { is_published: false, published_at: null },
    });

    // 6. Cancel any active pending/processing AI jobs (preserving completed intelligence)
    const { data: aiJobCancel, error: cancelErr } = await supabase.rpc('cancel_paper_processing_jobs', {
      p_paper_id: paperId,
      p_reason: 'Paper unpublished by admin',
    });
    if (cancelErr) {
      console.error('Failed to cancel AI processing jobs on unpublish:', cancelErr.message);
    }

    return NextResponse.json({
      success: true,
      paper: unpublishedPaper,
      ai_job_cancellation:
        aiJobCancel ?? { paper_id: paperId, cancelled_count: 0, error: cancelErr?.message || 'cancel_failed' },
    });
  } catch (err) {
    console.error('Unpublish route exception:', err);
    return NextResponse.json({ error: 'Internal server error unpublishing paper.' }, { status: 500 });
  }
}
