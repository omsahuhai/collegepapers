import { PERIOD_KINDS, periodLabel } from '../../../../lib/admin/academic-fields.mjs';
import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAdminAuditLog } from '../../../../lib/admin/audit.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { CURRICULUM_READ_ROLES } from '../../../../lib/admin/institution-guards.js';
import { handleCatalogueDeleteRequest } from '@/lib/admin/catalogue-delete.js';
import {
  requireSuperAdmin,
  mapDatabaseError,
  UUID_REGEX,
} from '../../../../lib/admin-auth.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/admin/semesters
 * Lists semesters (optional ?academic_scheme_id=). Read-only for all admin roles.
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: CURRICULUM_READ_ROLES,
    });
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const schemeId = searchParams.get('academic_scheme_id');

    let query = supabase
      .from('semesters')
      .select('id, academic_scheme_id, semester_number, name, display_order, period_kind, period_key, created_at')
      .order('semester_number', { ascending: true });

    if (schemeId) {
      if (!UUID_REGEX.test(schemeId)) {
        return NextResponse.json(
          { error: "Query param 'academic_scheme_id' must be a valid UUID." },
          { status: 400 }
        );
      }
      query = query.eq('academic_scheme_id', schemeId);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: 'Failed to load semesters.' }, { status: 500 });
    }

    return NextResponse.json({ success: true, semesters: data || [] });
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/semesters:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * POST /api/admin/semesters
 * Creates a semester inside an academic scheme. Restricted to super_admin.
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

    const { academic_scheme_id, semester_number, name, display_order, period_kind = 'semester' } = body;
    if (!PERIOD_KINDS.includes(period_kind)) {
      return NextResponse.json({ error: 'Choose a valid academic period type.' }, { status: 400 });
    }

    if (!academic_scheme_id || !UUID_REGEX.test(academic_scheme_id)) {
      return NextResponse.json(
        { error: "Field 'academic_scheme_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    const semNum = Number(semester_number);
    if (!Number.isInteger(semNum) || semNum < 1 || semNum > 30) {
      return NextResponse.json(
        { error: "Field 'semester_number' must be an integer between 1 and 30." },
        { status: 400 }
      );
    }

    const orderNum =
      display_order !== undefined && display_order !== null ? Number(display_order) : semNum;
    if (!Number.isInteger(orderNum) || orderNum < 1) {
      return NextResponse.json(
        { error: "Field 'display_order' must be a positive integer." },
        { status: 400 }
      );
    }

    const label =
      typeof name === 'string' && name.trim().length > 0 ? name.trim() : periodLabel(period_kind, semNum);

    const { data, error } = await supabase
      .from('semesters')
      .insert([
        {
          academic_scheme_id,
          semester_number: semNum,
          period_kind,
          name: label,
          display_order: orderNum,
        },
      ])
      .select('*')
      .single();

    if (error) {
      const mapped = mapDatabaseError(error);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAdminAuditLog({
      actorUserId: userId,
      institutionId: null,
      action: 'SEMESTER_CREATED',
      entityType: 'semesters',
      entityId: data.id,
      beforeData: null,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    console.error('Unhandled error in POST /api/admin/semesters:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/semesters
 * Renames a semester display label inside a scheme. Restricted to super_admin.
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

    const { id, name } = body;
    if (!id || !UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: "Field 'id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json({ error: "Field 'name' cannot be empty." }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('semesters')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query semester.' }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json({ error: 'Semester not found.' }, { status: 404 });
    }

    const { data, error } = await supabase
      .from('semesters')
      .update({ name: name.trim() })
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      const mapped = mapDatabaseError(error);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAdminAuditLog({
      actorUserId: userId,
      institutionId: null,
      action: 'SEMESTER_UPDATED',
      entityType: 'semesters',
      entityId: id,
      beforeData: existing,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 200 });
  } catch (err) {
    console.error('Unhandled error in PATCH /api/admin/semesters:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

export async function DELETE(request) {
  return handleCatalogueDeleteRequest(request, 'semester');
}
