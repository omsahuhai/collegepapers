import React from 'react';
import { redirect } from 'next/navigation';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import { ADMIN_UNAUTHORIZED_PATH } from '../../../../lib/admin/constants.js';
import { AUDIT_VIEW_ROLES } from '../../../../lib/admin/system-guards.js';
import { listAuditLogsForSession } from '../../../../lib/admin/audit-service.js';
import AuditLogsViewer from './AuditLogsViewer.jsx';

export const dynamic = 'force-dynamic';

export default async function AdminAuditLogsPage({ searchParams }) {
  const query = await searchParams;
  const session = await requireAdminSession({
    allowedRoles: AUDIT_VIEW_ROLES,
  });

  const initialData = await listAuditLogsForSession(session, {
    from: typeof query?.from === 'string' ? query.from : '',
    to: typeof query?.to === 'string' ? query.to : '',
    institutionId:
      typeof query?.institution_id === 'string'
        ? query.institution_id
        : '',
    actorUserId:
      typeof query?.actor_user_id === 'string'
        ? query.actor_user_id
        : '',
    action: typeof query?.action === 'string' ? query.action : '',
    entityType:
      typeof query?.entity_type === 'string' ? query.entity_type : '',
    cursor: typeof query?.cursor === 'string' ? query.cursor : '',
  });

  if (!initialData.allowed) {
    redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=forbidden`);
  }

  return <AuditLogsViewer initialData={initialData} />;
}
