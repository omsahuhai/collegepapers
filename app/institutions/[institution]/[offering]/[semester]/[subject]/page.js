import React from 'react';
import { notFound } from 'next/navigation';
import Header from '@/components/Header';
import PaperArchive from '@/components/funnel/PaperArchive';
import FeaturedVideo from '@/components/funnel/FeaturedVideo';
import { getFeaturedVideo } from '@/lib/featured-videos';
import { getStudyMaterials } from '@/lib/study-materials.mjs';
import {
  getInstitutionOfferingSemesterSubjects,
  resolveParentUniversityForInstitution,
} from '@/lib/data/catalogue.js';
import { subjectFeatureFlags, subjectPapers } from '@/lib/seo/subject.js';
import { BreadcrumbData, CollectionPageData } from '@/lib/seo/structured-data';
import {
  academicPath,
  buildSubjectMetadata,
  findSubject,
  noIndexMetadata,
  safeSubjectSlug,
  searchProgramLabel,
} from '@/lib/seo/shared.mjs';

export const dynamic = 'force-dynamic';


function extractPaperYear(paper) {
  return String(paper.examination_year || paper.examination_session?.match(/\d{4}/)?.[0] || '');
}

function summarizePapers(papers = []) {
  return {
    totalCount: papers.length,
    hasInternalExams: papers.some(paper => paper.examination_category_code === 'internal_exams'),
    examTypes: [...new Set(papers.map(paper => paper.exam_type).filter(Boolean))].sort(),
    years: [...new Set(papers.map(extractPaperYear).filter(Boolean))].sort((a, b) => b.localeCompare(a)),
  };
}

export async function generateMetadata({ params, searchParams }) {
  const { institution: code, offering: offeringCode, semester, subject: slug } = await params;
  const query = await searchParams;
  const filterType = String(query?.type || '').trim();
  const filterYear = String(query?.year || '').trim();
  const paperRef = String(query?.p || query?.paper || '').trim().toLowerCase();

  try {
    const flags = await subjectFeatureFlags();
    if (!flags.previous_year_papers) return noIndexMetadata();
    const result = await getInstitutionOfferingSemesterSubjects(code, offeringCode, semester);
    const offering = result.offerings.find((item) => item.code === offeringCode);
    const subject = findSubject(offering, semester, slug);
    if (result.error || !result.institution || !offering || !subject) {
      return noIndexMetadata();
    }
    const safeSlug = safeSubjectSlug(offering, semester, subject);
    if (!safeSlug) return noIndexMetadata();

    const [paperResult, parentUniversity] = await Promise.all([
      subjectPapers(result.institution.id, offering.id, subject.id),
      result.institution.institution_type === 'affiliated_college'
        ? resolveParentUniversityForInstitution(result.institution.id)
        : Promise.resolve(null),
    ]);

    const isEligible =
      Boolean(safeSlug) &&
      paperResult.status === 200 && paperResult.papers.length > 0;

    const activeList = paperResult.papers;
    let selectedPaper = null;
    if (paperRef) {
      selectedPaper =
        activeList.find((item) => String(item.id || '').toLowerCase().startsWith(paperRef)) || null;
    }
    if (!selectedPaper && (filterType || filterYear)) {
      const matched = activeList.filter((item) => {
        if (filterType && filterType !== 'all' && item.exam_type !== filterType) return false;
        if (filterYear && filterYear !== 'all' && extractPaperYear(item) !== filterYear) return false;
        return true;
      });
      if (matched.length === 1) {
        selectedPaper = matched[0];
      }
    }

    const baseSubjectPath = academicPath(result.institution.code, offering.code, semester, {
      subject_code: safeSlug,
    });
    const shareParams = new URLSearchParams();
    if (filterType) shareParams.set('type', filterType);
    if (filterYear) shareParams.set('year', filterYear);
    if (paperRef) shareParams.set('p', paperRef);
    const shareQs = shareParams.toString();
    const shareQueryUrl = shareQs ? `${baseSubjectPath}?${shareQs}` : baseSubjectPath;

    const summary = summarizePapers(paperResult.papers);
    return buildSubjectMetadata({
      institution: result.institution,
      parentUniversity,
      offering,
      semesterNumber: semester,
      subject,
      safeSlug,
      isEligible,
      summary,
      selectedPaper,
      filterType: filterType !== 'all' ? filterType : '',
      filterYear: filterYear !== 'all' ? filterYear : '',
      shareQueryUrl,
    });
  } catch {
    return noIndexMetadata();
  }
}

