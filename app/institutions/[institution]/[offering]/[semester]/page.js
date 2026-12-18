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
  const { institution: instCode, offering: offCode, semester: semNum } = await params;
  const result = await getSemesterEligibilitySummary(instCode, offCode, semNum);
  if (
    !result.enabled ||
    result.error ||
    !result.institution ||
    !result.offering ||
    !Number.isFinite(result.semesterNumber) ||
    result.subjects.length === 0 ||
    !result.stats?.isEligible
  ) {
    return noIndexMetadata();
  }
  return buildSemesterMetadata(
    result.institution,
    result.offering,
    result.semesterNumber,
    result.stats,
    result.parentUniversity
  );
}

export default async function SemesterSubjectsPage({ params }) {
  const {
    institution: institutionCode,
    offering: offeringCode,
    semester: semesterNumber,
  } = await params;

  const {
    enabled,
    institution,
    parentUniversity,
    offering,
    semesterNumber: semNum,
    subjects,
    subjectStatsById,
    stats,
    error,
  } = await getSemesterEligibilitySummary(institutionCode, offeringCode, semesterNumber);

  if (!institution && (!error || /not found/i.test(String(error.message || '')))) {
    notFound();
  }

  if (error) {
    return <DirectoryUnavailableNotice />;
  }

  if (!offering || !Number.isFinite(semNum) || subjects.length === 0) {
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
      path: academicPath(institution.code, offering.code, semNum, {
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
            semester={semNum}
            parent={parentUniversity}
          />
          <CollectionPageData
            name={`Semester ${semNum} ${offeringName} \u00b7 ${institutionDisplayLabel(institution)}`}
            description={buildSemesterMetadata(institution, offering, semNum, stats, parentUniversity).description}
            path={academicPath(institution.code, offering.code, semNum)}
            items={eligibleCollectionItems}
          />
        </>
      )}
      <SubjectSelector
        university={uniRecord.code}
        uniRecord={uniRecord}
        collegeRecord={collegeRecord}
        courseRecord={courseRecord}
        selectedSemester={`Semester ${semNum}`}
        semesterNumber={semNum}
        subjects={subjects}
      />
    </>
  );
}
