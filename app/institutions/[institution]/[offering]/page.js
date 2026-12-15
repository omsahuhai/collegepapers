import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BreadcrumbData, CollectionPageData } from '@/lib/seo/structured-data';
import {
  academicPath,
  buildOfferingMetadata,
  formatInstitutionLocation,
  formatYearRange,
  institutionDisplayLabel,
  noIndexMetadata,
} from '@/lib/seo/shared.mjs';
import { getOfferingEligibilitySummary } from '@/lib/seo/discovery.js';
import SemesterSelector from '../../../../components/funnel/SemesterSelector';
import CrossLinks from '../../../../components/funnel/CrossLinks';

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
    siblingOfferings,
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

  const semesters = [...semesterMap.values()]
    .sort((a, b) => a.semester_number - b.semester_number)
    .map((sem) => {
      const semStats = semesterStatsByNumber[sem.semester_number];
      if (!semStats || semStats.paperCount <= 0) {
        return sem;
      }
      const semYearRange = formatYearRange(semStats.years);
      return {
        ...sem,
        subtitle: `${sem.subjectCount} subject(s) \u00b7 ${semStats.paperCount} ${
          semStats.paperCount === 1 ? 'paper' : 'papers'
        }${semYearRange ? ` (${semYearRange})` : ''}`,
      };
    });

  const offeringName = offering.display_name || offering.academic_programs?.name || offering.code;
  const courseRecord = {
    id: offering.id,
    code: offering.code,
    name: offeringName,
  };

  const location = formatInstitutionLocation(institution);
  const yearRange = formatYearRange(stats?.years);
  const isIndexable = Boolean(enabled && stats?.isEligible);

  const summaryText = stats?.isEligible
    ? `${stats.paperCount} published ${stats.paperCount === 1 ? 'paper' : 'papers'} across ${
        stats.semesterCount
      } ${stats.semesterCount === 1 ? 'semester' : 'semesters'}${yearRange ? ` (${yearRange})` : ''}${
        location ? ` at ${institutionDisplayLabel(institution)}, ${location}` : ''
      }.`
    : null;

  const eligibleCollectionItems = semesters
    .filter((sem) => semesterStatsByNumber[sem.semester_number]?.isEligible)
    .map((sem) => ({
      name: sem.name || `Semester ${sem.semester_number}`,
      path: academicPath(institution.code, offering.code, sem.semester_number),
    }));

  const siblingLinks = (siblingOfferings || []).slice(0, 10).map((sib) => ({
    href: academicPath(institution.code, sib.code),
    label: sib.name,
    meta: `${sib.paperCount} ${sib.paperCount === 1 ? 'paper' : 'papers'}`,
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
        kickerOverride={
          location
            ? `${institutionDisplayLabel(institution)} \u00b7 ${location}`
            : institutionDisplayLabel(institution)
        }
        summaryText={summaryText}
        bottomSlot={
          siblingLinks.length > 0 ? (
            <CrossLinks
              title={`Other Programmes at ${institution.short_name || institution.name}`}
              links={siblingLinks}
            />
          ) : null
        }
      />
    </>
  );
}
