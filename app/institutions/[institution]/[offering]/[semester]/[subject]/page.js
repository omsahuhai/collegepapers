import React from 'react';
import { notFound } from 'next/navigation';
import Header from '@/components/Header';
import PaperArchive from '@/components/funnel/PaperArchive';
import CrossLinks from '@/components/funnel/CrossLinks';
import {
  getInstitutionOfferingSemesterSubjects,
  resolveParentUniversityForInstitution,
} from '@/lib/data/catalogue.js';
import { getSemesterEligibilitySummary } from '@/lib/seo/discovery.js';
import { subjectFeatureFlags, subjectPapers } from '@/lib/seo/subject.js';
import { BreadcrumbData, CollectionPageData } from '@/lib/seo/structured-data';
import {
  academicPath,
  buildSubjectMetadata,
  findSubject,
  formatInstitutionLocation,
  formatYearRange,
  institutionDisplayLabel,
  noIndexMetadata,
  safeSubjectSlug,
} from '@/lib/seo/shared.mjs';

export const dynamic = 'force-dynamic';

const VALID_CATEGORIES = new Set(['regular', 'private']);

function extractPaperYear(paper) {
  return String(paper.examination_year || paper.examination_session?.match(/\d{4}/)?.[0] || '');
}

function summarizeCombinedPapers(regularPapers = [], privatePapers = []) {
  const uniqueMap = new Map();
  for (const p of [...regularPapers, ...privatePapers]) {
    if (p?.id && !uniqueMap.has(p.id)) {
      uniqueMap.set(p.id, p);
    }
  }
  const combined = [...uniqueMap.values()];
  const examTypes = [...new Set(combined.map((p) => p.exam_type).filter(Boolean))].sort();
  const years = [...new Set(combined.map(extractPaperYear).filter(Boolean))].sort((a, b) =>
    b.localeCompare(a)
  );
  return {
    regularCount: regularPapers.length,
    privateCount: privatePapers.length,
    totalCount: combined.length,
    examTypes,
    years,
  };
}

