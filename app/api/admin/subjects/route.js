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

/**
 * POST /api/admin/subjects
 * Creates a scheme subject under an academic scheme and semester.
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
      subject_code,
      subject_name,
      subject_type = 'theory',
      credits = 4,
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

    // Ensure semester exists for this scheme
    let semesterId;
    const { data: existingSem, error: semFetchErr } = await supabase
      .from('semesters')
      .select('id')
      .eq('academic_scheme_id', academic_scheme_id)
      .eq('semester_number', semNum)
      .maybeSingle();

    if (semFetchErr) {
      return NextResponse.json({ error: 'Failed to query semesters.' }, { status: 500 });
    }

    if (existingSem) {
      semesterId = existingSem.id;
    } else {
      const { data: newSem, error: semInsertErr } = await supabase
        .from('semesters')
        .insert({
          academic_scheme_id,
          semester_number: semNum,
          name: `Semester ${semNum}`,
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

    // Insert scheme subject
    const insertPayload = {
      academic_scheme_id,
      semester_id: semesterId,
      subject_code: subject_code.trim(),
      subject_name: subject_name.trim(),
      subject_type: subject_type ? subject_type.trim() : 'theory',
      credits: credits !== null && credits !== undefined ? Number(credits) : null,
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

    await writeAuditLog({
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
 * Updates a scheme subject (e.g. deactivate or rename).
 * Restricted to super_admin.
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

    const updatePayload = {};
    if (updates.subject_name !== undefined) {
      if (typeof updates.subject_name !== 'string' || updates.subject_name.trim().length === 0) {
        return NextResponse.json({ error: "Field 'subject_name' cannot be empty." }, { status: 400 });
      }
      updatePayload.subject_name = updates.subject_name.trim();
    }
    if (updates.credits !== undefined) {
      updatePayload.credits = updates.credits !== null ? Number(updates.credits) : null;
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

    await writeAuditLog({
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
