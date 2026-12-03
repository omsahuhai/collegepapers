import React from 'react';
import styles from '../../../styles/admin/admin.module.css';

export default function AdminPlaceholder({
  title,
  phaseLabel,
  summary,
  institution = null,
  plannedItems = [],
}) {
  return (
    <section className={styles.heroCard} aria-labelledby="section-heading">
      <div className={styles.heroTop}>
        <div>
          <span className={styles.comingSoonPill}>
            Coming Soon · {phaseLabel}
          </span>
          <h1 id="section-heading" className={styles.heroTitle}>
            {title}
          </h1>
        </div>
        {institution ? (
          <span className={styles.scopePill}>
            Scoped: {institution.name} ({institution.code})
          </span>
        ) : null}
      </div>

      <p className={styles.heroDesc}>{summary}</p>

      {plannedItems.length > 0 ? (
        <div className={styles.scopeList}>
          {plannedItems.map((item) => (
            <div key={item.title} className={styles.scopeItem}>
              <span className={styles.scopeItemTitle}>{item.title}</span>
              <span className={styles.scopeItemDesc}>{item.description}</span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
