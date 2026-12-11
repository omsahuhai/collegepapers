import React from 'react';
import { redirect } from 'next/navigation';
import { requireAdminSession } from '../../../lib/admin/session.js';
import { ADMIN_UNAUTHORIZED_PATH } from '../../../lib/admin/constants.js';
import { getAdminDashboardForSession } from '../../../lib/admin/dashboard-service.js';
import AdminSectionSkeleton from '../../../components/AdminSectionSkeleton.jsx';
import DashboardView from './DashboardView.jsx';

export const dynamic = 'force-dynamic';

async function AdminDashboardContent({ session }) {
  const dashboardData = await getAdminDashboardForSession(session);

  if (!dashboardData.allowed) {
    redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=forbidden`);
  }

  return (
    <DashboardView
      initialData={dashboardData}
      userEmail={session.email}
    />
  );
}

export default async function AdminDashboardPage() {
  const session = await requireAdminSession();
  return (
    <React.Suspense fallback={<AdminSectionSkeleton />}>
      <AdminDashboardContent session={session} />
    </React.Suspense>
  );
}
