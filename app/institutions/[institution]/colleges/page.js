import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BreadcrumbData, CollectionPageData } from '@/lib/seo/structured-data';
import {
  academicPath,
  buildCollegesMetadata,
  formatInstitutionLocation,
  institutionDisplayLabel,
  noIndexMetadata,
} from '@/lib/seo/shared.mjs';
import { getUniversityDirectoryEligibility } from '@/lib/seo/discovery.js';
import CollegeSelector from '../../../../components/funnel/CollegeSelector';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export async function generateMetadata({ params }) {
  const { institution: code } = await params;
  const result = await getUniversityDirectoryEligibility(code);
  if (!result.enabled || result.error || !result.university || !result.stats?.isEligible) {
    return noIndexMetadata();
  }
  return buildCollegesMetadata(result.university, result.stats);
}

export default async function UniversityCollegesPage({ params }) {
  const { institution: code } = await params;
  const {
    enabled,
    university,
    colleges,
    hasUniversityOfferings,
    collegeStatsById,
    stats,
    error,
  } = await getUniversityDirectoryEligibility(code);

  if (!university && (!error || /not found/i.test(String(error.message || '')))) {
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

  const location = formatInstitutionLocation(university);

  // If university has direct offerings, include an entry for the university itself
  const campusCards = hasUniversityOfferings
    ? [
        {
          id: `campus-${university.id}`,
          code: university.code,
          name: `${university.name} (Teaching Departments / Campus)`,
          short_name: university.short_name,
          logo_url: university.logo_url,
          district: location || 'Campus',
          href: `/institutions/${university.code}`,
        },
      ]
    : [];

  const collegeCards = (colleges || []).map((college) => {
    const colLoc = formatInstitutionLocation(college);
    return colLoc ? { ...college, district: colLoc } : college;
  });

  const allColleges = [...campusCards, ...collegeCards];

  const uniRecord = {
    id: university.id,
    code: university.code,
    name: university.name,
    short_name: university.short_name,
    headquarters: location || 'Affiliated Colleges',
    logo_url: university.logo_url,
  };

  const isIndexable = Boolean(enabled && stats?.isEligible);

  const eligibleCollectionItems = [
    ...(stats?.hasUniversityOfferings
      ? [{ name: `${university.name} (Teaching Departments / Campus)`, path: academicPath(university.code) }]
      : []),
    ...(colleges || [])
      .filter((col) => collegeStatsById[col.id]?.isEligible)
      .map((col) => ({
        name: institutionDisplayLabel(col),
        path: academicPath(col.code),
      })),
  ];

  return (
    <>
      {isIndexable && (
        <>
          <BreadcrumbData institution={university} directory />
          <CollectionPageData
            name={`Affiliated Colleges of ${institutionDisplayLabel(university)}`}
            description={buildCollegesMetadata(university, stats).description}
            path={`${academicPath(university.code)}/colleges`}
            items={eligibleCollectionItems}
          />
        </>
      )}
      <CollegeSelector
        university={university.code}
        uniRecord={uniRecord}
        colleges={allColleges}
      />
    </>
  );
}
