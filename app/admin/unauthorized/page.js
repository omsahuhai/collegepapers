import React from 'react';
import Link from 'next/link';
import ThemeToggle from '../../../components/ThemeToggle';
import styles from '../../../styles/admin/admin.module.css';

export const dynamic = 'force-dynamic';

export default function AdminUnauthorizedPage() {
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
                background: 'rgba(203, 75, 22, 0.12)',
                color: 'var(--accent-orange)',
                borderColor: 'rgba(203, 75, 22, 0.3)',
              }}
            >
              403 · Not Authorized
            </span>
          </div>
          <h1 id="unauthorized-title" className={styles.authTitle}>
            Not Authorized
          </h1>
          <p className={styles.authSubtitle}>
            Your account authenticated with Supabase Auth, but it does not have
            an active role in <code>admin_roles</code>. For security, the session
            has been signed out.
          </p>
        </div>

        <div className={styles.alertError} role="alert">
          <span>
            Access to the CollegePapers Admin Console is strictly restricted to
            authorized administrator accounts.
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <Link href="/admin/login" className={styles.primaryBtn} style={{ flex: 1 }}>
            Sign in with Admin Account
          </Link>
          <Link href="/" className={styles.secondaryBtn}>
            Student Portal
          </Link>
        </div>
      </section>
    </main>
  );
}
