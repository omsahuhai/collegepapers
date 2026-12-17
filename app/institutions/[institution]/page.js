import { notFound } from 'next/navigation';
import { BreadcrumbData, CollectionPageData } from '@/lib/seo/structured-data';
import {
  academicPath,
  buildInstitutionMetadata,
  institutionDisplayLabel,
  noIndexMetadata,
} from '@/lib/seo/shared.mjs';
import { getInstitutionEligibilitySummary } from '@/lib/seo/discovery.js';
import CourseSelector from '../../../components/funnel/CourseSelector';
import DirectoryUnavailableNotice from '../../../components/DirectoryUnavailableNotice';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export async function generateMetadata({ params }) {
  const { institution: code } = await params;
  const result = await getInstitutionEligibilitySummary(code);
  if (!result.enabled || result.error || !result.institution || !result.stats?.isEligible) {
    return noIndexMetadata();
  }
  return buildInstitutionMetadata(result.institution, result.parentUniversity, result.stats);
}

export default async function InstitutionPage({ params }) {
  const { institution: code } = await params;
  const {
    enabled,
    institution,
    parentUniversity,
    offerings,
    offeringStatsById,
    stats,
    error,
  } = await getInstitutionEligibilitySummary(code);

  if (!institution && (!error || /not found/i.test(String(error.message || '')))) {
    notFound();
  }

  if (error) {
    return <DirectoryUnavailableNotice />;
  }

  const uniRecord = parentUniversity || institution;
  const collegeRecord = parentUniversity ? institution : null;

  const courses = (offerings || []).map((offering) => ({
    id: offering.id,
    code: offering.code,
    name: offering.display_name || offering.academic_programs?.name || offering.code,
    degree_level: [
      offering.academic_programs?.degree_level || offering.academic_programs?.award_name || 'Degree Program',
      offering.academic_schemes?.name,
    ]
      .filter(Boolean)
      .join(' \u00b7 '),
  }));

  const isIndexable = Boolean(enabled && stats?.isEligible);

  const eligibleCollectionItems = (offerings || [])
    .filter((off) => offeringStatsById[off.id]?.isEligible)
    .map((off) => ({
      name: off.display_name || off.academic_programs?.name || off.code,
      path: academicPath(institution.code, off.code),
    }));

  return (
    <>
      {isIndexable && (
        <>
          <BreadcrumbData institution={institution} parent={parentUniversity} />
          <CollectionPageData
            name={`Previous Year Papers at ${institutionDisplayLabel(institution)}`}
            description={buildInstitutionMetadata(institution, parentUniversity, stats).description}
            path={academicPath(institution.code)}
            items={eligibleCollectionItems}
          />
        </>
      )}
      <CourseSelector
        university={uniRecord.code}
        uniRecord={uniRecord}
        collegeRecord={collegeRecord}
        courses={courses}
      />
    </>
  );
}
