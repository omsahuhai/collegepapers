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
 * POST /api/papers/publish
 * Publishes an uploaded question paper after verifying all publish prerequisites.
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

    // 3. Check if already published
    if (paper.is_published) {
      return NextResponse.json({ error: 'Paper is already published.' }, { status: 400 });
    }

    // 4. Validate database-level publish prerequisites
    // 4a. Storage path must not be in incoming/
    if (!paper.storage_path || paper.storage_path.startsWith('incoming/')) {
      return NextResponse.json(
        { error: 'Paper cannot be published: file is still in temporary incoming storage or unfinalized.' },
        { status: 400 }
      );
    }

    // 4b. Cryptographic checksum must be computed
    if (!paper.checksum_sha256) {
      return NextResponse.json(
        { error: 'Paper cannot be published: checksum_sha256 is missing.' },
        { status: 400 }
      );
    }

    // 4c. At least one paper_student_categories row must exist
    const { count: catCount, error: catErr } = await supabase
      .from('paper_student_categories')
      .select('*', { count: 'exact', head: true })
      .eq('paper_id', paperId);

    if (catErr || catCount === null || catCount === 0) {
      return NextResponse.json(
        { error: 'Paper cannot be published: at least one eligible student category must be assigned.' },
        { status: 400 }
      );
    }

    // 5. Flip is_published = true, published_at = now()
    const now = new Date().toISOString();
    const { data: publishedPaper, error: updateErr } = await supabase
      .from('papers')
      .update({
        is_published: true,
        published_at: now,
        updated_at: now,
      })
      .eq('id', paperId)
      .select()
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 400 });
    }

    // 6. Write append-only audit log
    await writeAuditLog({
      actorUserId: userId,
      institutionId: paper.conducting_institution_id,
      action: 'PAPER_PUBLISHED',
      entityId: paperId,
      beforeData: { is_published: false, published_at: paper.published_at },
      afterData: { is_published: true, published_at: now },
    });

    // 7. Idempotently enqueue background AI extraction (applies to all examination categories)
    const { data: aiJob, error: enqueueErr } = await supabase.rpc('enqueue_paper_processing_job', {
      p_paper_id: paperId,
      p_force: false,
    });
    if (enqueueErr) {
      console.error('Failed to enqueue AI processing job on publish:', enqueueErr.message);
    }

    return NextResponse.json({
      success: true,
      paper: publishedPaper,
      ai_job: aiJob ?? { enqueued: false, error: enqueueErr?.message || 'enqueue_failed' },
    });
  } catch (err) {
    console.error('Publish route exception:', err);
    return NextResponse.json({ error: 'Internal server error publishing paper.' }, { status: 500 });
  }
}
