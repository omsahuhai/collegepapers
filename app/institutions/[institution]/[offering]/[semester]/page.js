import { notFound } from 'next/navigation';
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
  const name = offering?.display_name || offering?.academic_programs?.name || offCode;
  return {
    title: institution
      ? `Semester ${semNum} · ${name} · ${institution.name} | CollegePapers`
      : `Semester ${semNum} | CollegePapers`,
  };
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
    <SubjectSelector
      university={uniRecord.code}
      uniRecord={uniRecord}
      collegeRecord={collegeRecord}
      courseRecord={courseRecord}
      selectedSemester={`Semester ${semNum}`}
      semesterNumber={semNum}
      subjects={subjects}
    />
  );
}
