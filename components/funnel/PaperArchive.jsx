"use client";

import React from 'react';
import { useSearchParams } from 'next/navigation';
import Header from '../Header';
import Footer from '../Footer';
import PaperRow from '../PaperRow';
import PapersFilterBar from '../PapersFilterBar';
import StudyMaterials from './StudyMaterials';
import BackButton from '../BackButton';
import BreadcrumbNav from '../BreadcrumbNav';
import { getBreadcrumbSteps, getBackUrl } from '../../lib/navigation';
import { groupArchivePapers } from '../../lib/paper-archive-state';
import { useLanguage } from '../LanguageProvider';
import { translateSemesterLabel } from '../../lib/i18n/translations';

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
  aiEnabled = false,
  showShell = true,
  titleOverride = null,
  kickerOverride = null,
  summaryText = null,
  studyMaterials = [],
  topSlot = null,
  bottomSlot = null,
}) {
  const { language, t } = useLanguage();
  const searchParams = useSearchParams();
  const filterType = searchParams?.get('type') ?? '';
  const filterYear = searchParams?.get('year') ?? '';
  const highlightRef = String(searchParams?.get('p') || '').trim().toLowerCase();
  const groups = groupArchivePapers(allPapers, { type: filterType, year: filterYear });
  const resultCount = groups.reduce((count, group) => count + group.papers.length, 0);
  const steps = getBreadcrumbSteps({ university, uniRecord, collegeRecord, courseRecord, selectedSemester, semesterNumber, selectedSubject });
  const backUrl = getBackUrl({ university, uniRecord, collegeRecord, courseRecord, selectedSemester, semesterNumber, selectedSubject });
  const HeadingTag = showShell !== false ? 'h1' : 'h2';
  const localizedSemester = translateSemesterLabel(selectedSemester, language);

  const mainContent = (
    <main className="container animate-fade-in" style={showShell !== false ? { flex: 1 } : undefined}>
      <BreadcrumbNav steps={steps} />
      <BackButton href={backUrl} />

      <div className="glass-panel">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: summaryText ? '0.65rem' : '1.25rem' }}>
          <div>
            <span style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {kickerOverride || [courseRecord?.shortName || courseRecord?.name, localizedSemester, collegeRecord?.short_name || uniRecord?.short_name].filter(Boolean).join(' • ')}
            </span>
            <HeadingTag style={{ fontSize: '1.45rem', marginTop: '0.2rem', fontWeight: 700 }}>
              {titleOverride || t('archive.titleSuffix', { subject: selectedSubject })}
            </HeadingTag>
          </div>
        </div>

        {summaryText && <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: '1rem' }}>{summaryText}</p>}
        {studyMaterials.length > 0 && <StudyMaterials files={studyMaterials} />}
        <PapersFilterBar examTypes={examTypes} years={years} />
        {topSlot}
        <p aria-live="polite" style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1rem' }}>
          {t('archive.resultCount', { count: resultCount, total: allPapers.length })}
        </p>
        {groups.length ? groups.map(group => (
          <section key={group.key} style={{ marginBottom: '1.6rem' }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 750, margin: '0 0 0.65rem', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              {group.label}<span style={{ color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 500 }}>{t(group.papers.length === 1 ? 'archive.groupCountSingle' : 'archive.groupCount', { count: group.papers.length })}</span>
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {group.papers.map(paper => <PaperRow key={paper.id} paper={paper} aiEnabled={aiEnabled} highlighted={Boolean(highlightRef && String(paper.id || '').toLowerCase().startsWith(highlightRef))} />)}
            </div>
          </section>
        )) : (
          <div role="status" style={{ textAlign: 'center', padding: '2.5rem 1.25rem', background: 'var(--surface-elevated)', borderRadius: '16px', border: '1.5px dashed var(--border-crisp)' }}>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', fontWeight: 600 }}>
              {allPapers.length ? t('archive.noMatch') : t('archive.emptyTitle')}
            </p>
          </div>
        )}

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
