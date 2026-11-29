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

const VALID_INSTITUTION_TYPES = ['university', 'affiliated_college', 'autonomous_college'];

/**
 * POST /api/admin/institutions
 * Creates an academic institution. Restricted to super_admin.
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
      institution_type,
      short_name = null,
      logo_url = null,
      website_url = null,
      address = null,
      district = null,
      state = 'Chhattisgarh',
      country_code = 'IN',
      is_active = true,
    } = body;

    // Validate code
    if (!code || typeof code !== 'string' || !CODE_REGEX.test(code)) {
      return NextResponse.json(
        { error: "Field 'code' is required and must consist of lowercase letters, digits, underscores, or hyphens." },
        { status: 400 }
      );
    }

    // Validate name
    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json(
        { error: "Field 'name' is required and cannot be empty." },
        { status: 400 }
      );
    }

    // Validate institution_type
    if (!institution_type || !VALID_INSTITUTION_TYPES.includes(institution_type)) {
      return NextResponse.json(
        { error: `Field 'institution_type' must be one of: ${VALID_INSTITUTION_TYPES.join(', ')}.` },
        { status: 400 }
      );
    }

    const insertPayload = {
      code: code.trim().toLowerCase(),
      name: name.trim(),
      institution_type,
      short_name: short_name ? short_name.trim() : null,
      logo_url: logo_url ? logo_url.trim() : null,
      website_url: website_url ? website_url.trim() : null,
      address: address ? address.trim() : null,
      district: district ? district.trim() : null,
      state: state.trim(),
      country_code: country_code.trim().toUpperCase(),
      is_active: Boolean(is_active),
    };

    const { data, error } = await supabase
      .from('institutions')
      .insert([insertPayload])
      .select('*')
      .single();

    if (error) {
      const mapped = mapDatabaseError(error);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAuditLog({
      actorUserId: userId,
      institutionId: data.id,
      action: 'INSTITUTION_CREATED',
      entityType: 'institutions',
      entityId: data.id,
      beforeData: null,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    console.error('Unhandled error in POST /api/admin/institutions:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/institutions
 * Updates an academic institution. Restricted to super_admin.
 * Hard deletes are disallowed; use is_active=false to deactivate.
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

    // Fetch existing row
    const { data: existing, error: fetchErr } = await supabase
      .from('institutions')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query institution.' }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json({ error: 'Institution not found.' }, { status: 404 });
    }

    const updatePayload = {};
    if (updates.name !== undefined) {
      if (typeof updates.name !== 'string' || updates.name.trim().length === 0) {
        return NextResponse.json({ error: "Field 'name' cannot be empty." }, { status: 400 });
      }
      updatePayload.name = updates.name.trim();
    }
    if (updates.short_name !== undefined) {
      updatePayload.short_name = updates.short_name ? updates.short_name.trim() : null;
    }
    if (updates.institution_type !== undefined) {
      if (!VALID_INSTITUTION_TYPES.includes(updates.institution_type)) {
        return NextResponse.json(
          { error: `Field 'institution_type' must be one of: ${VALID_INSTITUTION_TYPES.join(', ')}.` },
          { status: 400 }
        );
      }
      updatePayload.institution_type = updates.institution_type;
    }
    if (updates.logo_url !== undefined) updatePayload.logo_url = updates.logo_url ? updates.logo_url.trim() : null;
    if (updates.website_url !== undefined) updatePayload.website_url = updates.website_url ? updates.website_url.trim() : null;
    if (updates.address !== undefined) updatePayload.address = updates.address ? updates.address.trim() : null;
    if (updates.district !== undefined) updatePayload.district = updates.district ? updates.district.trim() : null;
    if (updates.state !== undefined) updatePayload.state = updates.state.trim();
    if (updates.country_code !== undefined) updatePayload.country_code = updates.country_code.trim().toUpperCase();
    if (updates.is_active !== undefined) updatePayload.is_active = Boolean(updates.is_active);

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: 'No valid update fields provided.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('institutions')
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
      institutionId: id,
      action: 'INSTITUTION_UPDATED',
      entityType: 'institutions',
      entityId: id,
      beforeData: existing,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 200 });
  } catch (err) {
    console.error('Unhandled error in PATCH /api/admin/institutions:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
