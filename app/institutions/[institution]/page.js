import Link from 'next/link';
import { BreadcrumbData } from '@/lib/seo/structured-data';
import { academicPath, pageMetadata } from '@/lib/seo/shared.mjs';
import { notFound } from 'next/navigation';
import CourseSelector from '../../../components/funnel/CourseSelector';
import {
  getInstitutionOfferingsOverview,
  resolveParentUniversityForInstitution,
} from '../../../lib/data/catalogue.js';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export async function generateMetadata({ params }) {
  const { institution: code } = await params;
  const { institution } = await getInstitutionOfferingsOverview(code);
  if (!institution) return { robots: { index: false, follow: false } };
  return pageMetadata(
    `Previous Year Papers at ${institution.name} | CollegePapers`,
    `Browse programmes and previous year question papers at ${institution.name} on CollegePapers.`,
    academicPath(institution.code)
  );
}

export default async function InstitutionPage({ params }) {
  const { institution: code } = await params;
  const { institution, offerings, error } = await getInstitutionOfferingsOverview(code);

  if (error && !institution) {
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
  if (!institution) notFound();

  const parentUniversity =
    institution.institution_type === 'affiliated_college'
      ? await resolveParentUniversityForInstitution(institution.id)
      : null;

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
      .join(' · '),
  }));

  return (
    <>
      <BreadcrumbData institution={institution} parent={parentUniversity} />
      <CourseSelector
        university={uniRecord.code}
        uniRecord={uniRecord}
        collegeRecord={collegeRecord}
        courses={courses}
      />
    </>
  );
}
