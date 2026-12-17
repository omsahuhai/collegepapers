'use client';

import React from 'react';
import Header from '../Header';
import Footer from '../Footer';
import SelectorList from '../SelectorList';
import BackButton from '../BackButton';
import BreadcrumbNav from '../BreadcrumbNav';
import { getBreadcrumbSteps, getBackUrl } from '../../lib/navigation';
import { useLanguage } from '../LanguageProvider';

export default function CourseSelector({
  university,
  uniRecord,
  collegeRecord,
  courses,
  showShell = true,
  hrefBuilder = null,
  topSlot = null,
  bottomSlot = null,
  titleOverride = null,
  kickerOverride = null,
  summaryText = null,
}) {
  const { language, t } = useLanguage();
  const steps = getBreadcrumbSteps({ university, uniRecord, collegeRecord });
  const backUrl = getBackUrl({ university, uniRecord, collegeRecord });
  const activeInstCode = collegeRecord?.code || uniRecord?.code || university;
  const HeadingTag = showShell !== false ? 'h1' : 'h2';

  const panel = (
    <div className="glass-panel">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
        <div>
          <span style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {kickerOverride || t('course.kickerFallback')}
          </span>
          <HeadingTag style={{ fontSize: '1.45rem', marginTop: '0.2rem', fontWeight: 700 }}>
            {titleOverride || (collegeRecord ? collegeRecord.name : uniRecord?.name || university)}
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
        {courses && courses.length > 0 ? (
          courses.map((course) => {
            const href = hrefBuilder
              ? hrefBuilder(course)
              : `/institutions/${activeInstCode}/${course.code}`;
            const rawSubtitle = course.degree_level || course.subtitle;
            const localizedSubtitle = !rawSubtitle || rawSubtitle === 'Degree Program'
              ? t('course.subtitleFallback')
              : language === 'hi'
                ? rawSubtitle.replace('Degree Program', t('course.subtitleFallback'))
                : rawSubtitle;
            return (
              <SelectorList
                key={course.id}
                title={course.display_name || course.name || course.code}
                subtitle={localizedSubtitle}
                levelText={course.code ? course.code.toUpperCase() : null}
                href={href}
              />
            );
          })
        ) : (
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', padding: '1.5rem 0' }}>
            {t('course.empty')}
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
