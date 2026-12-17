'use client';

import React from 'react';
import homeStyles from '../styles/components/home.module.css';
import { useLanguage } from './LanguageProvider';

export default function AboutContent() {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';

  return (
    <main className={homeStyles.infoMain}>
      <div className={homeStyles.heroInner}>
        <div className={homeStyles.infoCard} style={{ gap: '1.75rem' }}>
          <section aria-labelledby="about-heading">
            <span className={homeStyles.eyebrowPill} style={{ marginBottom: '0.85rem' }}>
              {t('about.eyebrow')}
            </span>
            <h1
              id="about-heading"
              className={homeStyles.heroTitle}
              style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)', marginBottom: '0.75rem' }}
            >
              {t('about.titleLine1')}{' '}
              <span style={{ color: 'var(--accent-primary)' }}>{t('about.titleAccent')}</span>
            </h1>
            <p className={homeStyles.heroSubtitle} style={{ maxWidth: '68ch' }}>
              {t('about.intro')}
            </p>
          </section>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '1rem',
            }}
          >
            <div
              style={{
                padding: '1.1rem 1.2rem',
                borderRadius: '12px',
                background: 'var(--surface-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <h2 style={{ fontSize: '0.96rem', marginBottom: '0.35rem' }}>{t('about.card1Title')}</h2>
              <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                {t('about.card1Body')}
              </p>
            </div>
            <div
              style={{
                padding: '1.1rem 1.2rem',
                borderRadius: '12px',
                background: 'var(--surface-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <h2 style={{ fontSize: '0.96rem', marginBottom: '0.35rem' }}>{t('about.card2Title')}</h2>
              <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                {t('about.card2Body')}
              </p>
            </div>
            <div
              style={{
                padding: '1.1rem 1.2rem',
                borderRadius: '12px',
                background: 'var(--surface-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <h2 style={{ fontSize: '0.96rem', marginBottom: '0.35rem' }}>{t('about.card3Title')}</h2>
              <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                {t('about.card3Body')}
              </p>
            </div>
          </div>

          <section
            aria-labelledby="legal-heading"
            style={{
              paddingTop: '1.25rem',
              borderTop: '1px solid var(--header-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <h2 id="legal-heading" style={{ fontSize: '1.15rem' }}>
              {t('about.legalHeading')}
            </h2>
            <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              {t('about.legalP1')}
            </p>
            <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              {t('about.legalP2')}
            </p>
          </section>

          <section
            aria-labelledby="privacy-heading"
            style={{
              paddingTop: '1.25rem',
              borderTop: '1px solid var(--header-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <h2 id="privacy-heading" style={{ fontSize: '1.15rem' }}>
              {t('about.privacyHeading')}
            </h2>
            <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              {t('about.privacyIntro')}
            </p>
            <ul
              style={{
                paddingLeft: '1.25rem',
                fontFamily: 'var(--font-body)',
                fontSize: '0.9rem',
                color: 'var(--text-secondary)',
                lineHeight: 1.65,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.35rem',
              }}
            >
              <li>
                <strong>{t('about.privacyItem1Label')}</strong> {t('about.privacyItem1BodyBefore')}
                <code style={{ fontFamily: 'var(--font-mono)', fontSize: '0.84em' }}>
                  {isHi ? 'लोकल स्टोरेज' : 'localStorage'}
                </code>
                {t('about.privacyItem1BodyAfter')}
              </li>
              <li>
                <strong>{t('about.privacyItem2Label')}</strong> {t('about.privacyItem2Body')}
              </li>
              <li>
                <strong>{t('about.privacyItem3Label')}</strong> {t('about.privacyItem3Body')}
              </li>
            </ul>
          </section>

          <section
            aria-labelledby="contact-heading"
            className={homeStyles.contactBanner}
          >
            <h2 id="contact-heading" className={homeStyles.contactBannerTitle}>
              {t('about.contactHeading')}
            </h2>
            <p className={homeStyles.contactBannerBody}>
              {t('about.contactBefore')}
              <a href="mailto:praveensahukwd0@gmail.com" className={homeStyles.contactMailLink}>
                praveensahukwd0@gmail.com
              </a>
              {t('about.contactAfter')}
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
