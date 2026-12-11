import { notFound } from 'next/navigation';
import SemesterSelector from '../../../../components/funnel/SemesterSelector';
import {
  getInstitutionOfferingSemesters,
  resolveParentUniversityForInstitution,
} from '../../../../lib/data/catalogue.js';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export async function generateMetadata({ params }) {
  const { institution: instCode, offering: offCode } = await params;
  const { institution, offerings } = await getInstitutionOfferingSemesters(instCode, offCode);
  const offering = (offerings || []).find((o) => o.code === offCode);
  const name = offering?.display_name || offering?.academic_programs?.name || offCode;
  return {
    title: institution ? `${name} · ${institution.name} | CollegePapers` : `${name} | CollegePapers`,
  };
}

export default async function OfferingSemestersPage({ params }) {
  const { institution: institutionCode, offering: offeringCode } = await params;
  const { institution, offerings, error } = await getInstitutionOfferingSemesters(
    institutionCode,
    offeringCode
  );

  if (error || !institution) notFound();
  const offering = (offerings || []).find((o) => o.code === offeringCode);
  if (!offering) notFound();

  const parentUniversity =
    institution.institution_type === 'affiliated_college'
      ? await resolveParentUniversityForInstitution(institution.id)
      : null;

  const uniRecord = parentUniversity || institution;
  const collegeRecord = parentUniversity ? institution : null;

  const semesterMap = new Map();
  for (const subj of offering.subjects || []) {
    if (!subj.semester) continue;
    const key = Number(subj.semester.semester_number);
    const existing = semesterMap.get(key) || {
      id: subj.semester.id,
      semester_number: key,
      name: subj.semester.name || `Semester ${key}`,
      subjectCount: 0,
    };
    existing.subjectCount += 1;
    semesterMap.set(key, existing);
  }

  const semesters = [...semesterMap.values()].sort(
    (a, b) => a.semester_number - b.semester_number
  );

  const courseRecord = {
    id: offering.id,
    code: offering.code,
    name: offering.display_name || offering.academic_programs?.name || offering.code,
  };

  return (
    <SemesterSelector
      university={uniRecord.code}
      uniRecord={uniRecord}
      collegeRecord={collegeRecord}
      courseRecord={courseRecord}
      semesters={semesters}
    />
  );
}
