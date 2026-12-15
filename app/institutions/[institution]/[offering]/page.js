import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BreadcrumbData, CollectionPageData } from '@/lib/seo/structured-data';
import {
  academicPath,
  buildOfferingMetadata,
  institutionDisplayLabel,
  noIndexMetadata,
} from '@/lib/seo/shared.mjs';
import { getOfferingEligibilitySummary } from '@/lib/seo/discovery.js';
import SemesterSelector from '../../../../components/funnel/SemesterSelector';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export async function generateMetadata({ params }) {
  const { institution: instCode, offering: offCode } = await params;
  const result = await getOfferingEligibilitySummary(instCode, offCode);
  if (!result.enabled || result.error || !result.institution || !result.offering || !result.stats?.isEligible) {
    return noIndexMetadata();
  }
  return buildOfferingMetadata(result.institution, result.offering, result.stats);
}

export default async function OfferingSemestersPage({ params }) {
  const { institution: institutionCode, offering: offeringCode } = await params;
  const {
    enabled,
    institution,
    parentUniversity,
    offering,
    semesterStatsByNumber,
    stats,
    error,
  } = await getOfferingEligibilitySummary(institutionCode, offeringCode);

  if (!institution && (!error || /not found/i.test(String(error.message || '')))) {
    notFound();
  }

  if (error) {
    return (
      <main className="container">
        <section className="glass-panel" style={{ padding: '2rem' }}>
          <h1>Directory temporarily unavailable</h1>
          <p>Please try again later.</p>
          <Link href="/">Back to institutions</Link>
        </section>
      </main>
    );
  }

  if (!offering) notFound();

  const uniRecord = parentUniversity || institution;
  const collegeRecord = parentUniversity ? institution : null;

  const semesterMap = new Map();
  for (const subj of offering.subjects || []) {
    if (!subj.semester) continue;
    const key = Number(subj.semester.semester_number);
    const existing = semesterMap.get(key) || {
      id: subj.semester.id,
      semester_number: key,
      name: subj.semester.name || `Semester ${key}`,
      subjectCount: 0,
    };
    existing.subjectCount += 1;
    semesterMap.set(key, existing);
  }

  const semesters = [...semesterMap.values()].sort(
    (a, b) => a.semester_number - b.semester_number
  );

  const offeringName = offering.display_name || offering.academic_programs?.name || offering.code;
  const courseRecord = {
    id: offering.id,
    code: offering.code,
    name: offeringName,
  };

  const isIndexable = Boolean(enabled && stats?.isEligible);

  const eligibleCollectionItems = semesters
    .filter((sem) => semesterStatsByNumber[sem.semester_number]?.isEligible)
    .map((sem) => ({
      name: sem.name || `Semester ${sem.semester_number}`,
      path: academicPath(institution.code, offering.code, sem.semester_number),
    }));

  return (
    <>
      {isIndexable && (
        <>
          <BreadcrumbData institution={institution} offering={offering} parent={parentUniversity} />
          <CollectionPageData
            name={`${offeringName} \u00b7 ${institutionDisplayLabel(institution)}`}
            description={buildOfferingMetadata(institution, offering, stats).description}
            path={academicPath(institution.code, offering.code)}
            items={eligibleCollectionItems}
          />
        </>
      )}
      <SemesterSelector
        university={uniRecord.code}
        uniRecord={uniRecord}
        collegeRecord={collegeRecord}
        courseRecord={courseRecord}
        semesters={semesters}
      />
    </>
  );
}
