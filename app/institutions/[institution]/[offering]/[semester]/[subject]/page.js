import React from 'react';
import { notFound } from 'next/navigation';
import Header from '@/components/Header';
import PaperArchive from '@/components/funnel/PaperArchive';
import {
  getInstitutionOfferingSemesterSubjects,
  resolveParentUniversityForInstitution,
} from '@/lib/data/catalogue.js';
import { listVisiblePapersForStudent } from '@/lib/data/papers.js';
import { readFeatureFlags } from '@/lib/feature-flags.js';

export const dynamic = 'force-dynamic';

const VALID_CATEGORIES = new Set(['regular', 'private']);

export async function generateMetadata({ params }) {
  const { subject: subjCode, semester: semNum } = await params;
  const decodedSubj = decodeURIComponent(subjCode || '');
  return {
    title: `${decodedSubj} (Semester ${semNum}) | CollegePapers`,
  };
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
    listVisiblePapersForStudent({
      institutionId: institution.id,
      offeringId: offering.id,
      subjectId: subject.id,
      studentCategory: category,
    }),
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
  );
}

export default async function SubjectPapersPage({ params, searchParams }) {
  const flags = await readFeatureFlags(
    ['previous_year_papers', 'ai_paper_intelligence'],
    { optionalKeys: ['ai_paper_intelligence'] }
  );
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

  const decodedSubjectCode = decodeURIComponent(subjectCode || '');
  const subject = (offering.subjects || []).find(
    (s) =>
      Number(s.semester?.semester_number) === Number(semesterNumber) &&
      (s.subject_code === decodedSubjectCode || s.subject_name === decodedSubjectCode)
  );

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
