'use client';

import React from 'react';
import { useLanguage } from './LanguageProvider';
import styles from '../styles/components/language-toggle.module.css';

function BritishFlagIcon() {
  return (
    <span className={styles.flagCircle} aria-hidden="true">
      <svg className={styles.flagSvg} viewBox="0 0 24 24">
        <rect width="24" height="24" fill="#012169" />
        <path d="M0 0L24 24M24 0L0 24" stroke="#FFFFFF" strokeWidth="4.4" />
        <path d="M0 0L24 24M24 0L0 24" stroke="#C8102E" strokeWidth="2.1" />
        <rect x="9.5" y="0" width="5" height="24" fill="#FFFFFF" />
        <rect x="0" y="9.5" width="24" height="5" fill="#FFFFFF" />
        <rect x="10.5" y="0" width="3" height="24" fill="#C8102E" />
        <rect x="0" y="10.5" width="24" height="3" fill="#C8102E" />
      </svg>
    </span>
  );
}

function IndiaFlagIcon() {
  return (
    <span className={styles.flagCircle} aria-hidden="true">
      <svg className={styles.flagSvg} viewBox="0 0 24 24">
        <rect x="0" y="0" width="24" height="8" fill="#FF9933" />
        <rect x="0" y="8" width="24" height="8" fill="#FFFFFF" />
        <rect x="0" y="16" width="24" height="8" fill="#138808" />
        <circle cx="12" cy="12" r="2.9" fill="none" stroke="#000080" strokeWidth="0.65" />
        <circle cx="12" cy="12" r="0.6" fill="#000080" />
        <path
          d="M12 9.1V14.9M9.1 12H14.9M9.95 9.95L14.05 14.05M14.05 9.95L9.95 14.05"
          stroke="#000080"
          strokeWidth="0.45"
        />
      </svg>
    </span>
  );
}

export default function LanguageToggle() {
  const { language, mounted, toggleLanguage, t } = useLanguage();

  if (!mounted) {
    return <div className={styles.placeholder} aria-hidden="true" />;
  }

  const isHindi = language === 'hi';
  const label = isHindi ? t('lang.toggleToEnAria') : t('lang.toggleToHiAria');
  const title = isHindi ? t('lang.toggleToEnTitle') : t('lang.toggleToHiTitle');

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isHindi}
      aria-label={label}
      title={title}
      onClick={toggleLanguage}
      className={styles.toggleBtn}
    >
      <span className={`${styles.flagSlot} ${!isHindi ? styles.flagSlotActive : ''}`}>
        <BritishFlagIcon />
      </span>
      <span className={`${styles.flagSlot} ${isHindi ? styles.flagSlotActive : ''}`}>
        <IndiaFlagIcon />
      </span>
    </button>
  );
}
