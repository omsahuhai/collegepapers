'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import styles from '../../../styles/admin/admin.module.css';

export default function LoginForm({ nextPath = '/admin', initialError = '' }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState(initialError);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const payload = await res.json().catch(() => ({}));

      if (!res.ok) {
        setErrorMsg(
          payload.error || 'Unable to sign in. Please verify your credentials.'
        );
        setIsSubmitting(false);
        return;
      }

      if (payload.mustChangePassword) {
        router.push('/admin/change-password');
        router.refresh();
        return;
      }

      router.push(nextPath || '/admin');
      router.refresh();
    } catch {
      setErrorMsg('Network error while connecting to authentication service.');
      setIsSubmitting(false);
    }
  }

  return (
    <div className={styles.authCard}>
      <div className={styles.authHeader}>
        <div className={styles.brandRow}>
          <span className={styles.brandLockup}>
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              style={{ color: 'var(--accent-primary)' }}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2.3}
                d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"
              />
            </svg>
            collegepapers
          </span>
          <span className={styles.adminBadge}>Admin Console</span>
        </div>

        <h1 className={styles.authTitle}>Administrator Sign In</h1>
        <p className={styles.authSubtitle}>
          Sign in with an authorized CollegePapers administrator account.
        </p>
      </div>

      {errorMsg ? (
        <div className={styles.alertError} role="alert" aria-live="assertive">
          <svg
            className={styles.alertIcon}
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v3.75m9.303 3.376c.866 1.5-.217 3.374-1.948 3.374H4.645c-1.73 0-2.813-1.874-1.948-3.374L10.052 3.378c.866-1.5 3.032-1.5 3.898 0l7.353 12.748zM12 17.25h.007v.008H12v-.008z"
            />
          </svg>
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <div className={styles.fieldGroup}>
          <label className={styles.label} htmlFor="admin-email">
            Email Address
          </label>
          <input
            id="admin-email"
            name="email"
            type="email"
            className={styles.input}
            autoComplete="email"
            placeholder="admin@collegepapers.site"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isSubmitting}
            required
          />
        </div>

        <div className={styles.fieldGroup}>
          <label className={styles.label} htmlFor="admin-password">
            Password
          </label>
          <div className={styles.inputWrap}>
            <input
              id="admin-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              className={`${styles.input} ${styles.inputWithAction}`}
              autoComplete="current-password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isSubmitting}
              required
            />
            <button
              type="button"
              className={styles.passwordToggle}
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              disabled={isSubmitting}
            >
              {showPassword ? (
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M3 3l18 18M10.584 10.587a2 2 0 002.828 2.829M9.363 5.365A9.466 9.466 0 0112 5c4.478 0 8.268 2.943 9.543 7a9.97 9.97 0 01-1.563 3.029m-2.201 2.201A9.47 9.47 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 012.337-3.952"
                  />
                </svg>
              ) : (
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                  />
                </svg>
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          className={styles.primaryBtn}
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Verifying Admin Access...' : 'Sign In'}
        </button>
      </form>

      <div className={styles.authFooter}>
        <span>
          Admin accounts are provisioned directly via CLI by the system owner.
          Public sign-up is disabled.
        </span>
        <Link href="/" className={styles.backLink}>
          ← Back to student portal
        </Link>
      </div>
    </div>
  );
}
