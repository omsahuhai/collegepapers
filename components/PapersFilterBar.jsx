'use client';

import React, { useState, useTransition, useEffect, useRef } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import styles from '../styles/components/filterbar.module.css';
import {
  normalizeStudentCategory,
  resolveFilterBarSelection,
} from '../lib/paper-archive-state';

export default function PapersFilterBar({ examTypes = [], years = [] }) {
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
          behavior: 'smooth'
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

  const isButtonDisabled = isSubmitDisabled;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerTitleGroup}>
          <div className={styles.headerIcon}>
            <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
          </div>
          <div>
            <span className={styles.headerTitle}>
              Filter Question Papers
            </span>
            <span className={styles.headerSubtitle}>
              Select parameters to search active PYQ archives
            </span>
          </div>
        </div>
        <span className={styles.badge}>
          Search Filters
        </span>
      </div>

      <div className={styles.formControls}>
        <div className={styles.selectsGroup}>
          <div className={styles.selectWrapper}>
            <label className={styles.label}>
              Category
            </label>
            <select
              value={selectedCategory}
              onChange={handleCategoryChange}
              className={styles.select}
            >
              <option value="regular">Regular</option>
              <option value="private">Private</option>
            </select>
          </div>

          <div className={styles.selectWrapper}>
            <label className={styles.label}>
              Exam Type
            </label>
            <select 
              value={effectiveType}
              onChange={(e) => setSelectedType(e.target.value)}
              disabled={!hasExamTypes}
              className={styles.select}
            >
              <option value="" disabled>
                {hasExamTypes ? 'Select Exam Type' : 'No Exam Types Available'}
              </option>
              {examTypes.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.selectWrapper}>
            <label className={styles.label}>
              PYQ Year
            </label>
            <select 
              value={effectiveYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              disabled={!hasYears}
              className={styles.select}
            >
              <option value="" disabled>
                {hasYears ? 'Select PYQ Year' : 'No PYQ Years Available'}
              </option>
              {years.map(y => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.buttonWrapper}>
          <button
            onClick={handleSeePapers}
            disabled={isButtonDisabled || isPending}
            className={styles.submitBtn}
          >
            {isPending && (
              <div className={styles.spinnerContainer}>
                <div className={styles.tinyBtnSpinnerWhite}></div>
              </div>
            )}
            <span>See Papers</span>
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
