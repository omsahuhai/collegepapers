import React from 'react';
import Link from 'next/link';
import styles from '../styles/components/home.module.css';

export default function ComingSoonNotice({
  eyebrow,
  title,
  description,
  ctaHref = '/#directory',
  ctaLabel = 'Browse Universities & Institutes',
  children = null,
}) {
  return (
    <div className={styles.heroInner}>
      <div className={styles.infoCard}>
        <div>
          <span className={styles.eyebrowPill} style={{ marginBottom: '0.85rem' }}>
            {eyebrow}
          </span>
          <h1 className={styles.heroTitle} style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)', marginBottom: '0.65rem' }}>
            {title}
          </h1>
          <p className={styles.heroSubtitle} style={{ maxWidth: '62ch' }}>
            {description}
          </p>
        </div>

        <div className={styles.contactBanner} role="status">
          <h2 className={styles.contactBannerTitle}>Coming soon</h2>
          <p className={styles.contactBannerBody}>
            Coming soon — please contact{' '}
            <a href="mailto:praveensahukwd0@gmail.com" className={styles.contactMailLink}>
              praveensahukwd0@gmail.com
            </a>{' '}
            for your institute papers, uploading papers or any query.
          </p>
        </div>

        {children}

        {ctaHref && (
          <Link href={ctaHref} className={styles.primaryAction}>
            <span>{ctaLabel}</span>
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
            </svg>
          </Link>
        )}
      </div>
    </div>
  );
}
