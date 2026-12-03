import React from 'react';
import Link from 'next/link';
import { requireAdminSession } from '../../../lib/admin/session.js';
import { ADMIN_NAV_ITEMS } from '../../../lib/admin/constants.js';
import styles from '../../../styles/admin/admin.module.css';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
  const session = await requireAdminSession();
  const visibleModules = ADMIN_NAV_ITEMS.filter(
    (item) =>
      item.href !== '/admin' &&
      (!item.allowedRoles || item.allowedRoles.includes(session.role))
  );

  const scopeText =
    session.role === 'super_admin'
      ? 'You hold global super_admin access across all institutions.'
      : session.institution
        ? `Your session is strictly scoped to ${session.institution.name} (${session.institution.code}).`
        : 'Your session is scoped to a single assigned institution.';

  return (
    <>
      <section className={styles.heroCard} aria-labelledby="dashboard-heading">
        <div className={styles.heroTop}>
          <div>
            <span className={`${styles.comingSoonPill} ${styles.activePill}`}>
              Active Session · Task 8.2
            </span>
            <h1 id="dashboard-heading" className={styles.heroTitle}>
              Admin Dashboard
            </h1>
          </div>
          {session.institution ? (
            <span className={styles.scopePill}>
              Scoped: {session.institution.name} ({session.institution.code})
            </span>
          ) : (
            <span className={styles.scopePill}>Global Super Admin</span>
          )}
        </div>

        <p className={styles.heroDesc}>
          Authenticated as <strong>{session.email}</strong> (
          <code>{session.role}</code>). {scopeText} Every administrative action
          routes through server-validated endpoints and writes to the
          append-only audit log.
        </p>
      </section>

      <section aria-label="Available and upcoming admin modules">
        <div className={styles.moduleGrid}>
          {visibleModules.map((section) => (
            <article key={section.href} className={styles.moduleCard}>
              <div className={styles.moduleCardHeader}>
                <h2 className={styles.moduleTitle}>{section.label}</h2>
                <span
                  className={
                    section.isLive ? styles.liveTag : styles.soonTag
                  }
                >
                  {section.phaseTag}
                </span>
              </div>
              <p className={styles.moduleDesc}>{section.description}</p>
              <Link href={section.href} className={styles.moduleLink}>
                <span>{section.isLive ? 'Open module' : 'Open placeholder'}</span>
                <span aria-hidden="true">→</span>
              </Link>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
