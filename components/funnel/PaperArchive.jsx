"use client";

import React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import Header from '../Header';
import Footer from '../Footer';
import PaperRow from '../PaperRow';
import PapersFilterBar from '../PapersFilterBar';
import BackButton from '../BackButton';
import BreadcrumbNav from '../BreadcrumbNav';
import { getBreadcrumbSteps, getBackUrl } from '../../lib/navigation';
import { resolvePaperArchiveViewState } from '../../lib/paper-archive-state';
import { useLanguage } from '../LanguageProvider';
import { translateCategoryLabel, translateSemesterLabel } from '../../lib/i18n/translations';

function filterAndSortPapers(allPapers, filterType, filterYear, showPapers) {
  if (!showPapers) return [];
  let filtered = [...allPapers];
  const extractYear = (p) => String(p.examination_year || p.examination_session?.match(/\d{4}/)?.[0] || 'Unknown');

  if (filterType && filterType !== 'all') {
    filtered = filtered.filter((p) => p.exam_type === filterType);
  }
  if (filterYear && filterYear !== 'all') {
    filtered = filtered.filter((p) => extractYear(p) === filterYear);
  }

  return filtered.sort((a, b) => {
    const yearA = extractYear(a);
    const yearB = extractYear(b);
    if (yearA !== yearB) return yearB.localeCompare(yearA);
    if (a.exam_type !== b.exam_type) return (a.exam_type || '').localeCompare(b.exam_type || '');
    return 0;
  });
}

function localizeViewState(viewState, t, language) {
  if (viewState.mode === 'empty_category') {
    const currentCategoryLabel = translateCategoryLabel(viewState.category, language);
    const alternateCategoryLabel = translateCategoryLabel(
      viewState.category === 'private' ? 'regular' : 'private',
      language
    );
    return {
      title:
        viewState.category === 'private'
          ? t('archive.emptyPrivateTitle')
          : t('archive.emptyRegularTitle'),
      description: t('archive.emptyDesc', {
        category: currentCategoryLabel,
        alternate: alternateCategoryLabel,
      }),
    };
  }
  if (viewState.mode === 'prompt') {
    return {
      title: t('archive.promptTitle'),
      description: t('archive.promptDesc'),
    };
  }
  return {
    title: viewState.title,
    description: viewState.description,
  };
}

function localizeAlternateNotice(notice, { show, currentCategory, selectedSubject, language, t }) {
  if (!show || !notice || language !== 'hi') return notice;
  const count = notice.count;
  const targetCatLabel = translateCategoryLabel(notice.targetCategory, language);
  const currCatLabel = translateCategoryLabel(currentCategory, language);
  const yearsPart = notice.yearsText ? ` (${notice.yearsText})` : '';
  const typesPart = notice.typesText ? ` [${notice.typesText}]` : '';
  return {
    ...notice,
    title: t(count === 1 ? 'archive.altTitleSingular' : 'archive.altTitlePlural', {
      count,
      category: targetCatLabel,
    }),
    description: t(count === 1 ? 'archive.altDescSingular' : 'archive.altDescPlural', {
      subject: notice.subjectName || selectedSubject,
      currentCategory: currCatLabel,
      targetCategory: targetCatLabel,
      count,
      years: yearsPart,
      types: typesPart,
    }),
    linkLabel: t('archive.altLink', { targetCategory: targetCatLabel }),
  };
}

