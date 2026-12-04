import React from 'react';
import { requireAdminSession } from '../../../lib/admin/session.js';
import { resolveAdminEnvironmentBadge } from '../../../lib/admin/constants.js';
import AdminShell from './AdminShell';

export const dynamic = 'force-dynamic';

export default async function AdminPanelLayout({ children }) {
  const session = await requireAdminSession();
  const environmentBadge = resolveAdminEnvironmentBadge(
    process.env.NEXT_PUBLIC_SUPABASE_URL
  );

  return (
    <AdminShell
      user={session.user}
      primaryRole={session.role}
      institution={session.institution}
      environmentBadge={environmentBadge}
    >
      {children}
    </AdminShell>
  );
}