export async function generateMetadata({ params, searchParams }) {
  const { institution: code, offering: offeringCode, semester, subject: slug } = await params;
  const query = await searchParams;
  const category = VALID_CATEGORIES.has(String(query?.category || '').toLowerCase())
    ? String(query.category).toLowerCase()
    : 'regular';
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

    const [regularResult, privateResult] = await Promise.all([
      subjectPapers(result.institution.id, offering.id, subject.id, 'regular'),
      subjectPapers(result.institution.id, offering.id, subject.id, 'private'),
    ]);

    const isEligible =
      Boolean(safeSlug) &&
      regularResult.status === 200 &&
      privateResult.status === 200 &&
      (regularResult.papers.length > 0 || privateResult.papers.length > 0);

    const summary = summarizeCombinedPapers(regularResult.papers, privateResult.papers);
    return buildSubjectMetadata({
      institution: result.institution,
      offering,
      semesterNumber: semester,
      subject,
      safeSlug,
      category,
      isEligible,
      summary,
    });
  } catch {
    return noIndexMetadata();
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
  const [regularResult, privateResult, parentUniversity, semesterEligibility] = await Promise.all([
    subjectPapers(institution.id, offering.id, subject.id, 'regular'),
    subjectPapers(institution.id, offering.id, subject.id, 'private'),
    institution.institution_type === 'affiliated_college'
      ? resolveParentUniversityForInstitution(institution.id)
      : Promise.resolve(null),
    getSemesterEligibilitySummary(institution.code, offering.code, semesterNumber).catch(() => null),
  ]);

  const activeResult = category === 'private' ? privateResult : regularResult;
  const papers = activeResult.papers || [];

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
    _category: category,
  }));

  const uniRecord = parentUniversity || institution;
  const collegeRecord = parentUniversity ? institution : null;
  const offeringName = offering.display_name || offering.academic_programs?.name || offering.code;

  const courseRecord = {
    id: offering.id,
    code: offering.code,
    name: offeringName,
  };

  const safeSlug = safeSubjectSlug(offering, semesterNumber, subject);
  const isEligible =
    Boolean(safeSlug) &&
    regularResult.status === 200 &&
    privateResult.status === 200 &&
    (regularResult.papers.length > 0 || privateResult.papers.length > 0);
  const summary = summarizeCombinedPapers(regularResult.papers, privateResult.papers);
  const location = formatInstitutionLocation(institution);
  const yearRange = formatYearRange(summary.years);
  const subjectLabel =
    subject.subject_code && subject.subject_code !== subject.subject_name
      ? `${subject.subject_name} (${subject.subject_code})`
      : subject.subject_name;

  let summaryText = null;
  if (isEligible) {
    const parts = [
      `${summary.totalCount} verified ${summary.totalCount === 1 ? 'paper' : 'papers'}${
        yearRange ? ` (${yearRange})` : ''
      }`,
    ];
    if (summary.examTypes.length > 0) {
      parts.push(summary.examTypes.join(', '));
    }
    if (summary.regularCount === 0 && summary.privateCount > 0) {
      parts.push('Private category only');
    } else if (summary.regularCount > 0 && summary.privateCount > 0) {
      parts.push(`${summary.regularCount} Regular / ${summary.privateCount} Private`);
    }
    summaryText = `${institutionDisplayLabel(institution)}${location ? ` (${location})` : ''} \u00b7 ${parts.join(' \u00b7 ')}.`;
  }

  let alternateAvailabilityNotice = null;
  if (safeSlug && category === 'regular' && regularResult.papers.length === 0 && privateResult.papers.length > 0) {
    const privYears = formatYearRange(privateResult.papers.map(extractPaperYear));
    const privTypes = [...new Set(privateResult.papers.map((p) => p.exam_type).filter(Boolean))].sort();
    alternateAvailabilityNotice = {
      targetCategory: 'private',
      count: privateResult.papers.length,
      href: `${academicPath(institution.code, offering.code, semesterNumber, {
        subject_code: safeSlug,
      })}?category=private`,
      nofollow: true,
      title: `${privateResult.papers.length} Private-category ${
        privateResult.papers.length === 1 ? 'paper' : 'papers'
      } available`,
      description: `No Regular papers are listed for ${subject.subject_name}, while ${
        privateResult.papers.length
      } Private ${privateResult.papers.length === 1 ? 'paper is' : 'papers are'} available${
        privYears ? ` (${privYears})` : ''
      }${privTypes.length > 0 ? ` [${privTypes.join(', ')}]` : ''}.`,
      linkLabel: 'View Private papers',
    };
  } else if (safeSlug && category === 'private' && privateResult.papers.length === 0 && regularResult.papers.length > 0) {
    const regYears = formatYearRange(regularResult.papers.map(extractPaperYear));
    alternateAvailabilityNotice = {
      targetCategory: 'regular',
      count: regularResult.papers.length,
      href: academicPath(institution.code, offering.code, semesterNumber, {
        subject_code: safeSlug,
      }),
      nofollow: false,
      title: `${regularResult.papers.length} Regular-category ${
        regularResult.papers.length === 1 ? 'paper' : 'papers'
      } available`,
      description: `No Private papers are listed for ${subject.subject_name}, while ${
        regularResult.papers.length
      } Regular ${regularResult.papers.length === 1 ? 'paper is' : 'papers are'} available${
        regYears ? ` (${regYears})` : ''
      }.`,
      linkLabel: 'View Regular papers',
    };
  }

  const siblingLinks = [];
  if (semesterEligibility && !semesterEligibility.error) {
    for (const sub of semesterEligibility.subjects || []) {
      if (sub.id === subject.id) continue;
      const stats = semesterEligibility.subjectStatsById?.[sub.id];
      if (!stats?.isEligible || !stats.safeSlug) continue;
      siblingLinks.push({
        href: academicPath(institution.code, offering.code, semesterNumber, {
          subject_code: stats.safeSlug,
        }),
        label: sub.subject_name,
        meta: `${stats.paperCount} ${stats.paperCount === 1 ? 'paper' : 'papers'}`,
      });
    }
  }

  const collectionMeta = isEligible && category !== 'private'
    ? buildSubjectMetadata({
        institution,
        offering,
        semesterNumber,
        subject,
        safeSlug,
        category,
        isEligible,
        summary,
      })
    : null;

  return (
    <>
      {isEligible && category !== 'private' && (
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
        allPapers={papersWithNav}
        examTypes={examTypes}
        years={years}
        activeCategory={category}
        aiEnabled={aiEnabled}
        titleOverride={`${subjectLabel} Question Papers`}
        summaryText={summaryText}
        alternateAvailabilityNotice={alternateAvailabilityNotice}
        bottomSlot={
          siblingLinks.length > 0 ? (
            <CrossLinks
              title={`More Semester ${Number(semesterNumber)} Subjects in ${offeringName}`}
              links={siblingLinks.slice(0, 12)}
            />
          ) : null
        }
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
