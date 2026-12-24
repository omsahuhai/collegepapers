import { notFound } from 'next/navigation';
import { academicPeriods, schemeChoices } from '@/lib/academic-periods.mjs';
import { BreadcrumbData, CollectionPageData } from '@/lib/seo/structured-data';
import {
  academicPath,
  buildOfferingMetadata,
  institutionDisplayLabel,
  noIndexMetadata,
  searchProgramLabel,
} from '@/lib/seo/shared.mjs';
import { getOfferingEligibilitySummary } from '@/lib/seo/discovery.js';
import SemesterSelector from '../../../../components/funnel/SemesterSelector';
import DirectoryUnavailableNotice from '../../../../components/DirectoryUnavailableNotice';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export async function generateMetadata({ params }) {
  const { institution: instCode, offering: offCode } = await params;
  const result = await getOfferingEligibilitySummary(instCode, offCode);
  if (!result.enabled || result.error || !result.institution || !result.offering || !result.stats?.isEligible) {
    return noIndexMetadata();
  }
  return buildOfferingMetadata(result.institution, result.offering, result.stats, result.parentUniversity);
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
    return <DirectoryUnavailableNotice />;
  }

  if (!offering) notFound();

  const uniRecord = parentUniversity || institution;
  const collegeRecord = parentUniversity ? institution : null;

  const semesters = academicPeriods(offering);
  const schemes = schemeChoices(offering).filter(scheme =>
    semesters.some(period => period.schemeId === scheme.id)
  );

  const offeringName = offering.display_name || offering.academic_programs?.name || offering.code;
  const courseRecord = {
    id: offering.id,
    code: offering.code,
    name: offeringName,
    shortName: searchProgramLabel(offering),
  };

  const isIndexable = Boolean(enabled && stats?.isEligible);

  const eligibleCollectionItems = semesters
    .filter((sem) => semesterStatsByNumber[sem.statsKey]?.isEligible)
    .map((sem) => ({
      name: sem.name || `Semester ${sem.semester_number}`,
      path: academicPath(institution.code, offering.code, sem),
    }));

  return (
    <>
      {isIndexable && (
        <>
          <BreadcrumbData institution={institution} offering={offering} parent={parentUniversity} />
          <CollectionPageData
            name={`${offeringName} \u00b7 ${institutionDisplayLabel(institution)}`}
            description={buildOfferingMetadata(institution, offering, stats, parentUniversity).description}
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
        schemes={schemes}
      />
    </>
  );
}
