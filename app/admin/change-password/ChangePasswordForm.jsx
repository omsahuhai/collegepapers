'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import styles from '../../../styles/admin/admin.module.css';

export default function ChangePasswordForm({ email, mustChangePassword }) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);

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
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(payload.error || 'Unable to update password.');
        setIsSubmitting(false);
        return;
      }

      router.push('/admin');
      router.refresh();
    } catch {
      setErrorMsg('Network error while updating password.');
      setIsSubmitting(false);
    }
  }

  async function handleSignOut() {
    await fetch('/api/admin/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    }).catch(() => {});
    router.push('/admin/login');
    router.refresh();
  }

  return (
    <div className={styles.authCard}>
      <div className={styles.authHeader}>
        <div className={styles.brandRow}>
          <span className={styles.brandLockup}>collegepapers</span>
          <span className={styles.adminBadge}>
            {mustChangePassword ? 'Password Setup' : 'Security'}
          </span>
        </div>
        <h1 className={styles.authTitle}>Set Your Admin Password</h1>
        <p className={styles.authSubtitle}>
          Signed in as <strong>{email}</strong>.{' '}
          {mustChangePassword
            ? 'Your account was provisioned with a temporary password. Choose a personal password (at least 12 characters) before entering the console.'
            : 'Update your administrator password below.'}
        </p>
      </div>

      {errorMsg ? (
        <div className={styles.alertError} role="alert" aria-live="assertive">
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <div className={styles.fieldGroup}>
          <label className={styles.label} htmlFor="current-password">
            {mustChangePassword ? 'Temporary Password' : 'Current Password'}
          </label>
          <input
            id="current-password"
            type="password"
            className={styles.input}
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            disabled={isSubmitting}
            required
          />
        </div>

        <div className={styles.fieldGroup}>
          <label className={styles.label} htmlFor="new-password">
            New Password (min 12 chars)
          </label>
          <input
            id="new-password"
            type="password"
            className={styles.input}
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            disabled={isSubmitting}
            required
          />
        </div>

        <div className={styles.fieldGroup}>
          <label className={styles.label} htmlFor="confirm-password">
            Confirm New Password
          </label>
          <input
            id="confirm-password"
            type="password"
            className={styles.input}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={isSubmitting}
            required
          />
        </div>

        <button
          type="submit"
          className={styles.primaryBtn}
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Updating Password...' : 'Save Password & Continue'}
        </button>
      </form>

      <div className={styles.authFooter}>
        <button
          type="button"
          className={styles.secondaryBtn}
          onClick={handleSignOut}
          disabled={isSubmitting}
        >
          Sign Out Instead
        </button>
      </div>
    </div>
  );
}
