import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAdminAuditLog } from '../../../../lib/admin/audit.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import {
  CURRICULUM_INSTITUTION_WRITE_ROLES,
  CURRICULUM_READ_ROLES,
  canWriteInstitutionCurriculum,
  evaluateAdoptionEditRisk,
} from '../../../../lib/admin/institution-guards.js';
import {
  getAdoptionDependencies,
  getCurriculumDataForSession,
} from '../../../../lib/admin/curriculum-service.js';
import { mapDatabaseError, UUID_REGEX } from '../../../../lib/admin-auth.js';
import { handleCatalogueDeleteRequest } from '@/lib/admin/catalogue-delete.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/admin/scheme-adoptions
 * Lists scheme adoptions scoped to caller's institution (all for super_admin).
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: CURRICULUM_READ_ROLES,
    });
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const requestedInstId = searchParams.get('institution_id') || null;
    if (requestedInstId && !UUID_REGEX.test(requestedInstId)) {
      return NextResponse.json(
        { error: "Query param 'institution_id' must be a valid UUID." },
        { status: 400 }
      );
    }

    const data = await getCurriculumDataForSession(auth, {
      institutionId: requestedInstId,
    });
    if (!data.allowed) {
      return NextResponse.json({ error: data.error }, { status: data.status || 403 });
    }

    return NextResponse.json({
      success: true,
      canWriteInstitutionOwned: data.canWriteInstitutionOwned,
      adoptions: data.adoptions,
    });
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/scheme-adoptions:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * POST /api/admin/scheme-adoptions
 * Adopts an existing global academic scheme into an offering for a batch range.
 * Restricted to super_admin or institution_admin for the offering's institution_id.
 */
export async function POST(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: CURRICULUM_INSTITUTION_WRITE_ROLES,
    });
    if (auth.error) return auth.error;
    const { userId } = auth;

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const {
      institution_course_offering_id,
      academic_scheme_id,
      batch_start,
      batch_end = null,
      is_current = false,
    } = body;

    if (!institution_course_offering_id || !UUID_REGEX.test(institution_course_offering_id)) {
      return NextResponse.json(
        { error: "Field 'institution_course_offering_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!academic_scheme_id || !UUID_REGEX.test(academic_scheme_id)) {
      return NextResponse.json(
        { error: "Field 'academic_scheme_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    const start = Number(batch_start);
    if (!Number.isInteger(start) || start < 1900 || start > 2200) {
      return NextResponse.json(
        { error: "Field 'batch_start' must be an integer between 1900 and 2200." },
        { status: 400 }
      );
    }

    let end = null;
    if (batch_end !== null && batch_end !== undefined && batch_end !== '') {
      end = Number(batch_end);
      if (!Number.isInteger(end) || end < start) {
        return NextResponse.json(
          { error: "Field 'batch_end' must be an integer greater than or equal to batch_start." },
          { status: 400 }
        );
      }
    }

    const { data: offering, error: offErr } = await supabase
      .from('institution_course_offerings')
      .select('id, institution_id, academic_program_id')
      .eq('id', institution_course_offering_id)
      .maybeSingle();

    if (offErr) {
      return NextResponse.json({ error: 'Failed to query offering.' }, { status: 500 });
    }

    if (!offering) {
      return NextResponse.json({ error: 'Offering not found.' }, { status: 404 });
    }

    if (!canWriteInstitutionCurriculum(auth, offering.institution_id)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
    }

    const { data: schemeRow, error: schErr } = await supabase
      .from('academic_schemes')
      .select('id, academic_program_id')
      .eq('id', academic_scheme_id)
      .maybeSingle();

    if (schErr) {
      return NextResponse.json({ error: 'Failed to verify academic scheme.' }, { status: 500 });
    }
    if (!schemeRow) {
      return NextResponse.json({ error: 'Selected academic scheme not found.' }, { status: 404 });
    }

    const insertPayload = {
      institution_course_offering_id,
      academic_scheme_id,
      batch_start: start,
      batch_end: end,
      is_current: Boolean(is_current),
    };

    const { data, error } = await supabase
      .from('offering_scheme_adoptions')
      .insert([insertPayload])
      .select('*')
      .single();

    if (error) {
      const mapped = mapDatabaseError(error);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAdminAuditLog({
      actorUserId: userId,
      institutionId: offering.institution_id,
      action: 'SCHEME_ADOPTION_CREATED',
      entityType: 'offering_scheme_adoptions',
      entityId: data.id,
      beforeData: null,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    console.error('Unhandled error in POST /api/admin/scheme-adoptions:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/scheme-adoptions
 * Updates an offering scheme adoption batch range or is_current flag.
 * Restricted to super_admin or institution_admin for the offering's institution_id.
 */
export async function PATCH(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: CURRICULUM_INSTITUTION_WRITE_ROLES,
    });
    if (auth.error) return auth.error;
    const { userId } = auth;

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const { id, confirm_risky_change = false, ...updates } = body;
    if (!id || !UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: "Field 'id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('offering_scheme_adoptions')
      .select('*, institution_course_offerings!inner(institution_id)')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query scheme adoption.' }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json({ error: 'Scheme adoption not found.' }, { status: 404 });
    }

    const offeringInstId = existing.institution_course_offerings?.institution_id;
    if (!canWriteInstitutionCurriculum(auth, offeringInstId)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
    }

    const dependencies = await getAdoptionDependencies(
      offeringInstId,
      existing.academic_scheme_id
    );
    const riskCheck = evaluateAdoptionEditRisk({
      existing,
      updates,
      dependencies,
      confirmRiskyChange: Boolean(confirm_risky_change),
    });

    if (!riskCheck.allowed) {
      return NextResponse.json(
        {
          error: riskCheck.error,
          requiresConfirmation: Boolean(riskCheck.requiresConfirmation),
          dependencies,
        },
        { status: riskCheck.status }
      );
    }

    const updatePayload = {};
    if (updates.batch_start !== undefined) {
      const start = Number(updates.batch_start);
      if (!Number.isInteger(start) || start < 1900 || start > 2200) {
        return NextResponse.json(
          { error: "Field 'batch_start' must be an integer between 1900 and 2200." },
          { status: 400 }
        );
      }
      updatePayload.batch_start = start;
    }

    if (updates.batch_end !== undefined) {
      if (updates.batch_end === null || updates.batch_end === '') {
        updatePayload.batch_end = null;
      } else {
        const end = Number(updates.batch_end);
        const start = updatePayload.batch_start || existing.batch_start;
        if (!Number.isInteger(end) || end < start) {
          return NextResponse.json(
            {
              error:
                "Field 'batch_end' must be an integer greater than or equal to batch_start.",
            },
            { status: 400 }
          );
        }
        updatePayload.batch_end = end;
      }
    }

    if (updates.is_current !== undefined) {
      updatePayload.is_current = Boolean(updates.is_current);
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: 'No valid update fields provided.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('offering_scheme_adoptions')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      const mapped = mapDatabaseError(error);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAdminAuditLog({
      actorUserId: userId,
      institutionId: offeringInstId,
      action: 'SCHEME_ADOPTION_UPDATED',
      entityType: 'offering_scheme_adoptions',
      entityId: id,
      beforeData: existing,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 200 });
  } catch (err) {
    console.error('Unhandled error in PATCH /api/admin/scheme-adoptions:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

export async function DELETE(request) {
  return handleCatalogueDeleteRequest(request, 'scheme_adoption');
}
