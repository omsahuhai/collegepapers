import React from 'react';
import Header from '../Header';
import Footer from '../Footer';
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
  titleOverride = null,
  kickerOverride = null,
  summaryText = null,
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
  const HeadingTag = showShell !== false ? 'h1' : 'h2';
  const normalizedSubjects = Array.isArray(subjects)
    ? subjects.map((s) =>
        s && typeof s === 'object'
          ? s.semester
            ? s
            : { ...s, semester: { semester_number: Number(semSeg) } }
          : s
      )
    : [];

  const panel = (
    <div className="glass-panel">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
        <div>
          <span style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {kickerOverride || `${(collegeRecord?.short_name || collegeRecord?.code || uniRecord?.code || university).toUpperCase()} \u2022 ${courseRecord?.name} \u2022 ${selectedSemester}`}
          </span>
          <HeadingTag style={{ fontSize: '1.45rem', marginTop: '0.2rem', fontWeight: 700 }}>
            {titleOverride || 'Select Subject'}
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
        {normalizedSubjects.length > 0 ? (
          normalizedSubjects.map((sub, idx) => {
            const isObj = typeof sub === 'object' && sub !== null;
            const title = isObj ? sub.subject_name : String(sub);
            const code = isObj ? sub.subject_code : null;
            const subtitle = isObj && sub.subtitle
              ? sub.subtitle
              : isObj
                ? `${code || 'Subject'}${sub.is_local ? ' · Local Elective' : ''}`
                : 'Subject Archives';
            const safeSlug = isObj
              ? safeSubjectSlug({ subjects: normalizedSubjects }, semSeg, sub)
              : null;
            const fallbackSlug =
              (code && code !== '.' && code !== '..' ? code : null) ||
              (title && title !== '.' && title !== '..' ? title : null);
            const slug = safeSlug || fallbackSlug || '';
            const subSlug = slug ? encodeURIComponent(slug) : '';
            const href = hrefBuilder
              ? hrefBuilder(sub)
              : subSlug
                ? `/institutions/${activeInstCode}/${courseRecord.code}/${semSeg}/${subSlug}`
                : '#';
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
