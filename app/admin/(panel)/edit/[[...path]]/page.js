import React from 'react';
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

export default async function AdminEditPage({ params }) {
  const session = await requireAdminSession({
    allowedRoles: PAPER_MANAGEMENT_ROLES,
  });

  const resolvedParams = await params;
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
      />
    );
  }

  const semNum = Number(segments[2]);
  if (!Number.isFinite(semNum) || semNum < 1) {
    notFound();
  }

  // Level 3: Semester -> Subjects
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
        currentSemesterNum={semNum}
      />
    );
  }

  const subjectCode = segments[3];
  const offAdoptions = (curriculumData?.adoptions || []).filter(
    (a) => a.institution_course_offering_id === currentOffering.id
  );
  const offSchemeIds = new Set(offAdoptions.map((a) => a.academic_scheme_id));
  const semIds = new Set(
    (curriculumData?.semesters || [])
      .filter((s) => offSchemeIds.has(s.academic_scheme_id) && Number(s.semester_number) === semNum)
      .map((s) => s.id)
  );

  const matchedSubject =
    (curriculumData?.schemeSubjects || []).find(
      (s) => semIds.has(s.semester_id) && (s.subject_code === subjectCode || s.subject_name === subjectCode)
    ) ||
    (curriculumData?.localSubjects || []).find(
      (s) =>
        s.institution_course_offering_id === currentOffering.id &&
        semIds.has(s.semester_id) &&
        (s.subject_code === subjectCode || s.subject_name === subjectCode)
    );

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
