import React from 'react';
import { redirect } from 'next/navigation';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import { ADMIN_UNAUTHORIZED_PATH } from '../../../../lib/admin/constants.js';
import { SYSTEM_HEALTH_ROLES } from '../../../../lib/admin/system-guards.js';
import { getSystemHealthForSession } from '../../../../lib/admin/system-health-service.js';
import SystemHealthView from './SystemHealthView.jsx';

export const dynamic = 'force-dynamic';

export default async function AdminSystemHealthPage() {
  const session = await requireAdminSession({
    allowedRoles: SYSTEM_HEALTH_ROLES,
  });

  const initialData = await getSystemHealthForSession(session);
  if (!initialData.allowed) {
    redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=forbidden`);
  }

  return <SystemHealthView initialData={initialData} />;
}
