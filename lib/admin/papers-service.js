import 'server-only';
import { supabase } from '../supabase.js';
import { UUID_REGEX } from '../admin-auth.js';
import { getCurriculumDataForSession } from './curriculum-service.js';
import {
  evaluatePaperDeletionSafety,
  PAPER_MANAGEMENT_ROLES,
} from './paper-guards.js';

function sanitizeSearchTerm(raw) {
  return String(raw || '')
    .trim()
    .replace(/[,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getScopedInstitutionSet(session) {
  const roles = Array.isArray(session?.roles) ? session.roles : [];
  const isSuperAdmin =
    session?.role === 'super_admin' || roles.some((r) => r.role === 'super_admin');
  const allowedInstIds = Array.from(
    new Set(
      [
        session?.institutionId,
        ...roles
          .filter((r) => r.role === 'institution_admin' || r.role === 'paper_editor')
          .map((r) => r.institution_id),
      ].filter(Boolean)
    )
  );
  return { isSuperAdmin, allowedInstIds };
}

/**
 * Queries admin papers list with strict role scoping, multi-facet filtering,
 * search, visibility overrides, and AI deletion-safety status.
 */
export async function getAdminPapersListForSession(
  session,
  {
    institutionId = null,
    programId = null,
    schemeId = null,
    semesterId = null,
    subjectId = null,
    schemeSubjectId = null,
    localSubjectId = null,
    examinationCategory = null,
    examinationYear = null,
    isPublished = null,
    studentCategory = null,
    q = '',
    limit = 50,
    offset = 0,
  } = {}
) {
  if (!session || session.status !== 'authorized' || !PAPER_MANAGEMENT_ROLES.includes(session.role)) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Insufficient administrative privileges.',
    };
  }

  const { isSuperAdmin, allowedInstIds } = getScopedInstitutionSet(session);
  if (!isSuperAdmin && allowedInstIds.length === 0) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: No administrative institution scope found.',
    };
  }

  if (institutionId && !UUID_REGEX.test(institutionId)) {
    return { allowed: false, status: 400, error: "Invalid 'institution_id' UUID." };
  }
  if (!isSuperAdmin && institutionId && !allowedInstIds.includes(institutionId)) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Insufficient administrative privileges for this institution.',
    };
  }

  const normalizedLimit = Math.min(Math.max(parseInt(String(limit || '50'), 10) || 50, 1), 100);
  const normalizedOffset = Math.max(parseInt(String(offset || '0'), 10) || 0, 0);

  // Resolve optional examination_category code -> UUID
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
      if (!cat) {
        return {
          allowed: true,
          total: 0,
          limit: normalizedLimit,
          offset: normalizedOffset,
          papers: [],
        };
      }
      resolvedCategoryId = cat.id;
    }
  }

  // Optional student_category filter (query join table separately so paper_student_categories array stays complete)
  let categoryMatchedPaperIds = null;
  if (studentCategory === 'regular' || studentCategory === 'private') {
    const { data: pscRows = [], error: pscErr } = await supabase
      .from('paper_student_categories')
      .select('paper_id')
      .eq('student_category', studentCategory);

    if (pscErr) {
      throw new Error(`Failed filtering by student category: ${pscErr.message}`);
    }
    categoryMatchedPaperIds = Array.from(new Set(pscRows.map((r) => r.paper_id)));
    if (categoryMatchedPaperIds.length === 0) {
      return {
        allowed: true,
        total: 0,
        limit: normalizedLimit,
        offset: normalizedOffset,
        papers: [],
      };
    }
  }

  // Optional search across paper columns and related entities
  const searchTerm = sanitizeSearchTerm(q);
  let searchOrClauses = null;
  if (searchTerm) {
    const likePattern = `%${searchTerm}%`;
    const [
      { data: matchedSchemeSubjs = [] },
      { data: matchedLocalSubjs = [] },
      { data: matchedInsts = [] },
      { data: matchedProgs = [] },
      { data: matchedSchemes = [] },
    ] = await Promise.all([
      supabase
        .from('scheme_subjects')
        .select('id')
        .or(`subject_name.ilike.${likePattern},subject_code.ilike.${likePattern}`),
      supabase
        .from('offering_local_subjects')
        .select('id')
        .or(`subject_name.ilike.${likePattern},subject_code.ilike.${likePattern}`),
      supabase
        .from('institutions')
        .select('id')
        .or(`name.ilike.${likePattern},code.ilike.${likePattern},short_name.ilike.${likePattern}`),
      supabase
        .from('academic_programs')
        .select('id')
        .or(`name.ilike.${likePattern},code.ilike.${likePattern}`),
      supabase
        .from('academic_schemes')
        .select('id')
        .or(`name.ilike.${likePattern},code.ilike.${likePattern}`),
    ]);

    const clauses = [
      `original_filename.ilike.${likePattern}`,
      `title.ilike.${likePattern}`,
      `examination_session.ilike.${likePattern}`,
      `storage_path.ilike.${likePattern}`,
    ];
    if (matchedSchemeSubjs.length > 0) {
      clauses.push(`scheme_subject_id.in.(${matchedSchemeSubjs.map((r) => r.id).join(',')})`);
    }
    if (matchedLocalSubjs.length > 0) {
      clauses.push(
        `offering_local_subject_id.in.(${matchedLocalSubjs.map((r) => r.id).join(',')})`
      );
    }
    if (matchedInsts.length > 0) {
      clauses.push(`conducting_institution_id.in.(${matchedInsts.map((r) => r.id).join(',')})`);
    }
    if (matchedProgs.length > 0) {
      clauses.push(`academic_program_id.in.(${matchedProgs.map((r) => r.id).join(',')})`);
    }
    if (matchedSchemes.length > 0) {
      clauses.push(`academic_scheme_id.in.(${matchedSchemes.map((r) => r.id).join(',')})`);
    }
    searchOrClauses = clauses.join(',');
  }

  let query = supabase.from('papers').select(
    `
      id,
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
      title,
      storage_bucket,
      storage_path,
      original_filename,
      mime_type,
      file_size_bytes,
      checksum_sha256,
      download_count,
      is_published,
      published_at,
      created_at,
      updated_at,
      institution:institutions!papers_conducting_institution_id_fkey(id, code, name, short_name, institution_type),
      program:academic_programs(id, code, name, award_name),
      scheme:academic_schemes(id, code, name),
      semester:semesters(id, semester_number, name),
      assessment_type:assessment_types(id, code, name),
      examination_category:examination_categories(id, category_code, display_name),
      scheme_subject:scheme_subjects(id, subject_name, subject_code),
      offering_local_subject:offering_local_subjects(id, subject_name, subject_code),
      student_categories:paper_student_categories(student_category),
      visibility_overrides:paper_institution_visibility(
        institution_id,
        source,
        decision,
        reason,
        updated_at,
        institution:institutions(id, code, name, short_name)
      ),
      paper_intelligence(id, status, processed_at, error_message)
    `,
    { count: 'exact' }
  );

  // Institution scope enforcement
  if (!isSuperAdmin) {
    query = query.in('conducting_institution_id', allowedInstIds);
  } else if (institutionId) {
    query = query.eq('conducting_institution_id', institutionId);
  }

  if (programId && UUID_REGEX.test(programId)) {
    query = query.eq('academic_program_id', programId);
  }
  if (schemeId && UUID_REGEX.test(schemeId)) {
    query = query.eq('academic_scheme_id', schemeId);
  }
  if (semesterId && UUID_REGEX.test(semesterId)) {
    query = query.eq('semester_id', semesterId);
  }
  if (schemeSubjectId && UUID_REGEX.test(schemeSubjectId)) {
    query = query.eq('scheme_subject_id', schemeSubjectId);
  } else if (localSubjectId && UUID_REGEX.test(localSubjectId)) {
    query = query.eq('offering_local_subject_id', localSubjectId);
  } else if (subjectId && UUID_REGEX.test(subjectId)) {
    query = query.or(`scheme_subject_id.eq.${subjectId},offering_local_subject_id.eq.${subjectId}`);
  }
  if (resolvedCategoryId) {
    query = query.eq('examination_category_id', resolvedCategoryId);
  }
  if (examinationYear !== null && examinationYear !== undefined && examinationYear !== '') {
    const parsedYear = Number(examinationYear);
    if (Number.isInteger(parsedYear)) {
      query = query.eq('examination_year', parsedYear);
    }
  }
  if (isPublished === 'true' || isPublished === true) {
    query = query.eq('is_published', true);
  } else if (isPublished === 'false' || isPublished === false) {
    query = query.eq('is_published', false);
  }
  if (categoryMatchedPaperIds) {
    query = query.in('id', categoryMatchedPaperIds);
  }
  if (searchOrClauses) {
    query = query.or(searchOrClauses);
  }

  query = query
    .order('created_at', { ascending: false })
    .range(normalizedOffset, normalizedOffset + normalizedLimit - 1);

  const { data: papers = [], count, error: listErr } = await query;
  if (listErr) {
    throw new Error(`Failed retrieving papers list: ${listErr.message}`);
  }

  // Enrich returned page with latest AI processing job & hard-delete safety evaluation
  const paperIds = (papers || []).map((p) => p.id);
  const jobsByPaperId = new Map();
  const activeOrCompletedByPaperId = new Map();

  if (paperIds.length > 0) {
    const { data: jobRows = [] } = await supabase
      .from('paper_processing_jobs')
      .select('id, paper_id, status, attempt_count, error_message, created_at, updated_at, finished_at')
      .in('paper_id', paperIds)
      .eq('job_type', 'paper_extraction')
      .order('created_at', { ascending: false });

    for (const job of jobRows || []) {
      if (!jobsByPaperId.has(job.paper_id)) {
        jobsByPaperId.set(job.paper_id, job);
      }
      if (job.status === 'processing' || job.status === 'completed') {
        activeOrCompletedByPaperId.set(
          job.paper_id,
          (activeOrCompletedByPaperId.get(job.paper_id) || 0) + 1
        );
      }
    }
  }

  const enrichedPapers = (papers || []).map((p) => {
    const intel = Array.isArray(p.paper_intelligence)
      ? p.paper_intelligence[0] || null
      : p.paper_intelligence || null;
    const latestJob = jobsByPaperId.get(p.id) || null;
    const activeOrCompletedCount = activeOrCompletedByPaperId.get(p.id) || 0;
    const deletionSafety = evaluatePaperDeletionSafety({
      paper: p,
      hasIntelligence: Boolean(intel),
      activeOrCompletedJobCount: activeOrCompletedCount,
    });

    return {
      ...p,
      paper_intelligence: intel,
      latest_ai_job: latestJob,
      can_hard_delete: deletionSafety.allowed,
      hard_delete_blocked_reason: deletionSafety.reason,
      hard_delete_blocked_message: deletionSafety.error,
    };
  });

  return {
    allowed: true,
    total: count || 0,
    limit: normalizedLimit,
    offset: normalizedOffset,
    papers: enrichedPapers,
  };
}

