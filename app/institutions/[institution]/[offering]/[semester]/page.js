import { notFound } from 'next/navigation';
import { BreadcrumbData, CollectionPageData } from '@/lib/seo/structured-data';
import {
  academicPath,
  buildSemesterMetadata,
  institutionDisplayLabel,
  noIndexMetadata,
  searchProgramLabel,
} from '@/lib/seo/shared.mjs';
import { getSemesterEligibilitySummary } from '@/lib/seo/discovery.js';
import SubjectSelector from '../../../../../components/funnel/SubjectSelector';
import DirectoryUnavailableNotice from '../../../../../components/DirectoryUnavailableNotice';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export async function generateMetadata({ params }) {
  const { institution: instCode, offering: offCode, semester: semNum, scheme } = await params;
  const result = await getSemesterEligibilitySummary(instCode, offCode, semNum, scheme);
  if (
    !result.enabled ||
    result.error ||
    !result.institution ||
    !result.offering ||
    !result.period ||
    result.subjects.length === 0 ||
    !result.stats?.isEligible
  ) {
    return noIndexMetadata();
  }
  return buildSemesterMetadata(
    result.institution,
    result.offering,
    result.period,
    result.stats,
    result.parentUniversity
  );
}

export default async function SemesterSubjectsPage({ params }) {
  const {
    institution: institutionCode,
    offering: offeringCode,
    semester: semesterNumber,
    scheme,
  } = await params;

  const {
    enabled,
    institution,
    parentUniversity,
    offering,
    semesterNumber: semNum,
    period,
    subjects,
    subjectStatsById,
    stats,
    error,
  } = await getSemesterEligibilitySummary(institutionCode, offeringCode, semesterNumber, scheme);

  if (!institution && (!error || /not found/i.test(String(error.message || '')))) {
    notFound();
  }

  if (error) {
    return <DirectoryUnavailableNotice />;
  }

  if (!offering || !period || subjects.length === 0) {
    notFound();
  }

  const uniRecord = parentUniversity || institution;
  const collegeRecord = parentUniversity ? institution : null;
  const offeringName = offering.display_name || offering.academic_programs?.name || offering.code;

  const courseRecord = {
    id: offering.id,
    code: offering.code,
    name: offeringName,
    shortName: searchProgramLabel(offering),
  };

  const isIndexable = Boolean(enabled && stats?.isEligible);

  const eligibleCollectionItems = subjects
    .map((sub) => ({ sub, subStats: subjectStatsById[sub.id] }))
    .filter(({ subStats }) => subStats?.isEligible && subStats.safeSlug)
    .map(({ sub, subStats }) => ({
      name:
        sub.subject_code && sub.subject_code !== sub.subject_name
          ? `${sub.subject_name} (${sub.subject_code})`
          : sub.subject_name,
      path: academicPath(institution.code, offering.code, period, {
        subject_code: subStats.safeSlug,
      }),
    }));

  return (
    <>
      {isIndexable && (
        <>
          <BreadcrumbData
            institution={institution}
            offering={offering}
            semester={period}
            parent={parentUniversity}
          />
          <CollectionPageData
            name={`${period.name} ${offeringName} \u00b7 ${institutionDisplayLabel(institution)}`}
            description={buildSemesterMetadata(institution, offering, period, stats, parentUniversity).description}
            path={academicPath(institution.code, offering.code, period)}
            items={eligibleCollectionItems}
          />
        </>
      )}
      <SubjectSelector
        university={uniRecord.code}
        uniRecord={uniRecord}
        collegeRecord={collegeRecord}
        courseRecord={courseRecord}
        selectedSemester={period.name}
        period={period}
        semesterNumber={semNum}
        subjects={subjects}
      />
    </>
  );
}
