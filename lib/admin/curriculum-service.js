import 'server-only';
import { supabase } from '../supabase.js';
import { resolveCurriculumInstitutionScope } from './institution-guards.js';

export async function getProgramDependencies(programId) {
  const [
    { count: schemes, error: sErr },
    { count: offerings, error: oErr },
    { count: totalPapers, error: pErr },
    { count: publishedPapers, error: pubErr },
  ] = await Promise.all([
    supabase
      .from('academic_schemes')
      .select('id', { count: 'exact', head: true })
      .eq('academic_program_id', programId),
    supabase
      .from('institution_course_offerings')
      .select('id', { count: 'exact', head: true })
      .eq('academic_program_id', programId),
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('academic_program_id', programId),
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('academic_program_id', programId)
      .eq('is_published', true),
  ]);

  if (sErr || oErr || pErr || pubErr) {
    throw new Error('Failed inspecting academic program dependencies.');
  }

  return {
    schemes: schemes || 0,
    offerings: offerings || 0,
    totalPapers: totalPapers || 0,
    publishedPapers: publishedPapers || 0,
  };
}

export async function getSchemeDependencies(schemeId) {
  const [
    { count: adoptions, error: aErr },
    { count: semesters, error: semErr },
    { count: subjects, error: subErr },
    { count: totalPapers, error: pErr },
    { count: publishedPapers, error: pubErr },
    { count: comparisonGroups, error: cgErr },
  ] = await Promise.all([
    supabase
      .from('offering_scheme_adoptions')
      .select('id', { count: 'exact', head: true })
      .eq('academic_scheme_id', schemeId),
    supabase
      .from('semesters')
      .select('id', { count: 'exact', head: true })
      .eq('academic_scheme_id', schemeId),
    supabase
      .from('scheme_subjects')
      .select('id', { count: 'exact', head: true })
      .eq('academic_scheme_id', schemeId),
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('academic_scheme_id', schemeId),
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('academic_scheme_id', schemeId)
      .eq('is_published', true),
    supabase
      .from('paper_comparison_groups')
      .select('id', { count: 'exact', head: true })
      .eq('academic_scheme_id', schemeId),
  ]);

  if (aErr || semErr || subErr || pErr || pubErr || cgErr) {
    throw new Error('Failed inspecting academic scheme dependencies.');
  }

  return {
    adoptions: adoptions || 0,
    semesters: semesters || 0,
    subjects: subjects || 0,
    totalPapers: totalPapers || 0,
    publishedPapers: publishedPapers || 0,
    comparisonGroups: comparisonGroups || 0,
  };
}

export async function getSchemeSubjectDependencies(subjectId) {
  const [
    { count: totalPapers, error: pErr },
    { count: publishedPapers, error: pubErr },
    { count: comparisonGroups, error: cgErr },
  ] = await Promise.all([
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('scheme_subject_id', subjectId),
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('scheme_subject_id', subjectId)
      .eq('is_published', true),
    supabase
      .from('paper_comparison_groups')
      .select('id', { count: 'exact', head: true })
      .eq('scheme_subject_id', subjectId),
  ]);

  if (pErr || pubErr || cgErr) {
    throw new Error('Failed inspecting scheme subject dependencies.');
  }

  return {
    totalPapers: totalPapers || 0,
    publishedPapers: publishedPapers || 0,
    comparisonGroups: comparisonGroups || 0,
  };
}

