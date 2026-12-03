import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAdminAuditLog } from '../../../../lib/admin/audit.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { RELATIONSHIP_TYPES } from '../../../../lib/admin/institution-guards.js';
import { listInstitutionsForSession } from '../../../../lib/admin/institutions-service.js';
import {
  requireSuperAdmin,
  mapDatabaseError,
  UUID_REGEX,
} from '../../../../lib/admin-auth.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * GET /api/admin/relationships
 * Lists institutional relationships scoped to caller role:
 *   - super_admin: all relationships
 *   - institution_admin: only relationships involving their assigned institution
 *   - paper_editor / non-admin: 403 Forbidden
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: ['super_admin', 'institution_admin'],
    });
    if (auth.error) return auth.error;

    const result = await listInstitutionsForSession(auth);
    if (!result.allowed) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 403 }
      );
    }

    return NextResponse.json({
      success: true,
      readOnly: result.readOnly,
      relationships: result.relationships,
    });
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/relationships:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * POST /api/admin/relationships
 * Creates an institutional relationship. Restricted to super_admin.
 */
export async function POST(request) {
  try {
    const auth = await requireSuperAdmin(request);
    if (auth.error) return auth.error;
    const { userId } = auth;

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const {
      parent_institution_id,
      child_institution_id,
      relationship_type,
      valid_from,
      valid_until = null,
    } = body;

    if (!parent_institution_id || !UUID_REGEX.test(parent_institution_id)) {
      return NextResponse.json(
        { error: "Field 'parent_institution_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!child_institution_id || !UUID_REGEX.test(child_institution_id)) {
      return NextResponse.json(
        { error: "Field 'child_institution_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (parent_institution_id === child_institution_id) {
      return NextResponse.json(
        { error: 'Parent and child institutions must be different.' },
        { status: 400 }
      );
    }

    if (!relationship_type || !RELATIONSHIP_TYPES.includes(relationship_type)) {
      return NextResponse.json(
        {
          error: `Field 'relationship_type' is required and must be one of: ${RELATIONSHIP_TYPES.join(', ')}.`,
        },
        { status: 400 }
      );
    }

    if (!valid_from || !DATE_REGEX.test(valid_from)) {
      return NextResponse.json(
        { error: "Field 'valid_from' is required and must be in YYYY-MM-DD format." },
        { status: 400 }
      );
    }

    const normalizedUntil = valid_until ? String(valid_until).trim() : null;
    if (normalizedUntil !== null) {
      if (!DATE_REGEX.test(normalizedUntil)) {
        return NextResponse.json(
          { error: "Field 'valid_until' must be in YYYY-MM-DD format if provided." },
          { status: 400 }
        );
      }
      if (normalizedUntil <= valid_from) {
        return NextResponse.json(
          { error: "Field 'valid_until' must be strictly after 'valid_from'." },
          { status: 400 }
        );
      }
    }

    const insertPayload = {
      parent_institution_id,
      child_institution_id,
      relationship_type,
      valid_from,
      valid_until: normalizedUntil,
    };

    const { data, error } = await supabase
      .from('institution_relationships')
      .insert(insertPayload)
      .select('*')
      .single();

    if (error) {
      const mapped = mapDatabaseError(error);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAdminAuditLog({
      actorUserId: userId,
      institutionId: parent_institution_id,
      action: 'INSTITUTION_RELATIONSHIP_CREATED',
      entityType: 'institution_relationships',
      entityId: data.id,
      beforeData: null,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    console.error('Unhandled error in POST /api/admin/relationships:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/relationships
 * Updates an institutional relationship. Restricted to super_admin.
 */
export async function PATCH(request) {
  try {
    const auth = await requireSuperAdmin(request);
    if (auth.error) return auth.error;
    const { userId } = auth;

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
      .from('institution_relationships')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query relationship.' }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json({ error: 'Institution relationship not found.' }, { status: 404 });
    }

    const updatePayload = {};

    if (updates.parent_institution_id !== undefined) {
      if (!UUID_REGEX.test(updates.parent_institution_id)) {
        return NextResponse.json(
          { error: "Field 'parent_institution_id' must be a valid UUID." },
          { status: 400 }
        );
      }
      updatePayload.parent_institution_id = updates.parent_institution_id;
    }

    if (updates.child_institution_id !== undefined) {
      if (!UUID_REGEX.test(updates.child_institution_id)) {
        return NextResponse.json(
          { error: "Field 'child_institution_id' must be a valid UUID." },
          { status: 400 }
        );
      }
      updatePayload.child_institution_id = updates.child_institution_id;
    }

    const effectiveParent = updatePayload.parent_institution_id || existing.parent_institution_id;
    const effectiveChild = updatePayload.child_institution_id || existing.child_institution_id;
    if (effectiveParent === effectiveChild) {
      return NextResponse.json(
        { error: 'Parent and child institutions must be different.' },
        { status: 400 }
      );
    }

    if (updates.relationship_type !== undefined) {
      if (!RELATIONSHIP_TYPES.includes(updates.relationship_type)) {
        return NextResponse.json(
          {
            error: `Field 'relationship_type' must be one of: ${RELATIONSHIP_TYPES.join(', ')}.`,
          },
          { status: 400 }
        );
      }
      updatePayload.relationship_type = updates.relationship_type;
    }

    if (updates.valid_from !== undefined) {
      if (!DATE_REGEX.test(updates.valid_from)) {
        return NextResponse.json(
          { error: "Field 'valid_from' must be in YYYY-MM-DD format." },
          { status: 400 }
        );
      }
      updatePayload.valid_from = updates.valid_from;
    }

    if (updates.valid_until !== undefined) {
      if (updates.valid_until !== null && updates.valid_until !== '') {
        if (!DATE_REGEX.test(updates.valid_until)) {
          return NextResponse.json(
            { error: "Field 'valid_until' must be in YYYY-MM-DD format if provided." },
            { status: 400 }
          );
        }
        updatePayload.valid_until = updates.valid_until;
      } else {
        updatePayload.valid_until = null;
      }
    }

    const effectiveFrom = updatePayload.valid_from || existing.valid_from;
    const effectiveUntil =
      updatePayload.valid_until !== undefined ? updatePayload.valid_until : existing.valid_until;
    if (effectiveUntil !== null && effectiveUntil <= effectiveFrom) {
      return NextResponse.json(
        { error: "Field 'valid_until' must be strictly after 'valid_from'." },
        { status: 400 }
      );
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: 'No valid update fields provided.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('institution_relationships')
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
      institutionId: data.parent_institution_id,
      action: 'INSTITUTION_RELATIONSHIP_UPDATED',
      entityType: 'institution_relationships',
      entityId: id,
      beforeData: existing,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 200 });
  } catch (err) {
    console.error('Unhandled error in PATCH /api/admin/relationships:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/relationships
 * Removes an institutional relationship record. Restricted to super_admin.
 */
export async function DELETE(request) {
  try {
    const auth = await requireSuperAdmin(request);
    if (auth.error) return auth.error;
    const { userId } = auth;

    const { searchParams } = new URL(request.url);
    let id = searchParams.get('id');

    if (!id) {
      try {
        const body = await request.json();
        id = body?.id;
      } catch {
        // ignore if no body
      }
    }

    if (!id || !UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: "Field 'id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('institution_relationships')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query relationship.' }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json({ error: 'Institution relationship not found.' }, { status: 404 });
    }

    const { error: delErr } = await supabase
      .from('institution_relationships')
      .delete()
      .eq('id', id);

    if (delErr) {
      const mapped = mapDatabaseError(delErr);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAdminAuditLog({
      actorUserId: userId,
      institutionId: existing.parent_institution_id,
      action: 'INSTITUTION_RELATIONSHIP_REMOVED',
      entityType: 'institution_relationships',
      entityId: id,
      beforeData: existing,
      afterData: null,
    });

    return NextResponse.json({ success: true, removedId: id }, { status: 200 });
  } catch (err) {
    console.error('Unhandled error in DELETE /api/admin/relationships:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
