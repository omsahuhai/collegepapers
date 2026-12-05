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
