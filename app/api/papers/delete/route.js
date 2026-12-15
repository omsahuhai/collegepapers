import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { PAPERS_STORAGE_BUCKET, writeAuditLog } from '../../../../lib/papers-storage.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { UUID_REGEX } from '../../../../lib/admin-auth.js';
import {
  canRoleManageInstitutionPaper,
  evaluatePaperDeletionSafety,
  parsePaperDeleteRequest,
} from '../../../../lib/admin/paper-guards.js';
import { revalidatePublicCatalogue } from '../../../../lib/cache/public-cache.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

async function resolveAndEnqueueGroupRecompute(paper) {
  if (!paper) return { enqueued: false, comparison_group_id: null };

  const { data: groupId, error: resolveErr } = await supabase.rpc(
    'resolve_paper_comparison_group',
    {
      p_conducting_institution_id: paper.conducting_institution_id,
      p_examination_category_id: paper.examination_category_id,
      p_academic_program_id: paper.academic_program_id,
      p_academic_scheme_id: paper.academic_scheme_id,
      p_semester_id: paper.semester_id,
      p_scheme_subject_id: paper.scheme_subject_id || null,
      p_offering_local_subject_id: paper.offering_local_subject_id || null,
      p_assessment_type_id: paper.assessment_type_id || null,
    }
  );

  if (resolveErr || !groupId) {
    return { enqueued: false, comparison_group_id: null, error: resolveErr?.message || null };
  }

  const { data: enqueueRes, error: enqErr } = await supabase.rpc(
    'enqueue_group_analysis_job',
    {
      p_comparison_group_id: groupId,
      p_force: true,
    }
  );

  if (enqErr) {
    return { enqueued: false, comparison_group_id: groupId, error: enqErr.message };
  }

  return {
    enqueued: Boolean(enqueueRes?.enqueued),
    comparison_group_id: groupId,
    enqueue_result: enqueueRes,
  };
}

/**
 * Safely hard-deletes a paper (draft, published, or AI-processed):
 * (a) records comparison_group_id,
 * (b) deletes paper_questions + paper_intelligence + paper_processing_jobs rows for it,
 * (c) removes PDF from Storage,
 * (d) deletes papers row,
 * (e) forces comparison group analytics recompute via enqueue_group_analysis_job(..., true).
 */
async function handleDeletePaper(request) {
  try {
    const auth = await requireApiAdminSession(request);
    if (auth.error) return auth.error;
    const { userId, roles: userRoles } = auth;

    const parsed = await parsePaperDeleteRequest(request);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: parsed.status || 400 });
    }

    const { paper_id, confirm, confirm_name } = parsed;
    if (!paper_id || !UUID_REGEX.test(paper_id)) {
      return NextResponse.json(
        { error: "Field 'paper_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (confirm !== true) {
      return NextResponse.json(
        { error: 'Explicit confirmation (confirm: true) is required to permanently delete a paper.' },
        { status: 400 }
      );
    }

    const { data: paper, error: fetchErr } = await supabase
      .from('papers')
      .select(
        'id, title, conducting_institution_id, examination_category_id, assessment_type_id, academic_program_id, academic_scheme_id, semester_id, scheme_subject_id, offering_local_subject_id, original_filename, storage_bucket, storage_path, examination_session, examination_year, is_published, checksum_sha256'
      )
      .eq('id', paper_id)
      .maybeSingle();

    if (fetchErr || !paper) {
      return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
    }

    if (!canRoleManageInstitutionPaper(userRoles, paper.conducting_institution_id)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
    }

    const [{ count: intelCount, error: intelErr }] = await Promise.all([
      supabase
        .from('paper_intelligence')
        .select('id', { count: 'exact', head: true })
        .eq('paper_id', paper_id),
    ]);
    if (intelErr) {
      return NextResponse.json({ error: 'Failed checking paper intelligence.' }, { status: 500 });
    }

    const hasIntelligence = (intelCount || 0) > 0;
    const requireTypedName = paper.is_published || hasIntelligence || confirm_name !== undefined;

    const safety = evaluatePaperDeletionSafety({
      paper,
      confirmName: requireTypedName ? confirm_name ?? '' : undefined,
    });

    if (!safety.allowed) {
      return NextResponse.json(
        {
          error: safety.error,
          reason: safety.reason,
          expected_name: safety.expectedName || null,
        },
        { status: safety.status || 400 }
      );
    }

    // (a) Resolve comparison_group_id BEFORE deleting the paper if it had AI processing or was published
    let comparisonGroupId = null;
    if (hasIntelligence || paper.is_published) {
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
      comparisonGroupId = groupId || null;
    }

    // (b) Delete paper_questions + paper_intelligence + paper_processing_jobs explicitly
    const { data: intelRows = [] } = await supabase
      .from('paper_intelligence')
      .select('id')
      .eq('paper_id', paper_id);
    const intelIds = (intelRows || []).map((r) => r.id);
    if (intelIds.length > 0) {
      await supabase.from('paper_questions').delete().in('paper_intelligence_id', intelIds);
      await supabase.from('paper_intelligence').delete().in('id', intelIds);
    }
    await supabase.from('paper_processing_jobs').delete().eq('paper_id', paper_id);

    // (c) Remove storage file
    if (paper.storage_path) {
      const { error: rmErr } = await supabase.storage
        .from(paper.storage_bucket || PAPERS_STORAGE_BUCKET)
        .remove([paper.storage_path]);
      if (rmErr) {
        console.warn('Paper storage remove warning during delete:', rmErr.message);
      }
    }

    // (d) Delete papers row (cascade cleans paper_student_categories, paper_institution_visibility)
    const { error: delErr } = await supabase.from('papers').delete().eq('id', paper_id);
    if (delErr) {
      return NextResponse.json({ error: `Failed deleting paper: ${delErr.message}` }, { status: 500 });
    }

    await revalidatePublicCatalogue();

    // (e) Force recompute of comparison_group analytics if applicable
    let groupRecompute = { enqueued: false, comparison_group_id: comparisonGroupId };
    if (comparisonGroupId) {
      const { data: enqueueRes, error: enqErr } = await supabase.rpc('enqueue_group_analysis_job', {
        p_comparison_group_id: comparisonGroupId,
        p_force: true,
      });
      groupRecompute = {
        enqueued: Boolean(!enqErr && enqueueRes?.enqueued),
        comparison_group_id: comparisonGroupId,
        enqueue_result: enqueueRes || null,
        error: enqErr?.message || null,
      };
    } else if (hasIntelligence || paper.is_published) {
      groupRecompute = await resolveAndEnqueueGroupRecompute(paper);
    }

    await writeAuditLog({
      actorUserId: userId,
      institutionId: paper.conducting_institution_id,
      action: 'PAPER_DELETED',
      entityId: paper_id,
      beforeData: paper,
      afterData: null,
    });

    return NextResponse.json({
      success: true,
      deleted_paper_id: paper_id,
      group_recompute: groupRecompute,
    });
  } catch (err) {
    console.error('Delete paper route exception:', err);
    return NextResponse.json({ error: 'Internal server error deleting paper.' }, { status: 500 });
  }
}

export async function POST(request) {
  return handleDeletePaper(request);
}

export async function DELETE(request) {
  return handleDeletePaper(request);
}
