"use client";

import React, { useRef, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import styles from '../styles/components/breadcrumb.module.css';
import { useLanguage } from './LanguageProvider';
import { translateSemesterLabel } from '../lib/i18n/translations';

export default function BreadcrumbNav({ steps = [] }) {
  const { language, t } = useLanguage();
  const navRef = useRef(null);
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false });

  const updateScrollEdges = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 1) {
      setScrollEdges((prev) => (prev.left || prev.right ? { left: false, right: false } : prev));
      return;
    }
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft < maxScroll - 2;
    setScrollEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;

    const scrollToEnd = () => {
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll > 0) {
        el.scrollLeft = maxScroll;
      }
      updateScrollEdges();
    };

    scrollToEnd();
    const rafId = requestAnimationFrame(scrollToEnd);

    el.addEventListener('scroll', updateScrollEdges, { passive: true });

    let resizeObserver;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateScrollEdges);
      resizeObserver.observe(el);
    } else {
      window.addEventListener('resize', updateScrollEdges);
    }

    return () => {
      cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', updateScrollEdges);
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener('resize', updateScrollEdges);
      }
    };
  }, [steps, updateScrollEdges]);

  if (!steps || steps.length === 0) return null;

  return (
    <div className={styles.breadcrumbShell}>
      <nav ref={navRef} className={styles.breadcrumbNav} aria-label={t('breadcrumb.navAria')}>
        <div className={styles.item}>
          <Link href="/" className={styles.link} aria-label={t('breadcrumb.homeAria')}>
            <svg className={styles.homeIcon} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
            </svg>
          </Link>
        </div>

        {steps
          .filter((step) => step.label && step.label.toLowerCase() !== 'home')
          .map((step, index, filteredSteps) => {
            const isLast = index === filteredSteps.length - 1;

            return (
              <div key={index} className={styles.stepGroup}>
                <span className={styles.separator} aria-hidden="true">
                  <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                  </svg>
                </span>

                <div className={styles.item}>
                  {isLast || !step.href ? (
                    <span className={styles.active} aria-current="page">
                      {translateSemesterLabel(step.label, language)}
                    </span>
                  ) : (
                    <Link href={step.href} className={styles.link}>
                      {translateSemesterLabel(step.label, language)}
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
      </nav>
      {scrollEdges.left && <span className={styles.edgeShadowLeft} aria-hidden="true" />}
      {scrollEdges.right && <span className={styles.edgeShadowRight} aria-hidden="true" />}
    </div>
  );
}
