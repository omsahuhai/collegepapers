import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_STUDENT_CATEGORIES = new Set(['regular', 'private']);

/**
 * GET /api/papers/list
 * Student-facing, unauthenticated, read-only endpoint for question papers.
 * Internally uses the service-role client to query papers and strictly enforce
 * the is_paper_visible_to_institution security resolver function.
 *
 * Query parameters:
 *   - institution_id: UUID (required)
 *   - student_category: 'regular' | 'private' (required)
 *   - offering_id: UUID (optional)
 *   - program_id: UUID (optional)
 *   - scheme_id: UUID (optional)
 *   - semester_id: UUID (optional)
 *   - subject_id: UUID (optional - matches scheme_subject_id or offering_local_subject_id)
 *   - examination_category: UUID or code ('semester_exam' | 'internal_exams') (optional)
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);

    const institutionId = searchParams.get('institution_id');
    const studentCategory = searchParams.get('student_category');

    // 1. Validate required institution_id
    if (!institutionId || !UUID_REGEX.test(institutionId)) {
      return NextResponse.json(
        { error: "Parameter 'institution_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    // 2. Validate required student_category
    if (!studentCategory || !VALID_STUDENT_CATEGORIES.has(studentCategory.toLowerCase())) {
      return NextResponse.json(
        { error: "Parameter 'student_category' is required and must be 'regular' or 'private'." },
        { status: 400 }
      );
    }
    const normalizedCategory = studentCategory.toLowerCase();

    // 3. Verify institution exists and is active (non-leak posture: 404 if invalid)
    const { data: institution, error: instErr } = await supabase
      .from('institutions')
      .select('id, is_active')
      .eq('id', institutionId)
      .eq('is_active', true)
      .maybeSingle();

    if (instErr || !institution) {
      return NextResponse.json(
        { error: 'Institution not found.' },
        { status: 404 }
      );
    }

    // 4. Validate optional filter parameters
    const offeringId = searchParams.get('offering_id');
    const programId = searchParams.get('program_id');
    const schemeId = searchParams.get('scheme_id');
    const semesterId = searchParams.get('semester_id');
    const subjectId = searchParams.get('subject_id');
    const examCategoryParam = searchParams.get('examination_category');

    if (offeringId && !UUID_REGEX.test(offeringId)) {
      return NextResponse.json({ error: "Invalid 'offering_id' format." }, { status: 400 });
    }
    if (programId && !UUID_REGEX.test(programId)) {
      return NextResponse.json({ error: "Invalid 'program_id' format." }, { status: 400 });
    }
    if (schemeId && !UUID_REGEX.test(schemeId)) {
      return NextResponse.json({ error: "Invalid 'scheme_id' format." }, { status: 400 });
    }
    if (semesterId && !UUID_REGEX.test(semesterId)) {
      return NextResponse.json({ error: "Invalid 'semester_id' format." }, { status: 400 });
    }
    if (subjectId && !UUID_REGEX.test(subjectId)) {
      return NextResponse.json({ error: "Invalid 'subject_id' format." }, { status: 400 });
    }

    // If offering_id is supplied, verify it belongs to this institution and resolve its program
    let offeringProgramId = null;
    if (offeringId) {
      const { data: offering, error: offErr } = await supabase
        .from('institution_course_offerings')
        .select('id, academic_program_id')
        .eq('id', offeringId)
        .eq('institution_id', institutionId)
        .eq('is_active', true)
        .maybeSingle();

      if (offErr || !offering) {
        return NextResponse.json({ error: 'Course offering not found.' }, { status: 404 });
      }
      offeringProgramId = offering.academic_program_id;
    }

    // Resolve examination_category if provided
    let resolvedCategoryId = null;
    if (examCategoryParam) {
      if (UUID_REGEX.test(examCategoryParam)) {
        resolvedCategoryId = examCategoryParam;
      } else {
        const { data: cat } = await supabase
          .from('examination_categories')
          .select('id')
          .eq('category_code', examCategoryParam)
          .maybeSingle();
        if (cat) {
          resolvedCategoryId = cat.id;
        } else {
          // If a category was named that doesn't exist, it has zero papers
          return NextResponse.json({ success: true, count: 0, papers: [] });
        }
      }
    }

    // 5. Fetch published candidate papers matching structural filters
    let query = supabase
      .from('papers')
      .select(`
        id,
        title,
        conducting_institution_id,
        examination_category_id,
        assessment_type_id,
        academic_program_id,
        academic_scheme_id,
        semester_id,
        scheme_subject_id,
        offering_local_subject_id,
        examination_session,
        examination_year,
        file_size_bytes,
        is_published,
        examination_category:examination_categories(id, category_code, display_name),
        assessment_type:assessment_types(id, name, code),
        academic_scheme:academic_schemes(id, name, code),
        scheme_subject:scheme_subjects(id, subject_name, subject_code),
        offering_local_subject:offering_local_subjects(id, subject_name, subject_code)
      `)
      .eq('is_published', true);

    if (offeringProgramId) {
      query = query.eq('academic_program_id', offeringProgramId);
    } else if (programId) {
      query = query.eq('academic_program_id', programId);
    }

    if (schemeId) {
      query = query.eq('academic_scheme_id', schemeId);
    }

    if (semesterId) {
      query = query.eq('semester_id', semesterId);
    }

    if (subjectId) {
      query = query.or(`scheme_subject_id.eq.${subjectId},offering_local_subject_id.eq.${subjectId}`);
    }

    if (resolvedCategoryId) {
      query = query.eq('examination_category_id', resolvedCategoryId);
    }

    query = query.order('examination_year', { ascending: false });

    const { data: candidates, error: candidateErr } = await query;

    if (candidateErr) {
      console.error('Candidate papers query error:', candidateErr.message);
      return NextResponse.json({ error: 'Failed to retrieve papers catalogue.' }, { status: 500 });
    }

    if (!candidates || candidates.length === 0) {
      return NextResponse.json({ success: true, count: 0, papers: [] });
    }

    // 6. Security Gate: Filter candidate papers via is_paper_visible_to_institution
    const visibilityResults = await Promise.all(
      candidates.map(async (paper) => {
        const { data: visible, error: rpcErr } = await supabase.rpc(
          'is_paper_visible_to_institution',
          {
            p_paper_id: paper.id,
            p_institution_id: institutionId,
            p_student_category: normalizedCategory,
          }
        );

        if (rpcErr) {
          console.error(`Visibility RPC error for paper ${paper.id}:`, rpcErr.message);
          return null;
        }

        return visible === true ? paper : null;
      })
    );

    const approvedPapers = visibilityResults.filter(Boolean);

    // 7. Map to the exact UI contract expected by PaperRow / PaperArchive
    const formattedPapers = approvedPapers.map((paper) => {
      const subjectName =
        paper.scheme_subject?.subject_name ||
        paper.offering_local_subject?.subject_name ||
        paper.title ||
        'Question Paper';

      const subjectCode =
        paper.scheme_subject?.subject_code ||
        paper.offering_local_subject?.subject_code ||
        null;

      const examType =
        paper.assessment_type?.name ||
        paper.examination_category?.display_name ||
        'Semester Exam';

      const curriculumScheme =
        paper.academic_scheme?.name ||
        paper.academic_scheme?.code ||
        null;

      return {
        id: paper.id,
        subject_name: subjectName,
        subject_code: subjectCode,
        examination_session: paper.examination_session,
        examination_year: paper.examination_year,
        exam_type: examType,
        curriculum_scheme: curriculumScheme,
        file_size_bytes: paper.file_size_bytes,
        title: paper.title || null,
        download_url: `/api/download?id=${paper.id}&institution=${institutionId}&category=${normalizedCategory}`,
      };
    });

    return NextResponse.json({
      success: true,
      count: formattedPapers.length,
      papers: formattedPapers,
    });
  } catch (err) {
    console.error('Papers list route exception:', err);
    return NextResponse.json({ error: 'Internal server error retrieving papers.' }, { status: 500 });
  }
}
