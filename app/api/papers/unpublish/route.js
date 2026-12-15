import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAuditLog } from '../../../../lib/papers-storage.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { revalidatePublicCatalogue } from '../../../../lib/cache/public-cache.js';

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
    const auth = await requireApiAdminSession(request);
    if (auth.error) return auth.error;
    const { userId, roles: userRoles } = auth;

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

    await revalidatePublicCatalogue();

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

    // 7. If paper already has AI intelligence, force comparison group recompute so clusters exclude this unpublished paper
    let groupRecompute = { enqueued: false, comparison_group_id: null };
    const { count: intelCount } = await supabase
      .from('paper_intelligence')
      .select('id', { count: 'exact', head: true })
      .eq('paper_id', paperId);

    if ((intelCount || 0) > 0) {
      const { data: groupId } = await supabase.rpc('resolve_paper_comparison_group', {
        p_conducting_institution_id: paper.conducting_institution_id,
        p_examination_category_id: paper.examination_category_id,
        p_academic_program_id: paper.academic_program_id,
        p_academic_scheme_id: paper.academic_scheme_id,
        p_semester_id: paper.semester_id,
        p_scheme_subject_id: paper.scheme_subject_id || null,
        p_offering_local_subject_id: paper.offering_local_subject_id || null,
        p_assessment_type_id: paper.assessment_type_id || null,
      });

      if (groupId) {
        const { data: enqueueRes, error: enqErr } = await supabase.rpc('enqueue_group_analysis_job', {
          p_comparison_group_id: groupId,
          p_force: true,
        });
        groupRecompute = {
          enqueued: Boolean(!enqErr && enqueueRes?.enqueued),
          comparison_group_id: groupId,
          enqueue_result: enqueueRes || null,
          error: enqErr?.message || null,
        };
      }
    }

    return NextResponse.json({
      success: true,
      paper: unpublishedPaper,
      ai_job_cancellation:
        aiJobCancel ?? { paper_id: paperId, cancelled_count: 0, error: cancelErr?.message || 'cancel_failed' },
      group_recompute: groupRecompute,
    });
  } catch (err) {
    console.error('Unpublish route exception:', err);
    return NextResponse.json({ error: 'Internal server error unpublishing paper.' }, { status: 500 });
  }
}
