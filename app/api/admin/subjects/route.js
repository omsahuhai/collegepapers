import { validCourseCategory, PERIOD_KINDS, periodLabel } from '../../../../lib/admin/academic-fields.mjs';
import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAdminAuditLog } from '../../../../lib/admin/audit.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { handleCatalogueDeleteRequest } from '@/lib/admin/catalogue-delete.js';
import {
  CURRICULUM_READ_ROLES,
  evaluateSchemeSubjectEditRisk,
} from '../../../../lib/admin/institution-guards.js';
import {
  getCurriculumDataForSession,
  getSchemeSubjectDependencies,
} from '../../../../lib/admin/curriculum-service.js';
import {
  requireSuperAdmin,
  mapDatabaseError,
  UUID_REGEX,
} from '../../../../lib/admin-auth.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/admin/subjects
 * Lists global scheme_subjects and semesters. Read-only for institution_admin and paper_editor.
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
      schemeSubjects: data.schemeSubjects,
      semesters: data.semesters,
      dependencies: {
        publishedBySchemeSubject: data.dependencies.publishedBySchemeSubject,
        groupsBySchemeSubject: data.dependencies.groupsBySchemeSubject,
      },
    });
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/subjects:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * POST /api/admin/subjects
 * Creates a scheme subject under an academic scheme and semester (creating the semester row if absent).
 * Restricted to super_admin.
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
      academic_scheme_id,
      semester_number,
      period_kind,
      subject_code,
      subject_name,
      subject_type = 'theory',
      course_category = null,
      credits = 4,
      syllabus_unit_count = null,
      is_active = true,
    } = body;

    if (!academic_scheme_id || !UUID_REGEX.test(academic_scheme_id)) {
      return NextResponse.json(
        { error: "Field 'academic_scheme_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!subject_code || typeof subject_code !== 'string' || subject_code.trim().length === 0) {
      return NextResponse.json(
        { error: "Field 'subject_code' is required and cannot be empty." },
        { status: 400 }
      );
    }

    if (!subject_name || typeof subject_name !== 'string' || subject_name.trim().length === 0) {
      return NextResponse.json(
        { error: "Field 'subject_name' is required and cannot be empty." },
        { status: 400 }
      );
    }

    const semNum = Number(semester_number);
    if (!Number.isInteger(semNum) || semNum < 1) {
      return NextResponse.json(
        { error: "Field 'semester_number' must be a positive integer." },
        { status: 400 }
      );
    }

    let unitCount = null;
    if (syllabus_unit_count !== null && syllabus_unit_count !== undefined && syllabus_unit_count !== '') {
      unitCount = Number(syllabus_unit_count);
      if (!Number.isInteger(unitCount) || unitCount < 0) {
        return NextResponse.json(
          { error: "Field 'syllabus_unit_count' must be a non-negative integer." },
          { status: 400 }
        );
      }
    }

    if (period_kind !== undefined && !PERIOD_KINDS.includes(period_kind)) {
      return NextResponse.json({ error: 'Choose a valid academic period type.' }, { status: 400 });
    }
    if (!validCourseCategory(course_category)) {
      return NextResponse.json({ error: 'Unknown course category.' }, { status: 400 });
    }
    let semesterId;
    const { data: existingSem, error: semFetchErr } = await supabase
      .from('semesters')
      .select('id, period_kind')
      .eq('academic_scheme_id', academic_scheme_id)
      .eq('semester_number', semNum)
      .maybeSingle();

    if (semFetchErr) {
      return NextResponse.json({ error: 'Failed to query semesters.' }, { status: 500 });
    }

    if (existingSem) {
      if (period_kind && existingSem.period_kind !== period_kind) {
        return NextResponse.json({ error: 'The selected academic period type does not match.' }, { status: 400 });
      }
      semesterId = existingSem.id;
    } else {
      const { data: newSem, error: semInsertErr } = await supabase
        .from('semesters')
        .insert({
          academic_scheme_id,
          semester_number: semNum,
          period_kind: period_kind || 'semester',
          name: periodLabel(period_kind, semNum),
          display_order: semNum,
        })
        .select('id')
        .single();

      if (semInsertErr) {
        const mapped = mapDatabaseError(semInsertErr);
        return NextResponse.json({ error: mapped.error }, { status: mapped.status });
      }
      semesterId = newSem.id;
    }

    const insertPayload = {
      course_category,
      academic_scheme_id,
      semester_id: semesterId,
      subject_code: subject_code.trim(),
      subject_name: subject_name.trim(),
      subject_type: subject_type ? String(subject_type).trim() : 'theory',
      credits:
        credits !== null && credits !== undefined && credits !== '' ? Number(credits) : null,
      syllabus_unit_count: unitCount,
      is_active: Boolean(is_active),
    };

    const { data, error } = await supabase
      .from('scheme_subjects')
      .insert([insertPayload])
      .select('*')
      .single();

    if (error) {
      const mapped = mapDatabaseError(error);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAdminAuditLog({
      actorUserId: userId,
      institutionId: null,
      action: 'SUBJECT_CREATED',
      entityType: 'scheme_subjects',
      entityId: data.id,
      beforeData: null,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    console.error('Unhandled error in POST /api/admin/subjects:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/subjects
 * Updates a scheme subject. Restricted to super_admin.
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
      .from('scheme_subjects')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query subject.' }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json({ error: 'Subject not found.' }, { status: 404 });
    }

    const dependencies = await getSchemeSubjectDependencies(id);
    const riskCheck = evaluateSchemeSubjectEditRisk({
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
    if (updates.subject_code !== undefined) {
      if (typeof updates.subject_code !== 'string' || updates.subject_code.trim().length === 0) {
        return NextResponse.json(
          { error: "Field 'subject_code' cannot be empty." },
          { status: 400 }
        );
      }
      updatePayload.subject_code = updates.subject_code.trim();
    }
    if (updates.subject_name !== undefined) {
      if (typeof updates.subject_name !== 'string' || updates.subject_name.trim().length === 0) {
        return NextResponse.json(
          { error: "Field 'subject_name' cannot be empty." },
          { status: 400 }
        );
      }
      updatePayload.subject_name = updates.subject_name.trim();
    }
    if (updates.subject_type !== undefined) {
      updatePayload.subject_type = updates.subject_type
        ? String(updates.subject_type).trim() || null
        : null;
    }
    if (updates.course_category !== undefined) {
      if (!validCourseCategory(updates.course_category)) {
        return NextResponse.json({ error: 'Unknown course category.' }, { status: 400 });
      }
      updatePayload.course_category = updates.course_category;
    }
    if (updates.credits !== undefined) {
      updatePayload.credits =
        updates.credits !== null && updates.credits !== '' ? Number(updates.credits) : null;
    }
    if (updates.syllabus_unit_count !== undefined) {
      if (updates.syllabus_unit_count === null || updates.syllabus_unit_count === '') {
        updatePayload.syllabus_unit_count = null;
      } else {
        const unitCount = Number(updates.syllabus_unit_count);
        if (!Number.isInteger(unitCount) || unitCount < 0) {
          return NextResponse.json(
            { error: "Field 'syllabus_unit_count' must be a non-negative integer." },
            { status: 400 }
          );
        }
        updatePayload.syllabus_unit_count = unitCount;
      }
    }
    if (updates.is_active !== undefined) {
      updatePayload.is_active = Boolean(updates.is_active);
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: 'No valid update fields provided.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('scheme_subjects')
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
      institutionId: null,
      action: 'SUBJECT_UPDATED',
      entityType: 'scheme_subjects',
      entityId: id,
      beforeData: existing,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 200 });
  } catch (err) {
    console.error('Unhandled error in PATCH /api/admin/subjects:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

export async function DELETE(request) {
  return handleCatalogueDeleteRequest(request, 'scheme_subject');
}