/**
 * Loads initial bootstrap payload for /admin/papers (curriculum data, institution picker options,
 * and initial page of scoped papers).
 */
export async function getPapersConsoleBootstrapForSession(session) {
  const isSuperAdmin = session?.role === 'super_admin';

  const [curriculum, listResult, activeInstRes] = await Promise.all([
    getCurriculumDataForSession(session),
    getAdminPapersListForSession(session, { limit: 25, offset: 0 }),
    isSuperAdmin
      ? supabase
          .from('institutions')
          .select('id, code, name, short_name, institution_type, is_active')
          .eq('is_active', true)
          .order('name', { ascending: true })
      : Promise.resolve({ data: [] }),
  ]);

  if (!curriculum.allowed) {
    return curriculum;
  }
  if (!listResult.allowed) {
    return listResult;
  }

  const scopedInstitutions = isSuperAdmin
    ? curriculum.institutions
    : curriculum.institutions.filter((i) => i.id === session.institutionId);

  const allActiveInstitutions = isSuperAdmin
    ? activeInstRes?.data || []
    : scopedInstitutions;

  let scopedSchemes = curriculum.schemes;
  let scopedPrograms = curriculum.programs;
  let scopedSemesters = curriculum.semesters;
  let scopedSchemeSubjects = curriculum.schemeSubjects;

  if (!isSuperAdmin) {
    const allowedSchemeIds = new Set([
      ...curriculum.adoptions.map((a) => a.academic_scheme_id),
      ...curriculum.schemes
        .filter((s) => s.authority_institution_id === session.institutionId)
        .map((s) => s.id),
    ]);
    scopedSchemes = curriculum.schemes.filter((s) => allowedSchemeIds.has(s.id));

    const allowedProgramIds = new Set([
      ...curriculum.offerings.map((o) => o.academic_program_id),
      ...scopedSchemes.map((s) => s.academic_program_id),
    ]);
    scopedPrograms = curriculum.programs.filter((p) => allowedProgramIds.has(p.id));
    scopedSemesters = curriculum.semesters.filter((sem) =>
      allowedSchemeIds.has(sem.academic_scheme_id)
    );
    scopedSchemeSubjects = curriculum.schemeSubjects.filter((sub) =>
      allowedSchemeIds.has(sub.academic_scheme_id)
    );
  }

  return {
    allowed: true,
    role: session.role,
    scopedInstitutionId: isSuperAdmin ? null : session.institutionId,
    scopedInstitutions,
    allActiveInstitutions,
    programs: scopedPrograms,
    schemes: scopedSchemes,
    semesters: scopedSemesters,
    schemeSubjects: scopedSchemeSubjects,
    offerings: curriculum.offerings,
    adoptions: curriculum.adoptions,
    localSubjects: curriculum.localSubjects,
    assessmentTypes: curriculum.assessmentTypes,
    examinationCategories: curriculum.examinationCategories,
    initialList: {
      papers: listResult.papers,
      total: listResult.total,
      limit: listResult.limit,
      offset: listResult.offset,
    },
  };
}
