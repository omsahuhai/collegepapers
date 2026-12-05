import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import PaperArchive from '@/components/funnel/PaperArchive';
import { getInstitutionWithOfferings } from '@/lib/data/catalogue.js';

export const dynamic = 'force-dynamic';

const VALID_CATEGORIES = new Set(['regular', 'private']);

export async function generateMetadata({ params }) {
  const { subject: subjCode, semester: semNum } = await params;
  const decodedSubj = decodeURIComponent(subjCode || '');
  return {
    title: `${decodedSubj} (Semester ${semNum}) | CollegePapers`,
  };
}

export default async function SubjectPapersPage({ params, searchParams }) {
  const { institution: institutionCode, offering: offeringCode, semester: semesterNumber, subject: subjectCode } = await params;
  const query = await searchParams;
  const category = VALID_CATEGORIES.has(String(query?.category || '').toLowerCase())
    ? String(query.category).toLowerCase()
    : 'regular';

  // 1. Resolve institution and offering hierarchy from public catalogue
  const { institution, offerings, error: instError } = await getInstitutionWithOfferings(institutionCode);
  if (instError || !institution) {
    notFound();
  }

  const offering = (offerings || []).find((o) => o.code === offeringCode);
  if (!offering) {
    notFound();
  }

  const decodedSubjectCode = decodeURIComponent(subjectCode || '');
  const subject = (offering.subjects || []).find(
    (s) =>
      Number(s.semester?.semester_number) === Number(semesterNumber) &&
      (s.subject_code === decodedSubjectCode || s.subject_name === decodedSubjectCode)
  );

  if (!subject) {
    notFound();
  }

  // 2. Fetch approved question papers via GET /api/papers/list
  const headersList = headers();
  const host = headersList.get('host') || 'localhost:3000';
  const proto = headersList.get('x-forwarded-proto') || 'http';
  const listUrl = `${proto}://${host}/api/papers/list?institution_id=${institution.id}&offering_id=${offering.id}&subject_id=${subject.id}&student_category=${category}`;

  let papers = [];
  try {
    const res = await fetch(listUrl, { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      papers = json.papers || [];
    } else {
      console.error(`GET /api/papers/list returned status ${res.status}`);
    }
  } catch (err) {
    console.error('Failed to query /api/papers/list:', err);
  }

  // 3. Derive unique exam types and years for filter dropdowns
  const examTypes = [...new Set(papers.map((p) => p.exam_type).filter(Boolean))].sort();
  const extractYear = (p) => String(p.examination_year || p.examination_session?.match(/\d{4}/)?.[0] || '');
  const years = [...new Set(papers.map(extractYear).filter(Boolean))].sort((a, b) => b.localeCompare(a));

  // 3b. Inject bookmark navigation context into each paper so toggleSave stores a complete v2 shape.
  //     These fields are known server-side from the URL params and offering; they are not in
  //     /api/papers/list's response body, so we add them here before passing to the client component.
  const papersWithNav = papers.map((p) => ({
    ...p,
    institution_id: institution.id,
    institution_code: institution.code,
    offering_id: offering.id,
    offering_code: offering.code,
    semester_number: Number(semesterNumber),
    _category: category,
  }));

  // 4. Construct navigation records
  const uniRecord = {
    id: institution.id,
    code: institution.code,
    name: institution.name,
  };

  const collegeRecord =
    institution.institution_type === 'affiliated_college'
      ? {
          id: institution.id,
          code: institution.code,
          name: institution.name,
        }
      : null;

  const courseRecord = {
    id: offering.id,
    code: offering.code,
    name: offering.display_name || offering.academic_programs?.name || offering.code,
  };

  return (
    <PaperArchive
      university={institution.code}
      uniRecord={uniRecord}
      collegeRecord={collegeRecord}
      courseRecord={courseRecord}
      selectedSemester={`Semester ${semesterNumber}`}
      selectedSubject={subject.subject_name}
      allPapers={papersWithNav}
      examTypes={examTypes}
      years={years}
    />
  );
}
