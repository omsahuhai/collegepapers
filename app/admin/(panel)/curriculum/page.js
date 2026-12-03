import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import { CURRICULUM_READ_ROLES } from '../../../../lib/admin/institution-guards.js';
import { getCurriculumDataForSession } from '../../../../lib/admin/curriculum-service.js';
import CurriculumWorkspace from './CurriculumWorkspace';

export const dynamic = 'force-dynamic';

export default async function AdminCurriculumPage() {
  const session = await requireAdminSession({
    allowedRoles: CURRICULUM_READ_ROLES,
  });

  const data = await getCurriculumDataForSession(session);

  return <CurriculumWorkspace initialData={data} />;
}
