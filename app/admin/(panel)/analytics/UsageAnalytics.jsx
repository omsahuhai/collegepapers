import React from 'react';
import styles from '../../../../styles/admin/admin.module.css';

export default function UsageAnalytics({ initialData }) {
  const { userAnalytics, isGlobal } = initialData;
  return (
      <section className={styles.panelCard} aria-labelledby="user-analytics-heading">
        <div className={styles.panelCardHeader}>
          <div>
            <h1 id="user-analytics-heading">Usage analytics</h1>
            <p className={styles.panelCardSubtitle}>
              Student activity over the past {userAnalytics?.windowDays || 14} days
              {isGlobal ? ' across all institutions.' : ' for your institution.'}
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
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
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

  );
}
