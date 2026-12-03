import React from 'react';
import { requireAdminSession } from '../../../lib/admin/session.js';
import AdminShell from './AdminShell';

export const dynamic = 'force-dynamic';

export default async function AdminPanelLayout({ children }) {
  const session = await requireAdminSession();

  return (
    <AdminShell
      user={session.user}
      primaryRole={session.role}
      institution={session.institution}
    >
      {children}
    </AdminShell>
  );
}
