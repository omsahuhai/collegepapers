'use client';

import React from 'react';
import Link from 'next/link';
import homeStyles from '../styles/components/home.module.css';
import { useLanguage } from './LanguageProvider';
import { translateSemesterLabel } from '../lib/i18n/translations';

export default function SharedPaperView({
  courseShort,
  semesterNumber,
  period,
  subjectName,
  examType,
  sessionLabel,
  instShort,
  archiveHref,
}) {
  const { language, t } = useLanguage();
  const semesterLabel = semesterNumber
    ? translateSemesterLabel(period?.name || `Semester ${semesterNumber}`, language)
    : '';

  return (
    <main className={homeStyles.infoMain} style={{ flex: 1 }}>
      <div className={homeStyles.heroInner}>
        <div className={homeStyles.infoCard} style={{ maxWidth: '640px', marginInline: 'auto' }}>
          <span className={homeStyles.eyebrow}>
            {[courseShort, semesterLabel].filter(Boolean).join(' · ') || t('shared.fallbackEyebrow')}
          </span>
          <h1 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', margin: 0 }}>
            {subjectName}
          </h1>
          <p style={{ color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
            {[examType, sessionLabel, instShort].filter(Boolean).join(' · ')}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem' }}>
            <Link
              href={archiveHref}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0.7rem 1.3rem',
                borderRadius: '12px',
                background: 'var(--accent-deep)',
                color: 'var(--on-accent)',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              {t('shared.openButton')}
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
