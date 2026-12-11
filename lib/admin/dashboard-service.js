import 'server-only';
import { supabase } from '../supabase.js';
import { parsePositiveIntEnv } from '../ai/assistant.js';
import { getKolkataDateString } from './ai-analytics-guards.js';
import {
  redactAuditPayload,
  STALE_DRAFT_PAPER_DAYS,
  STALE_PENDING_JOB_MINUTES,
  STALE_PENDING_JOB_SECONDS,
} from './system-guards.js';
import {
  getKolkataWindowStartDate,
  resolveUserAnalyticsScope,
  summarizeUserAnalyticsRollups,
  USER_ANALYTICS_WINDOW_DAYS,
} from './user-analytics-guards.js';

const DASHBOARD_ROLES = ['super_admin', 'institution_admin', 'paper_editor'];

function buildTimeThresholds(now = new Date()) {
  const stalePendingCutoffMs = now.getTime() - STALE_PENDING_JOB_SECONDS * 1000;
  const staleDraftCutoff = new Date(
    now.getTime() - STALE_DRAFT_PAPER_DAYS * 24 * 60 * 60 * 1000
  );
  return {
    nowMs: now.getTime(),
    stalePendingCutoffMs,
    staleDraftCutoffMs: staleDraftCutoff.getTime(),
    staleDraftCutoffIso: staleDraftCutoff.toISOString(),
  };
}

function summarizeJobAttention(jobs = [], paperMap, { nowMs, stalePendingCutoffMs }) {
  let pendingProcessingCount = 0;
  let deadLetterCount = 0;
  const attentionItems = [];

  for (const job of jobs) {
    if (job.status === 'pending' || job.status === 'processing') {
      pendingProcessingCount += 1;
    }
    if (job.status === 'dead_letter') {
      deadLetterCount += 1;
      const paper = job.paper_id ? paperMap.get(job.paper_id) : null;
      attentionItems.push({
        id: `dead:${job.id}`,
        severity: 'high',
        kind: 'dead_letter_job',
        title: paper?.original_filename || `AI ${job.job_type} job exhausted retries`,
        detail: job.error_message
          ? `Dead-lettered (${job.attempt_count}/${job.max_attempts}): ${job.error_message.slice(0, 120)}`
          : `Dead-lettered after ${job.attempt_count}/${job.max_attempts} attempts`,
        href: job.paper_id ? `/admin/papers/${job.paper_id}/intelligence` : '/admin/ai',
        timestamp: job.created_at,
      });
      continue;
    }

    if (job.status === 'processing' && job.lease_expires_at) {
      const leaseMs = new Date(job.lease_expires_at).getTime();
      if (Number.isFinite(leaseMs) && leaseMs < nowMs) {
        const paper = job.paper_id ? paperMap.get(job.paper_id) : null;
        attentionItems.push({
          id: `lease:${job.id}`,
          severity: 'high',
          kind: 'expired_lease_job',
          title: paper?.original_filename || `AI ${job.job_type} lease expired`,
          detail: 'Worker lease expired while still in processing state; awaiting reclaim or retry.',
          href: '/admin/ai',
          timestamp: job.lease_expires_at,
        });
        continue;
      }
    }

    if (job.status === 'pending') {
      const scheduledMs = new Date(job.scheduled_at || job.created_at).getTime();
      if (Number.isFinite(scheduledMs) && scheduledMs < stalePendingCutoffMs) {
        const ageMinutes = Math.max(
          STALE_PENDING_JOB_MINUTES,
          Math.round((nowMs - scheduledMs) / 60000)
        );
        const paper = job.paper_id ? paperMap.get(job.paper_id) : null;
        attentionItems.push({
          id: `stale_pending:${job.id}`,
          severity: 'medium',
          kind: 'stale_pending_job',
          title: paper?.original_filename || `AI ${job.job_type} queued > ${STALE_PENDING_JOB_MINUTES}m`,
          detail: `Pending for ~${ageMinutes} minutes (exceeds ${STALE_PENDING_JOB_MINUTES}m threshold).`,
          href: '/admin/ai',
          timestamp: job.scheduled_at || job.created_at,
        });
      }
    }
  }

  return { pendingProcessingCount, deadLetterCount, attentionItems };
}

