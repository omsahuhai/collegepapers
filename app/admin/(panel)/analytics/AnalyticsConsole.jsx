'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import styles from '../../../../styles/admin/admin.module.css';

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

export default function AnalyticsConsole({ initialData }) {
  const [data, setData] = useState(initialData);
  const [institutionFilter, setInstitutionFilter] = useState('');
  const [groupSearch, setGroupSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const {
    role,
    isGlobal,
    institutions,
    groups,
    selectedGroupDetail,
    systemUsageSnapshot,
  } = data;

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    if (!q) return groups || [];
    return (groups || []).filter(
      (g) =>
        (g.display_title || '').toLowerCase().includes(q) ||
        (g.display_subtitle || '').toLowerCase().includes(q)
    );
  }, [groups, groupSearch]);

  async function loadAnalytics({ nextInst = institutionFilter, nextGroupId = null } = {}) {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (isGlobal && nextInst) params.set('institution_id', nextInst);
      if (nextGroupId) params.set('group', nextGroupId);

      const res = await fetch(`/api/admin/analytics?${params.toString()}`, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setError(json?.error || 'Failed loading analytics.');
        return;
      }
      setData(json);
    } catch {
      setError('Network error loading analytics.');
    } finally {
      setLoading(false);
    }
  }

  const analytics = selectedGroupDetail?.analytics || null;
  const topicEntries = Object.entries(analytics?.topic_frequency?.topics || {});
  const yearTrendEntries = Object.entries(analytics?.year_trends?.by_year || {}).sort(
    (a, b) => Number(a[0]) - Number(b[0])
  );
  const marksByValueEntries = Object.entries(analytics?.marks_distribution?.by_marks_value || {});
  const marksByTypeEntries = Object.entries(analytics?.marks_distribution?.by_question_type || {});
  const marksBySectionEntries = Object.entries(analytics?.marks_distribution?.by_section || {});
  const patternChanges = analytics?.pattern_changes || null;

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      <section className={styles.heroCard} aria-label="Analytics Console header">
        <div className={styles.heroTop}>
          <div>
            <span className={`${styles.comingSoonPill} ${styles.activePill}`}>
              Active ·{' '}
              {role === 'super_admin'
                ? 'Super Admin (Global)'
                : `${role === 'institution_admin' ? 'Institution Admin' : 'Paper Editor'} (Read-Only)`}
            </span>
            <h1 className={styles.heroTitle}>Comparison Groups &amp; Analytics</h1>
          </div>
          <div className={styles.actionRow}>
            {isGlobal ? (
              <select
                aria-label="Filter comparison groups by institution"
                className={styles.compactSelect}
                value={institutionFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setInstitutionFilter(val);
                  loadAnalytics({ nextInst: val });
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
              onClick={() =>
                loadAnalytics({
                  nextInst: institutionFilter,
                  nextGroupId: selectedGroupDetail?.group?.id || null,
                })
              }
            >
              {loading ? 'Loading...' : 'Refresh'}
            </button>
          </div>
        </div>

        <p className={styles.heroDesc}>
          {isGlobal
            ? 'Inspect Historian comparison groups, multi-year topic frequencies, marks distributions, recurring question clusters, and aggregated Assistant quota/ledger usage.'
            : 'Read-only view of comparison groups containing papers conducted by your institution, along with computed historical question clusters and multi-year trends.'}
        </p>

        <div className={styles.statsRow}>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{groups.length}</div>
            <div className={styles.statCaption}>Comparison Groups</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>
              {groups.filter((g) => g.has_analytics).length}
            </div>
            <div className={styles.statCaption}>Computed Analytics</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>
              {groups.filter((g) => g.needs_recompute).length}
            </div>
            <div className={styles.statCaption}>Pending Recompute</div>
          </div>
          {systemUsageSnapshot ? (
            <div className={styles.statCard}>
              <div className={styles.statValue}>
                {systemUsageSnapshot.ledger_today.total_requests}
              </div>
              <div className={styles.statCaption}>Assistant Requests Today</div>
            </div>
          ) : null}
        </div>
      </section>

      {error ? (
        <div className={styles.alertError} role="alert">
          <span>{error}</span>
        </div>
      ) : null}

      <section className={styles.panelCard} aria-label="System-wide AI usage snapshot">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>System-Wide AI Assistant Usage Snapshot</h2>
            <p className={styles.panelCardSubtitle}>
              Aggregated tier quota consumption (<code>ai_quota_daily</code>) and request ledger status counts (<code>ai_usage_ledger</code>) without exposing individual visitor rows or raw prompt content.
            </p>
          </div>
        </div>

        {!systemUsageSnapshot ? (
          <div className={styles.infoBanner}>
            <div className={styles.infoBannerTitle}>Super Admin Aggregated Telemetry</div>
            <p className={styles.infoBannerText}>
              System-wide student Assistant quota and ledger metrics span the full platform and are visible to <code>super_admin</code> only.
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div className={styles.formGrid} style={{ alignItems: 'start' }}>
              <div className={styles.semesterCard}>
                <strong>Today’s Quota by Tier ({systemUsageSnapshot.quota_date})</strong>
                <div className={styles.profileGrid}>
                  <div className={styles.profileItem}>
                    <span className={styles.profileLabel}>Guest Tier (300/day)</span>
                    <span className={styles.profileValue}>
                      {systemUsageSnapshot.tiers.guest.active_identities} active visitor(s)
                    </span>
                    <span className={styles.metaSubtext}>
                      Used: {systemUsageSnapshot.tiers.guest.tokens_used.toLocaleString()} ·
                      Reserved: {systemUsageSnapshot.tiers.guest.tokens_reserved.toLocaleString()} /{' '}
                      {systemUsageSnapshot.tiers.guest.total_limit_tokens.toLocaleString()} limit
                    </span>
                  </div>

                  <div className={styles.profileItem}>
                    <span className={styles.profileLabel}>Authenticated Tier (900/day)</span>
                    <span className={styles.profileValue}>
                      {systemUsageSnapshot.tiers.authenticated.active_identities} active account(s)
                    </span>
                    <span className={styles.metaSubtext}>
                      Used:{' '}
                      {systemUsageSnapshot.tiers.authenticated.tokens_used.toLocaleString()} ·
                      Reserved:{' '}
                      {systemUsageSnapshot.tiers.authenticated.tokens_reserved.toLocaleString()} /{' '}
                      {systemUsageSnapshot.tiers.authenticated.total_limit_tokens.toLocaleString()}{' '}
                      limit
                    </span>
                  </div>
                </div>
              </div>

              <div className={styles.semesterCard}>
                <strong>Assistant Ledger Breakdown (Today &amp; Last 7 Days)</strong>
                <div className={styles.profileGrid}>
                  <div className={styles.profileItem}>
                    <span className={styles.profileLabel}>Today</span>
                    <span className={styles.profileValue}>
                      {systemUsageSnapshot.ledger_today.total_requests} request(s)
                    </span>
                    <span className={styles.metaSubtext}>
                      Completed: {systemUsageSnapshot.ledger_today.by_status.completed} · Failed:{' '}
                      {systemUsageSnapshot.ledger_today.by_status.failed} · Reserved:{' '}
                      {systemUsageSnapshot.ledger_today.by_status.reserved} · Cancelled:{' '}
                      {systemUsageSnapshot.ledger_today.by_status.cancelled}
                    </span>
                    <span className={styles.metaSubtext}>
                      Tokens: {systemUsageSnapshot.ledger_today.total_input_tokens.toLocaleString()}{' '}
                      in / {systemUsageSnapshot.ledger_today.total_output_tokens.toLocaleString()}{' '}
                      out
                    </span>
                  </div>

                  <div className={styles.profileItem}>
                    <span className={styles.profileLabel}>Last 7 Days</span>
                    <span className={styles.profileValue}>
                      {systemUsageSnapshot.ledger_recent_7d.total_requests} request(s)
                    </span>
                    <span className={styles.metaSubtext}>
                      Completed: {systemUsageSnapshot.ledger_recent_7d.by_status.completed} · Failed:{' '}
                      {systemUsageSnapshot.ledger_recent_7d.by_status.failed} · Reserved:{' '}
                      {systemUsageSnapshot.ledger_recent_7d.by_status.reserved} · Cancelled:{' '}
                      {systemUsageSnapshot.ledger_recent_7d.by_status.cancelled}
                    </span>
                    <span className={styles.metaSubtext}>
                      Tokens:{' '}
                      {systemUsageSnapshot.ledger_recent_7d.total_input_tokens.toLocaleString()} in
                      /{' '}
                      {systemUsageSnapshot.ledger_recent_7d.total_output_tokens.toLocaleString()}{' '}
                      out
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className={styles.panelCard} aria-label="Comparison group browser">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>
              Comparison Groups ({filteredGroups.length})
            </h2>
            <p className={styles.panelCardSubtitle}>
              Partitioned by institution, exam category, program, scheme, semester, subject (or local elective), and assessment type.
            </p>
          </div>
          <input
            type="search"
            className={styles.searchInput}
            aria-label="Filter comparison groups"
            placeholder="Filter by subject, program, scheme..."
            value={groupSearch}
            onChange={(e) => setGroupSearch(e.target.value)}
          />
        </div>

        {filteredGroups.length === 0 ? (
          <div className={styles.emptyState}>
            No comparison groups found in this scope yet. Comparison groups are created once published papers complete AI extraction.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Subject &amp; Group Identity</th>
                  <th>Papers</th>
                  <th>Years Covered</th>
                  <th>Recompute State</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredGroups.map((grp) => {
                  const isSelected = selectedGroupDetail?.group?.id === grp.id;
                  return (
                    <tr
                      key={grp.id}
                      style={isSelected ? { background: 'rgba(38, 139, 210, 0.08)' } : undefined}
                    >
                      <td>
                        <strong>{grp.display_title}</strong>
                        <div className={styles.metaSubtext}>{grp.display_subtitle}</div>
                      </td>
                      <td>
                        <strong>{grp.paper_count}</strong> total ({grp.completed_paper_count} extracted)
                      </td>
                      <td>
                        {grp.years_covered.length > 0 ? grp.years_covered.join(', ') : '—'}
                      </td>
                      <td>
                        <span
                          className={`${styles.statusBadge} ${
                            grp.needs_recompute ? styles.roleBadgeSuper : styles.statusActive
                          }`}
                        >
                          {grp.needs_recompute ? 'needs_recompute' : 'up to date'}
                        </span>
                        <div className={styles.metaSubtext}>
                          {formatTimestamp(grp.analytics_computed_at)}
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={isSelected ? styles.smallBtnPrimary : styles.smallBtn}
                          disabled={loading}
                          onClick={() =>
                            loadAnalytics({
                              nextInst: institutionFilter,
                              nextGroupId: grp.id,
                            })
                          }
                        >
                          {isSelected ? 'Selected' : 'Inspect Drill-Down'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedGroupDetail ? (
        <section className={styles.wizardCard} aria-label="Comparison group drill-down">
          <div className={styles.panelCardHeader}>
            <div>
              <h2 className={styles.panelCardTitle}>
                Group Drill-Down · {selectedGroupDetail.group.display_title}
              </h2>
              <p className={styles.panelCardSubtitle}>
                {selectedGroupDetail.group.display_subtitle} · Group ID:{' '}
                <code>{selectedGroupDetail.group.id}</code>
              </p>
            </div>
            <span className={styles.scopePill}>
              {selectedGroupDetail.memberPapers.length} paper(s) ·{' '}
              {selectedGroupDetail.clusters.length} cluster(s)
            </span>
          </div>

          <div className={styles.semesterCard}>
            <strong>Member Papers in This Comparison Group</strong>
            <div className={styles.depList}>
              {selectedGroupDetail.memberPapers.map((p) => (
                <Link
                  key={p.id}
                  href={`/admin/papers/${p.id}/intelligence`}
                  className={styles.depChip}
                  style={{ textDecoration: 'none', color: 'var(--accent-primary)' }}
                >
                  {p.examination_year} · {p.original_filename} (
                  {p.intelligence_status || (p.is_published ? 'pending' : 'draft')}) →
                </Link>
              ))}
            </div>
          </div>

          {!analytics ? (
            <div className={styles.infoBanner}>
              <div className={styles.infoBannerTitle}>Group Analytics Pending Computation</div>
              <p className={styles.infoBannerText}>
                No <code>group_analytics</code> row has been computed for this group yet. It is automatically populated after the Historian <code>group_analysis</code> job completes.
              </p>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '1rem' }}>
              {patternChanges ? (
                <div className={styles.infoBanner}>
                  <div className={styles.infoBannerTitle}>
                    Pattern Changes Summary ({patternChanges.status})
                  </div>
                  <p className={styles.infoBannerText}>{patternChanges.summary}</p>
                  {Array.isArray(patternChanges.changes) && patternChanges.changes.length > 0 ? (
                    <ul
                      style={{
                        margin: '0.35rem 0 0 1.2rem',
                        padding: 0,
                        fontSize: '0.84rem',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {patternChanges.changes.map((chg, idx) => (
                        <li key={idx}>{chg.description || JSON.stringify(chg)}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              <div className={styles.semesterCard}>
                <strong>Year Trends ({yearTrendEntries.length} year(s))</strong>
                {yearTrendEntries.length === 0 ? (
                  <span className={styles.metaSubtext}>No per-year trend buckets yet.</span>
                ) : (
                  <div className={styles.tableWrap}>
                    <table className={styles.adminTable}>
                      <thead>
                        <tr>
                          <th>Year</th>
                          <th>Papers</th>
                          <th>Questions</th>
                          <th>Total Marks</th>
                          <th>Avg Marks/Q</th>
                          <th>Repeated Cluster Qs</th>
                          <th>Top Topics</th>
                        </tr>
                      </thead>
                      <tbody>
                        {yearTrendEntries.map(([yr, stats]) => (
                          <tr key={yr}>
                            <td>
                              <strong>{yr}</strong>
                            </td>
                            <td>{stats.paper_count}</td>
                            <td>{stats.question_count}</td>
                            <td>{stats.total_marks}</td>
                            <td>{stats.avg_marks_per_question ?? '—'}</td>
                            <td>{stats.repeated_cluster_questions ?? 0}</td>
                            <td>
                              {Array.isArray(stats.top_topics) && stats.top_topics.length > 0
                                ? stats.top_topics.join(', ')
                                : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className={styles.formGrid} style={{ alignItems: 'start' }}>
                <div className={styles.semesterCard}>
                  <strong>Topic Frequency ({topicEntries.length})</strong>
                  {topicEntries.length === 0 ? (
                    <span className={styles.metaSubtext}>No topic tags recorded.</span>
                  ) : (
                    <div className={styles.tableWrap}>
                      <table className={styles.adminTable}>
                        <thead>
                          <tr>
                            <th>Topic</th>
                            <th>Questions</th>
                            <th>Papers</th>
                            <th>Years</th>
                            <th>Share</th>
                          </tr>
                        </thead>
                        <tbody>
                          {topicEntries.map(([topic, stats]) => (
                            <tr key={topic}>
                              <td>
                                <strong>{topic}</strong>
                              </td>
                              <td>{stats.question_count}</td>
                              <td>{stats.paper_count}</td>
                              <td>{Array.isArray(stats.years) ? stats.years.join(', ') : '—'}</td>
                              <td>{stats.share_pct}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className={styles.semesterCard}>
                  <strong>Marks Distribution</strong>
                  <div className={styles.profileGrid}>
                    <div className={styles.profileItem}>
                      <span className={styles.profileLabel}>Avg / Min / Max</span>
                      <span className={styles.profileValue}>
                        {analytics.marks_distribution?.avg_marks_per_question ?? '—'} /{' '}
                        {analytics.marks_distribution?.min_marks ?? '—'} /{' '}
                        {analytics.marks_distribution?.max_marks ?? '—'}
                      </span>
                    </div>
                    <div className={styles.profileItem}>
                      <span className={styles.profileLabel}>Questions Covered</span>
                      <span className={styles.profileValue}>
                        {analytics.marks_distribution?.questions_with_marks ?? 0} with marks (
                        {analytics.marks_distribution?.questions_without_marks ?? 0} without)
                      </span>
                    </div>
                  </div>
                  <div className={styles.depList}>
                    {marksByValueEntries.map(([m, cnt]) => (
                      <span key={m} className={styles.depChip}>
                        {m}m: {cnt} Qs
                      </span>
                    ))}
                    {marksByTypeEntries.map(([t, info]) => (
                      <span key={t} className={styles.depChip}>
                        {t}: {info.question_count} Qs ({info.total_marks}m)
                      </span>
                    ))}
                    {marksBySectionEntries.map(([sec, info]) => (
                      <span key={sec} className={styles.depChip}>
                        Sec {sec}: {info.question_count} Qs ({info.total_marks}m)
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className={styles.semesterCard}>
            <strong>
              Question Clusters ({selectedGroupDetail.clusters.length}) — Repeated Questions Across Years
            </strong>
            {selectedGroupDetail.clusters.length === 0 ? (
              <span className={styles.metaSubtext}>
                No <code>question_clusters</code> computed for this group yet.
              </span>
            ) : (
              <div style={{ display: 'grid', gap: '0.65rem' }}>
                {selectedGroupDetail.clusters.map((cluster) => (
                  <div key={cluster.id} className={styles.subjectRow} style={{ display: 'grid', gap: '0.4rem' }}>
                    <div className={styles.semesterCardHeader}>
                      <strong>{cluster.representative_question_text || 'Cluster'}</strong>
                      <div className={styles.actionRow}>
                        <span
                          className={`${styles.statusBadge} ${
                            cluster.occurrence_count >= 2
                              ? styles.statusActive
                              : styles.roleBadgeEditor
                          }`}
                        >
                          {cluster.occurrence_count} occurrence(s)
                        </span>
                        {cluster.years.length > 0 ? (
                          <span className={styles.scopePill}>
                            Years: {cluster.years.join(', ')}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div style={{ display: 'grid', gap: '0.25rem' }}>
                      {cluster.occurrences.map((occ) => (
                        <div
                          key={occ.question_id}
                          className={styles.metaSubtext}
                          style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}
                        >
                          <strong>{occ.examination_year || '—'}</strong>
                          <span>·</span>
                          <Link
                            href={`/admin/papers/${occ.paper_id}/intelligence`}
                            className={styles.backLink}
                          >
                            {occ.original_filename || 'Paper'}
                          </Link>
                          <span>
                            {occ.question_number ? `Q.${occ.question_number}` : ''}
                            {occ.marks !== null && occ.marks !== undefined ? ` (${occ.marks}m)` : ''}
                          </span>
                          <span>— {occ.question_text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
