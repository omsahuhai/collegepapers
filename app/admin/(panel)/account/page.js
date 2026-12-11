import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import MyAccountView from './MyAccountView.jsx';

export const dynamic = 'force-dynamic';

export default async function AdminAccountPage() {
  const session = await requireAdminSession();

  const scopeLabel =
    session.role === 'super_admin'
      ? 'Global · All Institutions'
      : session.institution
        ? `${session.institution.name} (${session.institution.code})`
        : 'Institution Scoped';

  return (
    <MyAccountView
      profile={{
        userId: session.userId,
        email: session.email,
        role: session.role,
        scopeLabel,
      }}
    />
  );
}
