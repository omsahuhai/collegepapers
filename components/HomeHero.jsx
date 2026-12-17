'use client';

import React from 'react';
import styles from '../styles/components/home.module.css';
import { useLanguage } from './LanguageProvider';

function PyqStackIllustration() {
  return (
    <svg
      className={styles.illustrationSvg}
      viewBox="0 0 360 280"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {/* Soft tinted backdrop */}
      <ellipse cx="176" cy="148" rx="142" ry="104" transform="rotate(-6 176 148)" fill="var(--illustration-blob)" />

      {/* Back sheet */}
      <g transform="translate(132 52) rotate(8)">
        <rect
          x="0"
          y="0"
          width="136"
          height="172"
          rx="14"
          fill="var(--illustration-paper-back)"
          stroke="var(--border-crisp)"
          strokeWidth="1.5"
        />
        <rect x="20" y="34" width="66" height="8" rx="4" fill="var(--illustration-line)" />
        <rect x="20" y="54" width="90" height="8" rx="4" fill="var(--illustration-line)" />
      </g>

      {/* Middle sheet */}
      <g transform="translate(106 44) rotate(2)">
        <rect
          x="0"
          y="0"
          width="142"
          height="180"
          rx="14"
          fill="var(--illustration-paper-back)"
          stroke="var(--border-crisp)"
          strokeWidth="1.5"
        />
        <rect x="24" y="58" width="78" height="9" rx="4.5" fill="var(--illustration-line)" />
        <rect x="24" y="78" width="92" height="9" rx="4.5" fill="var(--illustration-line)" />
      </g>

      {/* Front PYQ sheet */}
      <g transform="translate(56 54) rotate(-6)">
        <rect
          x="0"
          y="0"
          width="154"
          height="188"
          rx="16"
          fill="var(--illustration-paper)"
          stroke="var(--border-crisp)"
          strokeWidth="1.5"
        />
        <text
          x="22"
          y="46"
          fill="var(--illustration-ink)"
          fontFamily="var(--font-display)"
          fontWeight="800"
          fontSize="26"
          letterSpacing="-0.5"
        >
          PYQ
        </text>
        <rect x="22" y="68" width="96" height="10" rx="5" fill="var(--illustration-line)" />
        <rect x="22" y="90" width="88" height="10" rx="5" fill="var(--illustration-line)" />
        <rect x="22" y="112" width="104" height="10" rx="5" fill="var(--illustration-line)" />
        <rect x="22" y="134" width="76" height="10" rx="5" fill="var(--illustration-line)" />
      </g>

      {/* Crisp spark accents */}
      <line x1="292" y1="36" x2="300" y2="18" stroke="var(--accent-primary)" strokeWidth="4" strokeLinecap="round" />
      <line x1="308" y1="48" x2="326" y2="38" stroke="var(--accent-primary)" strokeWidth="4" strokeLinecap="round" />
      <line x1="315" y1="68" x2="334" y2="70" stroke="var(--accent-primary)" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export default function HomeHero() {
  const { t } = useLanguage();

  return (
    <section className={styles.heroBand} aria-labelledby="home-hero-heading">
      <div className={styles.heroInner}>
        <div className={styles.heroGrid}>
          <div className={styles.heroCopy}>
            <div className={styles.eyebrowPill}>
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3L3 8l9 5 9-5-9-5z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l9 5 9-5" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 18l9 5 9-5" />
              </svg>
              <span>{t('hero.eyebrow')}</span>
            </div>

            <h1 id="home-hero-heading" className={styles.heroTitle}>
              <span className={styles.heroTitleLine}>{t('hero.titleLine1')}</span>
              <span className={styles.heroTitleAccent}>{t('hero.titleLine2')}</span>
            </h1>

            <p className={styles.heroSubtitle}>
              {t('hero.subtitle')}{' '}
              <span className={styles.desktopOnlySentence}>{t('hero.subtitleDesktop')}</span>
            </p>
          </div>

          <div className={styles.heroVisual}>
            <PyqStackIllustration />
          </div>
        </div>

        <div className={styles.trustRow}>
          <div className={styles.trustItem}>
            <div className={styles.trustIconBox} aria-hidden="true">
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3L3 8l9 5 9-5-9-5z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l9 5 9-5" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 18l9 5 9-5" />
              </svg>
            </div>
            <div className={styles.trustText}>
              <span className={styles.trustTitle}>
                <span className={styles.desktopTrustLabel}>{t('hero.trust1TitleDesktop')}</span>
                <span className={styles.mobileTrustLabel}>{t('hero.trust1TitleMobile')}</span>
              </span>
              <span className={styles.trustDesc}>
                <span className={styles.desktopTrustLabel}>{t('hero.trust1DescDesktop')}</span>
                <span className={styles.mobileTrustLabel}>{t('hero.trust1DescMobile')}</span>
              </span>
            </div>
          </div>

          <div className={styles.trustItem}>
            <div className={styles.trustIconBox} aria-hidden="true">
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="9" />
                <path strokeLinecap="round" d="M7.5 7.5l9 9" />
              </svg>
            </div>
            <div className={styles.trustText}>
              <span className={styles.trustTitle}>
                <span className={styles.desktopTrustLabel}>{t('hero.trust2TitleDesktop')}</span>
                <span className={styles.mobileTrustLabel}>{t('hero.trust2TitleMobile')}</span>
              </span>
              <span className={styles.trustDesc}>
                <span className={styles.desktopTrustLabel}>{t('hero.trust2DescDesktop')}</span>
                <span className={styles.mobileTrustLabel}>{t('hero.trust2DescMobile')}</span>
              </span>
            </div>
          </div>

          <div className={styles.trustItem}>
            <div className={styles.trustIconBox} aria-hidden="true">
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 2L4 14h7l-1 8 10-12h-7l0-8z" />
              </svg>
            </div>
            <div className={styles.trustText}>
              <span className={styles.trustTitle}>
                <span className={styles.desktopTrustLabel}>{t('hero.trust3TitleDesktop')}</span>
                <span className={styles.mobileTrustLabel}>{t('hero.trust3TitleMobile')}</span>
              </span>
              <span className={styles.trustDesc}>
                <span className={styles.desktopTrustLabel}>{t('hero.trust3DescDesktop')}</span>
                <span className={styles.mobileTrustLabel}>{t('hero.trust3DescMobile')}</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
