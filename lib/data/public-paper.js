import { supabase } from '@/lib/supabase.js';
import { academicPeriods } from '../academic-periods.mjs';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Resolves a single published, institution-visible question paper by UUID.
 * Shared by /api/papers/by-id (legacy bookmark migration) and /p/[token]
 * (compact share route). Always enforces is_paper_visible_to_institution.
 */
export async function resolvePublicPaperById(
  paperId,
  preferredOfferingCode = null,
  preferredInstitutionCode = null
) {
  const normalizedId = String(paperId || '').trim();

  if (!normalizedId || !UUID_REGEX.test(normalizedId)) {
    return { status: 400, found: false, reason: 'Invalid or missing paper id.' };
  }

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
      paper_variant,
      file_size_bytes,
      examination_category:examination_categories(id, category_code, display_name),
      assessment_type:assessment_types(id, name, code),
      academic_scheme:academic_schemes(id, name, code),
      scheme_subject:scheme_subjects(id, subject_name, subject_code),
      offering_local_subject:offering_local_subjects(id, subject_name, subject_code, institution_course_offering_id),
      semester:semesters(id, semester_number, name, period_kind, period_key, academic_scheme_id),
      conducting_institution:institutions!papers_conducting_institution_id_fkey(id, code, name, short_name, district, state, is_active)
    `)
    .eq('id', normalizedId)
    .maybeSingle();

  if (paperErr) {
    return { status: 503, found: false, error: 'Unable to resolve paper.' };
  }
  if (!paper) {
    return { status: 404, found: false, code: 'PAPER_UNAVAILABLE', reason: 'Paper not found.' };
  }
  if (!paper.is_published) {
    return { status: 404, found: false, code: 'PAPER_UNAVAILABLE', reason: 'Paper is not published.' };
  }
  if (!paper.conducting_institution?.is_active) {
    return { status: 404, found: false, code: 'PAPER_UNAVAILABLE', reason: 'Conducting institution is not active.' };
  }

  let targetInstitution = paper.conducting_institution;
  const normalizedInstCode = String(preferredInstitutionCode || '').trim().toLowerCase();
  if (normalizedInstCode && normalizedInstCode !== String(targetInstitution.code || '').toLowerCase()) {
    const { data: altInst, error: altInstErr } = await supabase
      .from('institutions')
      .select('id, code, name, short_name, district, state, is_active')
      .eq('code', normalizedInstCode)
      .eq('is_active', true)
      .maybeSingle();

    if (altInstErr) {
      return { status: 503, found: false, error: 'Unable to resolve paper.' };
    }
    if (!altInst) {
      return { status: 404, found: false, code: 'PAPER_UNAVAILABLE', reason: 'Institution not found or inactive.' };
    }
    targetInstitution = altInst;
  }

  let institutionId = targetInstitution.id;
  let institutionCode = targetInstitution.code;

  let { data: visible, error: visErr } = await supabase.rpc('is_paper_visible_to_institution', {
    p_paper_id: normalizedId,
    p_institution_id: institutionId,
  });

  if (visErr) {
    return { status: 503, found: false, error: 'Unable to resolve paper.' };
  }

  // Fallback when bare /p/<token> has no ?i= on a university-conducted scheme paper adopted by colleges
  if (!visible && !normalizedInstCode && paper.academic_scheme_id) {
    const { data: fallbackAdoptions, error: fallbackErr } = await supabase
      .from('offering_scheme_adoptions')
      .select(
        'offering:institution_course_offerings!inner(id, code, display_name, is_active, academic_programs(name, code, award_name), institution:institutions!institution_course_offerings_institution_id_fkey!inner(id, code, name, short_name, district, state, is_active))'
      )
      .eq('academic_scheme_id', paper.academic_scheme_id)
      .eq('offering.is_active', true)
      .eq('offering.institution.is_active', true)
      .limit(10);

    if (fallbackErr) throw fallbackErr;
    const preferred = String(preferredOfferingCode || '').trim().toLowerCase();
    const candidates = (fallbackAdoptions || [])
      .map((row) => row.offering)
      .filter(Boolean)
      .sort((a, b) => {
        const aMatch = preferred && String(a.code || '').toLowerCase() === preferred ? 0 : 1;
        const bMatch = preferred && String(b.code || '').toLowerCase() === preferred ? 0 : 1;
        return aMatch - bMatch;
      });

    for (const candidate of candidates) {
      const candidateInst = candidate.institution;
      if (!candidateInst?.id) continue;
      const { data: candVisible, error: candErr } = await supabase.rpc('is_paper_visible_to_institution', {
        p_paper_id: normalizedId,
        p_institution_id: candidateInst.id,
      });
      if (!candErr && candVisible) {
        targetInstitution = candidateInst;
        institutionId = candidateInst.id;
        institutionCode = candidateInst.code;
        visible = true;
        break;
      }
    }
  }

  if (!visible) {
    return {
      status: 404,
      found: false,
      code: 'PAPER_UNAVAILABLE',
      reason: 'Paper not visible for this academic context.',
    };
  }

  const subjectName =
    paper.scheme_subject?.subject_name ||
    paper.offering_local_subject?.subject_name ||
    'Question Paper';

  const subjectCode =
    paper.scheme_subject?.subject_code ||
    paper.offering_local_subject?.subject_code ||
    null;

  const semesterNumber = paper.semester?.semester_number ?? null;

  const examType =
    paper.assessment_type?.name ||
    paper.examination_category?.display_name ||
    'Semester Exam';

  const curriculumScheme =
    paper.academic_scheme?.name ||
    paper.academic_scheme?.code ||
    null;

  let offeringRecord = null;
  let matchingAdoptions = [];

  if (paper.offering_local_subject?.institution_course_offering_id) {
    const { data: offering, error: offeringErr } = await supabase
      .from('institution_course_offerings')
      .select('id, code, display_name, academic_programs(name, code, award_name)')
      .eq('id', paper.offering_local_subject.institution_course_offering_id)
      .eq('institution_id', institutionId)
      .eq('is_active', true)
      .maybeSingle();

    if (offeringErr) throw offeringErr;
    if (offering) {
      offeringRecord = offering;
    }
  } else if (paper.academic_scheme_id) {
    const { data: adoptions, error: adoptionErr } = await supabase
      .from('offering_scheme_adoptions')
      .select(
        'institution_course_offering_id, academic_scheme_id, uses_legacy_routes, offering:institution_course_offerings!inner(id, code, display_name, institution_id, is_active, academic_programs(name, code, award_name))'
      )
      .eq('academic_scheme_id', paper.academic_scheme_id)
      .eq('offering.institution_id', institutionId)
      .eq('offering.is_active', true);

    if (adoptionErr) throw adoptionErr;
    matchingAdoptions = adoptions || [];
    const offerings = matchingAdoptions.map((row) => row.offering).filter(Boolean);
    const preferred = String(preferredOfferingCode || '').trim().toLowerCase();
    offeringRecord =
      (preferred && offerings.find((item) => String(item.code || '').toLowerCase() === preferred)) ||
      offerings[0] ||
      null;
  }

  if (offeringRecord && paper.offering_local_subject) {
    const { data, error } = await supabase.from('offering_scheme_adoptions')
      .select('institution_course_offering_id, academic_scheme_id, uses_legacy_routes')
      .eq('institution_course_offering_id', offeringRecord.id)
      .eq('academic_scheme_id', paper.academic_scheme_id);
    if (error) throw error;
    matchingAdoptions = data || [];
  }
  const adoptions = matchingAdoptions.filter(a => a.institution_course_offering_id === offeringRecord?.id)
    .map(a => ({ ...a, academic_schemes: paper.academic_scheme }));
  const [period] = academicPeriods({
    adoptions,
    subjects: [{ academic_scheme_id: paper.academic_scheme_id, semester: paper.semester }],
  });
  if (offeringRecord && (!adoptions.length || !period)) {
    return { status: 404, found: false, code: 'PAPER_UNAVAILABLE', reason: 'No matching academic period.' };
  }
  const downloadUrl = `/api/download?id=${normalizedId}&institution=${institutionId}`;
  const offeringId = offeringRecord?.id || null;
  const offeringCode = offeringRecord?.code || null;

  return {
    status: 200,
    found: true,
    paper: {
      id: normalizedId,
      institution_id: institutionId,
      institution_code: institutionCode,
      offering_id: offeringId,
      offering_code: offeringCode,
      semester_number: semesterNumber,
      period,
      subject_code: subjectCode,
      subject_name: subjectName,
      examination_session: paper.examination_session,
      examination_year: paper.examination_year,
      paper_variant: paper.paper_variant,
      exam_type: examType,
      curriculum_scheme: curriculumScheme,
      file_size_bytes: paper.file_size_bytes,
      download_url: downloadUrl,
    },
    context: {
      institution: targetInstitution,
      offering: offeringRecord,
    },
  };
}
