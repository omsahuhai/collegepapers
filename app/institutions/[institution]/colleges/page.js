import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BreadcrumbData, CollectionPageData } from '@/lib/seo/structured-data';
import {
  academicPath,
  buildCollegesMetadata,
  formatInstitutionLocation,
  formatYearRange,
  institutionDisplayLabel,
  noIndexMetadata,
} from '@/lib/seo/shared.mjs';
import { getUniversityDirectoryEligibility } from '@/lib/seo/discovery.js';
import CollegeSelector from '../../../../components/funnel/CollegeSelector';
import CrossLinks from '../../../../components/funnel/CrossLinks';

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
  const yearRange = formatYearRange(stats?.years);

  // If university has direct offerings, include an entry for the university itself
  const campusStats = collegeStatsById[university.id];
  const campusCards = hasUniversityOfferings
    ? [
        {
          id: `campus-${university.id}`,
          code: university.code,
          name: `${university.name} (Teaching Departments / Campus)`,
          short_name: university.short_name,
          logo_url: university.logo_url,
          district: location || 'Campus',
          metaText: [
            location || 'Campus',
            campusStats?.paperCount > 0 ? `${campusStats.paperCount} papers` : null,
          ]
            .filter(Boolean)
            .join(' \u00b7 '),
          href: `/institutions/${university.code}`,
        },
      ]
    : [];

  const collegeCards = (colleges || []).map((college) => {
    const colLoc = formatInstitutionLocation(college);
    const colStats = collegeStatsById[college.id];
    const metaText = [
      colLoc || college.district,
      colStats?.paperCount > 0
        ? `${colStats.paperCount} ${colStats.paperCount === 1 ? 'paper' : 'papers'}`
        : null,
    ]
      .filter(Boolean)
      .join(' \u00b7 ');
    return {
      ...college,
      metaText,
    };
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
  const descriptionParts = [];
  if (stats?.isEligible) {
    descriptionParts.push(
      `${stats.collegeCount} eligible affiliated ${stats.collegeCount === 1 ? 'college' : 'colleges'}${
        stats.hasUniversityOfferings ? ' and campus programmes' : ''
      }`
    );
    if (stats.paperCount > 0) {
      descriptionParts.push(
        `${stats.paperCount} published ${stats.paperCount === 1 ? 'paper' : 'papers'}${
          yearRange ? ` (${yearRange})` : ''
        }`
      );
    }
  }
  const descriptionOverride =
    descriptionParts.length > 0
      ? `Browse ${descriptionParts.join(' with ')} under ${institutionDisplayLabel(university)}${
          location ? ` in ${location}` : ''
        }.`
      : null;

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
        kickerOverride={location || 'Affiliated Colleges'}
        titleOverride={institutionDisplayLabel(university)}
        descriptionOverride={descriptionOverride}
        bottomSlot={
          <CrossLinks
            title="Directory Navigation"
            links={[{ href: '/', label: 'All Universities & Autonomous Institutes' }]}
          />
        }
      />
    </>
  );
}
