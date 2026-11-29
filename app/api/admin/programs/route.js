import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAuditLog } from '../../../../lib/papers-storage.js';
import {
  requireSuperAdmin,
  mapDatabaseError,
  UUID_REGEX,
  CODE_REGEX,
} from '../../../../lib/admin-auth.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * POST /api/admin/programs
 * Creates an academic program. Restricted to super_admin.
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
      code,
      name,
      award_name = null,
      degree_level = null,
      description = null,
      is_active = true,
    } = body;

    if (!code || typeof code !== 'string' || !CODE_REGEX.test(code)) {
      return NextResponse.json(
        { error: "Field 'code' is required and must consist of lowercase letters, digits, underscores, or hyphens." },
        { status: 400 }
      );
    }

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json(
        { error: "Field 'name' is required and cannot be empty." },
        { status: 400 }
      );
    }

    const insertPayload = {
      code: code.trim().toLowerCase(),
      name: name.trim(),
      award_name: award_name ? award_name.trim() : null,
      degree_level: degree_level ? degree_level.trim() : null,
      description: description ? description.trim() : null,
      is_active: Boolean(is_active),
    };

    const { data, error } = await supabase
      .from('academic_programs')
      .insert([insertPayload])
      .select('*')
      .single();

    if (error) {
      const mapped = mapDatabaseError(error);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAuditLog({
      actorUserId: userId,
      institutionId: null,
      action: 'PROGRAM_CREATED',
      entityType: 'academic_programs',
      entityId: data.id,
      beforeData: null,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    console.error('Unhandled error in POST /api/admin/programs:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/programs
 * Updates an academic program. Restricted to super_admin.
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
      .from('academic_programs')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query academic program.' }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json({ error: 'Academic program not found.' }, { status: 404 });
    }

    const updatePayload = {};
    if (updates.name !== undefined) {
      if (typeof updates.name !== 'string' || updates.name.trim().length === 0) {
        return NextResponse.json({ error: "Field 'name' cannot be empty." }, { status: 400 });
      }
      updatePayload.name = updates.name.trim();
    }
    if (updates.award_name !== undefined) updatePayload.award_name = updates.award_name ? updates.award_name.trim() : null;
    if (updates.degree_level !== undefined) updatePayload.degree_level = updates.degree_level ? updates.degree_level.trim() : null;
    if (updates.description !== undefined) updatePayload.description = updates.description ? updates.description.trim() : null;
    if (updates.is_active !== undefined) updatePayload.is_active = Boolean(updates.is_active);

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: 'No valid update fields provided.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('academic_programs')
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
      institutionId: null,
      action: 'PROGRAM_UPDATED',
      entityType: 'academic_programs',
      entityId: id,
      beforeData: existing,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 200 });
  } catch (err) {
    console.error('Unhandled error in PATCH /api/admin/programs:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
