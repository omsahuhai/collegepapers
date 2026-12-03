import React from 'react';
import Link from 'next/link';
import { requireAdminSession } from '../../../lib/admin/session.js';
import { ADMIN_NAV_ITEMS } from '../../../lib/admin/constants.js';
import styles from '../../../styles/admin/admin.module.css';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
  const session = await requireAdminSession();
  const upcomingSections = ADMIN_NAV_ITEMS.filter(
    (item) => item.href !== '/admin'
  );

  return (
    <>
      <section className={styles.heroCard} aria-labelledby="dashboard-heading">
        <div className={styles.heroTop}>
          <div>
            <span className={`${styles.comingSoonPill} ${styles.activePill}`}>
              Shell Ready · Task 8.1
            </span>
            <h1 id="dashboard-heading" className={styles.heroTitle}>
              Admin Dashboard
            </h1>
          </div>
          <span className={styles.comingSoonPill}>
            Metrics Coming Soon · Tasks 8.2–8.5
          </span>
        </div>

        <p className={styles.heroDesc}>
          Authenticated as <strong>{session.user.email}</strong> (
          <code>{session.primaryRole}</code>). Live operational widgets will
          populate here as Tasks 8.2–8.5 land. Every state-changing action in
          this console is routed through server-validated endpoints and recorded
          in the append-only audit log.
        </p>
      </section>

      <section aria-label="Upcoming admin modules">
        <div className={styles.moduleGrid}>
          {upcomingSections.map((section) => (
            <article key={section.href} className={styles.moduleCard}>
              <div className={styles.moduleCardHeader}>
                <h2 className={styles.moduleTitle}>{section.label}</h2>
                <span className={styles.soonTag}>{section.phaseTag}</span>
              </div>
              <p className={styles.moduleDesc}>{section.description}</p>
              <Link href={section.href} className={styles.moduleLink}>
                <span>Open placeholder</span>
                <span aria-hidden="true">→</span>
              </Link>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
