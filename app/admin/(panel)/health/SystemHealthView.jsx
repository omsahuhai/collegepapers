'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import styles from '../../../../styles/admin/admin.module.css';

function formatTimestamp(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'medium',
    });
  } catch {
    return String(ts);
  }
}

function formatAgeSeconds(seconds, hasPending) {
  if (!hasPending) return '0s (none pending)';
  const sec = Math.max(0, Number(seconds || 0));
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hrs = Math.floor(min / 60);
  return `${hrs}h ${min % 60}m`;
}

function getHealthBadgeClass(level) {
  if (level === 'green') return styles.healthBadgeGreen;
  if (level === 'amber') return styles.healthBadgeAmber;
  return styles.healthBadgeRed;
}

export default function SystemHealthView({ initialData }) {
  const [data, setData] = useState(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const {
    checkedAt,
    workerStatus,
    cronJob,
    cronRuns = [],
    httpResponses = [],
    queueStats = {},
    envSettings = [],
    vaultSecrets = [],
    thresholds = {},
  } = data;

  async function handleRefresh() {
    setRefreshing(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/health', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setErrorMsg(json?.error || 'Failed refreshing system health.');
        return;
      }
      setData(json);
    } catch {
      setErrorMsg('Network error refreshing system health.');
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      <section className={styles.heroCard} aria-labelledby="health-heading">
        <div className={styles.heroTop}>
          <div>
            <span
              className={`${styles.comingSoonPill} ${getHealthBadgeClass(
                workerStatus?.level
              )}`}
              data-testid="worker-health-badge"
            >
              {`Worker Heartbeat: ${workerStatus?.label || 'UNKNOWN'}`}
            </span>
            <h1 id="health-heading" className={styles.heroTitle}>
              System Health &amp; Worker Telemetry
            </h1>
          </div>

          <div className={styles.actionRow}>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={handleRefresh}
              disabled={refreshing}
            >
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
            <Link href="/admin/ai" className={styles.smallBtn}>
              Open AI Queue →
            </Link>
          </div>
        </div>

        <p className={styles.heroDesc}>
          {workerStatus?.headline || 'Worker telemetry checked.'} Checked at{' '}
          {formatTimestamp(checkedAt)}. Thresholds: Green when latest{' '}
          <code>ai_paper_worker_tick</code> succeeded within{' '}
          {Math.round((thresholds.staleCronRedSeconds || 900) / 60)}m, all worker secrets
          are set, 0 expired leases, and claimable queue lag ≤{' '}
          {Math.round((thresholds.pendingAmberSeconds || 600) / 60)}m; Amber when queue lag
          &gt; 10m or dead-letter items exist; Red when tick stalled (&gt;15m), job stuck
          pending &gt; {thresholds.pendingRedMinutes || 30}m (6 ticks), expired lease &gt; 0,
          or worker secrets missing.
        </p>

        {workerStatus?.reasons?.length > 0 ? (
          <div className={styles.warningBanner} role="status">
            <span className={styles.warningBannerTitle}>Active Health Alerts</span>
            <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
              {workerStatus.reasons.map((reason) => (
                <li key={reason} className={styles.warningBannerText}>
                  {reason}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {errorMsg ? (
        <div className={styles.alertError} role="alert">
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <section aria-label="Queue lag and lease stats">
        <div className={styles.statsRow}>
          <article className={styles.statCard}>
            <span className={styles.statCaption}>Pending Jobs</span>
            <span className={styles.statValue}>{queueStats.pending_count ?? 0}</span>
            <span className={styles.metaSubtext}>
              Oldest created age:{' '}
              {formatAgeSeconds(
                queueStats.oldest_pending_age_seconds,
                Number(queueStats.pending_count || 0) > 0
              )}
            </span>
          </article>

          <article className={styles.statCard}>
            <span className={styles.statCaption}>Oldest Due Pending Lag</span>
            <span className={styles.statValue}>
              {formatAgeSeconds(
                queueStats.oldest_due_pending_age_seconds,
                Number(queueStats.pending_count || 0) > 0
              )}
            </span>
            <span className={styles.metaSubtext}>
              Claimable wait time before next tick
            </span>
          </article>

          <article className={styles.statCard}>
            <span className={styles.statCaption}>Expired Processing Leases</span>
            <span className={styles.statValue}>
              {queueStats.expired_processing_count ?? 0}
            </span>
            <span className={styles.metaSubtext}>
              {`${queueStats.processing_count ?? 0} currently processing`}
            </span>
          </article>

          <article className={styles.statCard}>
            <span className={styles.statCaption}>Cron Schedule</span>
            <span className={styles.statValue}>
              {cronJob?.active ? 'ACTIVE' : 'INACTIVE'}
            </span>
            <span className={styles.metaSubtext}>
              {cronJob ? `${cronJob.jobname} (${cronJob.schedule})` : 'Not scheduled'}
            </span>
          </article>
        </div>
      </section>

      <section className={styles.panelCard} aria-labelledby="config-presence-heading">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 id="config-presence-heading" className={styles.panelCardTitle}>
              Configuration &amp; Vault Secret Presence
            </h2>
            <p className={styles.panelCardSubtitle}>
              Presence-only verification (<code>SET</code> / <code>MISSING</code>). Secret
              values are never transmitted or displayed.
            </p>
          </div>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.adminTable}>
            <thead>
              <tr>
                <th>Setting / Secret Name</th>
                <th>Source</th>
                <th>Status</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {envSettings.map((item) => (
                <tr key={item.name}>
                  <td>
                    <code>{item.name}</code>
                  </td>
                  <td>Runtime Env</td>
                  <td>
                    <span
                      className={`${styles.statusBadge} ${
                        item.isSet ? styles.statusActive : styles.statusRevoked
                      }`}
                    >
                      {item.status}
                    </span>
                  </td>
                  <td>
                    {item.name === 'AI_GLOBAL_DAILY_TOKEN_BUDGET'
                      ? item.numericValue
                        ? `Configured cap: ${item.numericValue.toLocaleString()} tokens/day`
                        : 'No positive daily token limit set'
                      : item.requiredForWorker
                        ? 'Required for background worker'
                        : 'Required for student assistant IP hashing'}
                  </td>
                </tr>
              ))}
              {vaultSecrets.map((vs) => (
                <tr key={vs.name}>
                  <td>
                    <code>{vs.name}</code>
                  </td>
                  <td>Supabase Vault</td>
                  <td>
                    <span
                      className={`${styles.statusBadge} ${
                        vs.exists ? styles.statusActive : styles.statusRevoked
                      }`}
                    >
                      {vs.status}
                    </span>
                  </td>
                  <td>
                    Checked by name only in <code>vault.secrets</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.panelCard} aria-labelledby="cron-runs-heading">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 id="cron-runs-heading" className={styles.panelCardTitle}>
              {`Recent pg_cron Ticks (${cronRuns.length})`}
            </h2>
            <p className={styles.panelCardSubtitle}>
              Last 20 executions of <code>ai_paper_worker_tick</code> from{' '}
              <code>cron.job_run_details</code>.
            </p>
          </div>
        </div>

        {cronRuns.length === 0 ? (
          <div className={styles.emptyState}>No cron run history recorded yet.</div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Run ID</th>
                  <th>Status</th>
                  <th>Start Time</th>
                  <th>End Time</th>
                  <th>Message (Truncated)</th>
                </tr>
              </thead>
              <tbody>
                {cronRuns.map((run) => (
                  <tr key={run.runid}>
                    <td>{run.runid}</td>
                    <td>
                      <span
                        className={`${styles.statusBadge} ${
                          run.status === 'succeeded'
                            ? styles.statusActive
                            : styles.statusRevoked
                        }`}
                      >
                        {run.status}
                      </span>
                    </td>
                    <td>{formatTimestamp(run.start_time)}</td>
                    <td>{formatTimestamp(run.end_time)}</td>
                    <td>
                      <code>{run.return_message || '—'}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.panelCard} aria-labelledby="http-responses-heading">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 id="http-responses-heading" className={styles.panelCardTitle}>
              {`Recent pg_net Worker Dispatches (${httpResponses.length})`}
            </h2>
            <p className={styles.panelCardSubtitle}>
              Latest status codes and timeouts from <code>net._http_response</code> (no
              HTTP bodies or headers exposed).
            </p>
          </div>
        </div>

        {httpResponses.length === 0 ? (
          <div className={styles.emptyState}>No pg_net HTTP responses recorded yet.</div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Response ID</th>
                  <th>HTTP Status Code</th>
                  <th>Timed Out</th>
                  <th>Recorded At</th>
                </tr>
              </thead>
              <tbody>
                {httpResponses.map((resp) => (
                  <tr key={resp.id}>
                    <td>{resp.id}</td>
                    <td>
                      <span
                        className={`${styles.statusBadge} ${
                          !resp.timed_out &&
                          resp.status_code !== null &&
                          resp.status_code < 400
                            ? styles.statusActive
                            : styles.statusRevoked
                        }`}
                      >
                        {resp.status_code ?? 'ERROR'}
                      </span>
                    </td>
                    <td>{resp.timed_out ? 'Yes' : 'No'}</td>
                    <td>{formatTimestamp(resp.created)}</td>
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
