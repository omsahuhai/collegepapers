import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import { listInstitutionsForSession } from '../../../../lib/admin/institutions-service.js';
import InstitutionsManager from './InstitutionsManager';

export const dynamic = 'force-dynamic';

export default async function AdminInstitutionsPage() {
  const session = await requireAdminSession({
    allowedRoles: ['super_admin', 'institution_admin'],
  });

  const data = await listInstitutionsForSession(session);

  return (
    <InstitutionsManager
      readOnly={data.readOnly}
      initialInstitutions={data.institutions}
      initialRelationships={data.relationships}
      initialDependenciesById={data.dependenciesById}
    />
  );
}
