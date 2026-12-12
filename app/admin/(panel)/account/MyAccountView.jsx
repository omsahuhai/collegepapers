'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import styles from '../../../../styles/admin/admin.module.css';

export default function MyAccountView({ profile }) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBanner, setPwBanner] = useState(null);
  const [pwSubmitting, setPwSubmitting] = useState(false);

  const [testingBanner, setTestingBanner] = useState(null);
  const [testingBusy, setTestingBusy] = useState(false);

  async function setTestingMode(enabled) {
    setTestingBusy(true);
    setTestingBanner(null);
    try {
      const response = await fetch('/api/admin/account/testing-mode', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      const result = await response.json();
      setTestingBanner(response.ok ? (enabled ? 'Testing mode enabled for two hours.' : 'Testing mode disabled.') : result.error);
    } catch {
      setTestingBanner('Unable to update testing mode.');
    } finally {
      setTestingBusy(false);
    }
  }

  const [sessionBanner, setSessionBanner] = useState(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    setPwBanner(null);
    setPwSubmitting(true);
    try {
      const res = await fetch('/api/admin/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        setPwBanner({
          type: 'error',
          text: json?.error || 'Failed updating password.',
        });
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwBanner({
        type: 'success',
        text: 'Password updated and audit-logged. Prior sessions were rotated cleanly.',
      });
      router.refresh();
    } catch {
      setPwBanner({
        type: 'error',
        text: 'Network error while updating password.',
      });
    } finally {
      setPwSubmitting(false);
    }
  }

  async function handleRevokeOtherDevices() {
    setSessionBanner(null);
    setRevokingOthers(true);
    try {
      const res = await fetch('/api/admin/account/revoke-other-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        setSessionBanner({
          type: 'error',
          text: json?.error || 'Failed revoking other active sessions.',
        });
        return;
      }
      setSessionBanner({
        type: 'success',
        text: json.message || 'Signed out of all other devices.',
      });
    } catch {
      setSessionBanner({
        type: 'error',
        text: 'Network error while revoking other sessions.',
      });
    } finally {
      setRevokingOthers(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      {profile.role === 'super_admin' && <section className={styles.heroCard}>
        <h2>Developer Testing Mode</h2>
        <p>Exclude this browser from analytics for two hours, including after signing out.</p>
        <div className={styles.actionRow}>
          <button type="button" className={styles.smallBtn} disabled={testingBusy} onClick={() => setTestingMode(true)}>Enable testing mode</button>
          <button type="button" className={styles.smallBtn} disabled={testingBusy} onClick={() => setTestingMode(false)}>Disable testing mode</button>
        </div>
        {testingBanner && <p role="status">{testingBanner}</p>}
      </section>}
      <section className={styles.heroCard} aria-labelledby="account-heading">
        <div className={styles.heroTop}>
          <div>
            <span className={`${styles.comingSoonPill} ${styles.activePill}`}>
              Active Account
            </span>
            <h1 id="account-heading" className={styles.heroTitle}>
              My Account &amp; Security
            </h1>
          </div>
          <span className={styles.scopePill}>{profile.scopeLabel}</span>
        </div>

        <p className={styles.heroDesc}>
          Inspect your assigned role and institution scope, rotate your administrator
          password voluntarily, or sign out all other active devices.
        </p>

        <div className={styles.profileGrid}>
          <div className={styles.profileItem}>
            <span className={styles.profileLabel}>Email Address</span>
            <span className={styles.profileValue}>{profile.email}</span>
          </div>
          <div className={styles.profileItem}>
            <span className={styles.profileLabel}>Assigned Role</span>
            <span className={styles.profileValue}>
              <code>{profile.role}</code>
            </span>
          </div>
          <div className={styles.profileItem}>
            <span className={styles.profileLabel}>Institution Scope</span>
            <span className={styles.profileValue}>{profile.scopeLabel}</span>
          </div>
          <div className={styles.profileItem}>
            <span className={styles.profileLabel}>Auth User ID</span>
            <span className={styles.profileValue}>
              <code>{profile.userId}</code>
            </span>
          </div>
        </div>
      </section>

      <section className={styles.panelCard} aria-labelledby="pw-heading">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 id="pw-heading" className={styles.panelCardTitle}>
              Voluntary Change Password
            </h2>
            <p className={styles.panelCardSubtitle}>
              Verifies your current password, enforces 12+ character strength, rotates
              prior tokens, and logs <code>ADMIN_PASSWORD_CHANGED</code>.
            </p>
          </div>
        </div>

        {pwBanner ? (
          <div
            className={
              pwBanner.type === 'error' ? styles.alertError : styles.alertSuccess
            }
            role="status"
          >
            <span>{pwBanner.text}</span>
          </div>
        ) : null}

        <form onSubmit={handlePasswordSubmit} className={styles.form} noValidate>
          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="acct-current-password">
                Current Password
              </label>
              <input
                id="acct-current-password"
                type="password"
                className={styles.input}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={pwSubmitting}
                required
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="acct-new-password">
                New Password (min 12 chars)
              </label>
              <input
                id="acct-new-password"
                type="password"
                className={styles.input}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={pwSubmitting}
                required
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="acct-confirm-password">
                Confirm New Password
              </label>
              <input
                id="acct-confirm-password"
                type="password"
                className={styles.input}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={pwSubmitting}
                required
              />
            </div>
          </div>

          <div className={styles.actionRow}>
            <button
              type="submit"
              className={`${styles.smallBtn} ${styles.smallBtnPrimary}`}
              disabled={pwSubmitting}
            >
              {pwSubmitting ? 'Updating Password...' : 'Update Password'}
            </button>
          </div>
        </form>
      </section>

      <section className={styles.panelCard} aria-labelledby="devices-heading">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 id="devices-heading" className={styles.panelCardTitle}>
              Active Devices &amp; Sessions
            </h2>
            <p className={styles.panelCardSubtitle}>
              Revoke every other browser or API session associated with your account while
              keeping your current session active. Recorded in the audit log.
            </p>
          </div>
        </div>

        {sessionBanner ? (
          <div
            className={
              sessionBanner.type === 'error' ? styles.alertError : styles.alertSuccess
            }
            role="status"
          >
            <span>{sessionBanner.text}</span>
          </div>
        ) : null}

        <div className={styles.actionRow}>
          <button
            type="button"
            className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
            onClick={handleRevokeOtherDevices}
            disabled={revokingOthers}
          >
            {revokingOthers
              ? 'Signing out other devices...'
              : 'Sign out of all other devices'}
          </button>
        </div>
      </section>
    </div>
  );
}
