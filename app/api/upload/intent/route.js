import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { supabase } from '../../../../lib/supabase.js';
import { verifyAdminRole, writeAuditLog, PAPERS_STORAGE_BUCKET } from '../../../../lib/papers-storage.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function extractAdminUserId(request) {
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (!error && user?.id) {
      return user.id;
    }
  }

  const customHeader = request.headers.get('x-admin-user-id');
  if (customHeader && UUID_REGEX.test(customHeader)) {
    return customHeader;
  }

  return null;
}

export async function POST(request) {
  try {
    const userId = await extractAdminUserId(request);
    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication required. Provide a valid Bearer token or admin user header.' },
        { status: 401 }
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    // 1. Validate required fields
    const requiredUuids = [
      'conducting_institution_id',
      'examination_category_id',
      'academic_program_id',
      'academic_scheme_id',
      'semester_id',
    ];

    for (const field of requiredUuids) {
      if (!body[field] || !UUID_REGEX.test(body[field])) {
        return NextResponse.json(
          { error: `Field '${field}' is required and must be a valid UUID.` },
          { status: 400 }
        );
      }
    }

    if (!body.examination_session || typeof body.examination_session !== 'string') {
      return NextResponse.json(
        { error: "Field 'examination_session' is required." },
        { status: 400 }
      );
    }

    const examYear = Number(body.examination_year);
    if (!Number.isInteger(examYear) || examYear < 1900 || examYear > 2200) {
      return NextResponse.json(
        { error: "Field 'examination_year' must be an integer between 1900 and 2200." },
        { status: 400 }
      );
    }

    if (!body.original_filename || !body.original_filename.toLowerCase().endsWith('.pdf')) {
      return NextResponse.json(
        { error: "Field 'original_filename' is required and must end with '.pdf'." },
        { status: 400 }
      );
    }

    // XOR constraint on subjects
    const hasSchemeSubj = Boolean(body.scheme_subject_id);
    const hasLocalSubj = Boolean(body.offering_local_subject_id);
    if ((hasSchemeSubj && hasLocalSubj) || (!hasSchemeSubj && !hasLocalSubj)) {
      return NextResponse.json(
        { error: 'Exactly one of scheme_subject_id or offering_local_subject_id must be provided.' },
        { status: 400 }
      );
    }

    if (hasSchemeSubj && !UUID_REGEX.test(body.scheme_subject_id)) {
      return NextResponse.json({ error: 'scheme_subject_id must be a valid UUID.' }, { status: 400 });
    }
    if (hasLocalSubj && !UUID_REGEX.test(body.offering_local_subject_id)) {
      return NextResponse.json({ error: 'offering_local_subject_id must be a valid UUID.' }, { status: 400 });
    }

    // 2. Validate admin role for the conducting institution
    const authCheck = await verifyAdminRole({
      userId,
      institutionId: body.conducting_institution_id,
    });
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: `Forbidden: ${authCheck.reason || 'Insufficient administrative privileges.'}` },
        { status: 403 }
      );
    }

    // 3. Validate entity existence and relationship constraints
    const { data: category, error: catErr } = await supabase
      .from('examination_categories')
      .select('id, category_code')
      .eq('id', body.examination_category_id)
      .single();

    if (catErr || !category) {
      return NextResponse.json({ error: 'examination_category_id not found.' }, { status: 400 });
    }

    // Student categories check
    const studentCategories = Array.isArray(body.student_categories) && body.student_categories.length > 0
      ? body.student_categories.map((c) => String(c).toLowerCase())
      : ['regular'];

    for (const sc of studentCategories) {
      if (sc !== 'regular' && sc !== 'private') {
        return NextResponse.json(
          { error: `Invalid student category '${sc}'. Allowed values are 'regular' and 'private'.` },
          { status: 400 }
        );
      }
    }

    // Invariant check: internal_exams cannot be private
    if (category.category_code === 'internal_exams' && studentCategories.includes('private')) {
      return NextResponse.json(
        { error: 'Category Invariant Violation: Internal examination papers cannot have Private student eligibility.' },
        { status: 400 }
      );
    }

    if (body.assessment_type_id) {
      if (!UUID_REGEX.test(body.assessment_type_id)) {
        return NextResponse.json({ error: 'assessment_type_id must be a valid UUID.' }, { status: 400 });
      }
      const { data: assess, error: assessErr } = await supabase
        .from('assessment_types')
        .select('id, institution_id, examination_category_id')
        .eq('id', body.assessment_type_id)
        .single();

      if (assessErr || !assess) {
        return NextResponse.json({ error: 'assessment_type_id not found.' }, { status: 400 });
      }
      if (assess.institution_id !== body.conducting_institution_id) {
        return NextResponse.json(
          { error: 'assessment_type does not belong to the conducting institution.' },
          { status: 400 }
        );
      }
    }

    // 4. Generate temporary storage path under incoming/{upload_uuid}.pdf
    const uploadUuid = crypto.randomUUID();
    const temporaryPath = `incoming/${uploadUuid}.pdf`;

    // 5. Create draft papers row (is_published = false)
    const { data: paper, error: insertError } = await supabase
      .from('papers')
      .insert([
        {
          conducting_institution_id: body.conducting_institution_id,
          examination_category_id: body.examination_category_id,
          assessment_type_id: body.assessment_type_id || null,
          academic_program_id: body.academic_program_id,
          academic_scheme_id: body.academic_scheme_id,
          semester_id: body.semester_id,
          scheme_subject_id: body.scheme_subject_id || null,
          offering_local_subject_id: body.offering_local_subject_id || null,
          examination_session: body.examination_session,
          examination_year: examYear,
          title: body.title || null,
          storage_bucket: PAPERS_STORAGE_BUCKET,
          storage_path: temporaryPath,
          original_filename: body.original_filename,
          mime_type: 'application/pdf',
          is_published: false,
          published_at: null,
          metadata: {
            upload_uuid: uploadUuid,
            intent_created_by: userId,
            ...(body.metadata || {}),
          },
        },
      ])
      .select()
      .single();

    if (insertError || !paper) {
      return NextResponse.json(
        { error: `Database insert failed: ${insertError?.message || 'unknown'}` },
        { status: 500 }
      );
    }

    // 6. Insert student categories into paper_student_categories
    const pscRows = studentCategories.map((sc) => ({
      paper_id: paper.id,
      student_category: sc,
    }));
    const { error: pscErr } = await supabase.from('paper_student_categories').insert(pscRows);
    if (pscErr) {
      // Rollback draft paper row
      await supabase.from('papers').delete().eq('id', paper.id);
      return NextResponse.json(
        { error: `Failed to insert paper student categories: ${pscErr.message}` },
        { status: 500 }
      );
    }

    // 7. Generate signed upload URL for the incoming path
    const { data: uploadData, error: uploadErr } = await supabase.storage
      .from(PAPERS_STORAGE_BUCKET)
      .createSignedUploadUrl(temporaryPath);

    if (uploadErr || !uploadData?.signedUrl) {
      // Rollback draft row
      await supabase.from('papers').delete().eq('id', paper.id);
      return NextResponse.json(
        { error: `Storage signed upload URL creation failed: ${uploadErr?.message || 'unknown'}` },
        { status: 500 }
      );
    }

    // 8. Write append-only audit log
    await writeAuditLog({
      actorUserId: userId,
      institutionId: body.conducting_institution_id,
      action: 'PAPER_UPLOAD_INTENT_CREATED',
      entityId: paper.id,
      afterData: {
        paper_id: paper.id,
        upload_uuid: uploadUuid,
        temporary_path: temporaryPath,
        original_filename: body.original_filename,
      },
    });

    return NextResponse.json(
      {
        success: true,
        paper_id: paper.id,
        upload_uuid: uploadUuid,
        temporary_path: temporaryPath,
        storage_path: temporaryPath,
        signed_url: uploadData.signedUrl,
        upload_url: uploadData.signedUrl,
        token: uploadData.token,
        upload_token: uploadData.token,
        expires_in_seconds: 900,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('Create upload intent exception:', err);
    return NextResponse.json({ error: 'Internal server error creating upload intent.' }, { status: 500 });
  }
}
