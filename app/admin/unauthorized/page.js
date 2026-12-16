import React from 'react';
import Link from 'next/link';
import ThemeToggle from '../../../components/ThemeToggle';
import styles from '../../../styles/admin/admin.module.css';

export const dynamic = 'force-dynamic';

export default async function AdminUnauthorizedPage({ searchParams }) {
  const query = await searchParams;
  const isForbiddenRole = query?.reason === 'forbidden';

  return (
    <main className={`${styles.authViewport} animate-fade-in`}>
      <div className={styles.authTopUtility}>
        <ThemeToggle />
      </div>
      <section className={styles.authCard} aria-labelledby="unauthorized-title">
        <div className={styles.authHeader}>
          <div className={styles.brandRow}>
            <span className={styles.brandLockup}>collegepapers</span>
            <span
              className={styles.adminBadge}
              style={{
                background: 'color-mix(in srgb, var(--accent-orange) 12%, transparent)',
                color: 'var(--accent-orange)',
                borderColor: 'color-mix(in srgb, var(--accent-orange) 30%, transparent)',
              }}
            >
              403 · Not Authorized
            </span>
          </div>
          <h1 id="unauthorized-title" className={styles.authTitle}>
            Not Authorized
          </h1>
          <p className={styles.authSubtitle}>
            {isForbiddenRole
              ? 'Your admin role does not grant permission to access this section of the Admin Console.'
              : 'Your account does not hold an active role in admin_roles. For security, any active session has been signed out.'}
          </p>
        </div>

        <div className={styles.alertError} role="alert">
          <span>
            {isForbiddenRole
              ? 'Only super_admin accounts can manage administrators and global settings.'
              : 'Access to the CollegePapers Admin Console is strictly restricted to active administrator accounts.'}
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          {isForbiddenRole ? (
            <Link href="/admin" className={styles.primaryBtn} style={{ flex: 1 }}>
              Return to Dashboard
            </Link>
          ) : (
            <Link
              href="/admin/login"
              className={styles.primaryBtn}
              style={{ flex: 1 }}
            >
              Sign in with Admin Account
            </Link>
          )}
          <Link href="/" className={styles.secondaryBtn}>
            Student Portal
          </Link>
        </div>
      </section>
    </main>
  );
}
