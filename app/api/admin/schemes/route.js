import { validateSchemeFields } from '../../../../lib/admin/academic-fields.mjs';
import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAdminAuditLog } from '../../../../lib/admin/audit.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { handleCatalogueDeleteRequest } from '@/lib/admin/catalogue-delete.js';
import {
  CURRICULUM_READ_ROLES,
  evaluateSchemeEditRisk,
} from '../../../../lib/admin/institution-guards.js';
import {
  getCurriculumDataForSession,
  getSchemeDependencies,
} from '../../../../lib/admin/curriculum-service.js';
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
 * GET /api/admin/schemes
 * Lists academic schemes with authority institution, semesters, and scheme_subjects.
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: CURRICULUM_READ_ROLES,
    });
    if (auth.error) return auth.error;

    const data = await getCurriculumDataForSession(auth);
    if (!data.allowed) {
      return NextResponse.json({ error: data.error }, { status: data.status || 403 });
    }

    return NextResponse.json({
      success: true,
      canWriteGlobal: data.canWriteGlobal,
      schemes: data.schemes,
      semesters: data.semesters,
      schemeSubjects: data.schemeSubjects,
      dependencies: {
        adoptionsByScheme: data.dependencies.adoptionsByScheme,
        semestersByScheme: data.dependencies.semestersByScheme,
        subjectsByScheme: data.dependencies.subjectsByScheme,
        publishedByScheme: data.dependencies.publishedByScheme,
        groupsByScheme: data.dependencies.groupsByScheme,
      },
    });
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/schemes:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * POST /api/admin/schemes
 * Creates an academic scheme authored by an authority institution. Restricted to super_admin.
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
      authority_institution_id,
      academic_program_id,
      effective_batch_start,
      effective_batch_end = null,
      description = null,
      metadata = {},
      is_active = true,
    } = body;

    if (!code || typeof code !== 'string' || !CODE_REGEX.test(code.trim().toLowerCase())) {
      return NextResponse.json(
        {
          error:
            "Field 'code' is required and must consist of lowercase letters, digits, underscores, or hyphens.",
        },
        { status: 400 }
      );
    }

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json(
        { error: "Field 'name' is required and cannot be empty." },
        { status: 400 }
      );
    }

    if (!authority_institution_id || !UUID_REGEX.test(authority_institution_id)) {
      return NextResponse.json(
        { error: "Field 'authority_institution_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!academic_program_id || !UUID_REGEX.test(academic_program_id)) {
      return NextResponse.json(
        { error: "Field 'academic_program_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    const batchStart = Number(effective_batch_start);
    if (!Number.isInteger(batchStart) || batchStart < 1900 || batchStart > 2200) {
      return NextResponse.json(
        { error: "Field 'effective_batch_start' must be an integer between 1900 and 2200." },
        { status: 400 }
      );
    }

    let batchEnd = null;
    if (effective_batch_end !== null && effective_batch_end !== undefined && effective_batch_end !== '') {
      batchEnd = Number(effective_batch_end);
      if (!Number.isInteger(batchEnd) || batchEnd < batchStart) {
        return NextResponse.json(
          {
            error:
              "Field 'effective_batch_end' must be an integer greater than or equal to effective_batch_start.",
          },
          { status: 400 }
        );
      }
    }

    const fields = validateSchemeFields(body);
    if (fields.error) return NextResponse.json({ error: fields.error }, { status: 400 });
    const insertPayload = {
      ...fields.data,
      code: code.trim().toLowerCase(),
      name: name.trim(),
      authority_institution_id,
      academic_program_id,
      effective_batch_start: batchStart,
      effective_batch_end: batchEnd,
      description: description ? String(description).trim() || null : null,
      metadata: typeof metadata === 'object' && metadata !== null ? metadata : {},
      is_active: Boolean(is_active),
    };

    const { data, error } = await supabase
      .from('academic_schemes')
      .insert([insertPayload])
      .select('*')
      .single();

    if (error) {
      const mapped = mapDatabaseError(error);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAdminAuditLog({
      actorUserId: userId,
      institutionId: authority_institution_id,
      action: 'SCHEME_CREATED',
      entityType: 'academic_schemes',
      entityId: data.id,
      beforeData: null,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    console.error('Unhandled error in POST /api/admin/schemes:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/schemes
 * Updates an academic scheme. Restricted to super_admin.
 * Blocks unsafe code/program/authority changes and requires confirmation on risky batch/status edits.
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
      .from('academic_schemes')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query academic scheme.' }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json({ error: 'Academic scheme not found.' }, { status: 404 });
    }

    const dependencies = await getSchemeDependencies(id);
    const riskCheck = evaluateSchemeEditRisk({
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

    const fields = validateSchemeFields(updates, existing);
    if (fields.error) return NextResponse.json({ error: fields.error }, { status: 400 });
    const updatePayload = { ...fields.data };
    if (updates.name !== undefined) {
      if (typeof updates.name !== 'string' || updates.name.trim().length === 0) {
        return NextResponse.json({ error: "Field 'name' cannot be empty." }, { status: 400 });
      }
      updatePayload.name = updates.name.trim();
    }
    if (updates.authority_institution_id !== undefined) {
      if (!UUID_REGEX.test(updates.authority_institution_id)) {
        return NextResponse.json(
          { error: "Field 'authority_institution_id' must be a valid UUID." },
          { status: 400 }
        );
      }
      updatePayload.authority_institution_id = updates.authority_institution_id;
    }
    if (updates.description !== undefined) {
      updatePayload.description = updates.description
        ? String(updates.description).trim() || null
        : null;
    }
    if (updates.effective_batch_start !== undefined) {
      const batchStart = Number(updates.effective_batch_start);
      if (!Number.isInteger(batchStart) || batchStart < 1900 || batchStart > 2200) {
        return NextResponse.json(
          { error: "Field 'effective_batch_start' must be an integer between 1900 and 2200." },
          { status: 400 }
        );
      }
      updatePayload.effective_batch_start = batchStart;
    }
    if (updates.effective_batch_end !== undefined) {
      if (updates.effective_batch_end === null || updates.effective_batch_end === '') {
        updatePayload.effective_batch_end = null;
      } else {
        const batchEnd = Number(updates.effective_batch_end);
        const batchStart = updatePayload.effective_batch_start || existing.effective_batch_start;
        if (!Number.isInteger(batchEnd) || batchEnd < batchStart) {
          return NextResponse.json(
            {
              error:
                "Field 'effective_batch_end' must be an integer greater than or equal to effective_batch_start.",
            },
            { status: 400 }
          );
        }
        updatePayload.effective_batch_end = batchEnd;
      }
    }
    if (updates.metadata !== undefined) {
      updatePayload.metadata =
        typeof updates.metadata === 'object' && updates.metadata !== null ? updates.metadata : {};
    }
    if (updates.is_active !== undefined) {
      updatePayload.is_active = Boolean(updates.is_active);
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: 'No valid update fields provided.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('academic_schemes')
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
      institutionId: data.authority_institution_id,
      action: 'SCHEME_UPDATED',
      entityType: 'academic_schemes',
      entityId: id,
      beforeData: existing,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 200 });
  } catch (err) {
    console.error('Unhandled error in PATCH /api/admin/schemes:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

export async function DELETE(request) {
  return handleCatalogueDeleteRequest(request, 'scheme');
}
