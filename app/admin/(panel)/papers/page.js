import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import { getPapersConsoleBootstrapForSession } from '../../../../lib/admin/papers-service.js';
import { PAPER_MANAGEMENT_ROLES } from '../../../../lib/admin/paper-guards.js';
import PapersWorkspace from './PapersWorkspace.jsx';

export const dynamic = 'force-dynamic';

export default async function AdminPapersPage() {
  const session = await requireAdminSession({
    allowedRoles: PAPER_MANAGEMENT_ROLES,
  });

  const initialData = await getPapersConsoleBootstrapForSession(session);
  if (!initialData.allowed) {
    throw new Error(initialData.error || 'Failed loading papers workspace.');
  }

  return <PapersWorkspace initialData={initialData} />;
}
