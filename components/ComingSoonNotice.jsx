'use client';

import React from 'react';
import Link from 'next/link';
import styles from '../styles/components/home.module.css';
import { useLanguage } from './LanguageProvider';

export default function ComingSoonNotice({
  eyebrow,
  eyebrowKey,
  title,
  titleKey,
  description,
  descriptionKey,
  ctaHref = '/#directory',
  ctaLabel,
  ctaLabelKey,
  children = null,
}) {
  const { t } = useLanguage();

  const resolvedEyebrow = eyebrowKey ? t(eyebrowKey) : eyebrow;
  const resolvedTitle = titleKey ? t(titleKey) : title;
  const resolvedDescription = descriptionKey ? t(descriptionKey) : description;
  const resolvedCtaLabel = ctaLabelKey
    ? t(ctaLabelKey)
    : ctaLabel || t('comingSoon.defaultCta');

  return (
    <div className={styles.heroInner}>
      <div className={styles.infoCard}>
        <div>
          <span className={styles.eyebrowPill} style={{ marginBottom: '0.85rem' }}>
            {resolvedEyebrow}
          </span>
          <h1 className={styles.heroTitle} style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)', marginBottom: '0.65rem' }}>
            {resolvedTitle}
          </h1>
          <p className={styles.heroSubtitle} style={{ maxWidth: '62ch' }}>
            {resolvedDescription}
          </p>
        </div>

        <div className={styles.contactBanner} role="status">
          <h2 className={styles.contactBannerTitle}>{t('comingSoon.heading')}</h2>
          <p className={styles.contactBannerBody}>
            {t('comingSoon.bodyBefore')}
            <a href="mailto:praveensahukwd0@gmail.com" className={styles.contactMailLink}>
              praveensahukwd0@gmail.com
            </a>
            {t('comingSoon.bodyAfter')}
          </p>
        </div>

        {children}

        {ctaHref && (
          <Link href={ctaHref} className={styles.primaryAction}>
            <span>{resolvedCtaLabel}</span>
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
            </svg>
          </Link>
        )}
      </div>
    </div>
  );
}
