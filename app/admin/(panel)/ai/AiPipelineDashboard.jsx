'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import styles from '../../../../styles/admin/admin.module.css';

const STATUS_COLUMNS = [
  'pending',
  'processing',
  'completed',
  'failed',
  'dead_letter',
  'cancelled',
];

function formatTimestamp(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return String(ts);
  }
}

function StatusBadge({ status }) {
  const badgeClass =
    status === 'completed'
      ? styles.statusActive
      : status === 'dead_letter' || status === 'failed'
        ? styles.statusRevoked
        : status === 'pending' || status === 'processing'
          ? styles.roleBadgeSuper
          : styles.roleBadgeEditor;

  return <span className={`${styles.statusBadge} ${badgeClass}`}>{status}</span>;
}

export default function AiPipelineDashboard({ initialData }) {
  const [data, setData] = useState(initialData);
  const [institutionFilter, setInstitutionFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [retryingJobId, setRetryingJobId] = useState(null);
  const [banner, setBanner] = useState(null);

  const {
    role,
    readOnly,
    canRetry,
    aiPaused,
    isGlobal,
    institutions,
    queueCounts,
    deadLetterJobs,
    recentJobs,
    globalBudget,
  } = data;

  async function refreshDashboard(nextInstId = institutionFilter) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (isGlobal && nextInstId) params.set('institution_id', nextInstId);
      const res = await fetch(`/api/admin/ai?${params.toString()}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setBanner({ type: 'error', text: json?.error || 'Failed refreshing AI pipeline view.' });
        return;
      }
      setData(json);
    } catch {
      setBanner({ type: 'error', text: 'Network error refreshing AI pipeline view.' });
    } finally {
      setLoading(false);
    }
  }

  async function handleRetry(jobId) {
    if (!canRetry) return;
    setBanner(null);
    setRetryingJobId(jobId);
    try {
      const res = await fetch('/api/admin/ai/jobs/retry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job_id: jobId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setBanner({ type: 'error', text: json?.error || 'Retry failed.' });
        return;
      }
      setBanner({
        type: 'success',
        text: `Re-enqueued job safely via Phase 7 RPC (new job ID: ${json.new_job_id}). Historical dead-letter entry preserved.`,
      });
      await refreshDashboard(institutionFilter);
    } catch {
      setBanner({ type: 'error', text: 'Network error retrying AI job.' });
    } finally {
      setRetryingJobId(null);
    }
  }

  const budgetPct =
    globalBudget?.configured_daily_limit && globalBudget.configured_daily_limit > 0
      ? Math.min(
          100,
          Math.round(
            (globalBudget.tokens_used_today / globalBudget.configured_daily_limit) * 100
          )
        )
      : null;

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      <section className={styles.heroCard} aria-label="AI Pipeline overview">
        <div className={styles.heroTop}>
          <div>
            <span className={`${styles.comingSoonPill} ${styles.activePill}`}>
              Active ·{' '}
              {role === 'super_admin'
                ? 'Super Admin (Global)'
                : `${role === 'institution_admin' ? 'Institution Admin' : 'Paper Editor'} (Read-Only)`}
            </span>
            <h1 className={styles.heroTitle}>AI Pipeline &amp; Processing Queue</h1>
          </div>
          <div className={styles.actionRow}>
            {isGlobal ? (
              <select
                aria-label="Filter AI queue by institution"
                className={styles.compactSelect}
                value={institutionFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setInstitutionFilter(val);
                  refreshDashboard(val);
                }}
              >
                <option value="">All Institutions</option>
                {(institutions || []).map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name} ({inst.code})
                  </option>
                ))}
              </select>
            ) : (
              <span className={styles.scopePill}>
                {institutions?.[0]?.name || 'Scoped Institution'} · Read-Only
              </span>
            )}
            <button
              type="button"
              className={styles.smallBtnPrimary}
              disabled={loading}
              onClick={() => refreshDashboard(institutionFilter)}
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        <p className={styles.heroDesc}>
          {readOnly
            ? 'Read-only status for your institution’s paper extraction jobs and comparison group analysis runs containing your institution’s papers. Only super_admin can trigger manual retries or inspect global Gemini budget limits.'
            : 'Inspect asynchronous paper_extraction and group_analysis job queues, review dead-lettered failures, trigger safe manual retries, and track daily Gemini provider token budgets.'}
        </p>

        <div className={styles.statsRow}>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{queueCounts.combined.pending}</div>
            <div className={styles.statCaption}>Pending</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{queueCounts.combined.processing}</div>
            <div className={styles.statCaption}>Processing</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{queueCounts.combined.completed}</div>
            <div className={styles.statCaption}>Completed</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>
              {queueCounts.combined.dead_letter + queueCounts.combined.failed}
            </div>
            <div className={styles.statCaption}>Dead-Letter / Failed</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{queueCounts.combined.cancelled}</div>
            <div className={styles.statCaption}>Cancelled</div>
          </div>
        </div>
      </section>

      {aiPaused ? (
        <div className={styles.infoBanner} role="status">
          <div className={styles.infoBannerTitle}>AI Processing Paused</div>
          <p className={styles.infoBannerText}>
            Live Gemini extraction and Assistant calls are currently paused (see{' '}
            <code>docs/FUTURE_WORK.md</code>). Papers can be uploaded and published normally without
            sending input to Gemini; existing AI code and logs remain preserved.
          </p>
        </div>
      ) : null}

      {banner ? (
        <div
          className={banner.type === 'error' ? styles.alertError : styles.alertSuccess}
          role={banner.type === 'error' ? 'alert' : 'status'}
        >
          <span>{banner.text}</span>
        </div>
      ) : null}

      <section className={styles.panelCard} aria-label="Queue health by job type">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>Queue Health by Job Type</h2>
            <p className={styles.panelCardSubtitle}>
              Breakdown across <code>paper_extraction</code> (Gemini PDF extraction) and{' '}
              <code>group_analysis</code> (zero-AI Historian clustering &amp; trends).
            </p>
          </div>
        </div>

        {readOnly ? (
          <div className={styles.infoBanner}>
            <div className={styles.infoBannerTitle}>Institution Scoping Applied</div>
            <p className={styles.infoBannerText}>
              <code>paper_extraction</code> counts reflect papers conducted by your institution.{' '}
              <code>group_analysis</code> counts reflect comparison groups that include at least one of your institution’s papers (read-only).
            </p>
          </div>
        ) : null}

        <div className={styles.tableWrap}>
          <table className={styles.adminTable}>
            <thead>
              <tr>
                <th>Job Type</th>
                {STATUS_COLUMNS.map((st) => (
                  <th key={st}>{st}</th>
                ))}
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {[
                { key: 'paper_extraction', label: 'paper_extraction' },
                { key: 'group_analysis', label: 'group_analysis' },
              ].map((row) => {
                const counts = queueCounts.byType[row.key];
                return (
                  <tr key={row.key}>
                    <td>
                      <code>{row.label}</code>
                    </td>
                    {STATUS_COLUMNS.map((st) => (
                      <td key={st}>
                        <strong>{counts[st]}</strong>
                      </td>
                    ))}
                    <td>
                      <strong>{counts.total}</strong>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.panelCard} aria-label="Dead-letter and failed job review">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>
              Dead-Letter &amp; Failed Jobs ({deadLetterJobs.length})
            </h2>
            <p className={styles.panelCardSubtitle}>
              Stuck or failed jobs with error diagnostics and attempt counts.{' '}
              {canRetry
                ? 'Manual retry enqueues a fresh pending job via Task 7.1/7.2d RPCs without overwriting failed attempt logs.'
                : 'Read-only diagnostic list; contact super_admin if a manual retry is required.'}
            </p>
          </div>
        </div>

        {deadLetterJobs.length === 0 ? (
          <div className={styles.emptyState}>
            No dead-lettered or failed AI processing jobs in this scope.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Job &amp; Type</th>
                  <th>Target Paper / Group</th>
                  <th>Attempts</th>
                  <th>Error Message</th>
                  <th>State</th>
                  {canRetry ? <th>Retry</th> : null}
                </tr>
              </thead>
              <tbody>
                {deadLetterJobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <code>{job.job_type}</code>
                      <div className={styles.metaSubtext}>
                        <code>{job.id.slice(0, 8)}…</code> · {formatTimestamp(job.updated_at)}
                      </div>
                    </td>
                    <td>
                      {job.target_href ? (
                        <Link href={job.target_href} className={styles.backLink}>
                          {job.target_label}
                        </Link>
                      ) : (
                        <strong>{job.target_label}</strong>
                      )}
                      {job.target_subtitle ? (
                        <div className={styles.metaSubtext}>{job.target_subtitle}</div>
                      ) : null}
                    </td>
                    <td>
                      {job.attempt_count} / {job.max_attempts}
                    </td>
                    <td>
                      <span style={{ color: 'var(--accent-orange)', fontSize: '0.84rem' }}>
                        {job.error_message || 'No error message recorded'}
                      </span>
                    </td>
                    <td>
                      <StatusBadge status={job.status} />
                      {job.has_active_replacement ? (
                        <div className={styles.metaSubtext}>Replacement active ({job.latest_target_status})</div>
                      ) : job.latest_target_status === 'completed' ? (
                        <div className={styles.metaSubtext}>Later job completed</div>
                      ) : null}
                    </td>
                    {canRetry ? (
                      <td>
                        {job.can_retry && !(aiPaused && job.job_type === 'paper_extraction') ? (
                          <button
                            type="button"
                            className={styles.smallBtnPrimary}
                            disabled={retryingJobId === job.id}
                            onClick={() => handleRetry(job.id)}
                          >
                            {retryingJobId === job.id ? 'Retrying...' : 'Retry Job'}
                          </button>
                        ) : (
                          <span className={styles.metaSubtext}>
                            {aiPaused && job.job_type === 'paper_extraction'
                              ? 'Paused'
                              : job.has_active_replacement
                                ? 'Active retry queued'
                                : job.paper_is_published === false
                                  ? 'Paper unpublished'
                                  : 'Unavailable'}
                          </span>
                        )}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.panelCard} aria-label="Global Gemini token budget">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>Global Gemini Provider Budget</h2>
            <p className={styles.panelCardSubtitle}>
              Daily platform consumption recorded in <code>ai_provider_budget_daily</code> (Asia/Kolkata).
            </p>
          </div>
        </div>

        {!globalBudget ? (
          <div className={styles.infoBanner}>
            <div className={styles.infoBannerTitle}>Super Admin Platform Telemetry</div>
            <p className={styles.infoBannerText}>
              Global Gemini API token budgets apply across the entire platform and are viewable by <code>super_admin</code> only.
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div className={styles.profileGrid}>
              <div className={styles.profileItem}>
                <span className={styles.profileLabel}>Today ({globalBudget.budget_date})</span>
                <span className={styles.profileValue}>
                  {globalBudget.tokens_used_today.toLocaleString()} tokens used
                </span>
              </div>
              <div className={styles.profileItem}>
                <span className={styles.profileLabel}>Configured Daily Limit</span>
                <span className={styles.profileValue}>
                  {globalBudget.configured_daily_limit
                    ? `${globalBudget.configured_daily_limit.toLocaleString()} tokens`
                    : 'Not configured (AI_GLOBAL_DAILY_TOKEN_BUDGET)'}
                </span>
              </div>
              <div className={styles.profileItem}>
                <span className={styles.profileLabel}>Configured Model</span>
                <span className={styles.profileValue}>
                  {globalBudget.model_name || 'Not configured'}
                </span>
              </div>
            </div>

            {budgetPct !== null ? (
              <div style={{ display: 'grid', gap: '0.35rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                  <span>Daily Budget Utilization</span>
                  <strong>{budgetPct}%</strong>
                </div>
                <div
                  style={{
                    height: '10px',
                    borderRadius: '999px',
                    background: 'var(--bg-obsidian)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${budgetPct}%`,
                      height: '100%',
                      background:
                        budgetPct >= 90 ? 'var(--accent-orange)' : 'var(--accent-primary)',
                    }}
                  />
                </div>
              </div>
            ) : null}

            {(globalBudget.recent_days || []).length === 0 ? (
              <div className={styles.emptyState}>
                No entries in <code>ai_provider_budget_daily</code> yet.
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.adminTable}>
                  <thead>
                    <tr>
                      <th>Budget Date</th>
                      <th>Tokens Used</th>
                      <th>Last Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {globalBudget.recent_days.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <strong>{d.budget_date}</strong>
                        </td>
                        <td>{Number(d.tokens_used || 0).toLocaleString()}</td>
                        <td>{formatTimestamp(d.updated_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      <section className={styles.panelCard} aria-label="Recent processing jobs">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>Recent AI Processing Jobs ({recentJobs.length})</h2>
            <p className={styles.panelCardSubtitle}>
              Latest 30 jobs across your scope so uploaders can verify extraction and grouping progress.
            </p>
          </div>
        </div>

        {recentJobs.length === 0 ? (
          <div className={styles.emptyState}>No AI processing jobs recorded in this scope yet.</div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Target</th>
                  <th>Status</th>
                  <th>Attempts</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {recentJobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <code>{job.job_type}</code>
                    </td>
                    <td>
                      {job.target_href ? (
                        <Link href={job.target_href} className={styles.backLink}>
                          {job.target_label}
                        </Link>
                      ) : (
                        <strong>{job.target_label}</strong>
                      )}
                      {job.target_subtitle ? (
                        <div className={styles.metaSubtext}>{job.target_subtitle}</div>
                      ) : null}
                    </td>
                    <td>
                      <StatusBadge status={job.status} />
                    </td>
                    <td>
                      {job.attempt_count} / {job.max_attempts}
                    </td>
                    <td>{formatTimestamp(job.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
