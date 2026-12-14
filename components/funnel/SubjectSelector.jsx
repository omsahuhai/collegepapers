import React from 'react';
import Header from '../Header';
import SelectorList from '../SelectorList';
import BackButton from '../BackButton';
import BreadcrumbNav from '../BreadcrumbNav';
import { getBreadcrumbSteps, getBackUrl } from '../../lib/navigation';
import { safeSubjectSlug } from '../../lib/seo/shared.mjs';

export default function SubjectSelector({
  university,
  uniRecord,
  collegeRecord,
  courseRecord,
  selectedSemester,
  semesterNumber = null,
  subjects,
  showShell = true,
  hrefBuilder = null,
  topSlot = null,
  bottomSlot = null,
}) {
  const steps = getBreadcrumbSteps({
    university,
    uniRecord,
    collegeRecord,
    courseRecord,
    selectedSemester,
    semesterNumber,
  });
  const backUrl = getBackUrl({
    university,
    uniRecord,
    collegeRecord,
    courseRecord,
    selectedSemester,
    semesterNumber,
  });
  const activeInstCode = collegeRecord?.code || uniRecord?.code || university;
  const semSeg = semesterNumber != null ? String(semesterNumber) : String(selectedSemester).replace(/\D+/g, '');

  const panel = (
    <div className="glass-panel">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
        <div>
          <span style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {(collegeRecord?.short_name || collegeRecord?.code || uniRecord?.code || university).toUpperCase()} &bull; {courseRecord?.name} &bull; {selectedSemester}
          </span>
          <h2 style={{ fontSize: '1.45rem', marginTop: '0.2rem', fontWeight: 700 }}>
            Select Subject
          </h2>
        </div>
        {topSlot}
      </div>

      <div style={{ marginTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        {subjects && subjects.length > 0 ? (
          subjects.map((sub, idx) => {
            const isObj = typeof sub === 'object' && sub !== null;
            const title = isObj ? sub.subject_name : String(sub);
            const code = isObj ? sub.subject_code : null;
            const subtitle = isObj
              ? `${code || 'Subject'}${sub.is_local ? ' · Local Elective' : ''}`
              : 'Subject Archives';
            const dotCode = code === '.' || code === '..';
            const slug = dotCode
              ? safeSubjectSlug({ subjects }, semSeg, sub) || code
              : code || title;
            const subSlug = encodeURIComponent(slug);
            const href = hrefBuilder
              ? hrefBuilder(sub)
              : `/institutions/${activeInstCode}/${courseRecord.code}/${semSeg}/${subSlug}`;
            const stepNum = (idx + 1).toString().padStart(2, '0');
            return (
              <SelectorList
                key={isObj ? sub.id || title : title}
                stepNumber={stepNum}
                title={title}
                subtitle={subtitle}
                levelText="View Papers"
                href={href}
              />
            );
          })
        ) : (
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', padding: '1.5rem 0' }}>
            No subjects found for this semester.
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
