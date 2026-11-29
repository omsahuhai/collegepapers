import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAuditLog } from '../../../../lib/papers-storage.js';
import {
  requireSuperAdmin,
  mapDatabaseError,
  UUID_REGEX,
} from '../../../../lib/admin-auth.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const VALID_RELATIONSHIP_TYPES = [
  'affiliated_to',
  'constituent_of',
  'partner_of',
  'autonomous_successor_of',
];

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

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

    // Validate parent_institution_id
    if (!parent_institution_id || !UUID_REGEX.test(parent_institution_id)) {
      return NextResponse.json(
        { error: "Field 'parent_institution_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    // Validate child_institution_id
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

    // Validate relationship_type
    if (!relationship_type || !VALID_RELATIONSHIP_TYPES.includes(relationship_type)) {
      return NextResponse.json(
        {
          error: `Field 'relationship_type' is required and must be one of: ${VALID_RELATIONSHIP_TYPES.join(', ')}.`,
        },
        { status: 400 }
      );
    }

    // Validate valid_from
    if (!valid_from || !DATE_REGEX.test(valid_from)) {
      return NextResponse.json(
        { error: "Field 'valid_from' is required and must be in YYYY-MM-DD format." },
        { status: 400 }
      );
    }

    // Validate valid_until
    if (valid_until !== null && valid_until !== undefined) {
      if (!DATE_REGEX.test(valid_until)) {
        return NextResponse.json(
          { error: "Field 'valid_until' must be in YYYY-MM-DD format if provided." },
          { status: 400 }
        );
      }
      if (valid_until <= valid_from) {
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
      valid_until: valid_until || null,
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

    await writeAuditLog({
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

    // Fetch existing relationship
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

    if (updates.relationship_type !== undefined) {
      if (!VALID_RELATIONSHIP_TYPES.includes(updates.relationship_type)) {
        return NextResponse.json(
          {
            error: `Field 'relationship_type' must be one of: ${VALID_RELATIONSHIP_TYPES.join(', ')}.`,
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
      if (updates.valid_until !== null) {
        if (!DATE_REGEX.test(updates.valid_until)) {
          return NextResponse.json(
            { error: "Field 'valid_until' must be in YYYY-MM-DD format if provided." },
            { status: 400 }
          );
        }
      }
      updatePayload.valid_until = updates.valid_until;
    }

    // Validate valid_until > valid_from after updates
    const effectiveFrom = updatePayload.valid_from || existing.valid_from;
    const effectiveUntil = updatePayload.valid_until !== undefined ? updatePayload.valid_until : existing.valid_until;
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

    await writeAuditLog({
      actorUserId: userId,
      institutionId: existing.parent_institution_id,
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