function SubjectArchiveSkeleton() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header />
      <main className="container" aria-busy="true" aria-label="Loading question papers" style={{ flex: 1 }}>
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
    </div>
  );
}

async function SubjectArchiveContent({ institution, offering, subject, semesterNumber, aiEnabled }) {
  const [paperResult, parentUniversity] = await Promise.all([
    subjectPapers(institution.id, offering.id, subject.id),
    institution.institution_type === 'affiliated_college'
      ? resolveParentUniversityForInstitution(institution.id)
      : Promise.resolve(null),
  ]);

  if (paperResult.status !== 200) throw new Error('Unable to load question papers.');
  const papers = paperResult.papers || [];

  const examTypes = [...new Set(papers.map((p) => p.exam_type).filter(Boolean))].sort();
  const years = [...new Set(papers.map(extractPaperYear).filter(Boolean))].sort((a, b) =>
    b.localeCompare(a)
  );

  const papersWithNav = papers.map((p) => ({
    ...p,
    institution_id: institution.id,
    institution_code: institution.code,
    offering_id: offering.id,
    offering_code: offering.code,
    semester_number: Number(semesterNumber),
  }));

  const uniRecord = parentUniversity || institution;
  const collegeRecord = parentUniversity ? institution : null;
  const offeringName = offering.display_name || offering.academic_programs?.name || offering.code;

  const courseRecord = {
    id: offering.id,
    code: offering.code,
    name: offeringName,
    shortName: searchProgramLabel(offering),
  };

  const safeSlug = safeSubjectSlug(offering, semesterNumber, subject);
  const featuredVideo = getFeaturedVideo(institution.code, offering.code, Number(semesterNumber), safeSlug);
  const isEligible =
    Boolean(safeSlug) &&
    paperResult.status === 200 && paperResult.papers.length > 0;
  const summary = summarizePapers(paperResult.papers);
  const subjectLabel =
    subject.subject_code && subject.subject_code !== subject.subject_name
      ? `${subject.subject_name} (${subject.subject_code})`
      : subject.subject_name;

  const collectionMeta = isEligible
    ? buildSubjectMetadata({
        institution,
        parentUniversity,
        offering,
        semesterNumber,
        subject,
        safeSlug,
          isEligible,
        summary,
      })
    : null;

  return (
    <>
      {isEligible && (
        <>
          <BreadcrumbData
            institution={institution}
            offering={offering}
            semester={semesterNumber}
            subject={subject}
            parent={parentUniversity}
          />
          <CollectionPageData
            name={`${subjectLabel} \u00b7 Semester ${Number(semesterNumber)} ${offeringName}`}
            description={collectionMeta?.description}
            path={academicPath(institution.code, offering.code, semesterNumber, {
              subject_code: safeSlug,
            })}
          />
        </>
      )}
      <PaperArchive
        university={uniRecord.code}
        uniRecord={uniRecord}
        collegeRecord={collegeRecord}
        courseRecord={courseRecord}
        selectedSemester={`Semester ${semesterNumber}`}
        semesterNumber={Number(semesterNumber)}
        selectedSubject={subject.subject_name}
        studyMaterials={getStudyMaterials(subject.id)}
        allPapers={papersWithNav}
        examTypes={examTypes}
        years={years}
        aiEnabled={aiEnabled}
        topSlot={featuredVideo ? <FeaturedVideo {...featuredVideo} /> : null}
      />
    </>
  );
}

export default async function SubjectPapersPage({ params }) {
  const flags = await subjectFeatureFlags();
  if (!flags.previous_year_papers) notFound();
  const {
    institution: institutionCode,
    offering: offeringCode,
    semester: semesterNumber,
    subject: subjectCode,
  } = await params;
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
        aiEnabled={flags.ai_paper_intelligence}
      />
    </React.Suspense>
  );
}
