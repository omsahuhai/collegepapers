import Link from 'next/link';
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
  return {
    title: institution
      ? `Programs at ${institution.name} | CollegePapers`
      : 'Institution | CollegePapers',
  };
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
    <CourseSelector
      university={uniRecord.code}
      uniRecord={uniRecord}
      collegeRecord={collegeRecord}
      courses={courses}
    />
  );
}