// filtering is client side so nextjs builds this statically without server side searchParams
export default function PaperArchive({ 
  university, 
  uniRecord, 
  collegeRecord, 
  courseRecord, 
  selectedSemester, 
  semesterNumber = null,
  selectedSubject, 
  allPapers = [], 
  examTypes = [], 
  years = [],
  activeCategory = 'regular',
  aiEnabled = false,
  showShell = true,
  titleOverride = null,
  kickerOverride = null,
  summaryText = null,
  alternateAvailabilityNotice = null,
  bottomSlot = null,
}) {
  const { language, t } = useLanguage();
  const searchParams = useSearchParams();
  const filterType = searchParams?.get('type') ?? '';
  const filterYear = searchParams?.get('year') ?? '';
  const currentCategory = searchParams?.get('category') || activeCategory;
  const highlightRef = String(searchParams?.get('p') || '').trim().toLowerCase();
  const viewState = resolvePaperArchiveViewState({
    allPapers,
    category: currentCategory,
    filterType,
    filterYear,
  });
  const showPapers = viewState.mode === 'results';

  const filteredPapers = filterAndSortPapers(allPapers, filterType, filterYear, showPapers);
  const steps = getBreadcrumbSteps({ university, uniRecord, collegeRecord, courseRecord, selectedSemester, semesterNumber, selectedSubject });
  const backUrl = getBackUrl({ university, uniRecord, collegeRecord, courseRecord, selectedSemester, semesterNumber, selectedSubject });
  const HeadingTag = showShell !== false ? 'h1' : 'h2';
  const showAlternateNotice = Boolean(
    viewState.mode === 'empty_category' &&
      alternateAvailabilityNotice &&
      alternateAvailabilityNotice.count > 0 &&
      currentCategory !== alternateAvailabilityNotice.targetCategory
  );

  const localizedSemester = translateSemesterLabel(selectedSemester, language);
  const { title: resolvedViewTitle, description: resolvedViewDescription } = localizeViewState(
    viewState,
    t,
    language
  );
  const resolvedAltNotice = localizeAlternateNotice(alternateAvailabilityNotice, {
    show: showAlternateNotice,
    currentCategory,
    selectedSubject,
    language,
    t,
  });

  const mainContent = (
    <main className="container animate-fade-in" style={showShell !== false ? { flex: 1 } : undefined}>
      <BreadcrumbNav steps={steps} />
      <BackButton href={backUrl} />

      <div className="glass-panel">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: summaryText ? '0.65rem' : '1.25rem' }}>
          <div>
            <span style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {kickerOverride || `${localizedSemester} \u2022 ${selectedSubject}`}
            </span>
            <HeadingTag style={{ fontSize: '1.45rem', marginTop: '0.2rem', fontWeight: 700 }}>
              {titleOverride || t('archive.titleSuffix', { subject: selectedSubject })}
            </HeadingTag>
          </div>
        </div>

        {summaryText && (
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: '1.25rem', lineHeight: '1.5' }}>
            {summaryText}
          </p>
        )}

        <PapersFilterBar examTypes={examTypes} years={years} />

        {viewState.mode === 'empty_category' ? (
          <div
            role="status"
            style={{
              textAlign: 'center',
              padding: '3rem 1.5rem',
              background: 'var(--surface-elevated)',
              borderRadius: '16px',
              border: '1.5px dashed var(--border-crisp)',
              boxShadow: 'var(--shadow-vault)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.6rem',
            }}
          >
            <div style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: 'var(--tint-blue)',
              color: 'var(--text-accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '0.2rem',
            }}>
              <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.1" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <p style={{ color: 'var(--text-primary)', fontSize: '0.98rem', fontWeight: 700 }}>
              {showAlternateNotice ? resolvedAltNotice.title : resolvedViewTitle}
            </p>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', maxWidth: '46ch', lineHeight: 1.5 }}>
              {showAlternateNotice ? resolvedAltNotice.description : resolvedViewDescription}
            </p>
            {showAlternateNotice && resolvedAltNotice.href && (
              <Link
                href={resolvedAltNotice.href}
                rel={resolvedAltNotice.nofollow ? 'nofollow' : undefined}
                style={{
                  marginTop: '0.35rem',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  color: 'var(--text-accent)',
                  textDecoration: 'underline',
                }}
              >
                {resolvedAltNotice.linkLabel || t('subject.levelText')}
              </Link>
            )}
          </div>
        ) : showPapers ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {filteredPapers && filteredPapers.length > 0 ? (
              filteredPapers.map((paper) => (
                <PaperRow
                  key={paper.id}
                  paper={paper}
                  aiEnabled={aiEnabled}
                  highlighted={Boolean(highlightRef && String(paper.id || '').toLowerCase().startsWith(highlightRef))}
                />
              ))
            ) : (
              <div style={{ textAlign: 'center', padding: '2.5rem 1.25rem', background: 'var(--surface-elevated)', borderRadius: '16px', border: '1.5px dashed var(--border-crisp)', boxShadow: 'var(--shadow-vault)' }}>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', fontWeight: 600 }}>
                  {t('archive.noMatch')}
                </p>
              </div>
            )}
          </div>
        ) : null}

        {bottomSlot}
      </div>
    </main>
  );

  if (showShell === false) return mainContent;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header />
      {mainContent}
      <Footer />
    </div>
  );
}
