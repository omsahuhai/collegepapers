import 'server-only';
import { supabase } from '../supabase.js';
import { UUID_REGEX } from '../admin-auth.js';
import { writeAdminAuditLog } from './audit.js';
import { parsePositiveIntEnv } from '../ai/assistant.js';
import { isAiPaused } from '../ai/pause-state.js';
import { canRoleManageInstitutionPaper } from './paper-guards.js';
import {
  buildQuestionHierarchyTree,
  canReadAiAnalytics,
  canRetryAiJob,
  evaluateManualJobRetryEligibility,
  getKolkataDateString,
  resolveScopedAiInstitutionFilter,
  summarizeJobStatusCounts,
  summarizeQuotaAndLedger,
} from './ai-analytics-guards.js';

function applyNullableEq(query, column, value) {
  return value === null || value === undefined ? query.is(column, null) : query.eq(column, value);
}

export function buildComparisonGroupIdentityKey(record) {
  if (!record) return '';
  return [
    record.conducting_institution_id || '',
    record.examination_category_id || '',
    record.academic_program_id || '',
    record.academic_scheme_id || '',
    record.semester_id || '',
    record.scheme_subject_id || '',
    record.offering_local_subject_id || '',
    record.assessment_type_id || '',
  ].join('|');
}

function formatGroupDisplayLabel(group) {
  const subject = group.scheme_subject || group.offering_local_subject;
  const subjText = subject
    ? `${subject.subject_name} (${subject.subject_code})`
    : 'Unknown Subject';
  const catText = group.examination_category?.display_name || 'Exam';
  const assessText = group.assessment_type?.name ? ` · ${group.assessment_type.name}` : '';
  const progText = group.program?.code || '';
  const schemeText = group.scheme?.code || '';
  const semText = group.semester?.semester_number ? `Sem ${group.semester.semester_number}` : '';
  return {
    title: subjText,
    subtitle: [group.institution?.short_name || group.institution?.name, progText, schemeText, semText, `${catText}${assessText}`]
      .filter(Boolean)
      .join(' · '),
  };
}

/**
 * PART A: Per-paper AI intelligence, hierarchical question tree, processing job history,
 * and comparison group link, strictly scoped to conducting_institution_id for non-super_admin.
 */
