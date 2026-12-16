import React from 'react';
import Header from '../Header';
import Footer from '../Footer';
import SelectionCard from '../SelectionCard';
import BackButton from '../BackButton';
import BreadcrumbNav from '../BreadcrumbNav';
import { getBreadcrumbSteps, getBackUrl } from '../../lib/navigation';

export default function CollegeSelector({
  university,
  uniRecord,
  colleges,
  showShell = true,
  hrefBuilder = null,
  topSlot = null,
  bottomSlot = null,
  titleOverride = null,
  kickerOverride = null,
  descriptionOverride = null,
}) {
  const steps = getBreadcrumbSteps({ university, uniRecord });
  const backUrl = getBackUrl({ university });
  const HeadingTag = showShell !== false ? 'h1' : 'h2';

  const panel = (
    <div className="glass-panel">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
        <div>
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--accent-cyan)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {kickerOverride || uniRecord?.headquarters || 'Affiliated Colleges'}
          </span>
          <HeadingTag style={{ fontSize: '1.45rem', marginTop: '0.2rem', fontWeight: 700 }}>
            {titleOverride || uniRecord?.name || 'Select Institution'}
          </HeadingTag>
        </div>
        {topSlot}
      </div>

      <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginBottom: '1.75rem' }}>
        {descriptionOverride ||
          'Select your college or department to browse available degree programs and question paper archives.'}
      </p>

      {!colleges || colleges.length === 0 ? (
        <p>No affiliated colleges or degree programmes have been published yet.</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))', gap: '1.35rem' }}>
          {colleges.map((college) => (
            <SelectionCard
              key={college.id}
              name={college.name}
              logoUrl={college.logo_url}
              href={hrefBuilder ? hrefBuilder(college) : college.href || `/institutions/${college.code}`}
              metaText={college.metaText || college.district}
            />
          ))}
        </div>
      )}

      {bottomSlot}
    </div>
  );

  if (!showShell) return panel;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <main className="container animate-fade-in" style={{ flex: 1 }}>
        <Header isLanding={false} />
        <BreadcrumbNav steps={steps} />
        <BackButton href={backUrl} />
        {panel}
      </main>
      <Footer />
    </div>
  );
}
