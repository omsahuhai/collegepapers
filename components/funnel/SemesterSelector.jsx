'use client';

import React from 'react';
import Header from '../Header';
import Footer from '../Footer';
import SelectorList from '../SelectorList';
import BackButton from '../BackButton';
import BreadcrumbNav from '../BreadcrumbNav';
import { getBreadcrumbSteps, getBackUrl } from '../../lib/navigation';
import { useLanguage } from '../LanguageProvider';
import { translateSemesterLabel } from '../../lib/i18n/translations';

export default function SemesterSelector({
  university,
  uniRecord,
  collegeRecord,
  courseRecord,
  semesters,
  showShell = true,
  hrefBuilder = null,
  topSlot = null,
  bottomSlot = null,
  titleOverride = null,
  kickerOverride = null,
  summaryText = null,
}) {
  const { language, t } = useLanguage();
  const steps = getBreadcrumbSteps({ university, uniRecord, collegeRecord, courseRecord });
  const backUrl = getBackUrl({ university, uniRecord, collegeRecord, courseRecord });
  const activeInstCode = collegeRecord?.code || uniRecord?.code || university;
  const HeadingTag = showShell !== false ? 'h1' : 'h2';

  const panel = (
    <div className="glass-panel">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
        <div>
          <span style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {kickerOverride || (collegeRecord ? collegeRecord.name : uniRecord?.name || university)}
          </span>
          <HeadingTag style={{ fontSize: '1.45rem', marginTop: '0.2rem', fontWeight: 700 }}>
            {titleOverride || t('semester.heading', { course: courseRecord?.shortName || courseRecord?.name || courseRecord?.display_name || courseRecord?.code })}
          </HeadingTag>
        </div>
        {topSlot}
      </div>

      {summaryText && (
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginBottom: '1.25rem' }}>
          {summaryText}
        </p>
      )}

      <div style={{ marginTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        {semesters && semesters.length > 0 ? (
          semesters.map((semItem, idx) => {
            const isObj = typeof semItem === 'object' && semItem !== null;
            const semNum = isObj ? semItem.semester_number : String(semItem).replace(/\D+/g, '') || String(idx + 1);
            const rawSemLabel = isObj ? semItem.name || `Semester ${semItem.semester_number}` : String(semItem);
            const semLabel = translateSemesterLabel(rawSemLabel, language);
            const subtitle = isObj && semItem.subtitle
              ? semItem.subtitle
              : isObj && semItem.subjectCount != null
                ? t(
                    semItem.subjectCount === 1
                      ? 'semester.subjectCountSingular'
                      : 'semester.subjectCountPlural',
                    { count: semItem.subjectCount }
                  )
                : t('semester.subtitleFallback');
            const href = hrefBuilder
              ? hrefBuilder(semItem)
              : `/institutions/${activeInstCode}/${courseRecord.code}/${semNum}`;
            return (
              <SelectorList
                key={isObj ? semItem.id || semNum : rawSemLabel}
                title={semLabel}
                subtitle={subtitle}
                levelText={null}
                href={href}
              />
            );
          })
        ) : (
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', padding: '1.5rem 0' }}>
            {t('semester.empty')}
          </p>
        )}
      </div>

      {bottomSlot}
    </div>
  );

  if (!showShell) return panel;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header />
      <main className="container animate-fade-in" style={{ flex: 1 }}>
        <BreadcrumbNav steps={steps} />
        <BackButton href={backUrl} />
        {panel}
      </main>
      <Footer />
    </div>
  );
}
