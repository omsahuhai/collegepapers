import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { supabase } from '../../../../lib/supabase.js';
import { verifyAdminRole, writeAuditLog, buildCanonicalStoragePath, PAPERS_STORAGE_BUCKET, MAX_FILE_SIZE_BYTES } from '../../../../lib/papers-storage.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { mapDatabaseError } from '../../../../lib/admin-auth.js';
import {
  normalizePathSlug,
  validatePaperHierarchySelection,
  validateSessionIncludesYear,
  validateStudentCategoriesForExam,
} from '../../../../lib/admin/paper-guards.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request) {
  try {
    const auth = await requireApiAdminSession(request);
    if (auth.error) return auth.error;
    const { userId } = auth;

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    if (!body || typeof body !== 'object' || (body.client_upload_id != null && (typeof body.client_upload_id !== 'string' || !UUID_REGEX.test(body.client_upload_id)))) {
      return NextResponse.json({ error: 'Invalid upload request.' }, { status: 400 });
    }

    // 1. Validate required UUID fields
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

    // 1b. Enforce examination_year and examination_session year-inclusion rule
    const sessionCheck = validateSessionIncludesYear(
      body.examination_session,
      body.examination_year
    );
    if (!sessionCheck.valid) {
      return NextResponse.json({ error: sessionCheck.error }, { status: 400 });
    }
    const examYear = sessionCheck.year;
    const normalizedSession = sessionCheck.session;

    if (!body.original_filename || !String(body.original_filename).toLowerCase().endsWith('.pdf')) {
      return NextResponse.json(
        { error: "Field 'original_filename' is required and must end with '.pdf'." },
        { status: 400 }
      );
    }

    if (body.file_size_bytes !== undefined && (!Number.isSafeInteger(body.file_size_bytes) || body.file_size_bytes <= 0 || body.file_size_bytes > MAX_FILE_SIZE_BYTES)) {
      return NextResponse.json({ error: 'Invalid PDF file size.' }, { status: 400 });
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
    if (body.assessment_type_id && !UUID_REGEX.test(body.assessment_type_id)) {
      return NextResponse.json({ error: 'assessment_type_id must be a valid UUID.' }, { status: 400 });
    }

    // 2. Validate admin role for the conducting institution (super_admin, institution_admin, or paper_editor)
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

    // 3. Load and validate full academic hierarchy + category + assessment type + adoption server-side
    const [
      { data: conductingInstitution },
      { data: program },
      { data: scheme },
      { data: semester },
      { data: category },
      { data: schemeSubject },
      { data: localSubjectRaw },
      { data: assessmentType },
      { data: instOfferings = [] },
    ] = await Promise.all([
      supabase
        .from('institutions')
        .select('id, code, institution_type, is_active')
        .eq('id', body.conducting_institution_id)
        .maybeSingle(),
      supabase
        .from('academic_programs')
        .select('id, code, is_active')
        .eq('id', body.academic_program_id)
        .maybeSingle(),
      supabase
        .from('academic_schemes')
        .select('id, code, academic_program_id, authority_institution_id, is_active')
        .eq('id', body.academic_scheme_id)
        .maybeSingle(),
      supabase
        .from('semesters')
        .select('id, academic_scheme_id, semester_number')
        .eq('id', body.semester_id)
        .maybeSingle(),
      supabase
        .from('examination_categories')
        .select('id, category_code')
        .eq('id', body.examination_category_id)
        .maybeSingle(),
      hasSchemeSubj
        ? supabase
            .from('scheme_subjects')
            .select('id, academic_scheme_id, semester_id, subject_code, is_active')
            .eq('id', body.scheme_subject_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      hasLocalSubj
        ? supabase
            .from('offering_local_subjects')
            .select(
              'id, institution_course_offering_id, semester_id, subject_code, is_active, offering:institution_course_offerings(id, institution_id, academic_program_id)'
            )
            .eq('id', body.offering_local_subject_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      body.assessment_type_id
        ? supabase
            .from('assessment_types')
            .select('id, institution_id, examination_category_id, code, is_active')
            .eq('id', body.assessment_type_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from('institution_course_offerings')
        .select('id')
        .eq('institution_id', body.conducting_institution_id)
        .eq('academic_program_id', body.academic_program_id),
    ]);

    const instOfferingIds = (instOfferings || []).map((o) => o.id);
    let hasInstitutionSchemeAdoption = false;
    let localSubject = null;

    if (instOfferingIds.length > 0) {
      const { count: adoptCount } = await supabase
        .from('offering_scheme_adoptions')
        .select('id', { count: 'exact', head: true })
        .in('institution_course_offering_id', instOfferingIds)
        .eq('academic_scheme_id', body.academic_scheme_id);
      hasInstitutionSchemeAdoption = (adoptCount || 0) > 0;
    }

    if (localSubjectRaw) {
      const { count: localAdoptCount } = await supabase
        .from('offering_scheme_adoptions')
        .select('id', { count: 'exact', head: true })
        .eq('institution_course_offering_id', localSubjectRaw.institution_course_offering_id)
        .eq('academic_scheme_id', body.academic_scheme_id);
      localSubject = {
        ...localSubjectRaw,
        offeringAdoptedScheme: (localAdoptCount || 0) > 0,
      };
    }

    const hierarchyCheck = validatePaperHierarchySelection({
      conductingInstitution,
      program,
      scheme,
      semester,
      schemeSubject,
      localSubject,
      category,
      assessmentType,
      hasInstitutionSchemeAdoption,
    });
    if (!hierarchyCheck.valid) {
      return NextResponse.json(
        { error: hierarchyCheck.error },
        { status: hierarchyCheck.status || 400 }
      );
    }

    // Student categories check (Decision D5)
    const studentCatCheck = validateStudentCategoriesForExam(
      body.student_categories,
      category.category_code
    );
    if (!studentCatCheck.valid) {
      return NextResponse.json({ error: studentCatCheck.error }, { status: 400 });
    }
    const studentCategories = studentCatCheck.categories;

    // Check the same canonical destination used by finalization before creating a draft.
    // Finalization repeats this check because another upload may win the race.
    const authorityId = category.category_code === 'internal_exams'
      ? conductingInstitution.id
      : (scheme.authority_institution_id || conductingInstitution.id);
    let authorityCode = conductingInstitution.code;
    if (authorityId !== conductingInstitution.id) {
      const { data: authority, error: authorityError } = await supabase
        .from('institutions')
        .select('code')
        .eq('id', authorityId)
        .maybeSingle();
      if (authorityError || !authority) {
        return NextResponse.json({ error: 'Unable to verify the examination authority.' }, { status: 503 });
      }
      authorityCode = authority.code;
    }

    const pathDetails = {
      authorityCode: authorityCode || 'univ',
      programCode: program.code || 'prog',
      schemeCode: scheme.code || 'scheme',
      semesterNumber: semester.semester_number || 1,
      subjectCode: (schemeSubject || localSubject)?.subject_code || 'paper',
      categoryCode: category.category_code || 'semester_exam',
      session: normalizedSession || String(examYear),
      assessmentCode: assessmentType?.code || null,
    };
    const canonicalPath = buildCanonicalStoragePath(pathDetails);
    const sessionKey = (value) => normalizePathSlug(value).replace(/[-_]/g, '');
    // Reserve the destination through the existing primary-key constraint, even
    // while the draft's actual object lives at an independent random incoming key.
    const reservationPath = buildCanonicalStoragePath({ ...pathDetails, session: sessionKey(normalizedSession) });
    const destinationHash = crypto.createHash('sha256').update(PAPERS_STORAGE_BUCKET + '/' + reservationPath).digest('hex');
    const paperId = [
      destinationHash.slice(0, 8), destinationHash.slice(8, 12), '8' + destinationHash.slice(13, 16),
      '8' + destinationHash.slice(17, 20), destinationHash.slice(20, 32),
    ].join('-');

    async function duplicate(existing) {
      const scope = existing && await verifyAdminRole({ userId, institutionId: existing.conducting_institution_id });
      return NextResponse.json({
        error: 'A paper already exists for these examination details.',
        code: 'PAPER_INTENT_DUPLICATE_NO_WRITE',
        ...(scope?.authorized ? { existing_paper_id: existing.id } : {}),
      }, { status: 409 });
    }

    const columns = 'id, conducting_institution_id, examination_session';
    let academicLookup = supabase.from('papers').select(columns)
      .eq('academic_scheme_id', scheme.id)
      .eq('semester_id', semester.id)
      .eq('examination_category_id', category.id)
      .eq('examination_year', examYear);
    academicLookup = schemeSubject
      ? academicLookup.eq('scheme_subject_id', schemeSubject.id)
      : academicLookup.eq('offering_local_subject_id', localSubject.id);
    if (assessmentType) academicLookup = academicLookup.eq('assessment_type_id', assessmentType.id);
    if (category.category_code === 'internal_exams') {
      academicLookup = academicLookup.eq('conducting_institution_id', conductingInstitution.id);
    }
    const [destination, academic] = await Promise.all([
      supabase.from('papers').select(columns).eq('storage_bucket', PAPERS_STORAGE_BUCKET)
        .eq('storage_path', canonicalPath).maybeSingle(),
      academicLookup,
    ]);
    if (destination.error || academic.error) {
      return NextResponse.json({ error: 'Unable to check for an existing paper.' }, { status: 503 });
    }
    const existing = destination.data || academic.data?.find((item) =>
      sessionKey(item.examination_session) === sessionKey(normalizedSession));
    if (existing) return duplicate(existing);
    if (body.check_only === true) return NextResponse.json({ success: true });

    // 4. Generate temporary storage path under incoming/{upload_uuid}.pdf
    const uploadUuid = crypto.randomUUID();
    const temporaryPath = `incoming/${uploadUuid}.pdf`;

    // 5. Create draft papers row (is_published = false)
    const { data: paper, error: insertError } = await supabase
      .from('papers')
      .insert([
        {
          id: paperId,
          conducting_institution_id: body.conducting_institution_id,
          examination_category_id: body.examination_category_id,
          assessment_type_id: body.assessment_type_id || null,
          academic_program_id: body.academic_program_id,
          academic_scheme_id: body.academic_scheme_id,
          semester_id: body.semester_id,
          scheme_subject_id: body.scheme_subject_id || null,
          offering_local_subject_id: body.offering_local_subject_id || null,
          examination_session: normalizedSession,
          examination_year: examYear,
          title: typeof body.title === 'string' && body.title.trim() ? body.title.trim() : null,
          storage_bucket: PAPERS_STORAGE_BUCKET,
          storage_path: temporaryPath,
          original_filename: String(body.original_filename).trim(),
          mime_type: 'application/pdf',
          is_published: false,
          published_at: null,
          metadata: {
            ...(body.metadata && typeof body.metadata === 'object' ? body.metadata : {}),
            upload_uuid: uploadUuid,
            intent_created_by: userId,
            client_upload_id: body.client_upload_id || null,
          },
        },
      ])
      .select()
      .single();

    if (insertError?.code === '23505') {
      const { data: reservedPaper } = await supabase.from('papers').select(columns).eq('id', paperId).maybeSingle();
      return duplicate(reservedPaper);
    }

    if (insertError || !paper) {
      const mapped = mapDatabaseError(insertError);
      return NextResponse.json(
        { error: mapped.error || `Database insert failed: ${insertError?.message || 'unknown'}` },
        { status: mapped.status || 400 }
      );
    }

    // 6. Insert student categories into paper_student_categories
    const pscRows = studentCategories.map((sc) => ({
      paper_id: paper.id,
      student_category: sc,
    }));
    const { error: pscErr } = await supabase.from('paper_student_categories').insert(pscRows);
    if (pscErr) {
      await supabase.from('papers').delete().eq('id', paper.id);
      const mapped = mapDatabaseError(pscErr);
      return NextResponse.json(
        { error: mapped.error || `Failed to insert paper student categories: ${pscErr.message}` },
        { status: mapped.status || 400 }
      );
    }

    // 7. Generate signed upload URL for the incoming path
    const { data: uploadData, error: uploadErr } = await supabase.storage
      .from(PAPERS_STORAGE_BUCKET)
      .createSignedUploadUrl(temporaryPath);

    if (uploadErr || !uploadData?.signedUrl) {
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
        original_filename: paper.original_filename,
        examination_session: normalizedSession,
        examination_year: examYear,
        student_categories: studentCategories,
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