export async function getOfferingDependencies(offeringId) {
  const { data: offering, error: offErr } = await supabase
    .from('institution_course_offerings')
    .select('id, institution_id, academic_program_id')
    .eq('id', offeringId)
    .maybeSingle();

  if (offErr || !offering) {
    return { adoptions: 0, localSubjects: 0, totalPapers: 0, publishedPapers: 0 };
  }

  const [
    { count: adoptions, error: aErr },
    { count: localSubjects, error: lErr },
    { count: totalPapers, error: pErr },
    { count: publishedPapers, error: pubErr },
  ] = await Promise.all([
    supabase
      .from('offering_scheme_adoptions')
      .select('id', { count: 'exact', head: true })
      .eq('institution_course_offering_id', offeringId),
    supabase
      .from('offering_local_subjects')
      .select('id', { count: 'exact', head: true })
      .eq('institution_course_offering_id', offeringId),
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('conducting_institution_id', offering.institution_id)
      .eq('academic_program_id', offering.academic_program_id),
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('conducting_institution_id', offering.institution_id)
      .eq('academic_program_id', offering.academic_program_id)
      .eq('is_published', true),
  ]);

  if (aErr || lErr || pErr || pubErr) {
    throw new Error('Failed inspecting course offering dependencies.');
  }

  return {
    adoptions: adoptions || 0,
    localSubjects: localSubjects || 0,
    totalPapers: totalPapers || 0,
    publishedPapers: publishedPapers || 0,
  };
}

export async function getAdoptionDependencies(institutionId, academicSchemeId) {
  const [
    { count: totalPapers, error: pErr },
    { count: publishedPapers, error: pubErr },
  ] = await Promise.all([
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('conducting_institution_id', institutionId)
      .eq('academic_scheme_id', academicSchemeId),
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('conducting_institution_id', institutionId)
      .eq('academic_scheme_id', academicSchemeId)
      .eq('is_published', true),
  ]);

  if (pErr || pubErr) {
    throw new Error('Failed inspecting scheme adoption dependencies.');
  }

  return {
    totalPapers: totalPapers || 0,
    publishedPapers: publishedPapers || 0,
  };
}

export async function getLocalSubjectDependencies(localSubjectId) {
  const [
    { count: totalPapers, error: pErr },
    { count: publishedPapers, error: pubErr },
    { count: comparisonGroups, error: cgErr },
  ] = await Promise.all([
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('offering_local_subject_id', localSubjectId),
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('offering_local_subject_id', localSubjectId)
      .eq('is_published', true),
    supabase
      .from('paper_comparison_groups')
      .select('id', { count: 'exact', head: true })
      .eq('offering_local_subject_id', localSubjectId),
  ]);

  if (pErr || pubErr || cgErr) {
    throw new Error('Failed inspecting local subject dependencies.');
  }

  return {
    totalPapers: totalPapers || 0,
    publishedPapers: publishedPapers || 0,
    comparisonGroups: comparisonGroups || 0,
  };
}

export async function getAssessmentTypeDependencies(assessmentTypeId) {
  const [
    { count: totalPapers, error: pErr },
    { count: publishedPapers, error: pubErr },
    { count: comparisonGroups, error: cgErr },
  ] = await Promise.all([
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('assessment_type_id', assessmentTypeId),
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('assessment_type_id', assessmentTypeId)
      .eq('is_published', true),
    supabase
      .from('paper_comparison_groups')
      .select('id', { count: 'exact', head: true })
      .eq('assessment_type_id', assessmentTypeId),
  ]);

  if (pErr || pubErr || cgErr) {
    throw new Error('Failed inspecting assessment type dependencies.');
  }

  return {
    totalPapers: totalPapers || 0,
    publishedPapers: publishedPapers || 0,
    comparisonGroups: comparisonGroups || 0,
  };
}

function buildCountMap(rows = [], keyField, predicate = null) {
  const map = {};
  for (const row of rows) {
    const k = row?.[keyField];
    if (!k) continue;
    if (predicate && !predicate(row)) continue;
    map[k] = (map[k] || 0) + 1;
  }
  return map;
}

/**
 * Unified role-scoped loader for /admin/curriculum and GET /api/admin/{programs,schemes,...}.
 * Enforces strict single-institution boundary for institution_admin and read-only boundary for paper_editor.
 */
