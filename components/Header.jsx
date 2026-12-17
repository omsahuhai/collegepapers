"use client";

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from '../styles/components/header.module.css';
import BrandMark from './BrandMark';
import SavedPapersDrawer from './SavedPapersDrawer';
import { useBookmarks } from '../hooks/useBookmarks';
import ThemeToggle from './ThemeToggle';
import LanguageToggle from './LanguageToggle';
import { useLanguage } from './LanguageProvider';

const NAV_ITEMS = [
  { href: '/', labelKey: 'nav.home' },
  { href: '/about', labelKey: 'nav.about' },
];

export default function Header() {
  const pathname = usePathname() || '/';
  const { t } = useLanguage();
  const { savedPapers, removeBookmark, clearAll } = useBookmarks();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [openMenuPath, setOpenMenuPath] = useState(null);
  const [isHiddenMobile, setIsHiddenMobile] = useState(false);
  const [savedPulse, setSavedPulse] = useState(false);
  const lastScrollY = useRef(0);
  const pulseTimerRef = useRef(null);
  const mobileMenuOpen = openMenuPath === pathname;

  useEffect(() => {
    const handleOpenDrawer = () => setIsDrawerOpen(true);
    const handlePaperSavedFly = () => {
      setIsHiddenMobile(false);
    };
    const handlePaperSavedLanded = () => {
      setSavedPulse(true);
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = setTimeout(() => setSavedPulse(false), 520);
    };
    window.addEventListener('openSavedDrawer', handleOpenDrawer);
    window.addEventListener('paperSavedFly', handlePaperSavedFly);
    window.addEventListener('paperSavedLanded', handlePaperSavedLanded);
    return () => {
      window.removeEventListener('openSavedDrawer', handleOpenDrawer);
      window.removeEventListener('paperSavedFly', handlePaperSavedFly);
      window.removeEventListener('paperSavedLanded', handlePaperSavedLanded);
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpenMenuPath(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    lastScrollY.current = typeof window !== 'undefined' ? window.scrollY : 0;

    const handleScroll = () => {
      if (window.innerWidth > 768 || mobileMenuOpen || isDrawerOpen) {
        setIsHiddenMobile(false);
        lastScrollY.current = window.scrollY;
        return;
      }
      const currentY = Math.max(0, window.scrollY);
      const delta = currentY - lastScrollY.current;

      if (currentY <= 16) {
        setIsHiddenMobile(false);
      } else if (delta > 6 && currentY > 68) {
        setIsHiddenMobile(true);
      } else if (delta < -6) {
        setIsHiddenMobile(false);
      }
      lastScrollY.current = currentY;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, [mobileMenuOpen, isDrawerOpen]);

  const isNavItemActive = (href) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <>
      <header
        className={`${styles.siteHeader} ${isHiddenMobile && !mobileMenuOpen ? styles.siteHeaderHidden : ''}`}
      >
        <div className={styles.navInner}>
          <Link
            href="/"
            className={`brand-lockup ${styles.brandLockup}`}
            aria-label={t('header.brandAria')}
          >
            <BrandMark size={36} />
            <span className={styles.wordmark}>CollegePapers</span>
          </Link>

          <nav className={styles.desktopNav} aria-label={t('nav.primaryLabel')}>
            {NAV_ITEMS.map((item) => {
              const active = isNavItemActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`${styles.navLink} ${active ? styles.navLinkActive : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  {t(item.labelKey)}
                </Link>
              );
            })}
          </nav>

          <div className={styles.desktopActions}>
            <button
              type="button"
              data-saved-target="true"
              className={`${styles.savedTrigger} ${savedPulse ? styles.savedTargetPulse : ''}`}
              onClick={() => setIsDrawerOpen(true)}
              aria-label={t('header.openSavedAria', { count: savedPapers.length })}
            >
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
              </svg>
              <span>{t('header.savedPyqs')}</span>
              <span className={styles.savedBadge}>{savedPapers.length}</span>
            </button>
            <LanguageToggle />
            <ThemeToggle />
          </div>

          <div className={styles.mobileActions}>
            <button
              type="button"
              data-saved-target="true"
              className={`${styles.mobileSavedBtn} ${savedPulse ? styles.savedTargetPulse : ''}`}
              onClick={() => setIsDrawerOpen(true)}
              aria-label={t('header.openSavedAria', { count: savedPapers.length })}
            >
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
              </svg>
              <span className={styles.mobileSavedLabel}>{t('header.savedShort')}</span>
              <span className={styles.savedBadge}>{savedPapers.length}</span>
            </button>

            <button
              type="button"
              className={styles.mobileIconBtn}
              onClick={() => setOpenMenuPath((prev) => (prev === pathname ? null : pathname))}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-menu"
              aria-label={mobileMenuOpen ? t('header.closeMenuAria') : t('header.openMenuAria')}
            >
              {mobileMenuOpen ? (
                <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              ) : (
                <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div id="mobile-nav-menu" className={styles.mobileDrawer}>
            <nav aria-label={t('nav.mobilePrimaryLabel')}>
              {NAV_ITEMS.map((item) => {
                const active = isNavItemActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`${styles.mobileNavLink} ${active ? styles.mobileNavLinkActive : ''}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setOpenMenuPath(null)}
                  >
                    <span>{t(item.labelKey)}</span>
                    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                );
              })}
            </nav>
            <div className={styles.mobileThemeRow}>
              <span className={styles.mobileThemeLabel}>{t('header.themeAppearance')}</span>
              <div className={styles.mobileToggleGroup}>
                <LanguageToggle />
                <ThemeToggle />
              </div>
            </div>
          </div>
        )}
      </header>

      <SavedPapersDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        items={savedPapers}
        onRemove={removeBookmark}
        onClear={clearAll}
      />
    </>
  );
}
