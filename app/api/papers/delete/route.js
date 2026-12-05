import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { PAPERS_STORAGE_BUCKET, writeAuditLog } from '../../../../lib/papers-storage.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { UUID_REGEX } from '../../../../lib/admin-auth.js';
import {
  canRoleManageInstitutionPaper,
  evaluatePaperDeletionSafety,
} from '../../../../lib/admin/paper-guards.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * Safely hard-deletes an UNPUBLISHED, UNPROCESSED paper (and its storage object).
 * Explicitly blocks deletion with 409 Conflict if the paper has entered/completed AI processing
 * (to prevent corrupting paper_comparison_groups / question_clusters / group_analytics)
 * or if the paper is currently published.
 */
async function handleDeletePaper(request) {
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

    const { paper_id, confirm } = body;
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
        'id, conducting_institution_id, original_filename, storage_bucket, storage_path, examination_session, examination_year, is_published, checksum_sha256'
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

    const [{ count: intelCount, error: intelErr }, { count: activeJobCount, error: jobErr }] =
      await Promise.all([
        supabase
          .from('paper_intelligence')
          .select('id', { count: 'exact', head: true })
          .eq('paper_id', paper_id),
        supabase
          .from('paper_processing_jobs')
          .select('id', { count: 'exact', head: true })
          .eq('paper_id', paper_id)
          .in('status', ['processing', 'completed']),
      ]);

    if (intelErr || jobErr) {
      return NextResponse.json(
        { error: 'Failed verifying AI processing dependencies before deletion.' },
        { status: 500 }
      );
    }

    const safety = evaluatePaperDeletionSafety({
      paper,
      hasIntelligence: (intelCount || 0) > 0,
      activeOrCompletedJobCount: activeJobCount || 0,
    });

    if (!safety.allowed) {
      return NextResponse.json(
        { error: safety.error, reason: safety.reason },
        { status: safety.status || 409 }
      );
    }

    // Remove storage file first (best-effort if already removed during failed finalize)
    if (paper.storage_path) {
      const { error: rmErr } = await supabase.storage
        .from(paper.storage_bucket || PAPERS_STORAGE_BUCKET)
        .remove([paper.storage_path]);
      if (rmErr) {
        console.warn('Paper storage remove warning during delete:', rmErr.message);
      }
    }

    // Delete DB row (ON DELETE CASCADE handles paper_student_categories, paper_institution_visibility, paper_processing_jobs)
    const { error: delErr } = await supabase.from('papers').delete().eq('id', paper_id);
    if (delErr) {
      return NextResponse.json({ error: `Failed deleting paper: ${delErr.message}` }, { status: 500 });
    }

    await writeAuditLog({
      actorUserId: userId,
      institutionId: paper.conducting_institution_id,
      action: 'PAPER_DELETED',
      entityId: paper_id,
      beforeData: {
        id: paper.id,
        conducting_institution_id: paper.conducting_institution_id,
        original_filename: paper.original_filename,
        storage_path: paper.storage_path,
        examination_session: paper.examination_session,
        examination_year: paper.examination_year,
        is_published: paper.is_published,
      },
      afterData: null,
    });

    return NextResponse.json({
      success: true,
      deleted_paper_id: paper_id,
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
