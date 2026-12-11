import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import { listAdminsAndInstitutions } from '../../../../lib/admin/roles-service.js';
import RolesManager from './RolesManager';

export const dynamic = 'force-dynamic';

export default async function AdminRolesPage() {
  const session = await requireAdminSession({ allowedRoles: ['super_admin'] });
  const { admins, institutions } = await listAdminsAndInstitutions();

  return (
    <RolesManager
      initialAdmins={admins}
      institutions={institutions}
      currentUserId={session.userId}
    />
  );
}
