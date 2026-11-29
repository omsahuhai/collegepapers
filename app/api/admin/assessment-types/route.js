import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAuditLog } from '../../../../lib/papers-storage.js';
import {
  requireInstitutionAdmin,
  requireAnyAdmin,
  hasInstitutionAuthority,
  mapDatabaseError,
  UUID_REGEX,
} from '../../../../lib/admin-auth.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * POST /api/admin/assessment-types
 * Creates an institution-owned assessment type.
 * Scoped to super_admin or institution_admin for the target institution_id.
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
      examination_category_id,
      institution_id,
      code,
      name,
      display_order = 1,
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

    if (!examination_category_id || !UUID_REGEX.test(examination_category_id)) {
      return NextResponse.json(
        { error: "Field 'examination_category_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!code || typeof code !== 'string' || code.trim().length === 0) {
      return NextResponse.json(
        { error: "Field 'code' is required and cannot be empty." },
        { status: 400 }
      );
    }

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json(
        { error: "Field 'name' is required and cannot be empty." },
        { status: 400 }
      );
    }

    const order = Number(display_order);
    if (!Number.isInteger(order) || order < 1) {
      return NextResponse.json(
        { error: "Field 'display_order' must be a positive integer." },
        { status: 400 }
      );
    }

    const insertPayload = {
      examination_category_id,
      institution_id,
      code: code.trim(),
      name: name.trim(),
      display_order: order,
      is_active: Boolean(is_active),
    };

    const { data, error } = await supabase
      .from('assessment_types')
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
      action: 'ASSESSMENT_TYPE_CREATED',
      entityType: 'assessment_types',
      entityId: data.id,
      beforeData: null,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    console.error('Unhandled error in POST /api/admin/assessment-types:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/assessment-types
 * Updates an assessment type.
 * Scoped to super_admin or institution_admin for the assessment type's institution_id.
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
      .from('assessment_types')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query assessment type.' }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json({ error: 'Assessment type not found.' }, { status: 404 });
    }

    if (!hasInstitutionAuthority(roles, existing.institution_id)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
    }

    const updatePayload = {};
    if (updates.name !== undefined) {
      if (typeof updates.name !== 'string' || updates.name.trim().length === 0) {
        return NextResponse.json({ error: "Field 'name' cannot be empty." }, { status: 400 });
      }
      updatePayload.name = updates.name.trim();
    }

    if (updates.display_order !== undefined) {
      const order = Number(updates.display_order);
      if (!Number.isInteger(order) || order < 1) {
        return NextResponse.json(
          { error: "Field 'display_order' must be a positive integer." },
          { status: 400 }
        );
      }
      updatePayload.display_order = order;
    }

    if (updates.is_active !== undefined) {
      updatePayload.is_active = Boolean(updates.is_active);
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: 'No valid update fields provided.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('assessment_types')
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
      action: 'ASSESSMENT_TYPE_UPDATED',
      entityType: 'assessment_types',
      entityId: id,
      beforeData: existing,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 200 });
  } catch (err) {
    console.error('Unhandled error in PATCH /api/admin/assessment-types:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