export async function getCurriculumDataForSession(session, { institutionId = null } = {}) {
  const scope = resolveCurriculumInstitutionScope(session, institutionId);
  if (!scope.allowed) {
    return scope;
  }

  let institutionsQuery = supabase
    .from('institutions')
    .select('id, code, name, short_name, institution_type, is_active')
    .order('name', { ascending: true });

  if (session.role !== 'super_admin') {
    institutionsQuery = institutionsQuery.or(
      `id.eq.${scope.institutionId},and(is_active.eq.true,institution_type.in.(university,autonomous_college))`
    );
  }

  let offeringsQuery = supabase
    .from('institution_course_offerings')
    .select(
      `
      id, institution_id, academic_program_id, awarding_institution_id, examination_authority_id,
      code, display_name, is_active, created_at, updated_at,
      institution:institutions!institution_course_offerings_institution_id_fkey(id, code, name, short_name, institution_type),
      program:academic_programs(id, code, name, award_name, degree_level),
      awarding_institution:institutions!institution_course_offerings_awarding_institution_id_fkey(id, code, name, short_name),
      examination_authority:institutions!institution_course_offerings_examination_authority_id_fkey(id, code, name, short_name)
    `
    )
    .order('created_at', { ascending: false });

  if (scope.institutionId) {
    offeringsQuery = offeringsQuery.eq('institution_id', scope.institutionId);
  }

  let assessmentTypesQuery = supabase
    .from('assessment_types')
    .select(
      `
      id, examination_category_id, institution_id, code, name, display_order, is_active, created_at,
      category:examination_categories(id, category_code, display_name),
      institution:institutions(id, code, name, short_name)
    `
    )
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });

  if (scope.institutionId) {
    assessmentTypesQuery = assessmentTypesQuery.eq('institution_id', scope.institutionId);
  }

  const [
    { data: institutions = [], error: instErr },
    { data: programs = [], error: progErr },
    { data: schemes = [], error: schErr },
    { data: semesters = [], error: semErr },
    { data: schemeSubjects = [], error: subErr },
    { data: offerings = [], error: offErr },
    { data: assessmentTypes = [], error: assErr },
    { data: examinationCategories = [], error: catErr },
  ] = await Promise.all([
    institutionsQuery,
    supabase
      .from('academic_programs')
      .select('id, code, name, award_name, degree_level, description, is_active, created_at, updated_at')
      .order('name', { ascending: true }),
    supabase
      .from('academic_schemes')
      .select(
        `
        id, code, name, description, authority_institution_id, academic_program_id,
        effective_batch_start, effective_batch_end, is_active, metadata, created_at, updated_at,
        authority:institutions!academic_schemes_authority_institution_id_fkey(id, code, name, short_name, institution_type),
        program:academic_programs(id, code, name, award_name)
      `
      )
      .order('name', { ascending: true }),
    supabase
      .from('semesters')
      .select('id, academic_scheme_id, semester_number, name, display_order, created_at')
      .order('semester_number', { ascending: true }),
    supabase
      .from('scheme_subjects')
      .select(
        'id, academic_scheme_id, semester_id, subject_code, subject_name, subject_type, credits, syllabus_unit_count, is_active, created_at, updated_at'
      )
      .order('subject_code', { ascending: true }),
    offeringsQuery,
    assessmentTypesQuery,
    supabase
      .from('examination_categories')
      .select('id, category_code, display_name')
      .order('category_code', { ascending: true }),
  ]);

  if (instErr || progErr || schErr || semErr || subErr || offErr || assErr || catErr) {
    throw new Error('Failed loading curriculum structures from database.');
  }

  const offeringIds = (offerings || []).map((o) => o.id);
  let adoptions = [];
  let localSubjects = [];

  if (offeringIds.length > 0) {
    const [{ data: adData = [], error: adErr }, { data: lsData = [], error: lsErr }] =
      await Promise.all([
        supabase
          .from('offering_scheme_adoptions')
          .select(
            `
            id, institution_course_offering_id, academic_scheme_id, batch_start, batch_end, is_current, created_at,
            scheme:academic_schemes(
              id, code, name, effective_batch_start, effective_batch_end, is_active,
              authority:institutions!academic_schemes_authority_institution_id_fkey(id, code, name, short_name)
            )
          `
          )
          .in('institution_course_offering_id', offeringIds)
          .order('batch_start', { ascending: false }),
        supabase
          .from('offering_local_subjects')
          .select(
            `
            id, institution_course_offering_id, semester_id, subject_code, subject_name,
            subject_type, credits, is_active, created_at, updated_at,
            semester:semesters(id, academic_scheme_id, semester_number, name)
          `
          )
          .in('institution_course_offering_id', offeringIds)
          .order('subject_code', { ascending: true }),
      ]);

    if (adErr || lsErr) {
      throw new Error('Failed loading offering adoptions or local subjects.');
    }
    adoptions = adData || [];
    localSubjects = lsData || [];
  }

  // Dependency summaries (papers + comparison groups + global adoption counts)
  let papersQuery = supabase
    .from('papers')
    .select(
      'id, conducting_institution_id, academic_program_id, academic_scheme_id, scheme_subject_id, offering_local_subject_id, assessment_type_id, is_published'
    );
  let groupsQuery = supabase
    .from('paper_comparison_groups')
    .select(
      'id, conducting_institution_id, academic_scheme_id, scheme_subject_id, offering_local_subject_id, assessment_type_id'
    );

  if (scope.institutionId) {
    papersQuery = papersQuery.eq('conducting_institution_id', scope.institutionId);
    groupsQuery = groupsQuery.eq('conducting_institution_id', scope.institutionId);
  }

  const [
    { data: paperRows = [] },
    { data: groupRows = [] },
    { data: globalAdoptions = [] },
    { data: globalOfferings = [] },
  ] = await Promise.all([
    papersQuery,
    groupsQuery,
    supabase
      .from('offering_scheme_adoptions')
      .select('id, academic_scheme_id'),
    supabase
      .from('institution_course_offerings')
      .select('id, academic_program_id'),
  ]);

  const dependencies = {
    schemesByProgram: buildCountMap(schemes, 'academic_program_id'),
    offeringsByProgram: buildCountMap(globalOfferings, 'academic_program_id'),
    publishedByProgram: buildCountMap(paperRows, 'academic_program_id', (r) => r.is_published),
    adoptionsByScheme: buildCountMap(globalAdoptions, 'academic_scheme_id'),
    semestersByScheme: buildCountMap(semesters, 'academic_scheme_id'),
    subjectsByScheme: buildCountMap(schemeSubjects, 'academic_scheme_id'),
    publishedByScheme: buildCountMap(paperRows, 'academic_scheme_id', (r) => r.is_published),
    groupsByScheme: buildCountMap(groupRows, 'academic_scheme_id'),
    publishedBySchemeSubject: buildCountMap(paperRows, 'scheme_subject_id', (r) => r.is_published),
    groupsBySchemeSubject: buildCountMap(groupRows, 'scheme_subject_id'),
    adoptionsByOffering: buildCountMap(adoptions, 'institution_course_offering_id'),
    localSubjectsByOffering: buildCountMap(localSubjects, 'institution_course_offering_id'),
    publishedByLocalSubject: buildCountMap(
      paperRows,
      'offering_local_subject_id',
      (r) => r.is_published
    ),
    groupsByLocalSubject: buildCountMap(groupRows, 'offering_local_subject_id'),
    publishedByAssessmentType: buildCountMap(
      paperRows,
      'assessment_type_id',
      (r) => r.is_published
    ),
    groupsByAssessmentType: buildCountMap(groupRows, 'assessment_type_id'),
  };

  return {
    allowed: true,
    role: session.role,
    scopedInstitutionId: scope.institutionId,
    canWriteGlobal: scope.canWriteGlobal,
    canWriteInstitutionOwned: scope.canWriteInstitutionOwned,
    institutions: institutions || [],
    programs: programs || [],
    schemes: schemes || [],
    semesters: semesters || [],
    schemeSubjects: schemeSubjects || [],
    offerings: offerings || [],
    adoptions,
    localSubjects,
    assessmentTypes: assessmentTypes || [],
    examinationCategories: examinationCategories || [],
    dependencies,
  };
}
