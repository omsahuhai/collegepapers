import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BreadcrumbData, CollectionPageData } from '@/lib/seo/structured-data';
import {
  academicPath,
  buildInstitutionMetadata,
  formatInstitutionLocation,
  formatYearRange,
  institutionDisplayLabel,
  noIndexMetadata,
} from '@/lib/seo/shared.mjs';
import { getInstitutionEligibilitySummary } from '@/lib/seo/discovery.js';
import CourseSelector from '../../../components/funnel/CourseSelector';
import CrossLinks from '../../../components/funnel/CrossLinks';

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

  const uniRecord = parentUniversity || institution;
  const collegeRecord = parentUniversity ? institution : null;
  const location = formatInstitutionLocation(institution);
  const yearRange = formatYearRange(stats?.years);

  const courses = (offerings || []).map((offering) => {
    const offStats = offeringStatsById[offering.id];
    const offYearRange = formatYearRange(offStats?.years);
    const parts = [
      offering.academic_programs?.degree_level || offering.academic_programs?.award_name || 'Degree Program',
      offering.academic_schemes?.name,
    ];
    if (offStats?.paperCount > 0) {
      parts.push(
        `${offStats.paperCount} ${offStats.paperCount === 1 ? 'paper' : 'papers'}${
          offYearRange ? ` (${offYearRange})` : ''
        }`
      );
    }
    return {
      id: offering.id,
      code: offering.code,
      name: offering.display_name || offering.academic_programs?.name || offering.code,
      degree_level: parts.filter(Boolean).join(' \u00b7 '),
    };
  });

  const isIndexable = Boolean(enabled && stats?.isEligible);
  const summaryParts = [];
  if (location) summaryParts.push(location);
  if (parentUniversity) {
    summaryParts.push(`Affiliated to ${institutionDisplayLabel(parentUniversity)}`);
  }
  if (stats?.isEligible) {
    summaryParts.push(
      `${stats.offeringCount} ${stats.offeringCount === 1 ? 'programme' : 'programmes'} with ${
        stats.paperCount
      } published ${stats.paperCount === 1 ? 'paper' : 'papers'}${yearRange ? ` (${yearRange})` : ''}`
    );
  }
  const summaryText = summaryParts.length > 0 ? `${summaryParts.join(' \u00b7 ')}.` : null;

  const eligibleCollectionItems = (offerings || [])
    .filter((off) => offeringStatsById[off.id]?.isEligible)
    .map((off) => ({
      name: off.display_name || off.academic_programs?.name || off.code,
      path: academicPath(institution.code, off.code),
    }));

  const crossLinks = [];
  if (parentUniversity) {
    crossLinks.push({
      href: `${academicPath(parentUniversity.code)}/colleges`,
      label: `All colleges under ${parentUniversity.short_name || parentUniversity.name}`,
    });
  } else if (institution.institution_type === 'university') {
    crossLinks.push({
      href: `${academicPath(institution.code)}/colleges`,
      label: `Affiliated colleges of ${institution.short_name || institution.name}`,
    });
  }
  crossLinks.push({ href: '/', label: 'All Universities & Autonomous Institutes' });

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
        kickerOverride={location ? `Course & Program Selection \u00b7 ${location}` : null}
        titleOverride={institutionDisplayLabel(institution)}
        summaryText={summaryText}
        bottomSlot={<CrossLinks title="Related Directories" links={crossLinks} />}
      />
    </>
  );
}