async function resolveDashboardAuditActors(session, auditRows = []) {
  const actorMap = new Map();
  if (session.role === 'paper_editor') {
    actorMap.set(session.userId, session.email);
    return actorMap;
  }

  const distinctActorIds = Array.from(
    new Set(auditRows.map((r) => r.actor_user_id).filter(Boolean))
  );
  if (distinctActorIds.length === 0) return actorMap;

  if (session.role === 'super_admin') {
    const { data } = await supabase.auth.admin.listUsers({ page: 1, perPage: 200 });
    for (const u of data?.users || []) {
      actorMap.set(u.id, u.email || u.id);
    }
    return actorMap;
  }

  // institution_admin: resolve emails strictly for admins assigned to own institution
  // or self; external/global actors are masked as 'Platform Super Admin'.
  const { data: instRoles } = await supabase
    .from('admin_roles')
    .select('user_id')
    .eq('institution_id', session.institutionId);

  const allowedUserIds = new Set((instRoles || []).map((r) => r.user_id));
  allowedUserIds.add(session.userId);

  const inScopeIds = distinctActorIds.filter((id) => allowedUserIds.has(id));
  await Promise.all(
    inScopeIds.map(async (uid) => {
      if (uid === session.userId) {
        actorMap.set(uid, session.email);
        return;
      }
      const { data } = await supabase.auth.admin.getUserById(uid);
      if (data?.user?.email) {
        actorMap.set(uid, data.user.email);
      }
    })
  );

  for (const uid of distinctActorIds) {
    if (!actorMap.has(uid)) {
      actorMap.set(uid, 'Platform Super Admin');
    }
  }

  return actorMap;
}

/**
 * Loads role-scoped KPIs, "Needs attention" items, recent redacted activity, and
 * rollup-backed User Analytics for /admin.
 * Query budget:
 *   - super_admin: 8 Supabase DB queries
 *   - institution_admin: 6 Supabase DB queries (papers, groups, jobs, audit_logs, own-inst roles, interaction rollups)
 *   - paper_editor: 5 Supabase DB queries (papers, groups, jobs, audit_logs, interaction rollups)
 */
