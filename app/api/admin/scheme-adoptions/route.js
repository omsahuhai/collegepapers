import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAuditLog } from '../../../../lib/papers-storage.js';
import {
  requireAnyAdmin,
  hasInstitutionAuthority,
  mapDatabaseError,
  UUID_REGEX,
} from '../../../../lib/admin-auth.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * POST /api/admin/scheme-adoptions
 * Creates an academic scheme adoption for an offering.
 * Scoped to super_admin or institution_admin for the offering's institution_id.
 */
export async function POST(request) {
  try {
    const auth = await requireAnyAdmin(request);
    if (auth.error) return auth.error;
    const { userId, roles } = auth;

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
    if (batch_end !== null && batch_end !== undefined) {
      end = Number(batch_end);
      if (!Number.isInteger(end) || end < start) {
        return NextResponse.json(
          { error: "Field 'batch_end' must be an integer greater than or equal to batch_start." },
          { status: 400 }
        );
      }
    }

    // Fetch offering to verify existence and check authority over its institution
    const { data: offering, error: offErr } = await supabase
      .from('institution_course_offerings')
      .select('id, institution_id')
      .eq('id', institution_course_offering_id)
      .maybeSingle();

    if (offErr) {
      return NextResponse.json({ error: 'Failed to query offering.' }, { status: 500 });
    }

    if (!offering) {
      return NextResponse.json({ error: 'Offering not found.' }, { status: 404 });
    }

    if (!hasInstitutionAuthority(roles, offering.institution_id)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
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

    await writeAuditLog({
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
 * Updates an offering scheme adoption.
 * Scoped to super_admin or institution_admin for the offering's institution_id.
 */
export async function PATCH(request) {
  try {
    const auth = await requireAnyAdmin(request);
    if (auth.error) return auth.error;
    const { userId, roles } = auth;

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const { id, ...updates } = body;
    if (!id || !UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: "Field 'id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    // Fetch existing adoption with offering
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
    if (!hasInstitutionAuthority(roles, offeringInstId)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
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
      if (updates.batch_end === null) {
        updatePayload.batch_end = null;
      } else {
        const end = Number(updates.batch_end);
        const start = updatePayload.batch_start || existing.batch_start;
        if (!Number.isInteger(end) || end < start) {
          return NextResponse.json(
            { error: "Field 'batch_end' must be an integer greater than or equal to batch_start." },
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

    await writeAuditLog({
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
