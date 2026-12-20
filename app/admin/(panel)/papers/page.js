import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import { getPapersConsoleBootstrapForSession } from '../../../../lib/admin/papers-service.js';
import { PAPER_MANAGEMENT_ROLES } from '../../../../lib/admin/paper-guards.js';
import AdminSectionSkeleton from '../../../../components/AdminSectionSkeleton.jsx';
import PapersWorkspace from './PapersWorkspace.jsx';

export const dynamic = 'force-dynamic';

async function AdminPapersContent({ session }) {
  const initialData = await getPapersConsoleBootstrapForSession(session);
  if (!initialData.allowed) {
    throw new Error(initialData.error || 'Failed loading papers workspace.');
  }

  return <PapersWorkspace initialData={initialData} recoveryScope={session.userId} />;
}

export default async function AdminPapersPage() {
  const session = await requireAdminSession({
    allowedRoles: PAPER_MANAGEMENT_ROLES,
  });

  return (
    <React.Suspense fallback={<AdminSectionSkeleton />}>
      <AdminPapersContent session={session} />
    </React.Suspense>
  );
}
