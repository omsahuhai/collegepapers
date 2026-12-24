import { validCourseCategory } from '../../../../lib/admin/academic-fields.mjs';
import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAdminAuditLog } from '../../../../lib/admin/audit.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import {
  CURRICULUM_INSTITUTION_WRITE_ROLES,
  CURRICULUM_READ_ROLES,
  canWriteInstitutionCurriculum,
  evaluateLocalSubjectEditRisk,
} from '../../../../lib/admin/institution-guards.js';
import {
  getCurriculumDataForSession,
  getLocalSubjectDependencies,
} from '../../../../lib/admin/curriculum-service.js';
import { mapDatabaseError, UUID_REGEX } from '../../../../lib/admin-auth.js';
import { handleCatalogueDeleteRequest } from '@/lib/admin/catalogue-delete.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/admin/local-subjects
 * Lists offering_local_subjects strictly scoped to caller's institution (or all for super_admin).
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: CURRICULUM_READ_ROLES,
    });
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const requestedInstId = searchParams.get('institution_id') || null;
    if (requestedInstId && !UUID_REGEX.test(requestedInstId)) {
      return NextResponse.json(
        { error: "Query param 'institution_id' must be a valid UUID." },
        { status: 400 }
      );
    }

    const data = await getCurriculumDataForSession(auth, {
      institutionId: requestedInstId,
    });
    if (!data.allowed) {
      return NextResponse.json({ error: data.error }, { status: data.status || 403 });
    }

    return NextResponse.json({
      success: true,
      canWriteInstitutionOwned: data.canWriteInstitutionOwned,
      localSubjects: data.localSubjects,
    });
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/local-subjects:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * POST /api/admin/local-subjects
 * Creates an institution-owned local elective subject attached to an adopted semester.
 * Restricted to super_admin or institution_admin for the offering's institution_id.
 */
export async function POST(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: CURRICULUM_INSTITUTION_WRITE_ROLES,
    });
    if (auth.error) return auth.error;
    const { userId } = auth;

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const {
      institution_course_offering_id,
      semester_id,
      subject_code,
      subject_name,
      subject_type = 'local_elective',
      course_category = null,
      credits = 4,
      is_active = true,
    } = body;

    if (!institution_course_offering_id || !UUID_REGEX.test(institution_course_offering_id)) {
      return NextResponse.json(
        { error: "Field 'institution_course_offering_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!semester_id || !UUID_REGEX.test(semester_id)) {
      return NextResponse.json(
        { error: "Field 'semester_id' is required and must be a valid UUID." },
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

    const { data: offering, error: offErr } = await supabase
      .from('institution_course_offerings')
      .select('id, institution_id')
      .eq('id', institution_course_offering_id)
      .maybeSingle();

    if (offErr) {
      return NextResponse.json({ error: 'Failed to query offering.' }, { status: 500 });
    }
    if (!offering) {
      return NextResponse.json({ error: 'Offering not found.' }, { status: 404 });
    }

    if (!canWriteInstitutionCurriculum(auth, offering.institution_id)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
    }

    // Verify semester belongs to an adopted scheme of this offering
    const { data: semRow, error: semErr } = await supabase
      .from('semesters')
      .select('id, academic_scheme_id')
      .eq('id', semester_id)
      .maybeSingle();

    if (semErr) {
      return NextResponse.json({ error: 'Failed to verify semester.' }, { status: 500 });
    }
    if (!semRow) {
      return NextResponse.json({ error: 'Semester not found.' }, { status: 404 });
    }

    const { count: adoptionMatchCount, error: adErr } = await supabase
      .from('offering_scheme_adoptions')
      .select('id', { count: 'exact', head: true })
      .eq('institution_course_offering_id', institution_course_offering_id)
      .eq('academic_scheme_id', semRow.academic_scheme_id);

    if (adErr) {
      return NextResponse.json({ error: 'Failed verifying offering adoption.' }, { status: 500 });
    }
    if (!adoptionMatchCount) {
      return NextResponse.json(
        {
          error:
            'The selected semester belongs to an academic scheme that has not been adopted by this course offering yet.',
        },
        { status: 400 }
      );
    }

    let normalizedCredits = null;
    if (credits !== null && credits !== undefined && credits !== '') {
      normalizedCredits = Number(credits);
      if (Number.isNaN(normalizedCredits) || normalizedCredits < 0) {
        return NextResponse.json(
          { error: "Field 'credits' must be a non-negative number." },
          { status: 400 }
        );
      }
    }

    if (!validCourseCategory(course_category)) {
      return NextResponse.json({ error: 'Unknown course category.' }, { status: 400 });
    }
    const insertPayload = {
      course_category,
      institution_course_offering_id,
      semester_id,
      subject_code: subject_code.trim(),
      subject_name: subject_name.trim(),
      subject_type: subject_type ? String(subject_type).trim() : 'local_elective',
      credits: normalizedCredits,
      is_active: Boolean(is_active),
    };

    const { data, error } = await supabase
      .from('offering_local_subjects')
      .insert([insertPayload])
      .select('*')
      .single();

    if (error) {
      const mapped = mapDatabaseError(error);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAdminAuditLog({
      actorUserId: userId,
      institutionId: offering.institution_id,
      action: 'LOCAL_SUBJECT_CREATED',
      entityType: 'offering_local_subjects',
      entityId: data.id,
      beforeData: null,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    console.error('Unhandled error in POST /api/admin/local-subjects:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/local-subjects
 * Updates a local elective subject. Restricted to super_admin or offering's institution_admin.
 */
export async function PATCH(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: CURRICULUM_INSTITUTION_WRITE_ROLES,
    });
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
      .from('offering_local_subjects')
      .select('*, institution_course_offerings!inner(institution_id)')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query local subject.' }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json({ error: 'Local subject not found.' }, { status: 404 });
    }

    const offeringInstId = existing.institution_course_offerings?.institution_id;
    if (!canWriteInstitutionCurriculum(auth, offeringInstId)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
    }

    const dependencies = await getLocalSubjectDependencies(id);
    const riskCheck = evaluateLocalSubjectEditRisk({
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
        ? String(updates.subject_type).trim()
        : 'local_elective';
    }
    if (updates.course_category !== undefined) {
      if (!validCourseCategory(updates.course_category)) {
        return NextResponse.json({ error: 'Unknown course category.' }, { status: 400 });
      }
      updatePayload.course_category = updates.course_category;
    }
    if (updates.credits !== undefined) {
      if (updates.credits === null || updates.credits === '') {
        updatePayload.credits = null;
      } else {
        const c = Number(updates.credits);
        if (Number.isNaN(c) || c < 0) {
          return NextResponse.json(
            { error: "Field 'credits' must be a non-negative number." },
            { status: 400 }
          );
        }
        updatePayload.credits = c;
      }
    }
    if (updates.is_active !== undefined) {
      updatePayload.is_active = Boolean(updates.is_active);
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: 'No valid update fields provided.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('offering_local_subjects')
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
      institutionId: offeringInstId,
      action: 'LOCAL_SUBJECT_UPDATED',
      entityType: 'offering_local_subjects',
      entityId: id,
      beforeData: existing,
      afterData: data,
    });

    return NextResponse.json({ success: true, data }, { status: 200 });
  } catch (err) {
    console.error('Unhandled error in PATCH /api/admin/local-subjects:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

export async function DELETE(request) {
  return handleCatalogueDeleteRequest(request, 'local_subject');
}
