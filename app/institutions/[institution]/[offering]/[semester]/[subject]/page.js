import React from 'react';
import { notFound } from 'next/navigation';
import Header from '@/components/Header';
import PaperArchive from '@/components/funnel/PaperArchive';
import {
  getInstitutionOfferingSemesterSubjects,
  resolveParentUniversityForInstitution,
} from '@/lib/data/catalogue.js';
import { subjectFeatureFlags, subjectPapers } from '@/lib/seo/subject.js';
import { BreadcrumbData } from '@/lib/seo/structured-data';
import { academicPath, findSubject, pageMetadata, safeSubjectSlug } from '@/lib/seo/shared.mjs';

export const dynamic = 'force-dynamic';

const VALID_CATEGORIES = new Set(['regular', 'private']);

export async function generateMetadata({ params, searchParams }) {
  const { institution: code, offering: offeringCode, semester, subject: slug } = await params;
  const query = await searchParams;
  const category = String(query?.category || '').toLowerCase();
  if (category === 'private') return { robots: { index: false, follow: false } };
  try {
    const flags = await subjectFeatureFlags();
    if (!flags.previous_year_papers) return { robots: { index: false, follow: false } };
    const result = await getInstitutionOfferingSemesterSubjects(code, offeringCode, semester);
    const offering = result.offerings.find((item) => item.code === offeringCode);
    const subject = findSubject(offering, semester, slug);
    if (result.error || !result.institution || !offering || !subject) {
      return { robots: { index: false, follow: false } };
    }
    const safeSlug = safeSubjectSlug(offering, semester, subject);
    if (!safeSlug) return { robots: { index: false, follow: false } };
    const visible = await subjectPapers(result.institution.id, offering.id, subject.id, 'regular');
    if (visible.status !== 200 || !visible.papers.length) {
      return { robots: { index: false, follow: false } };
    }
    const name = offering.display_name || offering.academic_programs?.name || offering.code;
    const subjectLabel = subject.subject_code && subject.subject_code !== subject.subject_name
      ? `${subject.subject_name} (${subject.subject_code})`
      : subject.subject_name;
    return pageMetadata(
      `${subjectLabel} Semester ${Number(semester)} Papers · ${name} · ${result.institution.name} | CollegePapers`,
      `Find ${subjectLabel} previous year question papers for semester ${Number(semester)} ${name} at ${result.institution.name} on CollegePapers.`,
      academicPath(result.institution.code, offering.code, semester, { subject_code: safeSlug })
    );
  } catch {
    return { robots: { index: false, follow: false } };
  }
}

function SubjectArchiveSkeleton() {
  return (
    <main className="container" aria-busy="true" aria-label="Loading question papers">
      <Header isLanding={false} />
      <div className="skeleton-line" style={{ width: '300px', height: '20px', marginBottom: '1rem' }} />
      <div className="skeleton-line" style={{ width: '96px', height: '36px', marginBottom: '1.25rem' }} />
      <section className="glass-panel">
        <div className="skeleton-line" style={{ width: '180px', height: '14px', marginBottom: '0.6rem' }} />
        <div className="skeleton-line" style={{ width: '220px', height: '26px', marginBottom: '1.5rem' }} />
        <div className="skeleton-card" style={{ height: '120px', marginBottom: '1.5rem' }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="skeleton-card" style={{ height: '84px' }} />
          ))}
        </div>
      </section>
    </main>
  );
}

async function SubjectArchiveContent({ institution, offering, subject, semesterNumber, category, aiEnabled }) {
  const [{ papers }, parentUniversity] = await Promise.all([
    subjectPapers(institution.id, offering.id, subject.id, category),
    institution.institution_type === 'affiliated_college'
      ? resolveParentUniversityForInstitution(institution.id)
      : Promise.resolve(null),
  ]);

  const examTypes = [...new Set(papers.map((p) => p.exam_type).filter(Boolean))].sort();
  const extractYear = (p) => String(p.examination_year || p.examination_session?.match(/\d{4}/)?.[0] || '');
  const years = [...new Set(papers.map(extractYear).filter(Boolean))].sort((a, b) => b.localeCompare(a));

  const papersWithNav = papers.map((p) => ({
    ...p,
    institution_id: institution.id,
    institution_code: institution.code,
    offering_id: offering.id,
    offering_code: offering.code,
    semester_number: Number(semesterNumber),
    _category: category,
  }));

  const uniRecord = parentUniversity || institution;
  const collegeRecord = parentUniversity ? institution : null;

  const courseRecord = {
    id: offering.id,
    code: offering.code,
    name: offering.display_name || offering.academic_programs?.name || offering.code,
  };

  return (
    <>
      {category === 'regular' && papers.length > 0 && (
        <BreadcrumbData institution={institution} offering={offering} semester={semesterNumber} subject={subject} parent={parentUniversity} />
      )}
      <PaperArchive
        university={uniRecord.code}
        uniRecord={uniRecord}
        collegeRecord={collegeRecord}
        courseRecord={courseRecord}
        selectedSemester={`Semester ${semesterNumber}`}
        semesterNumber={Number(semesterNumber)}
        selectedSubject={subject.subject_name}
        allPapers={papersWithNav}
        examTypes={examTypes}
        years={years}
        activeCategory={category}
        aiEnabled={aiEnabled}
      />
    </>
  );
}

export default async function SubjectPapersPage({ params, searchParams }) {
  const flags = await subjectFeatureFlags();
  if (!flags.previous_year_papers) notFound();
  const {
    institution: institutionCode,
    offering: offeringCode,
    semester: semesterNumber,
    subject: subjectCode,
  } = await params;
  const query = await searchParams;
  const category = VALID_CATEGORIES.has(String(query?.category || '').toLowerCase())
    ? String(query.category).toLowerCase()
    : 'regular';

  // 1. Validate institution, offering, and subject BEFORE Suspense so invalid URLs return real HTTP 404.
  const { institution, offerings, error: instError } = await getInstitutionOfferingSemesterSubjects(
    institutionCode,
    offeringCode,
    semesterNumber
  );
  if (instError || !institution) {
    notFound();
  }

  const offering = (offerings || []).find((o) => o.code === offeringCode);
  if (!offering) {
    notFound();
  }

  const subject = findSubject(offering, semesterNumber, subjectCode);

  if (!subject) {
    notFound();
  }

  return (
    <React.Suspense fallback={<SubjectArchiveSkeleton />}>
      <SubjectArchiveContent
        institution={institution}
        offering={offering}
        subject={subject}
        semesterNumber={semesterNumber}
        category={category}
        aiEnabled={flags.ai_paper_intelligence}
      />
    </React.Suspense>
  );
}
