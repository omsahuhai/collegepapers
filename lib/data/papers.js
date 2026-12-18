import 'server-only';
import { supabase } from '../supabase.js';
import { UUID_REGEX } from '../validation.js';
import { chunkArray, fetchAllPaginated, mapWithConcurrency } from './pagination.js';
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

  const [instRes, offeringRes, catRes] = await Promise.all([
    supabase
      .from('institutions')
      .select('id, is_active')
      .eq('id', institutionId)
      .eq('is_active', true)
      .maybeSingle(),
    offeringId
      ? supabase
          .from('institution_course_offerings')
          .select('id, academic_program_id')
          .eq('id', offeringId)
          .eq('institution_id', institutionId)
          .eq('is_active', true)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    examinationCategory && !UUID_REGEX.test(examinationCategory)
      ? supabase
          .from('examination_categories')
          .select('id')
          .eq('category_code', examinationCategory)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (instRes.error || !instRes.data) {
    return { status: 404, error: 'Institution not found.', papers: [] };
  }

  let offeringProgramId = null;
  if (offeringId) {
    if (offeringRes.error || !offeringRes.data) {
      return { status: 404, error: 'Course offering not found.', papers: [] };
    }
    offeringProgramId = offeringRes.data.academic_program_id;
  }

  let resolvedCategoryId = null;
  if (examinationCategory) {
    if (UUID_REGEX.test(examinationCategory)) {
      resolvedCategoryId = examinationCategory;
    } else if (catRes.error) {
      console.error('Examination category query error:', catRes.error.message);
      return { status: 500, error: 'Failed to resolve examination category.', papers: [] };
    } else if (catRes.data) {
      resolvedCategoryId = catRes.data.id;
    } else {
      return { status: 200, error: null, papers: [] };
    }
  }

  let candidates;
  try {
    candidates = await fetchAllPaginated(
      (from, to) => {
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

        return query
          .order('examination_year', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);
      },
      { label: 'listVisiblePapersForStudent.candidates' }
    );
  } catch (candidateErr) {
    console.error('Candidate papers query error:', candidateErr?.message || candidateErr);
    return { status: 500, error: 'Failed to retrieve papers catalogue.', papers: [] };
  }

  if (!candidates || candidates.length === 0) {
    return { status: 200, error: null, papers: [] };
  }

  const visibleIdSet = new Set();
  try {
    const idChunks = chunkArray(
      candidates.map((p) => p.id),
      500
    );
    const chunkResults = await mapWithConcurrency(idChunks, 4, async (chunk) => {
      const { data: visibleRows, error: rpcErr } = await supabase.rpc(
        'filter_visible_papers_for_institution',
        {
          p_paper_ids: chunk,
          p_institution_id: institutionId,
          p_student_category: normalizedCategory,
        }
      );
      if (rpcErr) {
        throw rpcErr;
      }
      return visibleRows || [];
    });

    for (const rows of chunkResults) {
      for (const row of rows) {
        visibleIdSet.add(row.paper_id);
      }
    }
  } catch (rpcErr) {
    console.error('Batch visibility RPC error:', rpcErr?.message || rpcErr);
    return { status: 500, error: 'Failed to verify paper visibility.', papers: [] };
  }
  const approvedPapers = candidates.filter((paper) => visibleIdSet.has(paper.id));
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
      examination_category_code: paper.examination_category?.category_code || null,
      curriculum_scheme: curriculumScheme,
      file_size_bytes: paper.file_size_bytes,
      title: paper.title || null,
      download_url: `/api/download?id=${paper.id}&institution=${institutionId}&category=${normalizedCategory}`,
    };
  });

  return { status: 200, error: null, papers: formattedPapers };
}
