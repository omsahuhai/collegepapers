'use client';

import React, { useState, useTransition, useEffect, useRef, useId } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import styles from '../styles/components/filterbar.module.css';
import {
  normalizeStudentCategory,
  resolveFilterBarSelection,
} from '../lib/paper-archive-state';
import { useLanguage } from './LanguageProvider';

function StatusChip({ state, t }) {
  if (state === 'selected') {
    return (
      <span className={`${styles.stateChip} ${styles.stateChipSelected}`}>
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
        <span>{t('filter.stateSelected')}</span>
      </span>
    );
  }
  if (state === 'disabled') {
    return (
      <span className={`${styles.stateChip} ${styles.stateChipDisabled}`}>
        <span>{t('filter.stateUnavailable')}</span>
      </span>
    );
  }
  return (
    <span className={`${styles.stateChip} ${styles.stateChipRequired}`}>
      <span>{t('filter.stateRequired')}</span>
    </span>
  );
}

export default function PapersFilterBar({ examTypes = [], years = [] }) {
  const { t } = useLanguage();
  const baseId = useId();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const urlCategory = normalizeStudentCategory(searchParams.get('category'));
  const [selectedType, setSelectedType] = useState(searchParams.get('type') || '');
  const [selectedYear, setSelectedYear] = useState(searchParams.get('year') || '');
  const [selectedCategory, setSelectedCategory] = useState(urlCategory);
  const [isPending, startTransition] = useTransition();
  const clickedSeePapers = useRef(false);

  useEffect(() => {
    setSelectedCategory(urlCategory);
  }, [urlCategory]);

  const {
    effectiveType,
    effectiveYear,
    hasExamTypes,
    hasYears,
    isSubmitDisabled,
  } = resolveFilterBarSelection({
    examTypes,
    years,
    selectedType,
    selectedYear,
    selectedCategory,
  });

  useEffect(() => {
    if (!isPending && clickedSeePapers.current) {
      clickedSeePapers.current = false;
      const timer = setTimeout(() => {
        window.scrollTo({
          top: document.documentElement.scrollHeight,
          behavior: 'smooth',
        });
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [isPending, searchParams]);

  const handleCategoryChange = (e) => {
    const newCategory = normalizeStudentCategory(e.target.value);
    setSelectedCategory(newCategory);
    setSelectedType('');
    setSelectedYear('');
    const params = new URLSearchParams(searchParams);
    params.set('category', newCategory);
    params.delete('type');
    params.delete('year');
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  const handleSeePapers = () => {
    if (!effectiveType || !effectiveYear) return;

    const params = new URLSearchParams(searchParams);
    params.set('type', effectiveType);
    params.set('year', effectiveYear);
    params.set('category', selectedCategory);

    clickedSeePapers.current = true;
    if (selectedCategory.toLowerCase() === urlCategory && typeof window !== 'undefined') {
      // PaperArchive already has allPapers loaded for this category and filters type/year via useSearchParams().
      window.history.pushState(null, '', `${pathname}?${params.toString()}`);
      return;
    }

    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  const categoryId = `${baseId}-category`;
  const typeId = `${baseId}-type`;
  const yearId = `${baseId}-year`;
  const hintId = `${baseId}-hint`;

  const typeState = !hasExamTypes ? 'disabled' : effectiveType ? 'selected' : 'placeholder';
  const yearState = !hasYears ? 'disabled' : effectiveYear ? 'selected' : 'placeholder';

  let hintMessage = t('filter.hintReady');
  if (!hasExamTypes || !hasYears) {
    hintMessage = t('filter.hintUnavailable');
  } else if (!effectiveType && !effectiveYear) {
    hintMessage = t('filter.hintNeedBoth');
  } else if (!effectiveType) {
    hintMessage = t('filter.hintNeedType');
  } else if (!effectiveYear) {
    hintMessage = t('filter.hintNeedYear');
  }

  const isButtonDisabled = isSubmitDisabled;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerTitleGroup}>
          <div className={styles.headerIcon}>
            <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
          </div>
          <div>
            <span className={styles.headerTitle}>
              {t('filter.title')}
            </span>
          </div>
        </div>
      </div>

      <div className={styles.formControls}>
        <div className={styles.selectsGroup}>
          <div className={styles.selectWrapper}>
            <div className={styles.labelRow}>
              <label htmlFor={categoryId} className={styles.label}>
                {t('filter.categoryLabel')}
              </label>
              <StatusChip state="selected" t={t} />
            </div>
            <select
              id={categoryId}
              value={selectedCategory}
              onChange={handleCategoryChange}
              data-state="selected"
              className={`${styles.select} ${styles.selectSelected}`}
            >
              <option value="regular">{t('filter.regular')}</option>
              <option value="private">{t('filter.private')}</option>
            </select>
          </div>

          <div className={styles.selectWrapper}>
            <div className={styles.labelRow}>
              <label htmlFor={typeId} className={styles.label}>
                {t('filter.examTypeLabel')}
              </label>
              <StatusChip state={typeState} t={t} />
            </div>
            <select
              id={typeId}
              value={effectiveType}
              onChange={(e) => setSelectedType(e.target.value)}
              disabled={!hasExamTypes}
              aria-describedby={hintId}
              data-state={typeState}
              className={`${styles.select} ${
                typeState === 'selected'
                  ? styles.selectSelected
                  : typeState === 'disabled'
                    ? styles.selectDisabled
                    : styles.selectPlaceholder
              }`}
            >
              <option value="" disabled>
                {hasExamTypes ? t('filter.selectExamType') : t('filter.noExamTypes')}
              </option>
              {examTypes.map((typeOption) => (
                <option key={typeOption} value={typeOption}>
                  {typeOption}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.selectWrapper}>
            <div className={styles.labelRow}>
              <label htmlFor={yearId} className={styles.label}>
                {t('filter.yearLabel')}
              </label>
              <StatusChip state={yearState} t={t} />
            </div>
            <select
              id={yearId}
              value={effectiveYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              disabled={!hasYears}
              aria-describedby={hintId}
              data-state={yearState}
              className={`${styles.select} ${
                yearState === 'selected'
                  ? styles.selectSelected
                  : yearState === 'disabled'
                    ? styles.selectDisabled
                    : styles.selectPlaceholder
              }`}
            >
              <option value="" disabled>
                {hasYears ? t('filter.selectYear') : t('filter.noYears')}
              </option>
              {years.map((yearOption) => (
                <option key={yearOption} value={yearOption}>
                  {yearOption}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.buttonWrapper}>
          <button
            type="button"
            onClick={handleSeePapers}
            disabled={isButtonDisabled || isPending}
            aria-describedby={hintId}
            className={styles.submitBtn}
          >
            {isPending && (
              <div className={styles.spinnerContainer}>
                <div className={styles.tinyBtnSpinnerWhite}></div>
              </div>
            )}
            <span>{t('filter.seePapers')}</span>
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" />
            </svg>
          </button>
        </div>
      </div>

      <p
        id={hintId}
        role="status"
        aria-live="polite"
        className={`${styles.helperText} ${isButtonDisabled ? styles.helperTextMuted : styles.helperTextReady}`}
      >
        {hintMessage}
      </p>
    </div>
  );
}
