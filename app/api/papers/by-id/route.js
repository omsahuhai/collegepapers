import { requireFeatures } from '@/lib/feature-gate-response.js';
import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * GET /api/papers/by-id?id=<uuid>&student_category=regular|private
 *
 * Lightweight bookmark-migration resolver. Returns just enough data to:
 *   1. Confirm the paper is published and passes visibility checks.
 *   2. Reconstruct the new URL structure for the institution funnel.
 *
 * Uses service-role internally for the join query but strictly enforces
 * is_paper_visible_to_institution — never bypasses eligibility rules.
 *
 * Response (200 found, eligible):
 *   { found: true, paper: { id, institution_id, institution_code,
 *       offering_id, offering_code, semester_number, subject_code,
 *       subject_name, examination_session, examination_year, exam_type,
 *       curriculum_scheme, file_size_bytes, download_url } }
 *
 * Response (404 not found / unpublished / not visible):
 *   { found: false, code: 'PAPER_UNAVAILABLE', reason: string }
 */
export async function GET(request) {
  const featureError = await requireFeatures(['previous_year_papers']);
  if (featureError) return featureError;
  try {
    const { searchParams } = new URL(request.url);
    const paperId = searchParams.get('id');
    const studentCategory = (searchParams.get('student_category') || 'regular').toLowerCase();

    if (!paperId || !UUID_REGEX.test(paperId)) {
      return NextResponse.json({ found: false, reason: 'Invalid or missing paper id.' }, { status: 400 });
    }

    if (!['regular', 'private'].includes(studentCategory)) {
      return NextResponse.json({ found: false, reason: 'Invalid student_category.' }, { status: 400 });
    }

    // 1. Fetch the paper with joins needed to reconstruct URL and display fields
    const { data: paper, error: paperErr } = await supabase
      .from('papers')
      .select(`
        id,
        is_published,
        conducting_institution_id,
        academic_scheme_id,
        semester_id,
        scheme_subject_id,
        offering_local_subject_id,
        examination_session,
        examination_year,
        file_size_bytes,
        examination_category:examination_categories(id, category_code, display_name),
        assessment_type:assessment_types(id, name, code),
        academic_scheme:academic_schemes(id, name, code),
        scheme_subject:scheme_subjects(id, subject_name, subject_code),
        offering_local_subject:offering_local_subjects(id, subject_name, subject_code, institution_course_offering_id),
        semester:semesters(id, semester_number),
        conducting_institution:institutions!papers_conducting_institution_id_fkey(id, code, name, is_active)
      `)
      .eq('id', paperId)
      .maybeSingle();

    if (paperErr) {
      return NextResponse.json({ error: 'Unable to resolve paper.' }, { status: 503 });
    }
    if (!paper) {
      return NextResponse.json({ found: false, code: 'PAPER_UNAVAILABLE', reason: 'Paper not found.' }, { status: 404 });
    }

    // 2. Must be published
    if (!paper.is_published) {
      return NextResponse.json({ found: false, code: 'PAPER_UNAVAILABLE', reason: 'Paper is not published.' }, { status: 404 });
    }

    // 3. Institution must be active
    if (!paper.conducting_institution?.is_active) {
      return NextResponse.json({ found: false, code: 'PAPER_UNAVAILABLE', reason: 'Conducting institution is not active.' }, { status: 404 });
    }

    const institutionId = paper.conducting_institution_id;
    const institutionCode = paper.conducting_institution?.code;

    // 4. Run the same visibility check as /api/papers/list — never bypass
    const { data: visible, error: visErr } = await supabase.rpc('is_paper_visible_to_institution', {
      p_paper_id: paperId,
      p_institution_id: institutionId,
      p_student_category: studentCategory,
    });

    if (visErr) {
      return NextResponse.json({ error: 'Unable to resolve paper.' }, { status: 503 });
    }
    if (!visible) {
      return NextResponse.json({ found: false, code: 'PAPER_UNAVAILABLE', reason: 'Paper not visible for this institution/category.' }, { status: 404 });
    }

    // 5. Resolve subject and subject code
    const subjectName =
      paper.scheme_subject?.subject_name ||
      paper.offering_local_subject?.subject_name ||
      'Question Paper';

    const subjectCode =
      paper.scheme_subject?.subject_code ||
      paper.offering_local_subject?.subject_code ||
      null;

    const semesterNumber = paper.semester?.semester_number || null;

    const examType =
      paper.assessment_type?.name ||
      paper.examination_category?.display_name ||
      'Semester Exam';

    const curriculumScheme =
      paper.academic_scheme?.name ||
      paper.academic_scheme?.code ||
      null;

    // 6. Resolve offering_id and offering_code
    let offeringId = null;
    let offeringCode = null;

    if (paper.offering_local_subject?.institution_course_offering_id) {
      const { data: offering, error: offeringErr } = await supabase
        .from('institution_course_offerings')
        .select('id, code')
        .eq('id', paper.offering_local_subject.institution_course_offering_id)
        .eq('institution_id', institutionId)
        .eq('is_active', true)
        .maybeSingle();

      if (offeringErr) throw offeringErr;
      if (offering) {
        offeringId = offering.id;
        offeringCode = offering.code;
      }
    } else if (paper.academic_scheme_id) {
      // For scheme subjects: prefer an active offering at the conducting institution that adopted this scheme
      const { data: adoption, error: adoptionErr } = await supabase
        .from('offering_scheme_adoptions')
        .select('institution_course_offering_id, offering:institution_course_offerings!inner(id, code, institution_id, is_active)')
        .eq('academic_scheme_id', paper.academic_scheme_id)
        .eq('offering.institution_id', institutionId)
        .eq('offering.is_active', true)
        .limit(1)
        .maybeSingle();

      if (adoptionErr) throw adoptionErr;
      if (adoption?.offering) {
        offeringId = adoption.offering.id;
        offeringCode = adoption.offering.code;
      }
    }

    // 7. Build response
    const downloadUrl = `/api/download?id=${paperId}&institution=${institutionId}&category=${studentCategory}`;

    return NextResponse.json({
      found: true,
      paper: {
        id: paperId,
        institution_id: institutionId,
        institution_code: institutionCode,
        offering_id: offeringId,
        offering_code: offeringCode,
        semester_number: semesterNumber,
        subject_code: subjectCode,
        subject_name: subjectName,
        examination_session: paper.examination_session,
        examination_year: paper.examination_year,
        exam_type: examType,
        curriculum_scheme: curriculumScheme,
        file_size_bytes: paper.file_size_bytes,
        download_url: downloadUrl,
      },
    });
  } catch (err) {
    console.error('GET /api/papers/by-id exception:', err);
    return NextResponse.json({ found: false, reason: 'Internal server error.' }, { status: 500 });
  }
}
