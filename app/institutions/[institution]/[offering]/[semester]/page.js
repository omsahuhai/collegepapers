import { notFound } from 'next/navigation';
import { BreadcrumbData } from '@/lib/seo/structured-data';
import { academicPath, pageMetadata } from '@/lib/seo/shared.mjs';
import SubjectSelector from '../../../../../components/funnel/SubjectSelector';
import {
  getInstitutionOfferingSemesterSubjects,
  resolveParentUniversityForInstitution,
} from '../../../../../lib/data/catalogue.js';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export async function generateMetadata({ params }) {
  const { institution: instCode, offering: offCode, semester: semNum } = await params;
  const { institution, offerings } = await getInstitutionOfferingSemesterSubjects(
    instCode,
    offCode,
    semNum
  );
  const offering = (offerings || []).find((o) => o.code === offCode);
  const semester = Number(semNum);
  if (!institution || !offering || !Number.isFinite(semester) ||
      !offering.subjects.some((subject) => Number(subject.semester?.semester_number) === semester)) {
    return { robots: { index: false, follow: false } };
  }
  const name = offering.display_name || offering.academic_programs?.name || offering.code;
  return pageMetadata(
    `Semester ${semester} ${name} Papers · ${institution.name} | CollegePapers`,
    `Browse semester ${semester} ${name} subjects and previous year papers at ${institution.name} on CollegePapers.`,
    academicPath(institution.code, offering.code, semester)
  );
}

export default async function SemesterSubjectsPage({ params }) {
  const {
    institution: institutionCode,
    offering: offeringCode,
    semester: semesterNumber,
  } = await params;

  const { institution, offerings, error } = await getInstitutionOfferingSemesterSubjects(
    institutionCode,
    offeringCode,
    semesterNumber
  );
  if (error || !institution) notFound();

  const offering = (offerings || []).find((o) => o.code === offeringCode);
  if (!offering) notFound();

  const semNum = Number(semesterNumber);
  const subjects = (offering.subjects || []).filter(
    (s) => Number(s.semester?.semester_number) === semNum
  );
  if (!Number.isFinite(semNum) || subjects.length === 0) {
    notFound();
  }

  const parentUniversity =
    institution.institution_type === 'affiliated_college'
      ? await resolveParentUniversityForInstitution(institution.id)
      : null;

  const uniRecord = parentUniversity || institution;
  const collegeRecord = parentUniversity ? institution : null;

  const courseRecord = {
    id: offering.id,
    code: offering.code,
    name: offering.display_name || offering.academic_programs?.name || offering.code,
  };

  return (
    <>
      <BreadcrumbData institution={institution} offering={offering} semester={semNum} parent={parentUniversity} />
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
