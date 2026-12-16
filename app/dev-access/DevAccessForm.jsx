'use client';

import React, { useState } from 'react';
import BrandMark from '../../components/BrandMark';
import styles from './dev-access.module.css';

export default function DevAccessForm({ nextPath = '/', isConfigured = true }) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!isConfigured || isSubmitting) return;

    setErrorMsg('');
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/dev-access/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, next: nextPath }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(payload.error || 'Unable to verify staging password.');
        setIsSubmitting(false);
        return;
      }

      const target =
        typeof payload.redirectTo === 'string' && payload.redirectTo.startsWith('/')
          ? payload.redirectTo
          : '/';
      window.location.assign(target);
    } catch {
      setErrorMsg('Network error while verifying staging access.');
      setIsSubmitting(false);
    }
  }

  return (
    <div className={styles.card}>
      <div className={styles.header}>
        <div className={styles.brandRow}>
          <span className={styles.brandLockup}>
            <BrandMark size={30} />
            <span>CollegePapers</span>
          </span>
          <span className={styles.envBadge}>Staging Preview</span>
        </div>

        <h1 className={styles.title}>Development Preview Access</h1>
        <p className={styles.subtitle}>
          Enter the staging password to unlock <code>dev.collegepapers.site</code> for testing.
        </p>
      </div>

      {!isConfigured ? (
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
          <span>
            Development access is currently unavailable because server credentials are not configured.
          </span>
        </div>
      ) : null}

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
          <label className={styles.label} htmlFor="dev-access-password">
            Staging Password
          </label>
          <div className={styles.inputWrap}>
            <input
              id="dev-access-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              className={styles.input}
              autoComplete="current-password"
              placeholder="Enter staging password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={!isConfigured || isSubmitting}
              autoFocus
              required
            />
            <button
              type="button"
              className={styles.passwordToggle}
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              disabled={!isConfigured || isSubmitting}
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
          disabled={!isConfigured || isSubmitting || !password}
        >
          {isSubmitting ? 'Verifying Access...' : 'Unlock Preview'}
        </button>
      </form>

      <div className={styles.footer}>
        <span>
          Isolated staging environment. Search indexing is disabled and analytics never touch production.
        </span>
      </div>
    </div>
  );
}
