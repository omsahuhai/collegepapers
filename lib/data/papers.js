import 'server-only';
import { supabase } from '../supabase.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_STUDENT_CATEGORIES = new Set(['regular', 'private']);

/**
 * Queries published, institution-eligible question papers for students directly on the server.
 * Shared by both Server Components and GET /api/papers/list so SSR never makes an external
 * HTTP self-fetch that Vercel Deployment Protection can block.
 */
export async function listVisiblePapersForStudent({
  institutionId,
  studentCategory = 'regular',
  offeringId = null,
  programId = null,
  schemeId = null,
  semesterId = null,
  subjectId = null,
  examinationCategory = null,
} = {}) {
  if (!institutionId || !UUID_REGEX.test(institutionId)) {
    return { status: 400, error: "Parameter 'institution_id' is required and must be a valid UUID.", papers: [] };
  }

  const normalizedCategory = String(studentCategory || '').toLowerCase();
  if (!VALID_STUDENT_CATEGORIES.has(normalizedCategory)) {
    return { status: 400, error: "Parameter 'student_category' is required and must be 'regular' or 'private'.", papers: [] };
  }

  const { data: institution, error: instErr } = await supabase
    .from('institutions')
    .select('id, is_active')
    .eq('id', institutionId)
    .eq('is_active', true)
    .maybeSingle();

  if (instErr || !institution) {
    return { status: 404, error: 'Institution not found.', papers: [] };
  }

  if (offeringId && !UUID_REGEX.test(offeringId)) {
    return { status: 400, error: "Invalid 'offering_id' format.", papers: [] };
  }
  if (programId && !UUID_REGEX.test(programId)) {
    return { status: 400, error: "Invalid 'program_id' format.", papers: [] };
  }
  if (schemeId && !UUID_REGEX.test(schemeId)) {
    return { status: 400, error: "Invalid 'scheme_id' format.", papers: [] };
  }
  if (semesterId && !UUID_REGEX.test(semesterId)) {
    return { status: 400, error: "Invalid 'semester_id' format.", papers: [] };
  }
  if (subjectId && !UUID_REGEX.test(subjectId)) {
    return { status: 400, error: "Invalid 'subject_id' format.", papers: [] };
  }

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
      return { status: 404, error: 'Course offering not found.', papers: [] };
    }
    offeringProgramId = offering.academic_program_id;
  }

  let resolvedCategoryId = null;
  if (examinationCategory) {
    if (UUID_REGEX.test(examinationCategory)) {
      resolvedCategoryId = examinationCategory;
    } else {
      const { data: cat } = await supabase
        .from('examination_categories')
        .select('id')
        .eq('category_code', examinationCategory)
        .maybeSingle();
      if (cat) {
        resolvedCategoryId = cat.id;
      } else {
        return { status: 200, error: null, papers: [] };
      }
    }
  }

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

  if (schemeId) query = query.eq('academic_scheme_id', schemeId);
  if (semesterId) query = query.eq('semester_id', semesterId);
  if (subjectId) {
    query = query.or(`scheme_subject_id.eq.${subjectId},offering_local_subject_id.eq.${subjectId}`);
  }
  if (resolvedCategoryId) query = query.eq('examination_category_id', resolvedCategoryId);

  query = query.order('examination_year', { ascending: false });

  const { data: candidates, error: candidateErr } = await query;
  if (candidateErr) {
    console.error('Candidate papers query error:', candidateErr.message);
    return { status: 500, error: 'Failed to retrieve papers catalogue.', papers: [] };
  }

  if (!candidates || candidates.length === 0) {
    return { status: 200, error: null, papers: [] };
  }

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

  return { status: 200, error: null, papers: formattedPapers };
}
