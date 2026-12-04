import React from 'react';
import { redirect } from 'next/navigation';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import { ADMIN_UNAUTHORIZED_PATH } from '../../../../lib/admin/constants.js';
import { AUDIT_VIEW_ROLES } from '../../../../lib/admin/system-guards.js';
import { listAuditLogsForSession } from '../../../../lib/admin/audit-service.js';
import AuditLogsViewer from './AuditLogsViewer.jsx';

export const dynamic = 'force-dynamic';

export default async function AdminAuditLogsPage({ searchParams }) {
  const session = await requireAdminSession({
    allowedRoles: AUDIT_VIEW_ROLES,
  });

  const initialData = await listAuditLogsForSession(session, {
    from: typeof searchParams?.from === 'string' ? searchParams.from : '',
    to: typeof searchParams?.to === 'string' ? searchParams.to : '',
    institutionId:
      typeof searchParams?.institution_id === 'string'
        ? searchParams.institution_id
        : '',
    actorUserId:
      typeof searchParams?.actor_user_id === 'string'
        ? searchParams.actor_user_id
        : '',
    action: typeof searchParams?.action === 'string' ? searchParams.action : '',
    entityType:
      typeof searchParams?.entity_type === 'string' ? searchParams.entity_type : '',
    cursor: typeof searchParams?.cursor === 'string' ? searchParams.cursor : '',
  });

  if (!initialData.allowed) {
    redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=forbidden`);
  }

  return <AuditLogsViewer initialData={initialData} />;
}
