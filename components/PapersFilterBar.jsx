'use client';

import React, { useId } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import styles from '../styles/components/filterbar.module.css';
import { archiveFilterHref, formatExamLabel } from '../lib/paper-archive-state';
import { useLanguage } from './LanguageProvider';

export default function PapersFilterBar({ examTypes = [], years = [] }) {
  const { t } = useLanguage();
  const baseId = useId();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const type = searchParams.get('type') === 'all' ? '' : searchParams.get('type') || '';
  const year = searchParams.get('year') === 'all' ? '' : searchParams.get('year') || '';
  const change = (patch) => window.history.pushState(null, '', archiveFilterHref(pathname, searchParams, patch));
  return (
    <section className={styles.container} aria-label={t('filter.title')}>
      <div className={styles.header}>
        <div className={styles.headerTitleGroup}>
          <div className={styles.headerIcon}>
            <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
          </div>
          <span className={styles.headerTitle}>{t('filter.title')}</span>
        </div>
        {(type || year) && <button type="button" className={styles.clearBtn} onClick={() => change({ type: '', year: '' })}>{t('filter.clear')}</button>}
      </div>
      <div className={styles.selectsGroup}>
        <div className={styles.selectWrapper}>
          <label className={styles.label} htmlFor={`${baseId}-type`}>{t('filter.examTypeLabel')}</label>
          <select className={`${styles.select} ${type ? styles.selectSelected : ''}`} id={`${baseId}-type`} value={type} onChange={e => change({ type: e.target.value })} disabled={!examTypes.length && !type}>
            <option value="">{t('filter.allExamTypes')}</option>
            {type && !examTypes.includes(type) && <option value={type} disabled>{t('filter.unavailableSelection')}</option>}
            {examTypes.map(value => <option key={value} value={value}>{formatExamLabel(value)}</option>)}
          </select>
        </div>
        <div className={styles.selectWrapper}>
          <label className={styles.label} htmlFor={`${baseId}-year`}>{t('filter.yearLabel')}</label>
          <select className={`${styles.select} ${year ? styles.selectSelected : ''}`} id={`${baseId}-year`} value={year} onChange={e => change({ year: e.target.value })} disabled={!years.length && !year}>
            <option value="">{t('filter.allYears')}</option>
            {year && !years.includes(year) && <option value={year} disabled>{t('filter.unavailableSelection')}</option>}
            {years.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>
      </div>
    </section>
  );
}
