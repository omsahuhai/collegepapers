import React from 'react';
import Link from 'next/link';
import styles from '../../../styles/admin/admin.module.css';

export default function DashboardView({ initialData, recentPapers = [] }) {
  const { institution, kpis, needsAttention = [] } = initialData;
  const paperCounts = [
    ['Papers', kpis.papers.total],
    ['Published', kpis.papers.published],
    ['Unpublished', kpis.papers.draft],
  ];

  return (
    <div className={styles.workspaceStack}>
      <header className={styles.pageHeading}>
        <div>
          <h1>Overview</h1>
          <p>{institution ? institution.name : 'All institutions'}</p>
        </div>
        <div className={styles.actionRow}>
          <Link href="/admin/papers?published=unpublished" className={styles.smallBtn}>
            View unpublished papers
          </Link>
        </div>
      </header>

      <dl aria-label="Paper statistics" className={styles.statsRow}>
        {paperCounts.map(([label, value]) => (
          <div key={label} className={styles.statCard}>
            <dt className={styles.statCaption}>{label}</dt>
            <dd className={styles.statValue}>{value.toLocaleString()}</dd>
          </div>
        ))}
      </dl>

      <section className={styles.panelCard} aria-labelledby="recent-papers">
        <div className={styles.panelCardHeader}>
          <h2 id="recent-papers" className={styles.panelCardTitle}>Recent papers</h2>
          <Link href="/admin/papers" className={styles.smallBtn}>Open Papers</Link>
        </div>
        {recentPapers.length ? (
          <ul className={styles.overviewList}>
            {recentPapers.map((paper) => {
              const title = paper.title || paper.scheme_subject?.subject_name ||
                paper.offering_local_subject?.subject_name || paper.original_filename;
              return (
                <li key={paper.id}>
                  <div>
                    <Link href={`/admin/papers?paper_id=${encodeURIComponent(paper.id)}`}>{title}</Link>
                    <span className={styles.metaSubtext}>
                      {[paper.institution?.name, paper.examination_session].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  <span className={`${styles.statusBadge} ${paper.is_published ? styles.statusActive : styles.roleBadgeEditor}`}>
                    {paper.is_published ? 'Published' : 'Draft'}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className={styles.emptyState}>
            <p>No papers yet.</p>
            <Link href="/admin/papers?upload=1" className={styles.smallBtnPrimary}>Upload Paper</Link>
          </div>
        )}
      </section>

      <section className={styles.panelCard} aria-labelledby="attention-heading">
        <h2 id="attention-heading" className={styles.panelCardTitle}>Items requiring attention</h2>
        {needsAttention.length ? (
          <ul className={styles.overviewList}>
            {needsAttention.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{item.title}</strong>
                  <span className={styles.metaSubtext}>{item.detail}</span>
                </div>
                <Link href={item.href}>Review<span className={styles.visuallyHidden}> {item.title}</span></Link>
              </li>
            ))}
          </ul>
        ) : <p className={styles.metaSubtext}>No items require attention.</p>}
      </section>
    </div>
  );
}