export async function getPaperIntelligenceDetailForSession(session, paperId) {
  if (!canReadAiAnalytics(session)) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Insufficient administrative privileges.',
    };
  }
  if (!paperId || !UUID_REGEX.test(paperId)) {
    return { allowed: true, found: false, status: 404, error: 'Invalid paper ID.' };
  }

  const { data: paper, error: paperErr } = await supabase
    .from('papers')
    .select(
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
      original_filename,
      file_size_bytes,
      checksum_sha256,
      is_published,
      published_at,
      created_at,
      institution:institutions!papers_conducting_institution_id_fkey(id, code, name, short_name, institution_type),
      program:academic_programs(id, code, name, award_name),
      scheme:academic_schemes(id, code, name),
      semester:semesters(id, semester_number, name),
      examination_category:examination_categories(id, category_code, display_name),
      assessment_type:assessment_types(id, code, name),
      scheme_subject:scheme_subjects(id, subject_code, subject_name),
      offering_local_subject:offering_local_subjects(id, subject_code, subject_name)
    `
    )
    .eq('id', paperId)
    .maybeSingle();

  if (paperErr) {
    throw new Error(`Failed loading paper ${paperId}: ${paperErr.message}`);
  }
  if (!paper) {
    return { allowed: true, found: false, status: 404, error: 'Paper not found.' };
  }

  if (!canRoleManageInstitutionPaper(session, paper.conducting_institution_id)) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Insufficient administrative privileges for this institution.',
    };
  }

  let groupQuery = supabase
    .from('paper_comparison_groups')
    .select(
      `
      id,
      needs_recompute,
      last_computed_at,
      created_at,
      group_analytics(id, schema_version, computed_at)
    `
    )
    .eq('conducting_institution_id', paper.conducting_institution_id)
    .eq('examination_category_id', paper.examination_category_id)
    .eq('academic_program_id', paper.academic_program_id)
    .eq('academic_scheme_id', paper.academic_scheme_id)
    .eq('semester_id', paper.semester_id);

  groupQuery = applyNullableEq(groupQuery, 'scheme_subject_id', paper.scheme_subject_id);
  groupQuery = applyNullableEq(
    groupQuery,
    'offering_local_subject_id',
    paper.offering_local_subject_id
  );
  groupQuery = applyNullableEq(groupQuery, 'assessment_type_id', paper.assessment_type_id);

  const [
    { data: intelligence, error: intelErr },
    { data: jobs = [], error: jobsErr },
    { data: comparisonGroup, error: groupErr },
  ] = await Promise.all([
    supabase
      .from('paper_intelligence')
      .select(
        'id, paper_id, status, summary, syllabus_weightage, topic_frequency, model_provider, model_name, prompt_version, schema_version, document_quality, source_checksum, error_message, processed_at, created_at, updated_at'
      )
      .eq('paper_id', paperId)
      .maybeSingle(),
    supabase
      .from('paper_processing_jobs')
      .select(
        'id, job_type, paper_id, status, attempt_count, max_attempts, scheduled_at, started_at, finished_at, lease_expires_at, worker_run_id, source_checksum, error_message, created_at, updated_at'
      )
      .eq('paper_id', paperId)
      .eq('job_type', 'paper_extraction')
      .order('created_at', { ascending: false }),
    groupQuery.maybeSingle(),
  ]);

  if (intelErr || jobsErr || groupErr) {
    throw new Error('Failed loading paper AI intelligence records.');
  }

  let questions = [];
  if (intelligence?.id) {
    const { data: qRows = [], error: qErr } = await supabase
      .from('paper_questions')
      .select(
        'id, paper_intelligence_id, parent_question_id, or_group_id, question_cluster_id, question_number, question_text, normalized_text, marks, section_label, unit_reference, topic_tags, display_order, question_type, confidence, extra_data, metadata, created_at'
      )
      .eq('paper_intelligence_id', intelligence.id)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (qErr) {
      throw new Error(`Failed loading paper questions: ${qErr.message}`);
    }
    questions = qRows || [];
  }

  const questionTree = buildQuestionHierarchyTree(questions);

  const activeJobExists = (jobs || []).some(
    (j) => j.status === 'pending' || j.status === 'processing'
  );

  const aiPaused = isAiPaused();

  return {
    allowed: true,
    found: true,
    readOnly: session.role !== 'super_admin',
    canRetry: session.role === 'super_admin',
    aiPaused,
    paper,
    intelligence: intelligence || null,
    questions,
    questionTree,
    jobs: (jobs || []).map((j) => ({
      ...j,
      can_retry:
        !aiPaused &&
        session.role === 'super_admin' &&
        (j.status === 'dead_letter' || j.status === 'failed') &&
        !activeJobExists,
    })),
    comparisonGroup: comparisonGroup
      ? {
          ...comparisonGroup,
          group_analytics: Array.isArray(comparisonGroup.group_analytics)
            ? comparisonGroup.group_analytics[0] || null
            : comparisonGroup.group_analytics || null,
        }
      : null,
  };
}

/**
 * PART B: AI Pipeline dashboard (queue health by job_type & status, dead-letter review list,
 * recent job feed, and super_admin-only global Gemini daily budget view).
 */
export async function getAiPipelineDashboardForSession(
  session,
  { institutionId = null } = {}
) {
  if (institutionId && !UUID_REGEX.test(institutionId)) {
    return { allowed: false, status: 400, error: "Query param 'institution_id' must be a valid UUID." };
  }

  const scope = resolveScopedAiInstitutionFilter(session, institutionId);
  if (!scope.allowed) return scope;

  // 1. Load scoped institutions & papers belonging to the caller's scope
  let instQuery = supabase
    .from('institutions')
    .select('id, code, name, short_name, institution_type, is_active')
    .order('name', { ascending: true });
  if (scope.institutionId) {
    instQuery = instQuery.eq('id', scope.institutionId);
  }

  let papersQuery = supabase
    .from('papers')
    .select(
      `
      id,
      conducting_institution_id,
      examination_category_id,
      academic_program_id,
      academic_scheme_id,
      semester_id,
      scheme_subject_id,
      offering_local_subject_id,
      assessment_type_id,
      examination_session,
      examination_year,
      original_filename,
      is_published,
      institution:institutions!papers_conducting_institution_id_fkey(id, code, name, short_name),
      scheme_subject:scheme_subjects(subject_code, subject_name),
      offering_local_subject:offering_local_subjects(subject_code, subject_name)
    `
    );
  if (scope.institutionId) {
    papersQuery = papersQuery.eq('conducting_institution_id', scope.institutionId);
  }

  let groupsQuery = supabase
    .from('paper_comparison_groups')
    .select(
      `
      id,
      conducting_institution_id,
      examination_category_id,
      academic_program_id,
      academic_scheme_id,
      semester_id,
      scheme_subject_id,
      offering_local_subject_id,
      assessment_type_id,
      needs_recompute,
      last_computed_at,
      institution:institutions(id, code, name, short_name),
      examination_category:examination_categories(id, category_code, display_name),
      program:academic_programs(id, code, name),
      scheme:academic_schemes(id, code, name),
      semester:semesters(id, semester_number, name),
      scheme_subject:scheme_subjects(id, subject_code, subject_name),
      offering_local_subject:offering_local_subjects(id, subject_code, subject_name),
      assessment_type:assessment_types(id, code, name)
    `
    );
  if (scope.institutionId) {
    groupsQuery = groupsQuery.eq('conducting_institution_id', scope.institutionId);
  }

  const [{ data: institutions = [] }, { data: scopedPapers = [] }, { data: candidateGroups = [] }] =
    await Promise.all([instQuery, papersQuery, groupsQuery]);

  const paperMap = new Map();
  const groupKeysWithPapers = new Set();
  for (const p of scopedPapers || []) {
    paperMap.set(p.id, p);
    groupKeysWithPapers.add(buildComparisonGroupIdentityKey(p));
  }

  // Scoped roles see comparison groups that contain at least one paper from their institution
  const visibleGroups = (candidateGroups || []).filter((g) => {
    if (scope.isGlobal && !scope.institutionId) return true;
    return groupKeysWithPapers.has(buildComparisonGroupIdentityKey(g));
  });

  const groupMap = new Map();
  for (const g of visibleGroups) {
    groupMap.set(g.id, g);
  }

  const paperIds = [...paperMap.keys()];
  const groupIds = [...groupMap.keys()];

  const fetchExtractionJobs = async () => {
    if (scope.isGlobal && !scope.institutionId) {
      const { data = [], error } = await supabase
        .from('paper_processing_jobs')
        .select(
          'id, job_type, paper_id, target_comparison_group_id, status, attempt_count, max_attempts, scheduled_at, started_at, finished_at, lease_expires_at, error_message, created_at, updated_at'
        )
        .eq('job_type', 'paper_extraction')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    }
    if (paperIds.length === 0) return [];
    const results = [];
    for (let i = 0; i < paperIds.length; i += 150) {
      const { data = [], error } = await supabase
        .from('paper_processing_jobs')
        .select(
          'id, job_type, paper_id, target_comparison_group_id, status, attempt_count, max_attempts, scheduled_at, started_at, finished_at, lease_expires_at, error_message, created_at, updated_at'
        )
        .eq('job_type', 'paper_extraction')
        .in('paper_id', paperIds.slice(i, i + 150))
        .order('created_at', { ascending: false });
      if (error) throw error;
      results.push(...(data || []));
    }
    return results;
  };

  const fetchGroupJobs = async () => {
    if (scope.isGlobal && !scope.institutionId) {
      const { data = [], error } = await supabase
        .from('paper_processing_jobs')
        .select(
          'id, job_type, paper_id, target_comparison_group_id, status, attempt_count, max_attempts, scheduled_at, started_at, finished_at, lease_expires_at, error_message, created_at, updated_at'
        )
        .eq('job_type', 'group_analysis')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    }
    if (groupIds.length === 0) return [];
    const results = [];
    for (let i = 0; i < groupIds.length; i += 150) {
      const { data = [], error } = await supabase
        .from('paper_processing_jobs')
        .select(
          'id, job_type, paper_id, target_comparison_group_id, status, attempt_count, max_attempts, scheduled_at, started_at, finished_at, lease_expires_at, error_message, created_at, updated_at'
        )
        .eq('job_type', 'group_analysis')
        .in('target_comparison_group_id', groupIds.slice(i, i + 150))
        .order('created_at', { ascending: false });
      if (error) throw error;
      results.push(...(data || []));
    }
    return results;
  };

  const todayDateStr = getKolkataDateString();

  const [extractionJobs, groupJobs, budgetRes] = await Promise.all([
    fetchExtractionJobs(),
    fetchGroupJobs(),
    scope.isGlobal
      ? supabase
          .from('ai_provider_budget_daily')
          .select('id, budget_date, tokens_used, updated_at')
          .order('budget_date', { ascending: false })
          .limit(14)
      : Promise.resolve({ data: null }),
  ]);

  const allJobs = [...extractionJobs, ...groupJobs].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  // Track latest/active status per target to prevent duplicate retry attempts on dead-letter items
  const activeTargetSet = new Set();
  const latestJobByTarget = new Map();
  for (const job of allJobs) {
    const targetKey =
      job.job_type === 'group_analysis'
        ? `group:${job.target_comparison_group_id}`
        : `paper:${job.paper_id}`;
    if (!latestJobByTarget.has(targetKey)) {
      latestJobByTarget.set(targetKey, job);
    }
    if (job.status === 'pending' || job.status === 'processing') {
      activeTargetSet.add(targetKey);
    }
  }

  const enrichJob = (job) => {
    const targetKey =
      job.job_type === 'group_analysis'
        ? `group:${job.target_comparison_group_id}`
        : `paper:${job.paper_id}`;
    const hasActiveReplacement = activeTargetSet.has(targetKey);
    const latestForTarget = latestJobByTarget.get(targetKey);

    if (job.job_type === 'group_analysis') {
      const grp = groupMap.get(job.target_comparison_group_id);
      const formatted = grp ? formatGroupDisplayLabel(grp) : { title: 'Comparison Group', subtitle: '' };
      return {
        ...job,
        target_label: formatted.title,
        target_subtitle: formatted.subtitle,
        target_href: job.target_comparison_group_id
          ? `/admin/analytics?group=${job.target_comparison_group_id}`
          : null,
        institution_name: grp?.institution?.name || null,
        has_active_replacement: hasActiveReplacement,
        latest_target_status: latestForTarget?.status || job.status,
        can_retry:
          scope.canRetry &&
          (job.status === 'dead_letter' || job.status === 'failed') &&
          !hasActiveReplacement,
      };
    }

    const paper = paperMap.get(job.paper_id);
    const subj = paper?.scheme_subject || paper?.offering_local_subject;
    return {
      ...job,
      target_label: paper?.original_filename || `Paper ${job.paper_id?.slice(0, 8)}`,
      target_subtitle: [
        paper?.institution?.short_name || paper?.institution?.name,
        subj ? `${subj.subject_name} (${subj.subject_code})` : null,
        paper ? `${paper.examination_session} (${paper.examination_year})` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      target_href: job.paper_id ? `/admin/papers/${job.paper_id}/intelligence` : null,
      paper_is_published: paper?.is_published ?? null,
      institution_name: paper?.institution?.name || null,
      has_active_replacement: hasActiveReplacement,
      latest_target_status: latestForTarget?.status || job.status,
      can_retry:
        scope.canRetry &&
        (job.status === 'dead_letter' || job.status === 'failed') &&
        !hasActiveReplacement &&
        Boolean(paper?.is_published),
    };
  };

  const deadLetterJobs = allJobs
    .filter((j) => j.status === 'dead_letter' || j.status === 'failed')
    .map(enrichJob);

  const recentJobs = allJobs.slice(0, 30).map(enrichJob);
  const queueCounts = summarizeJobStatusCounts(allJobs);

  let globalBudget = null;
  if (scope.isGlobal) {
    const budgetRows = budgetRes?.data || [];
    const todayRow = budgetRows.find((r) => r.budget_date === todayDateStr) || null;
    const configuredLimit = parsePositiveIntEnv(process.env.AI_GLOBAL_DAILY_TOKEN_BUDGET);
    globalBudget = {
      budget_date: todayDateStr,
      tokens_used_today: Number(todayRow?.tokens_used || 0),
      configured_daily_limit: configuredLimit,
      model_name: process.env.GEMINI_AI_MODEL?.trim() || null,
      recent_days: budgetRows,
    };
  }

  return {
    allowed: true,
    role: session.role,
    readOnly: scope.readOnly,
    canRetry: scope.canRetry,
    aiPaused: isAiPaused(),
    isGlobal: scope.isGlobal,
    scopedInstitutionId: scope.institutionId,
    institutions: institutions || [],
    queueCounts,
    deadLetterJobs,
    recentJobs,
    globalBudget,
  };
}

/**
 * PART B Action: Manually re-enqueues a dead_letter or failed job (super_admin ONLY).
 * Preserves the failed/dead_letter row as historical telemetry and calls Task 7.1/7.2d
 * enqueue_* RPCs with p_force=true so attempt_count=0 and partial unique active index invariants hold.
 */
export async function retryAiProcessingJobForSession(session, jobId, actorUserId) {
  if (!canRetryAiJob(session)) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Only super_admin can manually retry failed or dead-letter AI jobs.',
    };
  }
  if (!jobId || !UUID_REGEX.test(jobId)) {
    return { allowed: false, status: 400, error: "Field 'job_id' must be a valid UUID." };
  }

  const { data: job, error: jobErr } = await supabase
    .from('paper_processing_jobs')
    .select(
      'id, job_type, paper_id, target_comparison_group_id, status, attempt_count, max_attempts, error_message, source_checksum'
    )
    .eq('id', jobId)
    .maybeSingle();

  if (jobErr) {
    throw new Error(`Failed loading job ${jobId}: ${jobErr.message}`);
  }
  if (!job) {
    return { allowed: false, status: 404, error: 'Processing job not found.' };
  }

  if (job.job_type === 'paper_extraction' && isAiPaused()) {
    return {
      allowed: false,
      status: 409,
      error: 'AI processing is currently paused. Resume AI before retrying extraction jobs.',
    };
  }

  let activeQuery = supabase
    .from('paper_processing_jobs')
    .select('id', { count: 'exact', head: true })
    .eq('job_type', job.job_type)
    .in('status', ['pending', 'processing']);

  if (job.job_type === 'group_analysis') {
    activeQuery = activeQuery.eq('target_comparison_group_id', job.target_comparison_group_id);
  } else {
    activeQuery = activeQuery.eq('paper_id', job.paper_id);
  }

  const { count: activeCount, error: activeErr } = await activeQuery;
  if (activeErr) {
    throw new Error(`Failed checking active jobs: ${activeErr.message}`);
  }

  const eligibility = evaluateManualJobRetryEligibility({
    job,
    hasActiveJobForTarget: (activeCount || 0) > 0,
  });
  if (!eligibility.allowed) {
    return {
      allowed: false,
      status: eligibility.status || 409,
      error: eligibility.error,
    };
  }

  let institutionIdForAudit = null;
  let rpcData = null;
  let rpcErr = null;

  if (job.job_type === 'paper_extraction') {
    const { data: paper } = await supabase
      .from('papers')
      .select('id, conducting_institution_id')
      .eq('id', job.paper_id)
      .maybeSingle();
    institutionIdForAudit = paper?.conducting_institution_id || null;

    const res = await supabase.rpc('enqueue_paper_processing_job', {
      p_paper_id: job.paper_id,
      p_force: true,
    });
    rpcData = res.data;
    rpcErr = res.error;
  } else {
    const { data: grp } = await supabase
      .from('paper_comparison_groups')
      .select('id, conducting_institution_id')
      .eq('id', job.target_comparison_group_id)
      .maybeSingle();
    institutionIdForAudit = grp?.conducting_institution_id || null;

    const res = await supabase.rpc('enqueue_group_analysis_job', {
      p_comparison_group_id: job.target_comparison_group_id,
      p_force: true,
    });
    rpcData = res.data;
    rpcErr = res.error;
  }

  if (rpcErr) {
    return {
      allowed: false,
      status: 409,
      error: rpcErr.message || 'Unable to re-enqueue job.',
    };
  }

  if (!rpcData?.enqueued) {
    return {
      allowed: false,
      status: 409,
      error: `Job was not re-enqueued (status: ${rpcData?.status || 'already_active'}).`,
    };
  }

  await writeAdminAuditLog({
    actorUserId,
    institutionId: institutionIdForAudit,
    action: 'AI_JOB_MANUAL_RETRY_ENQUEUED',
    entityType: 'paper_processing_jobs',
    entityId: rpcData.job_id || job.id,
    beforeData: {
      source_job_id: job.id,
      source_status: job.status,
      attempt_count: job.attempt_count,
      max_attempts: job.max_attempts,
      job_type: job.job_type,
      paper_id: job.paper_id,
      target_comparison_group_id: job.target_comparison_group_id,
    },
    afterData: {
      new_job_id: rpcData.job_id,
      status: rpcData.status || 'pending',
      forced: true,
    },
  });

  return {
    allowed: true,
    sourceJobId: job.id,
    newJobId: rpcData.job_id,
    enqueueResult: rpcData,
  };
}

/**
 * PART C: Comparison groups browser, per-group analytics & clusters drill-down,
 * and system-wide aggregated Assistant quota/ledger snapshot (super_admin only).
 */
export async function getAnalyticsConsoleForSession(
  session,
  { institutionId = null, selectedGroupId = null } = {}
) {
  if (institutionId && !UUID_REGEX.test(institutionId)) {
    return { allowed: false, status: 400, error: "Query param 'institution_id' must be a valid UUID." };
  }
  if (selectedGroupId && !UUID_REGEX.test(selectedGroupId)) {
    return { allowed: false, status: 400, error: "Query param 'group' must be a valid UUID." };
  }

  const scope = resolveScopedAiInstitutionFilter(session, institutionId);
  if (!scope.allowed) return scope;

  let instQuery = supabase
    .from('institutions')
    .select('id, code, name, short_name, institution_type, is_active')
    .order('name', { ascending: true });
  if (scope.institutionId) {
    instQuery = instQuery.eq('id', scope.institutionId);
  }

  let groupsQuery = supabase
    .from('paper_comparison_groups')
    .select(
      `
      id,
      conducting_institution_id,
      examination_category_id,
      academic_program_id,
      academic_scheme_id,
      semester_id,
      scheme_subject_id,
      offering_local_subject_id,
      assessment_type_id,
      needs_recompute,
      last_computed_at,
      created_at,
      institution:institutions(id, code, name, short_name),
      examination_category:examination_categories(id, category_code, display_name),
      program:academic_programs(id, code, name),
      scheme:academic_schemes(id, code, name),
      semester:semesters(id, semester_number, name),
      scheme_subject:scheme_subjects(id, subject_code, subject_name),
      offering_local_subject:offering_local_subjects(id, subject_code, subject_name),
      assessment_type:assessment_types(id, code, name),
      group_analytics(id, schema_version, computed_at, topic_frequency, marks_distribution, year_trends, pattern_changes)
    `
    )
    .order('created_at', { ascending: false });

  if (scope.institutionId) {
    groupsQuery = groupsQuery.eq('conducting_institution_id', scope.institutionId);
  }

  let papersQuery = supabase
    .from('papers')
    .select(
      `
      id,
      conducting_institution_id,
      examination_category_id,
      academic_program_id,
      academic_scheme_id,
      semester_id,
      scheme_subject_id,
      offering_local_subject_id,
      assessment_type_id,
      examination_year,
      examination_session,
      original_filename,
      is_published,
      paper_intelligence(id, status)
    `
    )
    .order('examination_year', { ascending: false });

  if (scope.institutionId) {
    papersQuery = papersQuery.eq('conducting_institution_id', scope.institutionId);
  }

  const [{ data: institutions = [] }, { data: rawGroups = [] }, { data: scopedPapers = [] }] =
    await Promise.all([instQuery, groupsQuery, papersQuery]);

  const papersByGroupKey = new Map();
  for (const p of scopedPapers || []) {
    const k = buildComparisonGroupIdentityKey(p);
    if (!papersByGroupKey.has(k)) papersByGroupKey.set(k, []);
    papersByGroupKey.get(k).push(p);
  }

  const visibleGroups = (rawGroups || [])
    .filter((g) => {
      if (scope.isGlobal) return true;
      const matching = papersByGroupKey.get(buildComparisonGroupIdentityKey(g)) || [];
      return matching.length > 0;
    })
    .map((g) => {
      const k = buildComparisonGroupIdentityKey(g);
      const memberPapers = papersByGroupKey.get(k) || [];
      const yearsCovered = Array.from(
        new Set(memberPapers.map((p) => Number(p.examination_year)).filter(Boolean))
      ).sort((a, b) => a - b);
      const completedCount = memberPapers.filter((p) => {
        const intel = Array.isArray(p.paper_intelligence)
          ? p.paper_intelligence[0]
          : p.paper_intelligence;
        return intel?.status === 'completed';
      }).length;
      const analyticsRow = Array.isArray(g.group_analytics)
        ? g.group_analytics[0] || null
        : g.group_analytics || null;
      const label = formatGroupDisplayLabel(g);

      return {
        ...g,
        display_title: label.title,
        display_subtitle: label.subtitle,
        paper_count: memberPapers.length,
        completed_paper_count: completedCount,
        years_covered: yearsCovered,
        has_analytics: Boolean(analyticsRow),
        analytics_computed_at: analyticsRow?.computed_at || g.last_computed_at || null,
        group_analytics: analyticsRow,
      };
    });

  // Check selectedGroupId authorization & drill-down loading
  let selectedGroupDetail = null;
  let selectedGroupNotFound = false;
  const effectiveGroupId = selectedGroupId || visibleGroups[0]?.id || null;

  if (effectiveGroupId) {
    const matchedGroup = visibleGroups.find((g) => g.id === effectiveGroupId);
    if (!matchedGroup) {
      if (selectedGroupId) {
        const { data: existsElsewhere } = await supabase
          .from('paper_comparison_groups')
          .select('id, conducting_institution_id')
          .eq('id', selectedGroupId)
          .maybeSingle();

        if (existsElsewhere) {
          return {
            allowed: false,
            status: 403,
            error:
              'Forbidden: Insufficient administrative privileges for this comparison group.',
          };
        }
        selectedGroupNotFound = true;
      }
    } else {
      const memberPapers = (
        papersByGroupKey.get(buildComparisonGroupIdentityKey(matchedGroup)) || []
      ).map((p) => {
        const intel = Array.isArray(p.paper_intelligence)
          ? p.paper_intelligence[0]
          : p.paper_intelligence;
        return {
          id: p.id,
          original_filename: p.original_filename,
          examination_session: p.examination_session,
          examination_year: p.examination_year,
          is_published: p.is_published,
          intelligence_status: intel?.status || null,
        };
      });

      const { data: clusterRows = [] } = await supabase
        .from('question_clusters')
        .select('id, comparison_group_id, representative_question_text, created_at, updated_at')
        .eq('comparison_group_id', matchedGroup.id)
        .order('created_at', { ascending: true });

      const clusterIds = (clusterRows || []).map((c) => c.id);
      const clusteredQuestions = [];
      for (let i = 0; i < clusterIds.length; i += 150) {
        const { data: qChunk = [] } = await supabase
          .from('paper_questions')
          .select(
            `
            id,
            question_cluster_id,
            question_number,
            question_text,
            marks,
            section_label,
            unit_reference,
            paper_intelligence!inner(
              id,
              paper_id,
              paper:papers!inner(id, examination_year, examination_session, original_filename)
            )
          `
          )
          .in('question_cluster_id', clusterIds.slice(i, i + 150));
        clusteredQuestions.push(...(qChunk || []));
      }

      const clusterIdSet = new Set((clusterRows || []).map((c) => c.id));
      const occurrencesByCluster = new Map();
      for (const q of clusteredQuestions || []) {
        if (!clusterIdSet.has(q.question_cluster_id)) continue;
        if (!occurrencesByCluster.has(q.question_cluster_id)) {
          occurrencesByCluster.set(q.question_cluster_id, []);
        }
        const pInfo = q.paper_intelligence?.paper;
        occurrencesByCluster.get(q.question_cluster_id).push({
          question_id: q.id,
          question_number: q.question_number,
          question_text: q.question_text,
          marks: q.marks,
          section_label: q.section_label,
          paper_id: pInfo?.id || q.paper_intelligence?.paper_id,
          examination_year: pInfo?.examination_year || null,
          examination_session: pInfo?.examination_session || null,
          original_filename: pInfo?.original_filename || null,
        });
      }

      const clusters = (clusterRows || [])
        .map((c) => {
          const occs = (occurrencesByCluster.get(c.id) || []).sort(
            (a, b) => Number(a.examination_year || 0) - Number(b.examination_year || 0)
          );
          const years = Array.from(
            new Set(occs.map((o) => Number(o.examination_year)).filter(Boolean))
          ).sort((a, b) => a - b);
          return {
            ...c,
            occurrence_count: occs.length,
            years,
            occurrences: occs,
          };
        })
        .sort((a, b) => {
          if (b.years.length !== a.years.length) return b.years.length - a.years.length;
          return b.occurrence_count - a.occurrence_count;
        });

      selectedGroupDetail = {
        group: matchedGroup,
        analytics: matchedGroup.group_analytics,
        clusters,
        memberPapers,
      };
    }
  }

  // System-wide AI usage snapshot (#12) — aggregated counts/tokens only, super_admin only
  let systemUsageSnapshot = null;
  if (scope.isGlobal) {
    const todayDateStr = getKolkataDateString();
    const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [{ data: quotaRows = [] }, { data: ledgerRecentRows = [] }] = await Promise.all([
      supabase
        .from('ai_quota_daily')
        .select('visitor_identity_id, quota_date, limit_tokens, tokens_reserved, tokens_used')
        .eq('quota_date', todayDateStr),
      supabase
        .from('ai_usage_ledger')
        .select('status, tokens_reserved, input_tokens, output_tokens, created_at')
        .gte('created_at', sevenDaysAgoIso),
    ]);

    const identityIds = Array.from(
      new Set((quotaRows || []).map((q) => q.visitor_identity_id).filter(Boolean))
    );
    const identityLinkedMap = new Map();
    if (identityIds.length > 0) {
      for (let i = 0; i < identityIds.length; i += 200) {
        const { data: idRows = [] } = await supabase
          .from('visitor_identities')
          .select('id, linked_account_id')
          .in('id', identityIds.slice(i, i + 200));
        for (const r of idRows || []) {
          identityLinkedMap.set(r.id, Boolean(r.linked_account_id));
        }
      }
    }

    const ledgerTodayRows = (ledgerRecentRows || []).filter(
      (r) => getKolkataDateString(new Date(r.created_at)) === todayDateStr
    );

    systemUsageSnapshot = summarizeQuotaAndLedger({
      todayDateStr,
      quotaRows,
      ledgerTodayRows,
      ledgerRecentRows,
      identityLinkedMap,
    });
  }

  return {
    allowed: true,
    role: session.role,
    readOnly: scope.readOnly,
    isGlobal: scope.isGlobal,
    scopedInstitutionId: scope.institutionId,
    institutions: institutions || [],
    groups: visibleGroups,
    selectedGroupDetail,
    selectedGroupNotFound,
    systemUsageSnapshot,
  };
}
