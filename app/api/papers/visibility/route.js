import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAuditLog } from '../../../../lib/papers-storage.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { canRoleManageInstitutionPaper } from '../../../../lib/admin/paper-guards.js';
import { revalidatePublicCatalogue } from '../../../../lib/cache/public-cache.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_DECISIONS = new Set(['include', 'exclude']);

/**
 * POST /api/papers/visibility
 * Sets a manual visibility override ('include' or 'exclude') for an institution.
 * Thin API wrapper around public.paper_institution_visibility;
 * enforcement of D1a (blocking cross-institution overrides on internal exams)
 * is maintained by the database trigger trg_d1a_paper_visibility_guard.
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

    const { paper_id, institution_id, decision, reason } = body;

    if (!paper_id || !UUID_REGEX.test(paper_id)) {
      return NextResponse.json(
        { error: "Field 'paper_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!institution_id || !UUID_REGEX.test(institution_id)) {
      return NextResponse.json(
        { error: "Field 'institution_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!decision || !ALLOWED_DECISIONS.has(decision)) {
      return NextResponse.json(
        { error: "Field 'decision' is required and must be either 'include' or 'exclude'." },
        { status: 400 }
      );
    }

    // 2. Fetch paper record
    const { data: paper, error: fetchErr } = await supabase
      .from('papers')
      .select('id, conducting_institution_id')
      .eq('id', paper_id)
      .single();

    if (fetchErr || !paper) {
      return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
    }

    // 3. Authorize admin: scoped to conducting institution or super_admin
    if (!canRoleManageInstitutionPaper(userRoles, paper.conducting_institution_id)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
    }

    // 4. Upsert override record
    // Note: trg_d1a_paper_visibility_guard will trigger and raise an exception
    // if an 'internal_exams' paper is being overridden for another institution.
    const now = new Date().toISOString();
    const { data: visRow, error: visErr } = await supabase
      .from('paper_institution_visibility')
      .upsert(
        {
          paper_id,
          institution_id,
          source: 'manual',
          decision,
          reason: typeof reason === 'string' && reason.trim() ? reason.trim() : null,
          created_by: userId,
          updated_at: now,
        },
        { onConflict: 'paper_id,institution_id,source' }
      )
      .select()
      .single();

    if (visErr) {
      return NextResponse.json({ error: visErr.message }, { status: 400 });
    }

    await revalidatePublicCatalogue();

    // 5. Write audit log
    await writeAuditLog({
      actorUserId: userId,
      institutionId: paper.conducting_institution_id,
      action: 'PAPER_VISIBILITY_OVERRIDE_SET',
      entityId: paper_id,
      afterData: {
        target_institution_id: institution_id,
        source: 'manual',
        decision,
        reason: reason || null,
      },
    });

    return NextResponse.json({
      success: true,
      visibility: visRow,
    });
  } catch (err) {
    console.error('Visibility route exception:', err);
    return NextResponse.json({ error: 'Internal server error setting visibility override.' }, { status: 500 });
  }
}

/**
 * DELETE /api/papers/visibility
 * Removes a manual visibility override for (paper_id, institution_id).
 */
export async function DELETE(request) {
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

    const { paper_id, institution_id } = body;

    if (!paper_id || !UUID_REGEX.test(paper_id)) {
      return NextResponse.json(
        { error: "Field 'paper_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!institution_id || !UUID_REGEX.test(institution_id)) {
      return NextResponse.json(
        { error: "Field 'institution_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    const { data: paper, error: fetchErr } = await supabase
      .from('papers')
      .select('id, conducting_institution_id')
      .eq('id', paper_id)
      .single();

    if (fetchErr || !paper) {
      return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
    }

    if (!canRoleManageInstitutionPaper(userRoles, paper.conducting_institution_id)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
    }

    const { data: existingOverride } = await supabase
      .from('paper_institution_visibility')
      .select('paper_id, institution_id, source, decision, reason')
      .eq('paper_id', paper_id)
      .eq('institution_id', institution_id)
      .eq('source', 'manual')
      .maybeSingle();

    if (!existingOverride) {
      return NextResponse.json({ error: 'Manual visibility override not found.' }, { status: 404 });
    }

    const { error: delErr } = await supabase
      .from('paper_institution_visibility')
      .delete()
      .eq('paper_id', paper_id)
      .eq('institution_id', institution_id)
      .eq('source', 'manual');

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 400 });
    }

    await revalidatePublicCatalogue();

    await writeAuditLog({
      actorUserId: userId,
      institutionId: paper.conducting_institution_id,
      action: 'PAPER_VISIBILITY_OVERRIDE_REMOVED',
      entityId: paper_id,
      beforeData: existingOverride,
      afterData: null,
    });

    return NextResponse.json({
      success: true,
      removed: existingOverride,
    });
  } catch (err) {
    console.error('Delete visibility route exception:', err);
    return NextResponse.json({ error: 'Internal server error removing visibility override.' }, { status: 500 });
  }
}
