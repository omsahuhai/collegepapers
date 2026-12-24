import React from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireAdminSession } from '@/lib/admin/session.js';
import { ADMIN_UNAUTHORIZED_PATH } from '@/lib/admin/constants.js';
import { listInstitutionsForSession } from '@/lib/admin/institutions-service.js';
import { getCurriculumDataForSession } from '@/lib/admin/curriculum-service.js';
import {
  getAdminPapersListForSession,
  getPapersConsoleBootstrapForSession,
} from '@/lib/admin/papers-service.js';
import { PAPER_MANAGEMENT_ROLES } from '@/lib/admin/paper-guards.js';
import AdminEditWorkspace from '../AdminEditWorkspace.jsx';

export const dynamic = 'force-dynamic';

export default async function AdminEditPage({ params, searchParams }) {
  const session = await requireAdminSession({
    allowedRoles: PAPER_MANAGEMENT_ROLES,
  });

  const resolvedParams = await params;
  const query = await searchParams;
  const segments = Array.isArray(resolvedParams?.path)
    ? resolvedParams.path.map((s) => decodeURIComponent(s))
    : [];

  const [instData, curriculumData] = await Promise.all([
    listInstitutionsForSession(session),
    getCurriculumDataForSession(session, { includeDependencies: false }),
  ]);

  const institutions = instData?.institutions || [];
  const relationships = instData?.relationships || [];

  // Level 0: Institution selector
  if (segments.length === 0) {
    return (
      <AdminEditWorkspace
        role={session.role}
        scopedInstitutionId={session.institutionId}
        level="institutions"
        institutions={institutions}
        curriculum={curriculumData}
      />
    );
  }

  const instCode = segments[0];
  const targetInstitution = institutions.find((i) => i.code === instCode);
  if (!targetInstitution) {
    // Either non-existent institution or cross-institution attempt by a scoped role
    if (session.role !== 'super_admin') {
      redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=forbidden`);
    }
    notFound();
  }

  if (session.role !== 'super_admin' && session.institutionId !== targetInstitution.id) {
    redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=forbidden`);
  }

  const parentRel = relationships.find(
    (r) => r.child_institution_id === targetInstitution.id && r.relationship_type === 'affiliated_to'
  );
  const parentUniversity = parentRel
    ? institutions.find((i) => i.id === parentRel.parent_institution_id) || null
    : null;

  // Level 1: Institution -> Offerings + Authored Schemes
  if (segments.length === 1) {
    return (
      <AdminEditWorkspace
        role={session.role}
        scopedInstitutionId={session.institutionId}
        level="institution"
        institutions={institutions}
        curriculum={curriculumData}
        currentInstitution={targetInstitution}
        parentUniversity={parentUniversity}
      />
    );
  }

  const offCode = segments[1];
  const currentOffering = (curriculumData?.offerings || []).find(
    (o) => o.institution_id === targetInstitution.id && o.code === offCode
  );
  if (!currentOffering) {
    notFound();
  }

  let selectedSchemeId = query?.scheme || null;
  if (selectedSchemeId && !(curriculumData?.adoptions || []).some(
    (item) => item.institution_course_offering_id === currentOffering.id && item.academic_scheme_id === selectedSchemeId
  )) notFound();

  // Level 2: Offering -> Semesters
  if (segments.length === 2) {
    return (
      <AdminEditWorkspace
        role={session.role}
        scopedInstitutionId={session.institutionId}
        level="offering"
        institutions={institutions}
        curriculum={curriculumData}
        currentInstitution={targetInstitution}
        parentUniversity={parentUniversity}
        currentOffering={currentOffering}
        currentSchemeId={selectedSchemeId}
      />
    );
  }

  const semNum = Number(segments[2]);
  if (!Number.isFinite(semNum) || semNum < 1) {
    notFound();
  }

  if (!selectedSchemeId && segments.length === 3) {
    const candidateIds = new Set((curriculumData.adoptions || [])
      .filter(a => a.institution_course_offering_id === currentOffering.id)
      .map(a => a.academic_scheme_id));
    const matches = (curriculumData.semesters || []).filter(s =>
      candidateIds.has(s.academic_scheme_id) && s.semester_number === semNum);
    if (matches.length > 1) {
      return <section>
        <h1>Choose a scheme</h1>
        <ul>{matches.map(period => (
          <li key={period.id}>
            <Link href={`?scheme=${encodeURIComponent(period.academic_scheme_id)}`}>
              {curriculumData.schemes.find(s => s.id === period.academic_scheme_id)?.name} · {period.name}
            </Link>
          </li>
        ))}</ul>
      </section>;
    }
    selectedSchemeId = matches[0]?.academic_scheme_id;
    if (!selectedSchemeId) notFound();
  }

  // Level 3: Academic period -> Subjects
  if (segments.length === 3) {
    return (
      <AdminEditWorkspace
        role={session.role}
        scopedInstitutionId={session.institutionId}
        level="semester"
        institutions={institutions}
        curriculum={curriculumData}
        currentInstitution={targetInstitution}
        parentUniversity={parentUniversity}
        currentOffering={currentOffering}
        currentSchemeId={selectedSchemeId}
        currentSemesterNum={semNum}
      />
    );
  }

  const subjectCode = segments[3];
  const offAdoptions = (curriculumData?.adoptions || []).filter(
    (a) => a.institution_course_offering_id === currentOffering.id
  );
  const offSchemeIds = new Set(offAdoptions.filter((item) => !selectedSchemeId || item.academic_scheme_id === selectedSchemeId).map((a) => a.academic_scheme_id));
  const semIds = new Set(
    (curriculumData?.semesters || [])
      .filter((s) => offSchemeIds.has(s.academic_scheme_id) && Number(s.semester_number) === semNum)
      .map((s) => s.id)
  );

  const matches = [
    ...(curriculumData?.schemeSubjects || []).filter(
      (subject) => semIds.has(subject.semester_id) && (subject.subject_code === subjectCode || subject.subject_name === subjectCode)
    ),
    ...(curriculumData?.localSubjects || []).filter(
      (subject) => subject.institution_course_offering_id === currentOffering.id &&
        semIds.has(subject.semester_id) && (subject.subject_code === subjectCode || subject.subject_name === subjectCode)
    ),
  ];
  const selection = query?.subject;
  const matchedSubject = selection ? matches.find((subject) => subject.id === selection) : matches.length === 1 ? matches[0] : null;
  if (!selection && matches.length > 1) {
    return (
      <section>
        <h1>Choose a subject</h1>
        <p>Several subjects match this code. Select the applicable scheme.</p>
        <ul>{matches.map((subject) => {
          const semester = (curriculumData.semesters || []).find((item) => item.id === subject.semester_id);
          const scheme = (curriculumData.schemes || []).find((item) => item.id === semester?.academic_scheme_id);
          return <li key={subject.id}><Link href={`?scheme=${encodeURIComponent(semester.academic_scheme_id)}&subject=${encodeURIComponent(subject.id)}`}>{subject.subject_name} · {scheme?.name || 'Scheme'} · {subject.institution_course_offering_id ? 'Local elective' : 'Shared subject'}</Link></li>;
        })}</ul>
      </section>
    );
  }

  if (!matchedSubject) {
    notFound();
  }

  const [paperBootstrap, filteredList] = await Promise.all([
    getPapersConsoleBootstrapForSession(session),
    getAdminPapersListForSession(session, {
      institutionId: targetInstitution.id,
      subjectId: matchedSubject.id,
      limit: 25,
      offset: 0,
    }),
  ]);

  return (
    <AdminEditWorkspace
      role={session.role}
      scopedInstitutionId={session.institutionId}
      level="subject"
      institutions={institutions}
      curriculum={curriculumData}
      currentInstitution={targetInstitution}
      parentUniversity={parentUniversity}
      currentOffering={currentOffering}
      currentSemesterNum={semNum}
      currentSubject={matchedSubject}
      paperBootstrap={paperBootstrap}
      initialSubjectPapersList={filteredList}
    />
  );
}