export async function getAdminDashboardForSession(
  session,
  { requestedInstitutionId = null } = {}
) {
  const analyticsScope = resolveUserAnalyticsScope(session, requestedInstitutionId);
  if (!analyticsScope.allowed) {
    return analyticsScope;
  }

  const thresholds = buildTimeThresholds();
  const windowStartDate = getKolkataWindowStartDate(USER_ANALYTICS_WINDOW_DAYS);
  const isSuper = session.role === 'super_admin';

  if (isSuper) {
    const todayDateStr = getKolkataDateString();

    let interactionRollupQuery = supabase
      .from('daily_interaction_rollups')
      .select(
        'rollup_date, event_type, target_type, target_ref_id, target_label, institution_id, hit_count, distinct_visitor_count'
      )
      .gte('rollup_date', windowStartDate)
      .order('rollup_date', { ascending: false })
      .limit(2000);

    if (analyticsScope.institutionId) {
      interactionRollupQuery = interactionRollupQuery.eq(
        'institution_id',
        analyticsScope.institutionId
      );
    }

    const [
      allPapersRes,
      activeDeadJobsRes,
      recomputeGroupsRes,
      budgetRes,
      activeAdminsRes,
      recentAuditRes,
      interactionRollupsRes,
      searchRollupsRes,
    ] = await Promise.all([
      supabase
        .from('papers')
        .select(
          'id, original_filename, examination_session, examination_year, is_published, created_at, conducting_institution_id',
          { count: 'exact' }
        )
        .order('created_at', { ascending: true })
        .limit(5000),
      supabase
        .from('paper_processing_jobs')
        .select(
          'id, paper_id, target_comparison_group_id, job_type, status, error_message, attempt_count, max_attempts, created_at, scheduled_at, lease_expires_at, paper:papers(id, original_filename)'
        )
        .in('status', ['pending', 'processing', 'dead_letter'])
        .order('created_at', { ascending: true })
        .limit(500),
      supabase
        .from('paper_comparison_groups')
        .select('id', { count: 'exact', head: true })
        .eq('needs_recompute', true),
      supabase
        .from('ai_provider_budget_daily')
        .select('budget_date, tokens_used, updated_at')
        .eq('budget_date', todayDateStr)
        .maybeSingle(),
      supabase
        .from('admin_roles')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true),
      supabase
        .from('audit_logs')
        .select('id, actor_user_id, institution_id, action, entity_type, entity_id, before_data, after_data, created_at')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(10),
      interactionRollupQuery,
      supabase
        .from('daily_search_term_rollups')
        .select(
          'rollup_date, normalized_term, hit_count, distinct_visitor_count, is_suppressed_bucket'
        )
        .gte('rollup_date', windowStartDate)
        .order('rollup_date', { ascending: false })
        .limit(2000),
    ]);

    if (allPapersRes.error) {
      throw new Error(`Failed loading dashboard papers: ${allPapersRes.error.message}`);
    }
    if (interactionRollupsRes.error) {
      throw new Error(
        `Failed loading daily_interaction_rollups: ${interactionRollupsRes.error.message}`
      );
    }
    if (searchRollupsRes.error) {
      throw new Error(
        `Failed loading daily_search_term_rollups: ${searchRollupsRes.error.message}`
      );
    }

    const paperRows = allPapersRes.data || [];
    const totalPapers = allPapersRes.count ?? paperRows.length;
    let publishedPapers = 0;
    const staleDrafts = [];
    for (const p of paperRows) {
      if (p.is_published) {
        publishedPapers += 1;
      } else {
        const createdMs = new Date(p.created_at).getTime();
        if (Number.isFinite(createdMs) && createdMs < thresholds.staleDraftCutoffMs) {
          staleDrafts.push(p);
        }
      }
    }
    const draftPapers = Math.max(0, totalPapers - publishedPapers);

    const activeDeadJobs = activeDeadJobsRes.data || [];
    const jobPaperMap = new Map();
    for (const j of activeDeadJobs) {
      if (j.paper?.id) {
        jobPaperMap.set(j.paper.id, j.paper);
      }
    }

    const { pendingProcessingCount, deadLetterCount, attentionItems } =
      summarizeJobAttention(activeDeadJobs, jobPaperMap, thresholds);

    for (const draft of staleDrafts.slice(0, 20)) {
      const daysOld = Math.max(
        STALE_DRAFT_PAPER_DAYS,
        Math.floor((thresholds.nowMs - new Date(draft.created_at).getTime()) / 86400000)
      );
      attentionItems.push({
        id: `draft:${draft.id}`,
        severity: 'low',
        kind: 'stale_draft_paper',
        title: draft.original_filename || `Unpublished draft (${draft.examination_year})`,
        detail: `Uploaded ${daysOld} days ago and still unpublished.`,
        href: '/admin/papers?published=unpublished',
        timestamp: draft.created_at,
      });
    }

    const auditRows = recentAuditRes.data || [];
    const actorMap = await resolveDashboardAuditActors(session, auditRows);
    const recentActivity = auditRows.map((row) => ({
      id: row.id,
      action: row.action,
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      actor_user_id: row.actor_user_id,
      actor_email: row.actor_user_id ? actorMap.get(row.actor_user_id) || row.actor_user_id : 'System',
      institution_id: row.institution_id,
      before_data: redactAuditPayload(row.before_data),
      after_data: redactAuditPayload(row.after_data),
      created_at: row.created_at,
    }));

    const userAnalytics = summarizeUserAnalyticsRollups({
      interactionRows: interactionRollupsRes.data || [],
      searchTermRows: searchRollupsRes.data || [],
      isGlobal: true,
      windowDays: USER_ANALYTICS_WINDOW_DAYS,
      windowStartDate,
    });

    const configuredLimit = parsePositiveIntEnv(process.env.AI_GLOBAL_DAILY_TOKEN_BUDGET);

    return {
      allowed: true,
      role: session.role,
      isGlobal: true,
      institution: null,
      queryCount: 8,
      thresholds: {
        stalePendingMinutes: STALE_PENDING_JOB_MINUTES,
        staleDraftDays: STALE_DRAFT_PAPER_DAYS,
      },
      kpis: {
        papers: { total: totalPapers, published: publishedPapers, draft: draftPapers },
        pendingProcessingJobs: pendingProcessingCount,
        deadLetterJobs: deadLetterCount,
        groupsNeedingRecompute: recomputeGroupsRes.count ?? 0,
        globalBudget: {
          budget_date: todayDateStr,
          tokens_used_today: Number(budgetRes.data?.tokens_used || 0),
          configured_daily_limit: configuredLimit,
        },
        activeAdminCount: activeAdminsRes.count ?? 0,
      },
      needsAttention: attentionItems.slice(0, 25),
      recentActivity,
      userAnalytics,
    };
  }

  // Scoped roles: institution_admin & paper_editor
  const instId = analyticsScope.institutionId;
  const auditQuery = supabase
    .from('audit_logs')
    .select('id, actor_user_id, institution_id, action, entity_type, entity_id, before_data, after_data, created_at')
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(10);

  const scopedAuditQuery =
    session.role === 'institution_admin'
      ? auditQuery.eq('institution_id', instId)
      : auditQuery.eq('actor_user_id', session.userId);

  const [papersRes, groupsRes, auditRes, interactionRollupsRes] = await Promise.all([
    supabase
      .from('papers')
      .select(
        'id, original_filename, examination_session, examination_year, is_published, created_at'
      )
      .eq('conducting_institution_id', instId)
      .order('created_at', { ascending: false }),
    supabase
      .from('paper_comparison_groups')
      .select('id, needs_recompute')
      .eq('conducting_institution_id', instId),
    scopedAuditQuery,
    supabase
      .from('daily_interaction_rollups')
      .select(
        'rollup_date, event_type, target_type, target_ref_id, target_label, institution_id, hit_count, distinct_visitor_count'
      )
      .eq('institution_id', instId)
      .gte('rollup_date', windowStartDate)
      .order('rollup_date', { ascending: false })
      .limit(2000),
  ]);

  if (papersRes.error) {
    throw new Error(`Failed loading scoped dashboard papers: ${papersRes.error.message}`);
  }
  if (groupsRes.error) {
    throw new Error(`Failed loading scoped comparison groups: ${groupsRes.error.message}`);
  }
  if (auditRes.error) {
    throw new Error(`Failed loading scoped audit activity: ${auditRes.error.message}`);
  }
  if (interactionRollupsRes.error) {
    throw new Error(
      `Failed loading scoped daily_interaction_rollups: ${interactionRollupsRes.error.message}`
    );
  }

  const papers = papersRes.data || [];
  const groups = groupsRes.data || [];
  const paperMap = new Map(papers.map((p) => [p.id, p]));
  const paperIds = papers.map((p) => p.id);
  const groupIds = groups.map((g) => g.id);

  let totalPapers = 0;
  let publishedPapers = 0;
  let draftPapers = 0;
  const staleDrafts = [];

  for (const p of papers) {
    totalPapers += 1;
    if (p.is_published) {
      publishedPapers += 1;
    } else {
      draftPapers += 1;
      const createdMs = new Date(p.created_at).getTime();
      if (Number.isFinite(createdMs) && createdMs < thresholds.staleDraftCutoffMs) {
        staleDrafts.push(p);
      }
    }
  }

  const recomputeCount = groups.filter((g) => g.needs_recompute === true).length;

  let activeDeadJobs = [];
  if (paperIds.length > 0 || groupIds.length > 0) {
    const orParts = [];
    if (paperIds.length > 0) {
      orParts.push(`paper_id.in.(${paperIds.slice(0, 150).join(',')})`);
    }
    if (groupIds.length > 0) {
      orParts.push(`target_comparison_group_id.in.(${groupIds.slice(0, 150).join(',')})`);
    }
    const { data: scopedJobs, error: jobsErr } = await supabase
      .from('paper_processing_jobs')
      .select(
        'id, paper_id, target_comparison_group_id, job_type, status, error_message, attempt_count, max_attempts, created_at, scheduled_at, lease_expires_at'
      )
      .in('status', ['pending', 'processing', 'dead_letter'])
      .or(orParts.join(','))
      .order('created_at', { ascending: true })
      .limit(300);

    if (jobsErr) {
      throw new Error(`Failed loading scoped AI jobs: ${jobsErr.message}`);
    }
    activeDeadJobs = scopedJobs || [];
  }

  const { pendingProcessingCount, deadLetterCount, attentionItems } =
    summarizeJobAttention(activeDeadJobs, paperMap, thresholds);

  for (const draft of staleDrafts.slice(0, 15)) {
    const daysOld = Math.max(
      STALE_DRAFT_PAPER_DAYS,
      Math.floor((thresholds.nowMs - new Date(draft.created_at).getTime()) / 86400000)
    );
    attentionItems.push({
      id: `draft:${draft.id}`,
      severity: 'low',
      kind: 'stale_draft_paper',
      title: draft.original_filename || `Unpublished draft (${draft.examination_year})`,
      detail: `Uploaded ${daysOld} days ago and still unpublished.`,
      href: '/admin/papers?published=unpublished',
      timestamp: draft.created_at,
    });
  }

  const auditRows = auditRes.data || [];
  const actorMap = await resolveDashboardAuditActors(session, auditRows);
  const recentActivity = auditRows.map((row) => ({
    id: row.id,
    action: row.action,
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    actor_user_id: row.actor_user_id,
    actor_email: row.actor_user_id ? actorMap.get(row.actor_user_id) || 'Admin' : 'System',
    institution_id: row.institution_id,
    before_data: redactAuditPayload(row.before_data),
    after_data: redactAuditPayload(row.after_data),
    created_at: row.created_at,
  }));

  const userAnalytics = summarizeUserAnalyticsRollups({
    interactionRows: interactionRollupsRes.data || [],
    searchTermRows: [],
    isGlobal: false,
    windowDays: USER_ANALYTICS_WINDOW_DAYS,
    windowStartDate,
  });

  return {
    allowed: true,
    role: session.role,
    isGlobal: false,
    institution: session.institution || null,
    queryCount: session.role === 'institution_admin' ? 6 : 5,
    thresholds: {
      stalePendingMinutes: STALE_PENDING_JOB_MINUTES,
      staleDraftDays: STALE_DRAFT_PAPER_DAYS,
    },
    kpis: {
      papers: { total: totalPapers, published: publishedPapers, draft: draftPapers },
      pendingProcessingJobs: pendingProcessingCount,
      deadLetterJobs: deadLetterCount,
      groupsNeedingRecompute: recomputeCount,
      globalBudget: null,
      activeAdminCount: null,
    },
    needsAttention: attentionItems.slice(0, 25),
    recentActivity,
    userAnalytics,
  };
}
