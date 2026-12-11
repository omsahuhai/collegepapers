import React from 'react';
import Header from '../Header';
import SelectorList from '../SelectorList';
import BackButton from '../BackButton';
import BreadcrumbNav from '../BreadcrumbNav';
import { getBreadcrumbSteps, getBackUrl } from '../../lib/navigation';

export default function CourseSelector({
  university,
  uniRecord,
  collegeRecord,
  courses,
  showShell = true,
  hrefBuilder = null,
  topSlot = null,
  bottomSlot = null,
}) {
  const steps = getBreadcrumbSteps({ university, uniRecord, collegeRecord });
  const backUrl = getBackUrl({ university, uniRecord, collegeRecord });
  const activeInstCode = collegeRecord?.code || uniRecord?.code || university;

  const panel = (
    <div className="glass-panel">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
        <div>
          <span style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Course &amp; Program Selection
          </span>
          <h2 style={{ fontSize: '1.45rem', marginTop: '0.2rem', fontWeight: 700 }}>
            {collegeRecord ? collegeRecord.name : uniRecord?.name || university}
          </h2>
        </div>
        {topSlot}
      </div>

      <div style={{ marginTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        {courses && courses.length > 0 ? (
          courses.map((course, idx) => {
            const href = hrefBuilder
              ? hrefBuilder(course)
              : `/institutions/${activeInstCode}/${course.code}`;
            const stepNum = (idx + 1).toString().padStart(2, '0');
            return (
              <SelectorList
                key={course.id}
                stepNumber={stepNum}
                title={course.display_name || course.name || course.code}
                subtitle={course.degree_level || course.subtitle || 'Degree Program'}
                levelText={(course.code || 'COURSE').toUpperCase()}
                href={href}
              />
            );
          })
        ) : (
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', padding: '1.5rem 0' }}>
            No active programmes have been published for this institution yet.
          </p>
        )}
      </div>

      {bottomSlot}
    </div>
  );

  if (!showShell) return panel;

  return (
    <main className="container animate-fade-in">
      <Header isLanding={false} />
      <BreadcrumbNav steps={steps} />
      <BackButton href={backUrl} />
      {panel}
    </main>
  );
}
