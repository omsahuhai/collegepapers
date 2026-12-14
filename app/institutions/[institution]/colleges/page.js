import { notFound } from 'next/navigation';
import { BreadcrumbData } from '@/lib/seo/structured-data';
import { academicPath, pageMetadata } from '@/lib/seo/shared.mjs';
import CollegeSelector from '../../../../components/funnel/CollegeSelector';
import { listAffiliatedColleges } from '../../../../lib/data/catalogue.js';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export async function generateMetadata({ params }) {
  const { institution: code } = await params;
  const { university } = await listAffiliatedColleges(code);
  if (!university) return { robots: { index: false, follow: false } };
  return pageMetadata(
    `Affiliated Colleges | ${university.name} | CollegePapers`,
    `Browse affiliated colleges and previous year question papers for ${university.name} on CollegePapers.`,
    academicPath(university.code) + '/colleges'
  );
}

export default async function UniversityCollegesPage({ params }) {
  const { institution: code } = await params;
  const { university, colleges, hasUniversityOfferings, error } =
    await listAffiliatedColleges(code);

  if (error && !university) {
    notFound();
  }

  if (!university) {
    notFound();
  }

  // If university has direct offerings, include an entry for the university itself
  const campusCards = hasUniversityOfferings
    ? [
        {
          id: `campus-${university.id}`,
          code: university.code,
          name: `${university.name} (Teaching Departments / Campus)`,
          short_name: university.short_name,
          logo_url: university.logo_url,
          district: university.district || 'Campus',
          href: `/institutions/${university.code}`,
        },
      ]
    : [];

  const allColleges = [...campusCards, ...colleges];

  const uniRecord = {
    id: university.id,
    code: university.code,
    name: university.name,
    headquarters: university.district || university.state || 'Affiliated Colleges',
    logo_url: university.logo_url,
  };

  return (
    <>
      <BreadcrumbData institution={university} directory />
      <CollegeSelector
        university={university.code}
        uniRecord={uniRecord}
        colleges={allColleges}
      />
    </>
  );
}
