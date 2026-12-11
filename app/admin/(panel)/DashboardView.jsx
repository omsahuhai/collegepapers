'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import styles from '../../../styles/admin/admin.module.css';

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

export default function DashboardView({ initialData, userEmail }) {
  const [data, setData] = useState(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const {
    role,
    isGlobal,
    institution,
    kpis,
    needsAttention = [],
    recentActivity = [],
    userAnalytics = null,
    thresholds,
  } = data;

  async function handleRefresh() {
    setRefreshing(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/dashboard', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setErrorMsg(json?.error || 'Failed refreshing dashboard.');
        return;
      }
      setData(json);
    } catch {
      setErrorMsg('Network error refreshing dashboard.');
    } finally {
      setRefreshing(false);
    }
  }

  const scopeText = isGlobal
    ? 'Global Super Admin across all institutions.'
    : institution
      ? `Scoped strictly to ${institution.name} (${institution.code}).`
      : 'Scoped strictly to your assigned institution.';

  const budget = kpis?.globalBudget || null;
  const budgetSummary = budget
    ? budget.configured_daily_limit
      ? `${budget.tokens_used_today.toLocaleString()} / ${budget.configured_daily_limit.toLocaleString()}`
      : `${budget.tokens_used_today.toLocaleString()} (no cap configured)`
    : null;

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      <section className={styles.heroCard} aria-labelledby="dashboard-heading">
        <div className={styles.heroTop}>
          <div>
            <span className={`${styles.comingSoonPill} ${styles.activePill}`}>
              Active · {role}
            </span>
            <h1 id="dashboard-heading" className={styles.heroTitle}>
              Admin Dashboard
            </h1>
          </div>

          <div className={styles.actionRow}>
            {institution ? (
              <span className={styles.scopePill}>
                Scoped: {institution.name} ({institution.code})
              </span>
            ) : (
              <span className={styles.scopePill}>Global Super Admin</span>
            )}
            <button
              type="button"
              className={styles.smallBtn}
              onClick={handleRefresh}
              disabled={refreshing}
            >
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        <p className={styles.heroDesc}>
          Signed in as <strong>{userEmail}</strong> (<code>{role}</code>).{' '}
          {scopeText}
        </p>

        <div className={styles.actionRow}>
          <Link href="/admin/edit" className={`${styles.smallBtn} ${styles.smallBtnPrimary}`}>
            Edit Catalogue &amp; Papers
          </Link>
          <Link href="/admin/ai" className={styles.smallBtn}>
            AI Management
          </Link>
          <Link href="/admin/papers" className={styles.smallBtn}>
            Papers Console
          </Link>
          <Link href="/admin/audit" className={styles.smallBtn}>
            Audit Logs
          </Link>
          <Link href="/admin/account" className={styles.smallBtn}>
            My Account
          </Link>
          {isGlobal ? (
            <>
              <Link href="/admin/roles" className={styles.smallBtn}>
                Admins &amp; Roles
              </Link>
              <Link href="/admin/health" className={styles.smallBtn}>
                System Health
              </Link>
              <Link href="/admin/feature-flags" className={styles.smallBtn}>
                Feature Flags
              </Link>
            </>
          ) : null}
        </div>
      </section>

      {errorMsg ? (
        <div className={styles.alertError} role="alert">
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <section aria-label="Operational KPIs">
        <div className={styles.statsRow}>
          <article className={styles.statCard}>
            <span className={styles.statCaption}>Papers</span>
            <span className={styles.statValue}>{kpis.papers.total}</span>
            <span className={styles.metaSubtext}>
              {kpis.papers.published} published · {kpis.papers.draft} draft
            </span>
          </article>

          <article className={styles.statCard}>
            <span className={styles.statCaption}>Pending / Processing Jobs</span>
            <span className={styles.statValue}>{kpis.pendingProcessingJobs}</span>
            <Link href="/admin/ai" className={styles.metaSubtext}>
              View queue →
            </Link>
          </article>

          <article className={styles.statCard}>
            <span className={styles.statCaption}>Dead-Lettered Jobs</span>
            <span className={styles.statValue}>{kpis.deadLetterJobs}</span>
            <Link href="/admin/ai" className={styles.metaSubtext}>
              Inspect failures in AI Pipeline →
            </Link>
          </article>

          <article className={styles.statCard}>
            <span className={styles.statCaption}>Groups Needing Recompute</span>
            <span className={styles.statValue}>{kpis.groupsNeedingRecompute}</span>
            <Link href="/admin/analytics" className={styles.metaSubtext}>
              Open Comparison Groups →
            </Link>
          </article>

          {isGlobal && budget ? (
            <article className={styles.statCard}>
              <span className={styles.statCaption}>Today&apos;s Gemini Tokens</span>
              <span className={styles.statValue}>{budget.tokens_used_today}</span>
              <span className={styles.metaSubtext}>
                vs limit: {budgetSummary}
              </span>
            </article>
          ) : null}

          {isGlobal && kpis.activeAdminCount !== null ? (
            <article className={styles.statCard}>
              <span className={styles.statCaption}>Active Admins</span>
              <span className={styles.statValue}>{kpis.activeAdminCount}</span>
              <Link href="/admin/roles" className={styles.metaSubtext}>
                Manage admins &amp; roles →
              </Link>
            </article>
          ) : null}
        </div>
      </section>

      <section className={styles.panelCard} aria-labelledby="attention-heading">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 id="attention-heading" className={styles.panelCardTitle}>
              Needs Attention ({needsAttention.length})
            </h2>
            <p className={styles.panelCardSubtitle}>
              Dead-lettered jobs, pending jobs older than {thresholds?.stalePendingMinutes || 30}{' '}
              minutes (6 cron ticks), expired processing leases, and draft papers older than{' '}
              {thresholds?.staleDraftDays || 7} days.
            </p>
          </div>
        </div>

        {needsAttention.length === 0 ? (
          <div className={styles.emptyState}>
            All clear — no stalled jobs, expired leases, dead-lettered items, or aged drafts found
            within your scope.
          </div>
        ) : (
          <div className={styles.attentionList}>
            {needsAttention.map((item) => {
              const sevClass =
                item.severity === 'high'
                  ? styles.attentionHigh
                  : item.severity === 'medium'
                    ? styles.attentionMedium
                    : styles.attentionLow;

              return (
                <div key={item.id} className={`${styles.attentionItem} ${sevClass}`}>
                  <div style={{ display: 'grid', gap: '0.2rem' }}>
                    <strong style={{ fontSize: '0.92rem' }}>{item.title}</strong>
                    <span className={styles.metaSubtext}>{item.detail}</span>
                    <span className={styles.metaSubtext}>
                      Recorded: {formatTimestamp(item.timestamp)}
                    </span>
                  </div>
                  <Link href={item.href} className={styles.smallBtn}>
                    Inspect →
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className={styles.panelCard} aria-labelledby="user-analytics-heading">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 id="user-analytics-heading" className={styles.panelCardTitle}>
              User Analytics
            </h2>
            <p className={styles.panelCardSubtitle}>
              Read-only {userAnalytics?.windowDays || 14}-day rollup summary from{' '}
              <code>daily_interaction_rollups</code>
              {userAnalytics?.searchTermsVisible ? (
                <>
                  {' '}
                  and <code>daily_search_term_rollups</code>
                </>
              ) : null}{' '}
              ({isGlobal ? 'global across all institutions' : 'scoped to your institution only'}).
            </p>
          </div>
          <span className={styles.scopePill}>
            {isGlobal ? 'Global Rollups' : 'Institution Scoped · Read-Only'}
          </span>
        </div>

        {!userAnalytics || !userAnalytics.hasData ? (
          <div className={styles.emptyState}>
            No tracking data yet — aggregate rollups are currently empty for your scope.
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div className={styles.statsRow}>
              <article className={styles.statCard}>
                <span className={styles.statCaption}>Page Views</span>
                <span className={styles.statValue}>
                  {(userAnalytics.eventTypeTotals?.page_view || 0).toLocaleString()}
                </span>
              </article>
              <article className={styles.statCard}>
                <span className={styles.statCaption}>Clicks</span>
                <span className={styles.statValue}>
                  {(userAnalytics.eventTypeTotals?.click || 0).toLocaleString()}
                </span>
              </article>
              <article className={styles.statCard}>
                <span className={styles.statCaption}>Searches</span>
                <span className={styles.statValue}>
                  {(userAnalytics.eventTypeTotals?.search || 0).toLocaleString()}
                </span>
              </article>
              <article className={styles.statCard}>
                <span className={styles.statCaption}>Total Interactions</span>
                <span className={styles.statValue}>
                  {(userAnalytics.totalInteractionHits || 0).toLocaleString()}
                </span>
              </article>
            </div>

            {userAnalytics.dailyCounts?.length > 0 ? (
              <div className={styles.tableWrap}>
                <table className={styles.adminTable}>
                  <thead>
                    <tr>
                      <th>Date (IST)</th>
                      <th>Page Views</th>
                      <th>Clicks</th>
                      <th>Searches</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {userAnalytics.dailyCounts.map((day) => (
                      <tr key={day.rollup_date}>
                        <td>
                          <code>{day.rollup_date}</code>
                        </td>
                        <td>{day.page_view.toLocaleString()}</td>
                        <td>{day.click.toLocaleString()}</td>
                        <td>{day.search.toLocaleString()}</td>
                        <td>
                          <strong>{day.total.toLocaleString()}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '1rem',
              }}
            >
              <div>
                <h3
                  style={{
                    fontSize: '0.92rem',
                    fontWeight: 700,
                    marginBottom: '0.5rem',
                  }}
                >
                  Top Interacted Targets
                </h3>
                {userAnalytics.topTargets?.length > 0 ? (
                  <div className={styles.tableWrap}>
                    <table className={styles.adminTable}>
                      <thead>
                        <tr>
                          <th>Target</th>
                          <th>Hits</th>
                        </tr>
                      </thead>
                      <tbody>
                        {userAnalytics.topTargets.map((target, idx) => (
                          <tr
                            key={`${target.target_type || 't'}:${target.target_ref_id || idx}:${target.label}`}
                          >
                            <td>
                              <span>{target.label}</span>
                              {target.target_type ? (
                                <div className={styles.metaSubtext}>
                                  <code>{target.target_type}</code>
                                </div>
                              ) : null}
                            </td>
                            <td>
                              <strong>{target.hit_count.toLocaleString()}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className={styles.emptyState}>No labeled target interactions recorded yet.</div>
                )}
              </div>

              <div>
                <h3
                  style={{
                    fontSize: '0.92rem',
                    fontWeight: 700,
                    marginBottom: '0.5rem',
                  }}
                >
                  Top Search Terms
                </h3>
                {!userAnalytics.searchTermsVisible ? (
                  <div className={styles.emptyState}>
                    Search term rollups are global across the portal and visible to Super Admins only.
                  </div>
                ) : userAnalytics.topSearchTerms?.length > 0 ? (
                  <div className={styles.tableWrap}>
                    <table className={styles.adminTable}>
                      <thead>
                        <tr>
                          <th>Search Term</th>
                          <th>Hits</th>
                        </tr>
                      </thead>
                      <tbody>
                        {userAnalytics.topSearchTerms.map((term) => (
                          <tr
                            key={`${term.is_suppressed_bucket ? 'suppressed' : 'term'}:${term.normalized_term}`}
                          >
                            <td>
                              <code>{term.normalized_term}</code>
                              {term.is_suppressed_bucket ? (
                                <div className={styles.metaSubtext}>
                                  Privacy bucket (&lt;3 visitors/day)
                                </div>
                              ) : null}
                            </td>
                            <td>
                              <strong>{term.hit_count.toLocaleString()}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className={styles.emptyState}>No search term rollups recorded yet.</div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      <section className={styles.panelCard} aria-labelledby="recent-activity-heading">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 id="recent-activity-heading" className={styles.panelCardTitle}>
              Recent Activity
            </h2>
            <p className={styles.panelCardSubtitle}>
              Latest {recentActivity.length} append-only audit events visible to your role (
              {role === 'paper_editor'
                ? 'your own actions only'
                : role === 'institution_admin'
                  ? 'your institution only'
                  : 'global'}
              ).
            </p>
          </div>
          <Link href="/admin/audit" className={styles.smallBtn}>
            Full Audit Log →
          </Link>
        </div>

        {recentActivity.length === 0 ? (
          <div className={styles.emptyState}>No recent audit entries in your scope.</div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Actor</th>
                </tr>
              </thead>
              <tbody>
                {recentActivity.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatTimestamp(entry.created_at)}</td>
                    <td>
                      <code>{entry.action}</code>
                    </td>
                    <td>
                      <span>{entry.entity_type}</span>
                      {entry.entity_id ? (
                        <div className={styles.metaSubtext}>
                          <code>{entry.entity_id.slice(0, 8)}...</code>
                        </div>
                      ) : null}
                    </td>
                    <td>{entry.actor_email}</td>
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
