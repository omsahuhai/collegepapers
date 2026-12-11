import { NextResponse } from 'next/server';
import { getPublicSupabaseUrl } from '../../../../lib/supabase-public-config.js';
import { supabase } from '../../../../lib/supabase.js';
import { writeAdminAuditLog } from '../../../../lib/admin/audit.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { handleCatalogueDeleteRequest } from '@/lib/admin/catalogue-delete.js';
import {
  evaluateInstitutionEditRisk,
  INSTITUTION_TYPES,
} from '../../../../lib/admin/institution-guards.js';
import { validateInstitutionLogoUrlInput } from '../../../../lib/admin/institution-logo-guards.js';
import { removeManagedInstitutionLogoByUrl } from '../../../../lib/admin/institution-logo-storage.js';
import {
  getInstitutionDependencies,
  listInstitutionsForSession,
} from '../../../../lib/admin/institutions-service.js';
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
 * GET /api/admin/institutions
 * Lists institutions & relationships scoped to caller role:
 *   - super_admin: all institutions (filterable by ?type= and ?q=)
 *   - institution_admin: strictly their own institution & its relationships only
 *   - paper_editor / non-admin: 403 Forbidden
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: ['super_admin', 'institution_admin'],
    });
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const result = await listInstitutionsForSession(auth, {
      type: searchParams.get('type') || '',
      q: searchParams.get('q') || '',
    });

    if (!result.allowed) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 403 }
      );
    }

    return NextResponse.json({
      success: true,
      readOnly: result.readOnly,
      institutions: result.institutions,
      relationships: result.relationships,
      dependenciesById: result.dependenciesById,
    });
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/institutions:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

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

    if (!code || typeof code !== 'string' || !CODE_REGEX.test(code.trim())) {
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

    if (!institution_type || !INSTITUTION_TYPES.includes(institution_type)) {
      return NextResponse.json(
        { error: `Field 'institution_type' must be one of: ${INSTITUTION_TYPES.join(', ')}.` },
        { status: 400 }
      );
    }

    const normalizedState = typeof state === 'string' ? state.trim() : '';
    if (!normalizedState) {
      return NextResponse.json(
        { error: "Field 'state' cannot be empty." },
        { status: 400 }
      );
    }

    const normalizedCountry =
      typeof country_code === 'string' ? country_code.trim().toUpperCase() : '';
    if (!/^[A-Z]{2}$/.test(normalizedCountry)) {
      return NextResponse.json(
        { error: "Field 'country_code' must be a 2-letter ISO code (e.g. IN)." },
        { status: 400 }
      );
    }

    const logoUrlCheck = validateInstitutionLogoUrlInput(
      logo_url,
      getPublicSupabaseUrl() || ''
    );
    if (!logoUrlCheck.ok) {
      return NextResponse.json({ error: logoUrlCheck.error }, { status: 400 });
    }

    const insertPayload = {
      code: code.trim().toLowerCase(),
      name: name.trim(),
      institution_type,
      short_name: short_name ? String(short_name).trim() || null : null,
      logo_url: logoUrlCheck.value,
      website_url: website_url ? String(website_url).trim() || null : null,
      address: address ? String(address).trim() || null : null,
      district: district ? String(district).trim() || null : null,
      state: normalizedState,
      country_code: normalizedCountry,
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

    await writeAdminAuditLog({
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
 * Blocks unsafe code mutations and risky institution_type changes when published papers or dependencies exist.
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

    const { id, confirm_risky_change = false, ...updates } = body;
    if (!id || !UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: "Field 'id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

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

    if (updates.institution_type !== undefined && !INSTITUTION_TYPES.includes(updates.institution_type)) {
      return NextResponse.json(
        { error: `Field 'institution_type' must be one of: ${INSTITUTION_TYPES.join(', ')}.` },
        { status: 400 }
      );
    }

    const dependencies = await getInstitutionDependencies(id);
    const riskCheck = evaluateInstitutionEditRisk({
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
    if (updates.name !== undefined) {
      if (typeof updates.name !== 'string' || updates.name.trim().length === 0) {
        return NextResponse.json({ error: "Field 'name' cannot be empty." }, { status: 400 });
      }
      updatePayload.name = updates.name.trim();
    }
    if (updates.short_name !== undefined) {
      updatePayload.short_name = updates.short_name ? String(updates.short_name).trim() || null : null;
    }
    if (updates.institution_type !== undefined) {
      updatePayload.institution_type = updates.institution_type;
    }
    if (updates.logo_url !== undefined) {
      const logoUrlCheck = validateInstitutionLogoUrlInput(
        updates.logo_url,
        getPublicSupabaseUrl() || ''
      );
      if (!logoUrlCheck.ok) {
        return NextResponse.json({ error: logoUrlCheck.error }, { status: 400 });
      }
      updatePayload.logo_url = logoUrlCheck.value;
    }
    if (updates.website_url !== undefined) {
      updatePayload.website_url = updates.website_url ? String(updates.website_url).trim() || null : null;
    }
    if (updates.address !== undefined) {
      updatePayload.address = updates.address ? String(updates.address).trim() || null : null;
    }
    if (updates.district !== undefined) {
      updatePayload.district = updates.district ? String(updates.district).trim() || null : null;
    }
    if (updates.state !== undefined) {
      const nextState = typeof updates.state === 'string' ? updates.state.trim() : '';
      if (!nextState) {
        return NextResponse.json({ error: "Field 'state' cannot be empty." }, { status: 400 });
      }
      updatePayload.state = nextState;
    }
    if (updates.country_code !== undefined) {
      const nextCountry =
        typeof updates.country_code === 'string' ? updates.country_code.trim().toUpperCase() : '';
      if (!/^[A-Z]{2}$/.test(nextCountry)) {
        return NextResponse.json(
          { error: "Field 'country_code' must be a 2-letter ISO code." },
          { status: 400 }
        );
      }
      updatePayload.country_code = nextCountry;
    }
    if (updates.is_active !== undefined) {
      updatePayload.is_active = Boolean(updates.is_active);
    }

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

    if (existing.logo_url && existing.logo_url !== data.logo_url) {
      await removeManagedInstitutionLogoByUrl(existing.logo_url);
    }

    await writeAdminAuditLog({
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

export async function DELETE(request) {
  return handleCatalogueDeleteRequest(request, 'institution');
}
