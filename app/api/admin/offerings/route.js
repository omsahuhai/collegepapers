import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAuditLog } from '../../../../lib/papers-storage.js';
import {
  requireInstitutionAdmin,
  requireAnyAdmin,
  hasInstitutionAuthority,
  mapDatabaseError,
  UUID_REGEX,
  CODE_REGEX,
} from '../../../../lib/admin-auth.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * POST /api/admin/offerings
 * Creates a teaching course offering at an institution.
 * Restricted to super_admin or institution_admin for the target institution_id.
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
      institution_id,
      academic_program_id,
      awarding_institution_id,
      examination_authority_id,
      code,
      display_name = null,
      is_active = true,
    } = body;

    if (!institution_id || !UUID_REGEX.test(institution_id)) {
      return NextResponse.json(
        { error: "Field 'institution_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    // Check authorization scoped to target institution_id
    if (!hasInstitutionAuthority(roles, institution_id)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
    }

    if (!academic_program_id || !UUID_REGEX.test(academic_program_id)) {
      return NextResponse.json(
        { error: "Field 'academic_program_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!awarding_institution_id || !UUID_REGEX.test(awarding_institution_id)) {
      return NextResponse.json(
        { error: "Field 'awarding_institution_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!examination_authority_id || !UUID_REGEX.test(examination_authority_id)) {
      return NextResponse.json(
        { error: "Field 'examination_authority_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!code || typeof code !== 'string' || !CODE_REGEX.test(code)) {
      return NextResponse.json(
        { error: "Field 'code' is required and must consist of lowercase letters, digits, underscores, or hyphens." },
        { status: 400 }
      );
    }

    const insertPayload = {
      institution_id,
      academic_program_id,
      awarding_institution_id,
      examination_authority_id,
      code: code.trim().toLowerCase(),
      display_name: display_name ? display_name.trim() : null,
      is_active: Boolean(is_active),
    };

    const { data, error } = await supabase
      .from('institution_course_offerings')
      .insert([insertPayload])
      .select('*')
      .single();

    if (error) {
      const mapped = mapDatabaseError(error);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAuditLog({
      actorUserId: userId,
      institutionId: institution_id,
      action: 'OFFERING_CREATED',
      entityType: 'institution_course_offerings',
      entityId: data.id,
      beforeData: null,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    console.error('Unhandled error in POST /api/admin/offerings:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/offerings
 * Updates a course offering.
 * Restricted to super_admin or institution_admin for the offering's institution_id.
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

    const { data: existing, error: fetchErr } = await supabase
      .from('institution_course_offerings')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query offering.' }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json({ error: 'Offering not found.' }, { status: 404 });
    }

    // Role check for existing offering's institution_id
    if (!hasInstitutionAuthority(roles, existing.institution_id)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
    }

    const updatePayload = {};
    if (updates.display_name !== undefined) {
      updatePayload.display_name = updates.display_name ? updates.display_name.trim() : null;
    }
    if (updates.awarding_institution_id !== undefined) {
      if (!UUID_REGEX.test(updates.awarding_institution_id)) {
        return NextResponse.json(
          { error: "Field 'awarding_institution_id' must be a valid UUID." },
          { status: 400 }
        );
      }
      updatePayload.awarding_institution_id = updates.awarding_institution_id;
    }
    if (updates.examination_authority_id !== undefined) {
      if (!UUID_REGEX.test(updates.examination_authority_id)) {
        return NextResponse.json(
          { error: "Field 'examination_authority_id' must be a valid UUID." },
          { status: 400 }
        );
      }
      updatePayload.examination_authority_id = updates.examination_authority_id;
    }
    if (updates.is_active !== undefined) {
      updatePayload.is_active = Boolean(updates.is_active);
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: 'No valid update fields provided.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('institution_course_offerings')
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
      institutionId: existing.institution_id,
      action: 'OFFERING_UPDATED',
      entityType: 'institution_course_offerings',
      entityId: id,
      beforeData: existing,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 200 });
  } catch (err) {
    console.error('Unhandled error in PATCH /api/admin/offerings:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
