import React from 'react';
import { notFound } from 'next/navigation';
import PaperArchive from '@/components/funnel/PaperArchive';
import {
  getInstitutionWithOfferings,
  resolveParentUniversityForInstitution,
} from '@/lib/data/catalogue.js';
import { listVisiblePapersForStudent } from '@/lib/data/papers.js';

export const dynamic = 'force-dynamic';

const VALID_CATEGORIES = new Set(['regular', 'private']);

export async function generateMetadata({ params }) {
  const { subject: subjCode, semester: semNum } = await params;
  const decodedSubj = decodeURIComponent(subjCode || '');
  return {
    title: `${decodedSubj} (Semester ${semNum}) | CollegePapers`,
  };
}

export default async function SubjectPapersPage({ params, searchParams }) {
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

  // 1. Resolve institution and offering hierarchy from public catalogue
  const { institution, offerings, error: instError } = await getInstitutionWithOfferings(institutionCode);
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

  // 2. Query approved question papers directly on the server (immune to Vercel SSO self-fetch blocks)
  const { papers } = await listVisiblePapersForStudent({
    institutionId: institution.id,
    offeringId: offering.id,
    subjectId: subject.id,
    studentCategory: category,
  });

  // 3. Derive unique exam types and years for filter dropdowns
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

  // 4. Resolve true parent university & college records for accurate breadcrumbs + Back button
  const parentUniversity =
    institution.institution_type === 'affiliated_college'
      ? await resolveParentUniversityForInstitution(institution.id)
      : null;

  const uniRecord = parentUniversity || institution;
  const collegeRecord = parentUniversity ? institution : null;

  const courseRecord = {
    id: offering.id,
    code: offering.code,
    name: offering.display_name || offering.academic_programs?.name || offering.code,
  };

  return (
    <React.Suspense
      fallback={
        <main className="container animate-fade-in">
          <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
            <p>Loading question papers...</p>
          </div>
        </main>
      }
    >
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
      />
    </React.Suspense>
  );
}
